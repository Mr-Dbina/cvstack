import { z } from 'zod';
import { applyRemote, getAccount, listItems, markSynced, SCHEMAS, setAccount, type Account, type Kind } from './storage';

/** `expired` means the device still shows an account whose session has ended. */
export type SyncResult = 'guest' | 'synced' | 'expired' | 'failed';

const accountSchema = z.object({ id: z.string(), email: z.string() });
const remoteListSchema = z.array(z.object({ id: z.string(), updatedAt: z.string(), deleted: z.boolean() }));

const PATHS: Record<Kind, string> = {
  cv: '/api/cvs',
  application: '/api/applications',
  letter: '/api/cover-letters',
};

/** Syncs every kind of item. One kind that fails does not stop the others. */
export async function syncItems(): Promise<SyncResult> {
  const me = await fetch('/api/me');
  if (me.status === 401) return (await getAccount()) ? 'expired' : 'guest';
  if (!me.ok) return 'failed';
  const account = accountSchema.parse(await me.json());
  if ((await getAccount())?.id !== account.id) await setAccount(account);

  let synced = true;
  for (const kind of Object.keys(PATHS) as Kind[]) synced = (await syncKind(kind, account)) && synced;
  return synced ? 'synced' : 'failed';
}

/** Gets newer versions from the account, then sends the changes made on this device. */
async function syncKind(kind: Kind, account: Account): Promise<boolean> {
  const request = (path: string, init?: RequestInit) =>
    fetch(PATHS[kind] + path, { ...init, headers: { 'X-User-Id': account.id, 'Content-Type': 'application/json' } });

  const list = await request('');
  if (!list.ok) return false;
  const remotes = remoteListSchema.parse(await list.json());
  const local = new Map((await listItems(kind, account.id)).map((item) => [item.id, item]));
  let failed = false;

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
    else failed = true;
  }

  for (const { id, updatedAt, deleted, dirty, data } of await listItems(kind, account.id)) {
    if (!dirty) continue;
    const path = `/${encodeURIComponent(id)}`;
    const response = deleted
      ? await request(`${path}?${new URLSearchParams({ updatedAt })}`, { method: 'DELETE' })
      : await request(path, { method: 'PUT', body: JSON.stringify(data) });
    if (response.ok) await markSynced(kind, id, updatedAt);
    else failed = true;
  }
  return !failed;
}

/** Throws when the server cannot be reached, because the session would stay open. */
export async function signOut() {
  const response = await fetch('/api/auth/signout', { method: 'POST' });
  if (!response.ok) throw new Error('Sign-out failed');
  await setAccount(null);
}
