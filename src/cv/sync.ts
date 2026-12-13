import { z } from 'zod';
import { applyRemote, forgetAccount, getAccount, listItems, markSynced, SCHEMAS, setAccount, type Account, type Kind } from './storage';

/** `expired` means the device still shows an account whose session has ended. */
export type SyncResult = 'guest' | 'synced' | 'expired' | 'failed';

const accountSchema = z.object({ id: z.string(), email: z.string(), name: z.string() });
const remoteListSchema = z.array(z.object({ id: z.string(), updatedAt: z.string(), deleted: z.boolean() }));

const PATHS: Record<Kind, string> = {
  cv: '/api/cvs',
  application: '/api/applications',
  letter: '/api/cover-letters',
};

const NAMES: Record<Kind, string> = { cv: 'CVs', application: 'applications', letter: 'cover letters' };

/** A server that accepts the request but never answers must not block the sync forever. */
const TIMEOUT = 30_000;
const send = (path: string, init?: RequestInit) => fetch(path, { ...init, signal: AbortSignal.timeout(TIMEOUT) });

/** Syncs every kind of item. One kind that fails does not stop the others. `onProblem` gets each reason, for the user. */
export async function syncItems(onProblem: (reason: string) => void = () => {}): Promise<SyncResult> {
  const request: typeof send = (path, init) =>
    send(path, init).catch((error) => {
      onProblem('The server did not answer. Check your connection.');
      throw error;
    });
  const me = await request('/api/me');
  if (me.status === 401) return (await getAccount()) ? 'expired' : 'guest';
  if (!me.ok) {
    onProblem(`The server is not available (error ${me.status}).`);
    return 'failed';
  }
  const account = accountSchema.parse(await me.json());
  const old = await getAccount();
  if (old?.id !== account.id || old.email !== account.email || old.name !== account.name) await setAccount(account);

  let synced = true;
  for (const kind of Object.keys(PATHS) as Kind[]) {
    const problem = await syncKind(kind, account, request);
    if (!problem) continue;
    synced = false;
    onProblem(`Some ${NAMES[kind]} did not sync (${problem}).`);
  }
  return synced ? 'synced' : 'failed';
}

/** Gets newer versions from the account, then sends the changes made on this device. Resolves to the last problem. */
async function syncKind(kind: Kind, account: Account, sendRequest: typeof send): Promise<string | null> {
  const request = (path: string, init?: RequestInit) =>
    sendRequest(PATHS[kind] + path, { ...init, headers: { 'X-User-Id': account.id, 'Content-Type': 'application/json' } });

  const list = await request('');
  if (!list.ok) return `error ${list.status}`;
  const remotes = remoteListSchema.parse(await list.json());
  const local = new Map((await listItems(kind, account.id)).map((item) => [item.id, item]));
  let problem: string | null = null;

  for (const { id, updatedAt, deleted } of remotes) {
    const old = local.get(id);
    if (old ? old.updatedAt >= updatedAt : deleted) continue;
    if (deleted) {
      await applyRemote(kind, account.id, id, updatedAt, null);
      continue;
    }
    const response = await request(`/${encodeURIComponent(id)}`);
    const item = response.ok ? SCHEMAS[kind].safeParse(await response.json()) : null;
    if (item?.success) await applyRemote(kind, account.id, id, item.data.updatedAt, item.data);
    else problem = response.ok ? 'unreadable data' : `error ${response.status}`;
  }

  for (const { id, updatedAt, deleted, dirty, data } of await listItems(kind, account.id)) {
    if (!dirty) continue;
    const path = `/${encodeURIComponent(id)}`;
    const response = deleted
      ? await request(`${path}?${new URLSearchParams({ updatedAt })}`, { method: 'DELETE' })
      : await request(path, { method: 'PUT', body: JSON.stringify(data) });
    if (response.ok) await markSynced(kind, id, updatedAt);
    else problem = `error ${response.status}`;
  }
  return problem;
}

/** Throws when the server cannot be reached, because the session would stay open. */
export async function signOut() {
  const response = await send('/api/auth/signout', { method: 'POST' });
  if (!response.ok) throw new Error('Sign-out failed');
  await setAccount(null);
}

/** Deletes the account on the server, then its data on this device. Resolves to what went wrong, for the user. */
export async function deleteAccount({ id }: Account): Promise<string | null> {
  const response = await send('/api/me', { method: 'DELETE', headers: { 'X-User-Id': id } }).catch(() => null);
  if (response?.status === 401) return 'Your session has ended. Sign in again, then delete your account.';
  if (!response?.ok) return 'Your account could not be deleted. Check your connection and try again.';
  try {
    await forgetAccount(id);
  } catch {
    return 'Your account was deleted, but this browser still has a copy. Clear the site data in your browser settings.';
  }
  return null;
}
