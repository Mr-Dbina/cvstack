import { Copy, Pencil, Plus, Trash2 } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import type { SaveState } from './App';
import logo from './assets/cvstack-logo.png';
import { duplicateCv, nextTime, type Cv } from './cv/schema';
import { SaveNotice } from './SaveNotice';
import { Preview } from './templates/Preview';

const formatDate = (iso: string) => new Date(iso).toLocaleDateString('en', { dateStyle: 'medium' });

interface Props {
  cvs: Cv[];
  onSave: (cv: Cv) => void;
  onDelete: (cv: Cv) => Promise<void>;
  saveState: SaveState;
  onRetrySave: () => void;
  accountBar: ReactNode;
}

export function CvList({ cvs, onSave, onDelete, saveState, onRetrySave, accountBar }: Props) {
  const newLink = useRef<HTMLAnchorElement>(null);
  const sorted = [...cvs].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const rename = (cv: Cv) => {
    const title = window.prompt('CV name', cv.title)?.trim();
    if (title && title !== cv.title) onSave({ ...cv, title, updatedAt: nextTime(cv.updatedAt) });
  };

  const remove = async (cv: Cv) => {
    if (!window.confirm(`Delete "${cv.title}"? This can't be undone.`)) return;
    await onDelete(cv);
    newLink.current?.focus();
  };

  return (
    <main className="picker">
      <header className="list-header">
        <p className="brand">
          <img src={logo} alt="" width={64} height={64} />
          CV Stack
        </p>
        {accountBar}
      </header>
      {saveState === 'failed' && <SaveNotice onRetry={onRetrySave} />}
      <div className="picker-head">
        <div>
          <h1>Your CVs</h1>
          <p>{cvs.length ? 'Keep one version for each job you apply to' : 'You have no CVs yet'}</p>
        </div>
        <a ref={newLink} className="button primary" href="#/cvs/new">
          <Plus aria-hidden /> Create new CV
        </a>
      </div>
      <ul className="template-options">
        {sorted.map((cv) => (
          <li key={cv.id} className="template-option cv-card">
            <a className="cv-link" href={`#/cvs/${cv.id}`}>
              {cv.title}
            </a>
            <span className="template-note">Edited {formatDate(cv.updatedAt)}</span>
            <div className="thumbnail" aria-hidden inert>
              <Preview cv={cv} />
            </div>
            <div className="item-actions">
              <button type="button" className="icon-button" aria-label={`Rename ${cv.title}`} onClick={() => rename(cv)}>
                <Pencil aria-hidden />
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label={`Duplicate ${cv.title}`}
                onClick={() => onSave(duplicateCv(cv))}
              >
                <Copy aria-hidden />
              </button>
              <button type="button" className="icon-button" aria-label={`Delete ${cv.title}`} onClick={() => remove(cv)}>
                <Trash2 aria-hidden />
              </button>
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
