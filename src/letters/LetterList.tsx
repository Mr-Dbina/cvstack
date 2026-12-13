import { Plus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import type { SaveState } from '../App';
import { ConfirmDelete } from '../ConfirmDelete';
import type { Cv } from '../cv/schema';
import { SaveNotice } from '../SaveNotice';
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
}

export function LetterList({ letters, cvs, onDelete, saveState, onRetrySave }: Props) {
  const newLink = useRef<HTMLAnchorElement>(null);
  const [deleting, setDeleting] = useState<CoverLetter | null>(null);
  const sorted = [...letters].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const remove = async (letter: CoverLetter) => {
    await onDelete(letter);
    newLink.current?.focus();
  };

  return (
    <main className="picker">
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
                onClick={() => setDeleting(letter)}
              >
                <Trash2 aria-hidden />
              </button>
            </div>
          </li>
        ))}
      </ul>
      {deleting && (
        <ConfirmDelete
          title="Delete cover letter"
          name={letterName(deleting)}
          onConfirm={() => remove(deleting)}
          onClose={() => setDeleting(null)}
        />
      )}
    </main>
  );
}
