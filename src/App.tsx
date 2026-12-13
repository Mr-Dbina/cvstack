import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AccountBar, type SyncState } from './AccountBar';
import { Board } from './applications/Board';
import type { Application } from './applications/schema';
import { CvList } from './CvList';
import { loadDraft, newDraft, storeDraft, type Draft } from './cv/interview';
import { nextTime, type Cv } from './cv/schema';
import { deleteCv, deleteItem, loadCvs, loadItems, saveCv, saveItem, type Account } from './cv/storage';
import { deleteAccount, signOut, syncItems } from './cv/sync';
import { Dashboard } from './Dashboard';
import { Editor } from './editor/Editor';
import { track } from './events';
import { Interview } from './Interview';
import { LetterEditor } from './letters/LetterEditor';
import { LetterList } from './letters/LetterList';
import { blankLetter, type CoverLetter } from './letters/schema';
import { Settings } from './Settings';
import { SiteHeader } from './SiteHeader';
import { TemplatePicker } from './TemplatePicker';

/** Items that save on every key press. */
type Edit = { kind: 'cv'; data: Cv } | { kind: 'letter'; data: CoverLetter };

const storeEdit = (edit: Edit) => (edit.kind === 'cv' ? saveCv(edit.data) : saveItem(edit.kind, edit.data));

export type SaveState = 'saved' | 'saving' | 'failed';

/** Wait after the last edit before the CV goes to the server. */
const SYNC_DELAY = 2000;

/** The board with an open form for a new card. */
const NEW_APPLICATION = '#/applications/new';

const signInFailed = new URLSearchParams(location.search).get('signin') === 'failed';
if (signInFailed) history.replaceState(null, '', location.pathname + location.hash);

const subscribeToHash = (listener: () => void) => {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
};

export function App() {
  const hash = useSyncExternalStore(subscribeToHash, () => location.hash);
  const [cvs, setCvs] = useState<Cv[] | null>(null);
  const [letters, setLetters] = useState<CoverLetter[]>([]);
  /** Not in the list or on the disk until its first edit. */
  const newLetter = useRef<CoverLetter>(undefined);
  const [applications, setApplications] = useState<Application[]>([]);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  /** The newest version of each CV and cover letter that is not written yet. */
  const unsaved = useRef(new Map<string, Edit>());
  const [draft, setDraft] = useState(loadDraft);
  const [account, setAccount] = useState<Account | null>(null);
  const [syncState, setSyncState] = useState<SyncState>('guest');
  /** Why the last sync failed. */
  const [syncProblem, setSyncProblem] = useState('');
  /** Counts changes to the CVs and cover letters, so a reload can tell that its result is old. */
  const changes = useRef(0);
  const syncing = useRef<Promise<SyncState> | null>(null);
  const syncAgain = useRef(false);
  const syncTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  /** The board shows only what is on the disk, so it has no unsaved changes to keep. */
  const reloadApplications = async () => setApplications(await loadItems('application'));

  const reload = async () => {
    let before: number;
    let result: Awaited<ReturnType<typeof loadCvs>>;
    let storedLetters: CoverLetter[];
    do {
      before = changes.current;
      result = await loadCvs();
      if (!result.available) return;
      storedLetters = await loadItems('letter');
    } while (before !== changes.current);
    const pending = [...unsaved.current.values()];
    const isSaved = ({ id }: { id: string }) => !unsaved.current.has(id);
    setCvs([...pending.flatMap((edit) => (edit.kind === 'cv' ? edit.data : [])), ...result.cvs.filter(isSaved)]);
    setLetters([...pending.flatMap((edit) => (edit.kind === 'letter' ? edit.data : [])), ...storedLetters.filter(isSaved)]);
    setAccount(result.account);
    await reloadApplications();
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
      let problems: string[];
      setSyncState('syncing');
      do {
        syncAgain.current = false;
        problems = [];
        result = await syncItems((reason) => problems.push(reason)).catch(() => 'failed' as const);
      } while (syncAgain.current);
      await reload();
      setSyncProblem(problems.join(' ') || 'The sync stopped before it finished.');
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
    void loadCvs().then(async (result) => {
      // Before the first render, so the board and the letters do not show as empty. The sync below reads them again.
      if (result.available) await reloadApplications().catch(() => {});
      const storedLetters = result.available ? await loadItems('letter').catch(() => []) : [];
      if (stale) return;
      setLetters(storedLetters);
      setCvs(result.cvs);
      setAccount(result.account);
      if (result.available) {
        void sync();
      } else {
        for (const cv of result.cvs) unsaved.current.set(cv.id, { kind: 'cv', data: cv });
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

  const letterRoute = /^#\/letters\/(.+)$/.exec(hash)?.[1];
  if (letterRoute !== 'new') newLetter.current = undefined;
  else if (cvs && !newLetter.current) {
    const [newest] = [...cvs].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    newLetter.current = blankLetter(newest?.id ?? '');
  }
  const openLetter = letterRoute === 'new' ? newLetter.current : letters.find(({ id }) => id === letterRoute);

  // The first edit of a new letter changes the address but not the page, so it must not scroll.
  // Closing the form for a new card does the same.
  const page = openLetter?.id ?? (hash === NEW_APPLICATION ? '#/applications' : hash);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page]);

  const changeDraft = (next: Draft | null) => {
    setDraft(next);
    storeDraft(next);
  };

  /** Resolves to false when the browser could not save the item. */
  const write = async (edit: Edit) => {
    const { id } = edit.data;
    unsaved.current.set(id, edit);
    try {
      await storeEdit(edit);
      changes.current++;
      if (unsaved.current.get(id) === edit) unsaved.current.delete(id);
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
    return write({ kind: 'cv', data: cv });
  };

  const saveLetter = (letter: CoverLetter) => {
    changes.current++;
    setLetters((all) => [letter, ...all.filter(({ id }) => id !== letter.id)]);
    setSaveState((state) => (state === 'failed' ? state : 'saving'));
    void write({ kind: 'letter', data: letter });
    if (letterRoute === 'new') location.replace(`#/letters/${letter.id}`); // Back goes to the list.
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

  const removeLetter = async ({ id }: CoverLetter) => {
    try {
      await deleteItem('letter', id);
    } catch {
      window.alert('The cover letter could not be deleted. Try again.');
      return;
    }
    changes.current++;
    unsaved.current.delete(id);
    syncSoon();
    setLetters((all) => all.filter((letter) => letter.id !== id));
  };

  const saveApplication = async (application: Application) => {
    try {
      await saveItem('application', application);
      await reloadApplications();
    } catch {
      window.alert('The application could not be saved. Try again.');
      return false;
    }
    syncSoon();
    return true;
  };

  const removeApplication = async ({ id }: Application) => {
    try {
      await deleteItem('application', id);
      await reloadApplications();
    } catch {
      window.alert('The application could not be deleted. Try again.');
      return;
    }
    syncSoon();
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

  /** Resolves to what went wrong, null when the account is gone. */
  const removeAccount = async () => {
    clearTimeout(syncTimer.current);
    await syncing.current?.catch(() => {});
    const deleting = deleteAccount(account!);
    // Holds back other syncs, because one that has just started could put the account back on this device.
    syncing.current = deleting.then(() => 'guest' as const).finally(() => (syncing.current = null));
    const problem = await deleting;
    if (problem) return problem;
    unsaved.current.clear();
    changes.current++;
    changeDraft(null);
    await reload();
    setSyncState('guest');
    return null;
  };

  if (!cvs) return null;

  const renderPage = () => {
    const route = hash.replace(/^#\/cvs\/?/, '');
    const open = cvs.find(({ id }) => id === route);

    if (open) return <Editor key={open.id} cv={open} onChange={save} saveState={saveState} onRetrySave={retry} />;
    if (route === 'new') {
      // A CV that is already in the list can have newer edits, so its old draft must not replace it.
      if (!draft || cvs.some(({ id }) => id === draft.cv.id)) {
        return (
          <TemplatePicker
            onPick={(templateId) => {
              changeDraft(newDraft(templateId));
              track({ name: 'cv_started' });
            }}
          />
        );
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
    if (openLetter) {
      return (
        <LetterEditor
          key={openLetter.id}
          letter={openLetter}
          cvs={cvs}
          onChange={saveLetter}
          saveState={saveState}
          onRetrySave={retry}
        />
      );
    }
    if (hash.startsWith('#/letters')) {
      return (
        <LetterList
          letters={letters}
          cvs={cvs}
          onDelete={removeLetter}
          saveState={saveState}
          onRetrySave={retry}
        />
      );
    }
    if (hash.startsWith('#/applications')) {
      return (
        <Board
          applications={applications}
          cvs={cvs}
          onSave={saveApplication}
          onDelete={removeApplication}
          adding={hash === NEW_APPLICATION}
        />
      );
    }
    if (hash.startsWith('#/cvs')) {
      return (
        <CvList
          cvs={cvs}
          onSave={save}
          onDelete={remove}
          saveState={saveState}
          onRetrySave={retry}
        />
      );
    }
    if (hash === '#/settings') {
      return <Settings account={account} syncState={syncState} syncProblem={syncProblem} onDelete={removeAccount} />;
    }
    return (
      <Dashboard
        cvs={cvs}
        letters={letters}
        applications={applications}
        saveState={saveState}
        onRetrySave={retry}
      />
    );
  };

  return (
    <div className="shell">
      <SiteHeader
        hash={hash}
        accountBar={
          <AccountBar
            account={account}
            syncState={syncState}
            syncProblem={syncProblem}
            signInFailed={signInFailed}
            onSync={sync}
            onSignOut={leaveAccount}
          />
        }
      />
      {renderPage()}
    </div>
  );
}
