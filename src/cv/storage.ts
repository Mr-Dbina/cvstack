import { cvSchema, type Cv } from './schema';

// shortcut: one CV in localStorage, replace with IndexedDB when multiple CVs land (US-9)
const KEY = 'cvstack.cv';

/** Unreadable data is moved to a backup key so the next save cannot destroy it. */
export function loadCv(storage: Storage = localStorage): Cv | null {
  const raw = storage.getItem(KEY);
  if (raw === null) return null;
  try {
    return cvSchema.parse(JSON.parse(raw));
  } catch {
    storage.setItem(`${KEY}.backup-${Date.now()}`, raw);
    storage.removeItem(KEY);
    return null;
  }
}

export function saveCv(cv: Cv, storage: Storage = localStorage) {
  storage.setItem(KEY, JSON.stringify(cv));
}
