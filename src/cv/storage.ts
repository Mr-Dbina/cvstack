import { cvSchema, nextTime, type Cv } from './schema';

const LEGACY_KEY = 'cvstack.cv';
const STORE = 'items';

interface StoredItem {
  kind: 'cv';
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
const changeItem = (id: string, change: (store: IDBObjectStore, old: StoredItem | undefined) => void) =>
  transact('readwrite', (store) => {
    const request: IDBRequest<StoredItem | undefined> = store.get(['cv', id]);
    request.onsuccess = () => change(store, request.result);
  });

export async function getAccount(): Promise<Account | null> {
  const item = await transact<AccountItem | undefined>('readonly', (store) => store.get(ACCOUNT_KEY));
  return item?.account ?? null;
}

/**
 * Signing in gives the guest CVs to the account. CVs of any other account leave the device,
 * except changes the server has not seen. Those stay hidden until that account signs in again.
 */
export const setAccount = (account: Account | null) =>
  transact('readwrite', (store) => {
    if (account) store.put({ kind: 'account', id: 'current', account } satisfies AccountItem);
    else store.delete(ACCOUNT_KEY);
    const request: IDBRequest<(StoredItem | AccountItem)[]> = store.getAll();
    request.onsuccess = () => {
      for (const item of request.result) {
        if (item.kind !== 'cv') continue;
        if (item.owner === null) {
          if (account) store.put({ ...item, owner: account.id, dirty: true });
        } else if (item.owner !== account?.id && !item.dirty) {
          store.delete(['cv', item.id]);
        }
      }
    };
  });

/** Every CV of the account on this device, with the deleted ones. */
export async function listItems(owner: string) {
  const items = await transact<(StoredItem | AccountItem)[]>('readonly', (store) => store.getAll());
  return items.filter((item) => item.kind === 'cv').filter((item) => item.owner === owner);
}

/** Stores the server's version unless this device has a newer one. A null `cv` was deleted on another device. */
export const applyRemote = (owner: string, id: string, updatedAt: string, cv: Cv | null) =>
  changeItem(id, (store, old) => {
    if (old && old.updatedAt >= updatedAt) return;
    if (cv) store.put({ ...toItem(cv, owner), dirty: false });
    else store.delete(['cv', id]);
  });

/** Does nothing when the item changed while it was being sent. */
export const markSynced = (id: string, updatedAt: string) =>
  changeItem(id, (store, old) => {
    if (old?.updatedAt !== updatedAt) return;
    if (old.deleted) store.delete(['cv', id]);
    else store.put({ ...old, dirty: false });
  });

const toItem = (cv: Cv, owner: string | null): StoredItem => ({
  kind: 'cv',
  id: cv.id,
  data: cv,
  updatedAt: cv.updatedAt,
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
      await changeItem(cv.id, (store, old) => void (old ?? store.put(toItem(cv, null))));
      getStorage().removeItem(LEGACY_KEY);
    }
    const items = await transact<(StoredItem | AccountItem)[]>('readonly', (store) => store.getAll());
    const account = items.find((item) => item.kind === 'account')?.account ?? null;
    const cvs = items.flatMap((item) => {
      if (item.kind !== 'cv' || item.deleted || (item.owner !== null && item.owner !== account?.id)) return [];
      const result = cvSchema.safeParse(item.data);
      return result.success ? [result.data] : [];
    });
    return { cvs, account, available: true };
  } catch {
    return { cvs: legacy ? [legacy] : [], account: null, available: false };
  }
}

export const saveCv = (cv: Cv) =>
  changeItem(cv.id, (store, old) => {
    if (old) {
      store.put(toItem(cv, old.owner));
      return;
    }
    const request: IDBRequest<AccountItem | undefined> = store.get(ACCOUNT_KEY);
    request.onsuccess = () => store.put(toItem(cv, request.result?.account.id ?? null));
  });

export const deleteCv = (id: string) =>
  changeItem(id, (store, old) => {
    if (old?.owner) {
      store.put({ ...old, data: null, updatedAt: nextTime(old.updatedAt), dirty: true, deleted: true });
    } else {
      store.delete(['cv', id]);
    }
  });
