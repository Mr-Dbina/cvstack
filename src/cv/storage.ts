import { cvSchema, type Cv } from './schema';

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
export async function loadCvs(getStorage = () => localStorage): Promise<{ cvs: Cv[]; available: boolean }> {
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
    const items = await transact<StoredItem[]>('readonly', (store) => store.getAll());
    const cvs = items.flatMap((item) => {
      const result = cvSchema.safeParse(item.data);
      return item.kind === 'cv' && !item.deleted && result.success ? [result.data] : [];
    });
    return { cvs, available: true };
  } catch {
    return { cvs: legacy ? [legacy] : [], available: false };
  }
}

export const saveCv = (cv: Cv) =>
  changeItem(cv.id, (store, old) => void store.put(toItem(cv, old?.owner ?? null)));

export const deleteCv = (id: string) =>
  changeItem(id, (store, old) => {
    if (old?.owner) {
      store.put({ ...old, data: null, updatedAt: new Date().toISOString(), dirty: true, deleted: true });
    } else {
      store.delete(['cv', id]);
    }
  });
