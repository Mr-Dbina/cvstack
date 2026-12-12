import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { CvList } from './CvList';
import { emptyCv, type Cv } from './cv/schema';
import { deleteCv, loadCvs, saveCv } from './cv/storage';
import { Editor } from './editor/Editor';
import { TemplatePicker } from './TemplatePicker';

export type SaveState = 'saved' | 'saving' | 'failed';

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

  useEffect(() => {
    let stale = false;
    void loadCvs().then((result) => {
      if (stale) return;
      setCvs(result.cvs);
      if (!result.available) {
        for (const cv of result.cvs) unsaved.current.set(cv.id, cv);
        setSaveState('failed');
      }
    });
    return () => {
      stale = true;
    };
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [hash]);

  const write = async (cv: Cv) => {
    unsaved.current.set(cv.id, cv);
    try {
      await saveCv(cv);
      if (unsaved.current.get(cv.id) === cv) unsaved.current.delete(cv.id);
      if (unsaved.current.size === 0) setSaveState('saved');
    } catch {
      setSaveState('failed');
    }
  };

  const save = (cv: Cv) => {
    setCvs((all) => [cv, ...(all ?? []).filter(({ id }) => id !== cv.id)]);
    setSaveState((state) => (state === 'failed' ? state : 'saving'));
    void write(cv);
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
    unsaved.current.delete(cv.id);
    setCvs((all) => all!.filter(({ id }) => id !== cv.id));
  };

  if (!cvs) return null;

  const route = hash.replace(/^#\/cvs\/?/, '');
  const open = cvs.find(({ id }) => id === route);

  if (open) return <Editor key={open.id} cv={open} onChange={save} saveState={saveState} onRetrySave={retry} />;
  if (route === 'new') {
    return (
      <TemplatePicker
        onPick={(templateId) => {
          const cv = emptyCv(templateId);
          save(cv);
          location.replace(`#/cvs/${cv.id}`); // Back goes to the list, not to the picker.
        }}
      />
    );
  }
  return <CvList cvs={cvs} onSave={save} onDelete={remove} saveState={saveState} onRetrySave={retry} />;
}
