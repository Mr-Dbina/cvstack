import { Plus, Trash2 } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import type { SaveState } from '../App';
import type { Cv } from '../cv/schema';
import { SaveNotice } from '../SaveNotice';
import { SiteHeader } from '../SiteHeader';
import { Preview } from '../templates/Preview';
import { paperFor } from './LetterEditor';
import { letterName, type CoverLetter } from './schema';

const formatDate = (iso: string) => new Date(iso).toLocaleDateString('en', { dateStyle: 'medium' });

interface Props {
  letters: CoverLetter[];
  cvs: Cv[];
  onDelete: (letter: CoverLetter) => Promise<void>;
  saveState: SaveState;
  onRetrySave: () => void;
  accountBar: ReactNode;
}

export function LetterList({ letters, cvs, onDelete, saveState, onRetrySave, accountBar }: Props) {
  const newLink = useRef<HTMLAnchorElement>(null);
  const sorted = [...letters].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const remove = async (letter: CoverLetter) => {
    if (!window.confirm(`Delete "${letterName(letter)}"? This can't be undone.`)) return;
    await onDelete(letter);
    newLink.current?.focus();
  };

  return (
    <main className="picker">
      <SiteHeader current="Cover letters" accountBar={accountBar} />
      {saveState === 'failed' && <SaveNotice onRetry={onRetrySave} />}
      <div className="picker-head">
        <div>
          <h1>Your cover letters</h1>
          <p>{letters.length ? 'Write one for each job you apply to' : 'You have no cover letters yet'}</p>
        </div>
        <a ref={newLink} className="button primary" href="#/letters/new">
          <Plus aria-hidden /> Create new cover letter
        </a>
      </div>
      <ul className="template-options">
        {sorted.map((letter) => (
          <li key={letter.id} className="template-option cv-card">
            <a className="cv-link" href={`#/letters/${letter.id}`}>
              {letterName(letter)}
            </a>
            <span className="template-note">Edited {formatDate(letter.updatedAt)}</span>
            <div className="thumbnail" aria-hidden inert>
              <Preview cv={paperFor(letter, cvs)} letter={letter.body} />
            </div>
            <div className="item-actions">
              <button
                type="button"
                className="icon-button"
                aria-label={`Delete ${letterName(letter)}`}
                onClick={() => remove(letter)}
              >
                <Trash2 aria-hidden />
              </button>
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
