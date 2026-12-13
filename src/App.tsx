import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AccountBar, type SyncState } from './AccountBar';
import { CvList } from './CvList';
import { loadDraft, newDraft, storeDraft, type Draft } from './cv/interview';
import { nextTime, type Cv } from './cv/schema';
import { deleteCv, loadCvs, saveCv, type Account } from './cv/storage';
import { signOut, syncCvs } from './cv/sync';
import { Editor } from './editor/Editor';
import { Interview } from './Interview';
import { TemplatePicker } from './TemplatePicker';

export type SaveState = 'saved' | 'saving' | 'failed';

/** Wait after the last edit before the CV goes to the server. */
const SYNC_DELAY = 2000;

const signInFailed = new URLSearchParams(location.search).get('signin') === 'failed';
if (signInFailed) history.replaceState(null, '', location.pathname + location.hash);

const subscribeToHash = (listener: () => void) => {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
};

export function App() {
  const hash = useSyncExternalStore(subscribeToHash, () => location.hash);
  const [cvs, setCvs] = useState<Cv[] | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  /** The newest version of each CV that is not written yet. */
  const unsaved = useRef(new Map<string, Cv>());
  const [draft, setDraft] = useState(loadDraft);
  const [account, setAccount] = useState<Account | null>(null);
  const [syncState, setSyncState] = useState<SyncState>('guest');
  /** Counts changes to the CVs, so a reload can tell that its result is old. */
  const changes = useRef(0);
  const syncing = useRef<Promise<SyncState> | null>(null);
  const syncAgain = useRef(false);
  const syncTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const reload = async () => {
    let before: number;
    let result: Awaited<ReturnType<typeof loadCvs>>;
    do {
      before = changes.current;
      result = await loadCvs();
    } while (before !== changes.current);
    if (!result.available) return;
    const pending = [...unsaved.current.values()];
    setCvs([...pending, ...result.cvs.filter(({ id }) => !unsaved.current.has(id))]);
    setAccount(result.account);
  };

  /** Runs one sync at a time. A call during a sync makes it run once more. */
  const sync = () => {
    clearTimeout(syncTimer.current);
    if (syncing.current) {
      syncAgain.current = true;
      return syncing.current;
    }
    const run = async () => {
      let result: SyncState;
      setSyncState('syncing');
      do {
        syncAgain.current = false;
        result = await syncCvs().catch(() => 'failed' as const);
      } while (syncAgain.current);
      await reload();
      setSyncState(result);
      return result;
    };
    syncing.current = run().finally(() => (syncing.current = null));
    return syncing.current;
  };

  const syncSoon = () => {
    clearTimeout(syncTimer.current);
    syncTimer.current = setTimeout(sync, SYNC_DELAY);
  };

  useEffect(() => {
    let stale = false;
    void loadCvs().then((result) => {
      if (stale) return;
      setCvs(result.cvs);
      setAccount(result.account);
      if (result.available) {
        void sync();
      } else {
        for (const cv of result.cvs) unsaved.current.set(cv.id, cv);
        setSaveState('failed');
      }
    });
    return () => {
      stale = true;
    };
  }, []);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void sync();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', sync);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', sync);
      clearTimeout(syncTimer.current);
    };
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [hash]);

  const changeDraft = (next: Draft | null) => {
    setDraft(next);
    storeDraft(next);
  };

  /** Resolves to false when the browser could not save the CV. */
  const write = async (cv: Cv) => {
    unsaved.current.set(cv.id, cv);
    try {
      await saveCv(cv);
      changes.current++;
      if (unsaved.current.get(cv.id) === cv) unsaved.current.delete(cv.id);
      if (unsaved.current.size === 0) setSaveState('saved');
      syncSoon();
      return true;
    } catch {
      setSaveState('failed');
      return false;
    }
  };

  const save = (cv: Cv) => {
    changes.current++;
    setCvs((all) => [cv, ...(all ?? []).filter(({ id }) => id !== cv.id)]);
    setSaveState((state) => (state === 'failed' ? state : 'saving'));
    return write(cv);
  };

  const retry = async () => {
    if (unsaved.current.size > 0) {
      await Promise.all([...unsaved.current.values()].map(write));
    } else if ((await loadCvs()).available) {
      setSaveState('saved');
    }
  };

  const remove = async (cv: Cv) => {
    try {
      await deleteCv(cv.id);
    } catch {
      window.alert('The CV could not be deleted. Try again.');
      return;
    }
    changes.current++;
    unsaved.current.delete(cv.id);
    syncSoon();
    setCvs((all) => all!.filter(({ id }) => id !== cv.id));
  };

  const leaveAccount = async () => {
    const question =
      'Some changes are not synced. They stay on this device and sync the next time you sign in with this account. Sign out anyway?';
    if ((await sync()) !== 'synced' && !window.confirm(question)) return;
    try {
      await signOut();
    } catch {
      window.alert('You are still signed in. Check your connection and try again.');
      return;
    }
    changeDraft(null); // The next person on this device must not see the answers.
    await reload();
    setSyncState('guest');
  };

  if (!cvs) return null;

  const route = hash.replace(/^#\/cvs\/?/, '');
  const open = cvs.find(({ id }) => id === route);

  if (open) return <Editor key={open.id} cv={open} onChange={save} saveState={saveState} onRetrySave={retry} />;
  if (route === 'new') {
    // A CV that is already in the list can have newer edits, so its old draft must not replace it.
    if (!draft || cvs.some(({ id }) => id === draft.cv.id)) {
      return <TemplatePicker onPick={(templateId) => changeDraft(newDraft(templateId))} />;
    }
    return (
      <Interview
        draft={draft}
        onChange={changeDraft}
        onFinish={(cv) => {
          void save({ ...cv, updatedAt: nextTime(cv.updatedAt) }).then((saved) => saved && changeDraft(null));
          location.replace(`#/cvs/${cv.id}`); // Back goes to the list, not to the interview.
        }}
        onDiscard={() => changeDraft(null)}
      />
    );
  }
  return (
    <CvList
      cvs={cvs}
      onSave={save}
      onDelete={remove}
      saveState={saveState}
      onRetrySave={retry}
      accountBar={
        <AccountBar
          account={account}
          syncState={syncState}
          signInFailed={signInFailed}
          onSync={sync}
          onSignOut={leaveAccount}
        />
      }
    />
  );
}
