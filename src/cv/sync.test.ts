import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import type { AppEnv } from '../../api/src/auth';
import app from '../../api/src/index';
import type { Application } from '../applications/schema';
import { blankLetter, type CoverLetter } from '../letters/schema';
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
  const { syncItems, signOut, deleteAccount } = await import('./sync');
  const use = <Args extends unknown[], T>(work: (...args: Args) => Promise<T>) =>
    async (...args: Args) => {
      cookies = jar;
      vi.stubGlobal('indexedDB', database);
      return work(...args);
    };
  return {
    signIn: use(signIn),
    signOut: use(signOut),
    sync: use(syncItems),
    deleteAccount: use(async () => deleteAccount((await storage.getAccount())!)),
    account: use(storage.getAccount),
    call: use(call),
    save: use(storage.saveCv),
    remove: use(storage.deleteCv),
    cvs: use(async () => (await storage.loadCvs(() => ({ getItem: () => null }) as unknown as Storage)).cvs),
    saveApplication: use((application: Application) => storage.saveItem('application', application)),
    removeApplication: use((id: string) => storage.deleteItem('application', id)),
    applications: use(() => storage.loadItems('application')),
    saveLetter: use((letter: CoverLetter) => storage.saveItem('letter', letter)),
    removeLetter: use((id: string) => storage.deleteItem('letter', id)),
    letters: use(() => storage.loadItems('letter')),
    cookies: jar,
  };
};

const edit = (cv: Cv, change: Partial<Cv>): Cv => ({ ...cv, ...change, updatedAt: nextTime(cv.updatedAt) });
const newApplication = (change: Partial<Application> = {}): Application => ({
  id: crypto.randomUUID(),
  company: 'Bayview',
  role: 'Web Intern',
  url: 'https://example.com/jobs/1',
  status: 'applied',
  notes: '',
  cvId: '',
  appliedOn: '2026-12-01',
  position: 1,
  updatedAt: new Date().toISOString(),
  ...change,
});
const editApplication = (old: Application, change: Partial<Application>): Application => ({
  ...old,
  ...change,
  updatedAt: nextTime(old.updatedAt),
});
const photoKeys = async () => (await env.PHOTOS.list()).objects.map(({ key }) => key);

beforeAll(async () => {
  platform = await getPlatformProxy<AppEnv['Bindings']>({ persist: false });
  env = { ...platform.env, GOOGLE_CLIENT_ID: 'client', GOOGLE_CLIENT_SECRET: 'secret' };
  const sql = ['0001_accounts_and_cvs', '0002_ai_usage', '0003_applications', '0004_cover_letters', '0005_events']
    .map((name) => readFileSync(`api/migrations/${name}.sql`, 'utf8').replace(/--.*/g, ''))
    .join('');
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

it('keeps guest applications on the device, next to a CV with the same ID', async () => {
  const laptop = await newDevice();
  const cv = emptyCv('classic');
  const application = newApplication({ id: cv.id });
  await laptop.save(cv);
  await laptop.saveApplication(application);
  expect(await laptop.sync()).toBe('guest');
  expect(await laptop.applications()).toEqual([application]);
  await laptop.removeApplication(application.id);
  expect(await laptop.applications()).toEqual([]);
  expect(await laptop.cvs()).toEqual([cv]);
});

it('uploads guest applications once and shows them on a second device', async () => {
  const laptop = await newDevice();
  const application = newApplication();
  await laptop.saveApplication(application);
  await laptop.signIn('ana');
  expect(await laptop.sync()).toBe('synced');
  await laptop.signIn('ana');
  expect(await laptop.sync()).toBe('synced');
  expect(await laptop.applications()).toEqual([application]);

  const phone = await newDevice();
  await phone.signIn('ana');
  expect(await phone.sync()).toBe('synced');
  expect(await phone.applications()).toEqual([application]);
  expect(await phone.cvs()).toEqual([]);
});

it('syncs moved and deleted applications, and the last write wins', async () => {
  const laptop = await newDevice();
  const phone = await newDevice();
  const application = newApplication();
  await laptop.saveApplication(application);
  await laptop.signIn('ana');
  await laptop.sync();
  await phone.signIn('ana');
  await phone.sync();

  const older = editApplication(application, { status: 'interview' });
  const newer = editApplication(older, { status: 'offer', position: 2.5 });
  await laptop.saveApplication(newer);
  await phone.saveApplication(older);
  await laptop.sync();
  expect(await phone.sync()).toBe('synced');
  expect(await phone.applications()).toEqual([newer]);

  await phone.removeApplication(application.id);
  expect(await phone.sync()).toBe('synced');
  expect(await laptop.sync()).toBe('synced');
  expect(await laptop.applications()).toEqual([]);
  expect(await env.DB.prepare('SELECT data FROM applications').first()).toEqual({ data: null });
});

it('keeps unsynced applications for their owner after sign-out', async () => {
  const shared = await newDevice();
  await shared.signIn('ana');
  const synced = newApplication();
  const unsynced = newApplication({ company: 'Harbor' });
  await shared.saveApplication(synced);
  await shared.sync();
  await shared.saveApplication(unsynced);
  await shared.signOut();
  expect(await shared.applications()).toEqual([]);

  await shared.signIn('ben');
  expect(await shared.sync()).toBe('synced');
  expect(await shared.applications()).toEqual([]);
  await shared.signOut();

  await shared.signIn('ana');
  expect(await shared.sync()).toBe('synced');
  expect((await shared.applications()).map(({ id }) => id).sort()).toEqual([synced.id, unsynced.id].sort());
});

it('never lets another account read or change an application', async () => {
  const laptop = await newDevice();
  await laptop.signIn('ana');
  const application = newApplication();
  await laptop.saveApplication(application);
  await laptop.sync();

  const other = await newDevice();
  const path = `/api/applications/${application.id}`;
  expect((await other.call(path)).status).toBe(401);
  await other.signIn('ben');
  const headers = { 'X-User-Id': (await (await other.call('/api/me')).json()).id };
  expect((await other.call(path, { headers })).status).toBe(404);
  expect(await (await other.call('/api/applications', { headers })).json()).toEqual([]);
  const url = `${path}?updatedAt=${nextTime(application.updatedAt)}`;
  expect((await other.call(url, { method: 'DELETE', headers })).status).toBe(204);
  expect(await laptop.sync()).toBe('synced');
  expect(await laptop.applications()).toEqual([application]);
});

it('refuses an older or invalid application', async () => {
  const laptop = await newDevice();
  await laptop.signIn('ana');
  const { id } = await (await laptop.call('/api/me')).json();
  const application = newApplication();
  const path = `/api/applications/${application.id}`;
  const put = (body: unknown, user = id) =>
    laptop.call(path, { method: 'PUT', headers: { 'X-User-Id': user }, body: JSON.stringify(body) });
  expect((await put(editApplication(application, {}))).status).toBe(204);
  expect((await put(application)).status).toBe(409);
  const old = `${path}?updatedAt=${application.updatedAt}`;
  expect((await laptop.call(old, { method: 'DELETE', headers: { 'X-User-Id': id } })).status).toBe(409);
  expect((await laptop.call(path, { method: 'DELETE', headers: { 'X-User-Id': id } })).status).toBe(400);
  expect((await put({ ...application, id: 'other' })).status).toBe(400);
  expect((await put({ ...application, status: 'ghosted' })).status).toBe(400);
  expect((await put({ ...application, appliedOn: 'last week' })).status).toBe(400);
  expect((await put({ ...application, notes: 'x'.repeat(1024 * 1024) })).status).toBe(413);
  expect((await put(editApplication(application, {}), 'someone-else')).status).toBe(401);
});

it('still syncs applications when the CVs fail', async () => {
  const laptop = await newDevice();
  await laptop.signIn('ana');
  const application = newApplication();
  await laptop.saveApplication(application);
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) =>
    input.startsWith('/api/cvs') ? new Response(null, { status: 500 }) : call(input, init),
  );
  expect(await laptop.sync()).toBe('failed');
  expect(await env.DB.prepare('SELECT id FROM applications').first('id')).toBe(application.id);
});

it('reads an application from before the CV link', async () => {
  const laptop = await newDevice();
  const { cvId: _, ...old } = newApplication();
  await laptop.saveApplication(old as Application);
  expect(await laptop.applications()).toEqual([{ ...old, cvId: '' }]);
});

it('syncs new, edited and deleted cover letters, and the last write wins', async () => {
  const laptop = await newDevice();
  const phone = await newDevice();
  const letter = { ...blankLetter('cv-1'), role: 'Web Intern', company: 'Bayview', body: 'Dear Ana,\n\nHi' };
  await laptop.saveLetter(letter);
  expect(await laptop.sync()).toBe('guest');
  await laptop.signIn('ana');
  expect(await laptop.sync()).toBe('synced');
  await phone.signIn('ana');
  expect(await phone.sync()).toBe('synced');
  expect(await phone.letters()).toEqual([letter]);

  const older = { ...letter, body: 'Older', updatedAt: nextTime(letter.updatedAt) };
  const newer = { ...letter, body: 'Newer', updatedAt: nextTime(older.updatedAt) };
  await laptop.saveLetter(newer);
  await phone.saveLetter(older);
  await laptop.sync();
  expect(await phone.sync()).toBe('synced');
  expect(await phone.letters()).toEqual([newer]);

  await phone.removeLetter(letter.id);
  expect(await phone.sync()).toBe('synced');
  expect(await laptop.sync()).toBe('synced');
  expect(await laptop.letters()).toEqual([]);
  expect(await env.DB.prepare('SELECT data FROM cover_letters').first()).toEqual({ data: null });
});

it('keeps cover letters private and deletes them with their user', async () => {
  const laptop = await newDevice();
  await laptop.signIn('ana');
  const letter = blankLetter('');
  await laptop.saveLetter(letter);
  await laptop.sync();
  const other = await newDevice();
  const path = `/api/cover-letters/${letter.id}`;
  expect((await other.call(path)).status).toBe(401);
  await other.signIn('ben');
  const headers = { 'X-User-Id': (await (await other.call('/api/me')).json()).id };
  expect((await other.call(path, { headers })).status).toBe(404);

  await env.DB.exec("DELETE FROM users WHERE google_sub = 'ana'");
  expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM cover_letters').first('n')).toBe(0);
});

it('says why a sync failed', async () => {
  const laptop = await newDevice();
  await laptop.signIn('ana');
  const reasons = async () => {
    const problems: string[] = [];
    await laptop.sync((reason) => problems.push(reason)).catch(() => {});
    return problems;
  };
  expect(await reasons()).toEqual([]);
  online = false;
  expect(await reasons()).toEqual(['The server did not answer. Check your connection.']);
  const breakPath = (path: string, status: number) =>
    vi.stubGlobal('fetch', async (input: string, init?: RequestInit) =>
      input.startsWith(path) ? new Response(null, { status }) : call(input, init),
    );
  breakPath('/api/me', 500);
  expect(await reasons()).toEqual(['The server is not available (error 500).']);
  // What a server from before the cover letters answers.
  breakPath('/api/cover-letters', 404);
  expect(await reasons()).toEqual(['Some cover letters did not sync (error 404).']);
});

it('gives up on a server that never answers', async () => {
  const laptop = await newDevice();
  vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => AbortSignal.abort());
  vi.stubGlobal('fetch', (_: string, init: RequestInit) => new Promise((_resolve, reject) => {
    if (init.signal!.aborted) reject(init.signal!.reason);
  }));
  await expect(laptop.sync()).rejects.toThrow();
  vi.restoreAllMocks();
});

it('deletes an account with everything in it, and nothing of other accounts', async () => {
  const stored = new Map<string, string>();
  const tables = ['users', 'sessions', 'cvs', 'cover_letters', 'applications', 'ai_usage'];
  const count = async () =>
    Promise.all(tables.map((table) => env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first('n')));
  const fill = async (device: Awaited<ReturnType<typeof newDevice>>, name: string) => {
    await device.signIn(name);
    await device.save({ ...emptyCv('sidebar'), photo: PHOTO });
    await device.saveLetter(blankLetter(''));
    await device.saveApplication(newApplication());
    expect(await device.sync()).toBe('synced');
    const { id } = (await device.account())!;
    await env.DB.prepare("INSERT INTO ai_usage VALUES ('2026-12-13', ?, 1)").bind(`user:${id}`).run();
    return id;
  };
  await env.DB.exec('DELETE FROM ai_usage');
  const ben = await newDevice();
  const benId = await fill(ben, 'ben');
  const laptop = await newDevice();
  await fill(laptop, 'ana');
  const phone = await newDevice();
  await phone.signIn('ana');
  await phone.sync();
  expect(await count()).toEqual([2, 3, 2, 2, 2, 2]);
  expect(await photoKeys()).toHaveLength(2);

  // Deleted items and unsent changes go too.
  await laptop.save(emptyCv('classic'));
  stored.set('cvstack.cv.backup-1', 'old').set('other', 'kept');
  vi.stubGlobal('localStorage', Object.defineProperty(Object.fromEntries(stored), 'removeItem', {
    value(this: Record<string, string>, key: string) {
      delete this[key];
    },
  }));
  expect(await laptop.deleteAccount()).toBeNull();
  expect(Object.keys(localStorage)).toEqual(['other']);
  expect(await count()).toEqual([1, 1, 1, 1, 1, 1]);
  expect(await photoKeys()).toEqual([expect.stringMatching(`^${benId}/`)]);
  expect(laptop.cookies.size).toBe(0);
  expect(await laptop.account()).toBeNull();
  expect([await laptop.cvs(), await laptop.letters(), await laptop.applications()]).toEqual([[], [], []]);
  expect(await laptop.sync()).toBe('guest');
  expect(await phone.sync()).toBe('expired');

  // Signing in again starts an empty account.
  await laptop.signIn('ana');
  expect(await laptop.sync()).toBe('synced');
  expect(await laptop.cvs()).toEqual([]);
});

it('keeps the account and the device when the deletion fails', async () => {
  const laptop = await newDevice();
  await laptop.signIn('ana');
  const cv = { ...emptyCv('sidebar'), photo: PHOTO };
  await laptop.save(cv);
  await laptop.sync();
  const users = () => env.DB.prepare('SELECT COUNT(*) AS n FROM users').first('n');

  expect((await laptop.call('/api/me', { method: 'DELETE' })).status).toBe(401);
  expect((await laptop.call('/api/me', { method: 'DELETE', headers: { 'X-User-Id': 'someone-else' } })).status).toBe(401);
  online = false;
  expect(await laptop.deleteAccount()).toMatch(/could not be deleted/);
  online = true;
  const { PHOTOS } = env;
  vi.spyOn(console, 'error').mockImplementationOnce(() => {});
  env.PHOTOS = { list: () => Promise.reject(new Error('R2 is down')) } as unknown as typeof PHOTOS;
  expect(await laptop.deleteAccount()).toMatch(/could not be deleted/);
  env.PHOTOS = PHOTOS;
  expect(await users()).toBe(1);
  expect(await laptop.cvs()).toEqual([cv]);

  await env.DB.exec('UPDATE sessions SET expires_at = 0');
  expect(await laptop.deleteAccount()).toMatch(/Sign in again/);
  expect(await users()).toBe(1);
  expect(await laptop.cvs()).toEqual([cv]);
});

it('counts events of guests and users, and deletes them with the account', async () => {
  await env.DB.exec('DELETE FROM events');
  const laptop = await newDevice();
  const post = (body: unknown) => laptop.call('/api/events', { method: 'POST', body: JSON.stringify(body) });
  const rows = async () => (await env.DB.prepare('SELECT name, rating, user_id FROM events ORDER BY id').all()).results;

  expect((await post({ name: 'cv_started' })).status).toBe(204);
  for (const bad of [{ name: 'other' }, { name: 'rating_submitted' }, { name: 'rating_submitted', rating: 6 }, null]) {
    expect((await post(bad)).status).toBe(400);
  }
  await laptop.signIn('ana');
  await laptop.sync();
  expect((await post({ name: 'rating_submitted', rating: 4 })).status).toBe(204);
  const guest = { name: 'cv_started', rating: null, user_id: null };
  expect(await rows()).toEqual([guest, { name: 'rating_submitted', rating: 4, user_id: (await laptop.account())!.id }]);

  expect(await laptop.deleteAccount()).toBeNull();
  expect(await rows()).toEqual([guest]);

  const { EVENT_LIMIT } = env;
  env.EVENT_LIMIT = { limit: async () => ({ success: false }) };
  expect((await post({ name: 'cv_started' })).status).toBe(429);
  env.EVENT_LIMIT = EVENT_LIMIT;
  expect(await rows()).toEqual([guest]);
});

it('allows cross-origin calls only from the production site', async () => {
  const preflight = (origin: string) =>
    app.request(
      `${ORIGIN}/api/cvs/one`,
      { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'PUT' } },
      env,
    );
  const { headers } = await preflight('https://cvstack-beryl.vercel.app');
  expect(headers.get('Access-Control-Allow-Origin')).toBe('https://cvstack-beryl.vercel.app');
  expect(headers.get('Access-Control-Allow-Credentials')).toBe('true');
  expect(headers.get('Access-Control-Allow-Methods')).toContain('PUT');
  expect(headers.get('Access-Control-Allow-Headers')).toContain('X-User-Id');
  const other = await preflight('https://cvstack-evil.vercel.app');
  expect(other.headers.get('Access-Control-Allow-Origin')).not.toBe('https://cvstack-evil.vercel.app');
});
