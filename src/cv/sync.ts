import { z } from 'zod';
import { cvSchema } from './schema';
import { applyRemote, getAccount, listItems, markSynced, setAccount } from './storage';

/** `expired` means the device still shows an account whose session has ended. */
export type SyncResult = 'guest' | 'synced' | 'expired' | 'failed';

const accountSchema = z.object({ id: z.string(), email: z.string() });
const remoteListSchema = z.array(z.object({ id: z.string(), updatedAt: z.string(), deleted: z.boolean() }));

/** Gets newer versions from the account, then sends the changes made on this device. */
export async function syncCvs(): Promise<SyncResult> {
  const me = await fetch('/api/me');
  if (me.status === 401) return (await getAccount()) ? 'expired' : 'guest';
  if (!me.ok) return 'failed';
  const account = accountSchema.parse(await me.json());
  if ((await getAccount())?.id !== account.id) await setAccount(account);

  const request = (path: string, init?: RequestInit) =>
    fetch(`/api/cvs${path}`, { ...init, headers: { 'X-User-Id': account.id, 'Content-Type': 'application/json' } });

  const list = await request('');
  if (!list.ok) return 'failed';
  const remotes = remoteListSchema.parse(await list.json());
  const local = new Map((await listItems(account.id)).map((item) => [item.id, item]));
  let failed = false;

  for (const { id, updatedAt, deleted } of remotes) {
    const old = local.get(id);
    if (old ? old.updatedAt >= updatedAt : deleted) continue;
    if (deleted) {
      await applyRemote(account.id, id, updatedAt, null);
      continue;
    }
    const response = await request(`/${encodeURIComponent(id)}`);
    const cv = response.ok ? cvSchema.safeParse(await response.json()) : null;
    if (cv?.success) await applyRemote(account.id, id, cv.data.updatedAt, cv.data);
    else failed = true;
  }

  for (const { id, updatedAt, deleted, dirty, data } of await listItems(account.id)) {
    if (!dirty) continue;
    const path = `/${encodeURIComponent(id)}`;
    const response = deleted
      ? await request(`${path}?${new URLSearchParams({ updatedAt })}`, { method: 'DELETE' })
      : await request(path, { method: 'PUT', body: JSON.stringify(data) });
    if (response.ok) await markSynced(id, updatedAt);
    else failed = true;
  }
  return failed ? 'failed' : 'synced';
}

/** Throws when the server cannot be reached, because the session would stay open. */
export async function signOut() {
  const response = await fetch('/api/auth/signout', { method: 'POST' });
  if (!response.ok) throw new Error('Sign-out failed');
  await setAccount(null);
}
