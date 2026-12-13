import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import type { AppEnv } from '../../api/src/auth';
import app from '../../api/src/index';
import { emptyCv, nextTime, type Cv } from './schema';

// Runs the browser code against the real Worker code, with local D1 and R2.
const ORIGIN = 'https://cvstack.test';
const PHOTO = `data:image/jpeg;base64,${Buffer.from('first photo').toString('base64')}`;
const PHOTO_2 = `data:image/jpeg;base64,${Buffer.from('second photo').toString('base64')}`;

let platform: Awaited<ReturnType<typeof getPlatformProxy<AppEnv['Bindings']>>>;
let env: AppEnv['Bindings'];
let online = true;
/** The cookies of the device in use. */
let cookies = new Map<string, string>();
let googleAnswer: () => Response;

const call = async (path: string, init: RequestInit = {}) => {
  const headers = new Headers(init.headers);
  headers.set('Cookie', [...cookies].map(([name, value]) => `${name}=${value}`).join('; '));
  const response = await app.request(ORIGIN + path, { ...init, headers }, env);
  for (const cookie of response.headers.getSetCookie()) {
    const [, name, value] = /^([^=]+)=([^;]*)/.exec(cookie)!;
    if (value && !/max-age=0/i.test(cookie)) cookies.set(name!, value);
    else cookies.delete(name!);
  }
  return response;
};

const signIn = async (sub: string) => {
  const claims = Buffer.from(JSON.stringify({ sub, email: `${sub}@example.com`, name: sub })).toString('base64url');
  googleAnswer = () => Response.json({ id_token: `x.${claims}.x` });
  const start = await call('/api/auth/google');
  const state = new URL(start.headers.get('Location')!).searchParams.get('state')!;
  const done = await call(`/api/auth/google/callback?${new URLSearchParams({ code: 'code', state })}`);
  expect(done.headers.get('Location')).toBe('/');
};

const newDevice = async () => {
  const jar = new Map<string, string>();
  const database = new IDBFactory();
  vi.stubGlobal('indexedDB', database);
  vi.resetModules(); // The storage module keeps its database connection.
  const storage = await import('./storage');
  const { syncCvs, signOut } = await import('./sync');
  const use = <Args extends unknown[], T>(work: (...args: Args) => Promise<T>) =>
    async (...args: Args) => {
      cookies = jar;
      vi.stubGlobal('indexedDB', database);
      return work(...args);
    };
  return {
    signIn: use(signIn),
    signOut: use(signOut),
    sync: use(syncCvs),
    call: use(call),
    save: use(storage.saveCv),
    remove: use(storage.deleteCv),
    cvs: use(async () => (await storage.loadCvs(() => ({ getItem: () => null }) as unknown as Storage)).cvs),
    cookies: jar,
  };
};

const edit = (cv: Cv, change: Partial<Cv>): Cv => ({ ...cv, ...change, updatedAt: nextTime(cv.updatedAt) });
const photoKeys = async () => (await env.PHOTOS.list()).objects.map(({ key }) => key);

beforeAll(async () => {
  platform = await getPlatformProxy<AppEnv['Bindings']>({ persist: false });
  env = { ...platform.env, GOOGLE_CLIENT_ID: 'client', GOOGLE_CLIENT_SECRET: 'secret' };
  const sql = readFileSync('api/migrations/0001_accounts_and_cvs.sql', 'utf8').replace(/--.*/g, '');
  await env.DB.batch(sql.split(';').filter((part) => part.trim()).map((part) => env.DB.prepare(part)));
});

afterAll(() => platform.dispose());

beforeEach(async () => {
  await env.DB.exec('DELETE FROM users');
  const keys = await photoKeys();
  if (keys.length) await env.PHOTOS.delete(keys);
  online = true;
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    if (input.startsWith('https://oauth2.googleapis.com/')) return googleAnswer();
    if (!online) throw new TypeError('Failed to fetch');
    return call(input, init);
  });
});

it('uploads guest CVs once and shows them on a second device', async () => {
  const laptop = await newDevice();
  const cv = { ...emptyCv('sidebar'), photo: PHOTO };
  await laptop.save(cv);
  expect(await laptop.sync()).toBe('guest');
  await laptop.signIn('ana');
  expect(await laptop.sync()).toBe('synced');
  await laptop.signIn('ana');
  expect(await laptop.sync()).toBe('synced');
  expect(await laptop.cvs()).toEqual([cv]);

  const phone = await newDevice();
  await phone.signIn('ana');
  expect(await phone.sync()).toBe('synced');
  expect(await phone.cvs()).toEqual([cv]);
});

it('syncs edits and deletes, and the last write wins', async () => {
  const laptop = await newDevice();
  const phone = await newDevice();
  const cv = emptyCv('classic');
  await laptop.save(cv);
  await laptop.signIn('ana');
  await laptop.sync();
  await phone.signIn('ana');
  await phone.sync();

  const older = edit(cv, { title: 'Older' });
  const newer = edit(older, { title: 'Newer' });
  await laptop.save(newer);
  await phone.save(older);
  await laptop.sync();
  expect(await phone.sync()).toBe('synced');
  expect(await phone.cvs()).toEqual([newer]);

  await phone.remove(cv.id);
  expect(await phone.sync()).toBe('synced');
  expect(await laptop.sync()).toBe('synced');
  expect(await laptop.cvs()).toEqual([]);
  expect(await phone.sync()).toBe('synced');
  expect(await phone.cvs()).toEqual([]);
  const row = await env.DB.prepare('SELECT data FROM cvs').first();
  expect(row).toEqual({ data: null });
});

it('keeps changes made offline and sends them later', async () => {
  const laptop = await newDevice();
  await laptop.signIn('ana');
  await laptop.sync();
  online = false;
  const cv = emptyCv('classic');
  await laptop.save(cv);
  await expect(laptop.sync()).rejects.toThrow();
  expect(await laptop.cvs()).toEqual([cv]);
  online = true;
  expect(await laptop.sync()).toBe('synced');
  const phone = await newDevice();
  await phone.signIn('ana');
  await phone.sync();
  expect(await phone.cvs()).toEqual([cv]);
});

it('refuses an older version', async () => {
  const laptop = await newDevice();
  await laptop.signIn('ana');
  const { id } = await (await laptop.call('/api/me')).json();
  const cv = emptyCv('classic');
  const put = (body: unknown, user = id) =>
    laptop.call(`/api/cvs/${cv.id}`, { method: 'PUT', headers: { 'X-User-Id': user }, body: JSON.stringify(body) });
  expect((await put(edit(cv, {}))).status).toBe(204);
  expect((await put(cv)).status).toBe(409);
  expect((await put({ ...cv, id: 'other' })).status).toBe(400);
  expect((await put({ ...cv, title: 'x'.repeat(1024 * 1024) })).status).toBe(413);
  expect((await put(edit(cv, {}), 'someone-else')).status).toBe(401);
});

it('replaces and removes photos in R2', async () => {
  const laptop = await newDevice();
  await laptop.signIn('ana');
  const cv = { ...emptyCv('sidebar'), photo: PHOTO };
  await laptop.save(cv);
  await laptop.sync();
  const [first] = await photoKeys();
  const renamed = edit(cv, { title: 'Renamed' });
  await laptop.save(renamed);
  await laptop.sync();
  expect(await photoKeys()).toEqual([first]);
  expect((await env.DB.prepare('SELECT data FROM cvs').first<{ data: string }>())!.data).not.toContain('base64');

  const changed = edit(renamed, { photo: PHOTO_2 });
  await laptop.save(changed);
  await laptop.sync();
  const keys = await photoKeys();
  expect(keys).toHaveLength(1);
  expect(keys).not.toContain(first);

  await laptop.remove(cv.id);
  await laptop.sync();
  expect(await photoKeys()).toEqual([]);
});

it('never shows a CV or photo to another account', async () => {
  const laptop = await newDevice();
  await laptop.signIn('ana');
  const cv = { ...emptyCv('sidebar'), photo: PHOTO };
  await laptop.save(cv);
  await laptop.sync();

  const other = await newDevice();
  expect((await other.call(`/api/cvs/${cv.id}`)).status).toBe(401);
  await other.signIn('ben');
  const ben = await (await other.call('/api/me')).json();
  const headers = { 'X-User-Id': ben.id };
  expect((await other.call(`/api/cvs/${cv.id}`, { headers })).status).toBe(404);
  expect(await (await other.call('/api/cvs', { headers })).json()).toEqual([]);
  // The same ID in another account is another CV.
  const url = `/api/cvs/${cv.id}?updatedAt=${nextTime(cv.updatedAt)}`;
  expect((await other.call(url, { method: 'DELETE', headers })).status).toBe(204);
  expect(await laptop.sync()).toBe('synced');
  expect(await laptop.cvs()).toEqual([cv]);
  expect(await photoKeys()).toHaveLength(1);
});

it('clears the device on sign-out but keeps unsynced changes for their owner', async () => {
  const shared = await newDevice();
  await shared.signIn('ana');
  const synced = emptyCv('classic');
  const unsynced = emptyCv('centered');
  await shared.save(synced);
  await shared.sync();
  await shared.save(unsynced);
  await shared.signOut();
  expect(shared.cookies.size).toBe(0);
  expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM sessions').first('n')).toBe(0);
  expect(await shared.cvs()).toEqual([]);

  await shared.signIn('ben');
  expect(await shared.sync()).toBe('synced');
  expect(await shared.cvs()).toEqual([]);
  await shared.signOut();

  await shared.signIn('ana');
  expect(await shared.sync()).toBe('synced');
  expect((await shared.cvs()).map(({ id }) => id).sort()).toEqual([synced.id, unsynced.id].sort());
});

it('keeps showing the CVs when the session ends', async () => {
  const laptop = await newDevice();
  await laptop.signIn('ana');
  const cv = emptyCv('classic');
  await laptop.save(cv);
  await laptop.sync();
  await env.DB.exec('UPDATE sessions SET expires_at = 0');
  expect(await laptop.sync()).toBe('expired');
  expect(await laptop.cvs()).toEqual([cv]);
});

it('stays signed out when Google sign-in is cancelled, forged or refused', async () => {
  const laptop = await newDevice();
  const failed = async (query: string) => {
    const response = await laptop.call(`/api/auth/google/callback?${query}`);
    expect(response.headers.get('Location')).toBe('/?signin=failed');
    expect((await laptop.call('/api/me')).status).toBe(401);
  };
  await failed('code=code&state=');
  await laptop.call('/api/auth/google');
  await failed('error=access_denied');
  await laptop.call('/api/auth/google');
  await failed('code=code&state=forged');
  googleAnswer = () => new Response('{}', { status: 400 });
  const start = await laptop.call('/api/auth/google');
  await failed(`code=code&state=${new URL(start.headers.get('Location')!).searchParams.get('state')}`);
});

it('sends Google back to the site that proxies the API', async () => {
  const laptop = await newDevice();
  const start = await laptop.call('/api/auth/google', { headers: { 'X-Forwarded-Host': 'site.test' } });
  const redirectUri = new URL(start.headers.get('Location')!).searchParams.get('redirect_uri');
  expect(redirectUri).toBe('https://site.test/api/auth/google/callback');
});
