import type { D1Database, R2Bucket, RateLimit } from '@cloudflare/workers-types';
import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import { Buffer } from 'node:buffer';
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { GOOGLE_CALLBACK_PATH } from './constants';

export interface User {
  id: string;
  email: string;
  name: string;
}

export interface AppEnv {
  Bindings: {
    DB: D1Database;
    PHOTOS: R2Bucket;
    EVENT_LIMIT: RateLimit;
    GOOGLE_CLIENT_ID: string;
    GOOGLE_CLIENT_SECRET: string;
    GROQ_API_KEY: string;
    GROQ_MODEL: string;
    IP_HASH_SECRET: string;
    /** Only set in production, where Vercel sends it with every API request. */
    ORIGIN_SECRET?: string;
  };
  Variables: { user: User };
}

const SESSION_COOKIE = 'session';
const STATE_COOKIE = 'oauth_state';
const SESSION_SECONDS = 30 * 24 * 60 * 60;
const COOKIE = { path: '/', httpOnly: true, secure: true, sameSite: 'Lax', prefix: 'host' } as const;

const newToken = () => randomBytes(32).toString('base64url');
export const sha256 = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');

const tokenResponse = z.object({ id_token: z.string() });
const profileSchema = z.object({ sub: z.string().min(1), email: z.string(), name: z.string().default('') });

export async function findUser(c: Context<AppEnv>) {
  const token = getCookie(c, SESSION_COOKIE, 'host');
  if (!token) return null;
  return c.env.DB.prepare(
    `SELECT users.id, email, name FROM sessions JOIN users ON users.id = user_id
     WHERE token_hash = ? AND expires_at > ?`,
  )
    .bind(sha256(token), Date.now())
    .first<User>();
}

export const requireUser = createMiddleware<AppEnv>(async (c, next) => {
  const user = await findUser(c);
  if (!user) return c.json({ error: 'Sign in first' }, 401);
  c.set('user', user);
  await next();
});

/** Another tab can switch accounts during a sync. The items of one account must not reach the other. */
export const requireSameUser = createMiddleware<AppEnv>(async (c, next) => {
  if (c.req.header('X-User-Id') !== c.var.user.id) return c.json({ error: 'The account changed' }, 401);
  await next();
});

async function deletePhotos(env: AppEnv['Bindings'], userId: string) {
  for (let more = true; more; ) {
    // Starts at the top again each time, because the keys of the last round are gone.
    const { objects, truncated } = await env.PHOTOS.list({ prefix: `${userId}/` });
    if (objects.length) await env.PHOTOS.delete(objects.map(({ key }) => key));
    more = truncated;
  }
}

async function fetchProfile(env: AppEnv['Bindings'], code: string, redirectUri: string) {
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });
  if (!response.ok) throw new Error(`Google token exchange failed with status ${response.status}`);
  const { id_token } = tokenResponse.parse(await response.json());
  // The token comes straight from Google over HTTPS, so its signature needs no check.
  return profileSchema.parse(JSON.parse(Buffer.from(id_token.split('.')[1] ?? '', 'base64url').toString()));
}

// Vercel proxies /api to this Worker, so the request URL has the Worker's host. The cookies belong to the site's host.
// A forged header is harmless, because Google only accepts registered redirect URIs.
const redirectUri = (c: Context<AppEnv>) => {
  const host = c.req.header('X-Forwarded-Host');
  return new URL(GOOGLE_CALLBACK_PATH, host ? `https://${host}` : c.req.url).href;
};

export const auth = new Hono<AppEnv>()
  .get('/api/auth/google', (c) => {
    const state = newToken();
    setCookie(c, STATE_COOKIE, state, { ...COOKIE, maxAge: 600 });
    const query = new URLSearchParams({
      client_id: c.env.GOOGLE_CLIENT_ID,
      redirect_uri: redirectUri(c),
      response_type: 'code',
      scope: 'openid email profile',
      state,
      prompt: 'select_account',
    });
    return c.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${query}`);
  })
  .get(GOOGLE_CALLBACK_PATH, async (c) => {
    const expected = getCookie(c, STATE_COOKIE, 'host');
    deleteCookie(c, STATE_COOKIE, COOKIE);
    const { code, state } = c.req.query();
    // Also the path for a cancelled sign-in, which has no code.
    if (!code || !expected || state !== expected) return c.redirect('/?signin=failed');
    try {
      const profile = await fetchProfile(c.env, code, redirectUri(c));
      const user = await c.env.DB.prepare(
        `INSERT INTO users (id, google_sub, email, name, created_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (google_sub) DO UPDATE SET email = excluded.email, name = excluded.name
         RETURNING id`,
      )
        .bind(crypto.randomUUID(), profile.sub, profile.email, profile.name, new Date().toISOString())
        .first<{ id: string }>();
      const token = newToken();
      await c.env.DB.batch([
        c.env.DB.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(Date.now()),
        c.env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').bind(
          sha256(token),
          user!.id,
          Date.now() + SESSION_SECONDS * 1000,
        ),
      ]);
      setCookie(c, SESSION_COOKIE, token, { ...COOKIE, maxAge: SESSION_SECONDS });
      return c.redirect('/');
    } catch (error) {
      console.error('Sign-in failed', error);
      return c.redirect('/?signin=failed');
    }
  })
  .post('/api/auth/signout', async (c) => {
    const token = getCookie(c, SESSION_COOKIE, 'host');
    if (token) await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(sha256(token)).run();
    deleteCookie(c, SESSION_COOKIE, COOKIE);
    return c.body(null, 204);
  })
  .get('/api/me', requireUser, (c) => c.json(c.var.user))
  .delete('/api/me', requireUser, requireSameUser, async (c) => {
    const { id } = c.var.user;
    // The photos go first. If that fails, the account is still there and the user can try again.
    await deletePhotos(c.env, id);
    // Sessions, CVs, cover letters, applications and events go with their user.
    await c.env.DB.batch([
      c.env.DB.prepare('DELETE FROM ai_usage WHERE subject = ?').bind(`user:${id}`),
      c.env.DB.prepare('DELETE FROM users WHERE id = ?').bind(id),
    ]);
    // Another device can upload a photo while this runs.
    await deletePhotos(c.env, id).catch((error) => console.error('Photos of a deleted account are left', error));
    deleteCookie(c, SESSION_COOKIE, COOKIE);
    return c.body(null, 204);
  });
