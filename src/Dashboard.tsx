import { ArrowRight, CircleCheck, CircleX, Gift, Heart, MessageSquare, PartyPopper, Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import type { SaveState } from './App';
import { STATUS_LABELS, STATUSES, type Application } from './applications/schema';
import type { Cv } from './cv/schema';
import { paperFor } from './letters/LetterEditor';
import { letterName, type CoverLetter } from './letters/schema';
import { SaveNotice } from './SaveNotice';
import { Preview } from './templates/Preview';

const STATUS_ICONS = {
  favourites: Heart,
  applied: CircleCheck,
  interview: MessageSquare,
  offer: Gift,
  rejected: CircleX,
  hired: PartyPopper,
};

const RECENT = 3;

const recent = <T extends { updatedAt: string }>(items: T[]) =>
  [...items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, RECENT);

const formatDate = (iso: string) => new Date(iso).toLocaleDateString('en', { dateStyle: 'medium' });

interface Props {
  cvs: Cv[];
  letters: CoverLetter[];
  applications: Application[];
  saveState: SaveState;
  onRetrySave: () => void;
}

export function Dashboard({ cvs, letters, applications, saveState, onRetrySave }: Props) {
  const isNew = !cvs.length && !letters.length && !applications.length;

  const card = (href: string, name: string, updatedAt: string, preview: ReactNode) => (
    <li key={href} className="template-option cv-card">
      <div className="thumbnail" aria-hidden inert>
        {preview}
      </div>
      <div>
        <a className="cv-link" href={href}>
          {name}
        </a>
        <span className="template-note">Edited {formatDate(updatedAt)}</span>
      </div>
    </li>
  );

  return (
    <main className="picker">
      {saveState === 'failed' && <SaveNotice onRetry={onRetrySave} />}
      <div className="picker-head">
        <div>
          <h1>Dashboard</h1>
          <p>{isNew ? 'Start with your first CV' : 'Pick up where you left off'}</p>
        </div>
        <div className="actions dashboard-actions">
          <a className="button primary" href="#/cvs/new">
            <Plus aria-hidden /> Create new CV
          </a>
          {!isNew && (
            <>
              <a className="button" href="#/letters/new">
                <Plus aria-hidden /> Create cover letter
              </a>
              <a className="button" href="#/applications/new">
                <Plus aria-hidden /> Add application
              </a>
            </>
          )}
        </div>
      </div>
      {!isNew && (
        <>
          <section className="dashboard-section" aria-labelledby="dashboard-applications">
            <div className="section-head">
              <h2 id="dashboard-applications">Applications</h2>
              <a href="#/applications">
                Open board <ArrowRight aria-hidden />
              </a>
            </div>
            <ul className="counts">
              {STATUSES.map((status) => {
                const Icon = STATUS_ICONS[status];
                return (
                  <li key={status}>
                    {STATUS_LABELS[status]}{' '}
                    <strong>{applications.filter((application) => application.status === status).length}</strong>
                    <Icon aria-hidden />
                  </li>
                );
              })}
            </ul>
          </section>
          <section className="dashboard-section" aria-labelledby="dashboard-cvs">
            <div className="section-head">
              <h2 id="dashboard-cvs">Recent CVs</h2>
              <a href="#/cvs">
                All CVs <ArrowRight aria-hidden />
              </a>
            </div>
            {!cvs.length && <p>You have no CVs yet</p>}
            <ul className="recent">
              {recent(cvs).map((cv) => card(`#/cvs/${cv.id}`, cv.title, cv.updatedAt, <Preview cv={cv} />))}
            </ul>
          </section>
          <section className="dashboard-section" aria-labelledby="dashboard-letters">
            <div className="section-head">
              <h2 id="dashboard-letters">Recent cover letters</h2>
              <a href="#/letters">
                All cover letters <ArrowRight aria-hidden />
              </a>
            </div>
            {!letters.length && <p>You have no cover letters yet</p>}
            <ul className="recent">
              {recent(letters).map((letter) =>
                card(
                  `#/letters/${letter.id}`,
                  letterName(letter),
                  letter.updatedAt,
                  <Preview cv={paperFor(letter, cvs)} letter={letter.body} />,
                ),
              )}
            </ul>
          </section>
        </>
      )}
    </main>
  );
}
