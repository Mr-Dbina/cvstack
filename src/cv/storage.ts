import type { z } from 'zod';
import { applicationSchema, type Application } from '../applications/schema';
import { letterSchema, type CoverLetter } from '../letters/schema';
import { cvSchema, nextTime, type Cv } from './schema';

const LEGACY_KEY = 'cvstack.cv';
const STORE = 'items';

/** Everything the user makes. A new kind also needs a path in sync.ts and a table. */
interface Items {
  cv: Cv;
  application: Application;
  letter: CoverLetter;
}

export type Kind = keyof Items;

export const SCHEMAS: { [K in Kind]: z.ZodType<Items[K]> } = {
  cv: cvSchema,
  application: applicationSchema,
  letter: letterSchema,
};

interface StoredItem {
  kind: Kind;
  id: string;
  data: unknown;
  updatedAt: string;
  /** Account the item belongs to, null for a guest. */
  owner: string | null;
  /** Has changes the server has not seen. */
  dirty: boolean;
  /** Kept as a marker, so the delete can reach other devices. */
  deleted: boolean;
}

export interface Account {
  id: string;
  email: string;
  /** Missing on devices that signed in before the app stored it, until their next sync. */
  name?: string;
}

/** The signed-in account. In the same store as the items, so one transaction can use both. */
interface AccountItem {
  kind: 'account';
  id: 'current';
  account: Account;
}

const ACCOUNT_KEY = ['account', 'current'];

let opening: Promise<IDBDatabase> | undefined;

function openDb() {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('cvstack', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: ['kind', 'id'] });
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      db.onclose = () => (opening = undefined);
      db.onversionchange = () => {
        db.close();
        opening = undefined;
      };
      resolve(db);
    };
  }).catch((error) => {
    opening = undefined;
    throw error;
  });
  return opening;
}

/** Resolves only after the whole transaction is written. */
async function transact<T = void>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T> | void) {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(STORE, mode);
    const request = work(transaction.objectStore(STORE));
    transaction.oncomplete = () => resolve(request?.result as T);
    transaction.onabort = () => reject(transaction.error);
  });
}

/** Passes the stored item to `change` and writes what it returns, in one transaction. */
const changeItem = (kind: Kind, id: string, change: (store: IDBObjectStore, old: StoredItem | undefined) => void) =>
  transact('readwrite', (store) => {
    const request: IDBRequest<StoredItem | undefined> = store.get([kind, id]);
    request.onsuccess = () => change(store, request.result);
  });

export async function getAccount(): Promise<Account | null> {
  const item = await transact<AccountItem | undefined>('readonly', (store) => store.get(ACCOUNT_KEY));
  return item?.account ?? null;
}

/**
 * Signing in gives the guest items to the account. Items of any other account leave the device,
 * except changes the server has not seen. Those stay hidden until that account signs in again.
 */
export const setAccount = (account: Account | null) =>
  transact('readwrite', (store) => {
    if (account) store.put({ kind: 'account', id: 'current', account } satisfies AccountItem);
    else store.delete(ACCOUNT_KEY);
    const request: IDBRequest<(StoredItem | AccountItem)[]> = store.getAll();
    request.onsuccess = () => {
      for (const item of request.result) {
        if (item.kind === 'account') continue;
        if (item.owner === null) {
          if (account) store.put({ ...item, owner: account.id, dirty: true });
        } else if (item.owner !== account?.id && !item.dirty) {
          store.delete([item.kind, item.id]);
        }
      }
    };
  });

/** Removes a deleted account from this device with all its items. Unsent changes of other accounts stay. */
export async function forgetAccount(id: string) {
  await transact('readwrite', (store) => {
    store.delete(ACCOUNT_KEY);
    const request: IDBRequest<(StoredItem | AccountItem)[]> = store.getAll();
    request.onsuccess = () => {
      for (const item of request.result) {
        if (item.kind !== 'account' && item.owner === id) store.delete([item.kind, item.id]);
      }
    };
  });
  // The single CV of older versions, and its backups.
  for (const key of Object.keys(localStorage)) if (key.startsWith(LEGACY_KEY)) localStorage.removeItem(key);
}

/** Every item of one kind that the account has on this device, with the deleted ones. */
export async function listItems(kind: Kind, owner: string) {
  const items = await transact<(StoredItem | AccountItem)[]>('readonly', (store) => store.getAll());
  return items.filter((item) => item.kind !== 'account').filter((item) => item.kind === kind && item.owner === owner);
}

/** Stores the server's version unless this device has a newer one. A null `data` was deleted on another device. */
export const applyRemote = <K extends Kind>(kind: K, owner: string, id: string, updatedAt: string, data: Items[K] | null) =>
  changeItem(kind, id, (store, old) => {
    if (old && old.updatedAt >= updatedAt) return;
    if (data) store.put({ ...toItem(kind, data, owner), dirty: false });
    else store.delete([kind, id]);
  });

/** Does nothing when the item changed while it was being sent. */
export const markSynced = (kind: Kind, id: string, updatedAt: string) =>
  changeItem(kind, id, (store, old) => {
    if (old?.updatedAt !== updatedAt) return;
    if (old.deleted) store.delete([kind, id]);
    else store.put({ ...old, dirty: false });
  });

const toItem = <K extends Kind>(kind: K, data: Items[K], owner: string | null): StoredItem => ({
  kind,
  id: data.id,
  data,
  updatedAt: data.updatedAt,
  owner,
  dirty: true,
  deleted: false,
});

/** Reads the single CV of older versions. Unreadable data is moved to a backup key so nothing can destroy it. */
function readLegacyCv(storage: Storage): Cv | null {
  const raw = storage.getItem(LEGACY_KEY);
  if (raw === null) return null;
  try {
    return cvSchema.parse(JSON.parse(raw));
  } catch {
    storage.setItem(`${LEGACY_KEY}.backup-${Date.now()}`, raw);
    storage.removeItem(LEGACY_KEY);
    return null;
  }
}

/** The items of one kind that the current account, or the guest, can see. Throws when the browser blocks storage. */
async function readItems<K extends Kind>(kind: K): Promise<{ items: Items[K][]; account: Account | null }> {
  const all = await transact<(StoredItem | AccountItem)[]>('readonly', (store) => store.getAll());
  const account = all.find((item) => item.kind === 'account')?.account ?? null;
  const items = all.flatMap((item) => {
    if (item.kind !== kind || item.deleted || (item.owner !== null && item.owner !== account?.id)) return [];
    const result = SCHEMAS[kind].safeParse(item.data);
    return result.success ? [result.data] : [];
  });
  return { items, account };
}

export const loadItems = async <K extends Kind>(kind: K) => (await readItems(kind)).items;

/** `available` is false when the browser blocks storage, so nothing can be saved. */
export async function loadCvs(getStorage = () => localStorage): Promise<{ cvs: Cv[]; account: Account | null; available: boolean }> {
  let legacy: Cv | null = null;
  try {
    legacy = readLegacyCv(getStorage());
  } catch {
    // localStorage is blocked, so there is no older CV to move.
  }
  try {
    if (legacy) {
      const cv = legacy;
      // An existing item is newer than the old copy, so it stays.
      await changeItem('cv', cv.id, (store, old) => void (old ?? store.put(toItem('cv', cv, null))));
      getStorage().removeItem(LEGACY_KEY);
    }
    const { items: cvs, account } = await readItems('cv');
    return { cvs, account, available: true };
  } catch {
    return { cvs: legacy ? [legacy] : [], account: null, available: false };
  }
}

export const saveItem = <K extends Kind>(kind: K, data: Items[K]) =>
  changeItem(kind, data.id, (store, old) => {
    if (old) {
      store.put(toItem(kind, data, old.owner));
      return;
    }
    const request: IDBRequest<AccountItem | undefined> = store.get(ACCOUNT_KEY);
    request.onsuccess = () => store.put(toItem(kind, data, request.result?.account.id ?? null));
  });

export const deleteItem = (kind: Kind, id: string) =>
  changeItem(kind, id, (store, old) => {
    if (old?.owner) {
      store.put({ ...old, data: null, updatedAt: nextTime(old.updatedAt), dirty: true, deleted: true });
    } else {
      store.delete([kind, id]);
    }
  });

export const saveCv = (cv: Cv) => saveItem('cv', cv);
export const deleteCv = (id: string) => deleteItem('cv', id);
