import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { nextTime, type Cv } from '../cv/schema';
import { safeHref } from '../cv/sections';
import { ApplicationDialog, type ApplicationFields } from './ApplicationDialog';
import { STATUS_LABELS, STATUSES, type Application } from './schema';

type Status = Application['status'];

/** Own type, so a dropped link or file is not taken for a card. */
const DRAG_TYPE = 'application/x-cvstack-application';

// The date has no time, so a local time zone could show the day before.
const formatDate = (date: string) => new Date(date).toLocaleDateString('en', { dateStyle: 'medium', timeZone: 'UTC' });

const menuId = (id: string) => `move-${id}`;

const blankApplication = (): Application => ({
  id: crypto.randomUUID(),
  company: '',
  role: '',
  url: '',
  status: 'favourites',
  notes: '',
  cvId: '',
  appliedOn: '',
  position: 0,
  updatedAt: new Date().toISOString(),
});

interface Props {
  applications: Application[];
  cvs: Cv[];
  /** Resolves to false when the browser could not save. */
  onSave: (application: Application) => Promise<boolean>;
  onDelete: (application: Application) => Promise<void>;
  /** True on the address that opens the form for a new card. */
  adding: boolean;
}

export function Board({ applications, cvs, onSave, onDelete, adding }: Props) {
  const [editing, setEditing] = useState<Application | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const moved = useRef<{ id: string; status: Status } | null>(null);

  useEffect(() => {
    if (adding) setEditing(blankApplication());
  }, [adding]);

  const inColumn = (status: Status) =>
    applications
      .filter((application) => application.status === status)
      .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));

  // A moved card is a new element in its new column, so its menu loses focus.
  // A sync can change the list before the move is saved, so this waits for the new status.
  useEffect(() => {
    const target = moved.current;
    if (!target || applications.find(({ id }) => id === target.id)?.status !== target.status) return;
    document.getElementById(menuId(target.id))?.focus();
    moved.current = null;
  }, [applications]);

  const save = (opened: Application, change: Partial<ApplicationFields>) => {
    // A sync can bring a newer version while the form is open.
    const stored = applications.find(({ id }) => id === opened.id);
    const old = stored ?? opened;
    const next = { ...old, ...change, updatedAt: nextTime(old.updatedAt) };
    if (!stored || next.status !== old.status) next.position = (inColumn(next.status).at(-1)?.position ?? 0) + 1;
    return onSave(next);
  };

  const move = (application: Application, status: Status) => {
    if (status !== application.status) void save(application, { status });
  };

  const remove = async (application: Application) => {
    if (!window.confirm(`Delete "${application.role} at ${application.company}"? This can't be undone.`)) return;
    await onDelete(application);
    addButton.current?.focus();
  };

  const card = (application: Application) => {
    const { id, role, company, url, notes, appliedOn, status, cvId } = application;
    const name = `${role} at ${company}`;
    const href = safeHref(url);
    const cv = cvs.find((item) => item.id === cvId);
    return (
      <li
        key={id}
        className="application-card"
        aria-label={name}
        draggable
        onDragStart={(event) => event.dataTransfer.setData(DRAG_TYPE, id)}
      >
        <h3>{role}</h3>
        <p>{company}</p>
        {appliedOn && (
          <p className="application-detail">
            Applied <time dateTime={appliedOn}>{formatDate(appliedOn)}</time>
          </p>
        )}
        {href ? (
          <a className="application-detail" href={href} target="_blank" rel="noopener noreferrer">
            {url}
          </a>
        ) : (
          url && <p className="application-detail">{url}</p>
        )}
        {cv && (
          <a className="application-detail" href={`#/cvs/${cv.id}`}>
            CV: {cv.title}
          </a>
        )}
        {cvId && !cv && <p className="application-detail">The linked CV is no longer available</p>}
        {notes && <p className="application-detail application-notes">{notes}</p>}
        <div className="application-actions">
          <div className="field">
            <label htmlFor={menuId(id)}>
              Move to…
              <span className="sr-only">{` ${name}`}</span>
            </label>
            <select
              id={menuId(id)}
              value={status}
              onChange={(event) => {
                const target = event.target.value as Status;
                moved.current = { id, status: target };
                move(application, target);
              }}
            >
              {STATUSES.map((option) => (
                <option key={option} value={option}>
                  {STATUS_LABELS[option]}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label={`Edit ${name}`}
            onClick={() => setEditing(application)}
          >
            <Pencil aria-hidden />
          </button>
          <button type="button" className="icon-button" aria-label={`Delete ${name}`} onClick={() => remove(application)}>
            <Trash2 aria-hidden />
          </button>
        </div>
      </li>
    );
  };

  return (
    <main className="picker board-page">
      <div className="picker-head">
        <div>
          <h1>Your applications</h1>
          <p>{applications.length ? 'Move a card when something changes' : 'You have no applications yet'}</p>
        </div>
        <button ref={addButton} type="button" className="button primary" onClick={() => setEditing(blankApplication())}>
          <Plus aria-hidden /> Add application
        </button>
      </div>
      {/* Focusable, so the keyboard can scroll it. */}
      <div className="board" role="group" aria-label="Applications board" tabIndex={0}>
        {STATUSES.map((status) => {
          const cards = inColumn(status);
          return (
            <section
              key={status}
              className="board-column"
              aria-labelledby={`column-${status}`}
              onDragOver={(event) => {
                if (event.dataTransfer.types.includes(DRAG_TYPE)) event.preventDefault();
              }}
              onDrop={(event) => {
                const dropped = applications.find(({ id }) => id === event.dataTransfer.getData(DRAG_TYPE));
                if (!dropped) return;
                event.preventDefault();
                move(dropped, status);
              }}
            >
              <div className="board-column-head">
                <h2 id={`column-${status}`}>{STATUS_LABELS[status]}</h2>
                <span>{cards.length}</span>
              </div>
              <ul>{cards.map(card)}</ul>
            </section>
          );
        })}
      </div>
      {editing && (
        <ApplicationDialog
          title={applications.some(({ id }) => id === editing.id) ? 'Edit application' : 'Add application'}
          application={editing}
          cvs={cvs}
          onSave={(fields) => save(editing, fields)}
          onClose={() => {
            setEditing(null);
            // A new status moves the card, so the button that opened the form is gone.
            // A form that opened from the dashboard has no such button on this page.
            if (document.activeElement === document.body) {
              (document.getElementById(menuId(editing.id)) ?? addButton.current)?.focus();
            }
            if (adding) location.replace('#/applications'); // Back goes to the page before the form.
          }}
        />
      )}
    </main>
  );
}
