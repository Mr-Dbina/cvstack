import { ArrowLeft, Download } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SaveState } from '../App';
import { CvOptions } from '../CvOptions';
import { emptyCv, nextTime, type Cv } from '../cv/schema';
import { SAVE_LABELS } from '../editor/Editor';
import { PageCount, PdfNotices, usePdf } from '../editor/usePdf';
import { SaveNotice } from '../SaveNotice';
import { Preview } from '../templates/Preview';
import { generate, MAX_JOB_DESCRIPTION, MAX_TARGET, outline, type Generated } from './generate';
import { letterName, type CoverLetter } from './schema';

const classic = emptyCv('classic');
/** Without a CV the header is empty, so its line is hidden. */
const NO_CV: Cv = { ...classic, theme: { ...classic.theme, borderWidth: 0 } };

/** A letter takes its header, colors, font and paper size from its CV. */
export const paperFor = (letter: CoverLetter, cvs: Cv[]) => cvs.find(({ id }) => id === letter.cvId) ?? NO_CV;

const TABS = [
  ['edit', 'Edit'],
  ['preview', 'Preview'],
] as const;

const FAILURES: Record<Exclude<Generated['kind'], 'letter'>, string> = {
  quota: "You've reached today's AI limit.",
  unavailable: 'The assistant is not available right now.',
  'empty-cv': 'This CV has no experience, education, projects or skills yet, so there is nothing to write from.',
};

interface Props {
  letter: CoverLetter;
  cvs: Cv[];
  onChange: (letter: CoverLetter) => void;
  saveState: SaveState;
  onRetrySave: () => void;
}

export function LetterEditor({ letter, cvs, onChange, saveState, onRetrySave }: Props) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('edit');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const call = useRef<AbortController>(undefined);
  /** The user can edit the fields while the AI writes, so its letter goes into the newest version. */
  const latest = useRef(letter);
  latest.current = letter;

  const cv = cvs.find(({ id }) => id === letter.cvId);
  const paper = cv ?? NO_CV;
  const fullName = cv?.data.fullName.trim() ?? '';
  const pdf = usePdf(paper, `${fullName} Cover Letter ${letter.company}`, letter.body);
  const { fit, exporting, exportPdf } = pdf;
  const fitted = useMemo(
    () => ({ ...paper, theme: { ...paper.theme, scale: paper.theme.scale * fit } }),
    [paper, fit],
  );
  const tooLong = letter.jobDescription.trim().length > MAX_JOB_DESCRIPTION;

  useEffect(() => () => call.current?.abort(), []);

  const update = (change: Partial<CoverLetter>) => {
    const old = latest.current;
    latest.current = { ...old, ...change, updatedAt: nextTime(old.updatedAt) };
    onChange(latest.current);
  };

  const write = async () => {
    if (busy || tooLong || !cv) return;
    if (letter.body.trim() && !window.confirm('Replace your letter with a new one? Your text will be deleted.')) return;
    const controller = new AbortController();
    call.current = controller;
    setBusy(true);
    setMessage('');
    const result = await generate(letter, cv.data, controller.signal);
    if (controller.signal.aborted) return;
    setBusy(false);
    if (result.kind === 'letter') {
      update({ body: result.body });
      setMessage('Your letter is ready. AI wrote it, so check that every fact is right.');
    } else if (latest.current.body.trim()) {
      setMessage(`${FAILURES[result.kind]} Your letter did not change.`);
    } else {
      update({ body: outline(latest.current, fullName) });
      setMessage(`${FAILURES[result.kind]} Here is an outline, so you can write the letter yourself.`);
    }
  };

  const target = (name: 'role' | 'company', label: string) => (
    <div className="field">
      <label htmlFor={`letter-${name}`}>{label}</label>
      <input
        id={`letter-${name}`}
        value={letter[name]}
        onChange={(event) => update({ [name]: event.target.value })}
        autoComplete="off"
        maxLength={MAX_TARGET}
        required
        pattern=".*\S.*"
        title="Enter some text"
      />
    </div>
  );

  return (
    <div className="editor letter-editor" data-tab={tab}>
      <header className="topbar">
        <a className="icon-button" href="#/letters" aria-label="All cover letters">
          <ArrowLeft aria-hidden />
        </a>
        <h1 className="cv-title">{letterName(letter)}</h1>
        <p className="status">{SAVE_LABELS[saveState]}</p>
        <button
          type="button"
          className="button primary"
          disabled={exporting === 'busy' || !letter.body.trim()}
          onClick={exportPdf}
        >
          <Download aria-hidden /> {exporting === 'busy' ? 'Exporting' : 'Export PDF'}
        </button>
      </header>

      {saveState === 'failed' && <SaveNotice onRetry={onRetrySave} />}
      <PdfNotices pdf={pdf} content={[paper.data.fullName, paper.data.headline, letter.body]} />

      <nav className="tabs" aria-label="Editor views">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" data-key={key} aria-pressed={tab === key} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </nav>

      <main className="workspace">
        <div className="controls">
          <form
            className="form-section"
            onSubmit={(event) => {
              event.preventDefault();
              void write();
            }}
          >
            <h2>The job</h2>
            <div className="fields">
              <div className="field wide">
                <label htmlFor="letter-cv">CV</label>
                <select
                  id="letter-cv"
                  value={letter.cvId}
                  aria-describedby={cv ? undefined : 'letter-cv-hint'}
                  onChange={(event) => update({ cvId: event.target.value })}
                >
                  <CvOptions cvs={cvs} value={letter.cvId} none="Choose a CV" />
                </select>
                {!cv && (
                  <p id="letter-cv-hint" className="hint">
                    {cvs.length ? (
                      'Choose a CV. The letter takes its facts, your name and your contact details from it.'
                    ) : (
                      <>
                        The letter takes its facts from a CV. <a href="#/cvs/new">Create a CV first</a>, or start from
                        an outline.
                      </>
                    )}
                  </p>
                )}
              </div>
              {target('role', 'Job title')}
              {target('company', 'Company')}
              <div className="field wide">
                <label htmlFor="letter-job">Job description (optional)</label>
                <textarea
                  id="letter-job"
                  rows={5}
                  value={letter.jobDescription}
                  aria-invalid={tooLong}
                  aria-describedby={tooLong ? 'letter-job-error' : undefined}
                  onChange={(event) => update({ jobDescription: event.target.value })}
                />
                {tooLong && (
                  <p id="letter-job-error" className="hint error" role="alert">
                    Shorten the job description to {MAX_JOB_DESCRIPTION} characters. It has{' '}
                    {letter.jobDescription.trim().length}.
                  </p>
                )}
              </div>
            </div>
            <p className="hint">
              Generating sends the job and the profile, experience, education, projects, skills and certifications of this
              CV to Groq, an outside AI service. Your name, email, phone, address and links fields are not sent.{' '}
              <a href="https://groq.com/privacy-policy" target="_blank" rel="noreferrer">
                Read the Groq privacy policy
              </a>
            </p>
            <div className="actions">
              <button type="submit" className="button primary" disabled={!cv || tooLong} aria-disabled={busy}>
                {busy ? 'Writing your letter…' : 'Generate with AI'}
              </button>
              {!letter.body.trim() && !busy && (
                <button type="button" className="button" onClick={() => update({ body: outline(letter, fullName) })}>
                  Start from an outline
                </button>
              )}
            </div>
            <p className="letter-message" role="status">
              {message}
            </p>
          </form>
          <section className="form-section">
            <h2 id="letter-body-title">Your letter</h2>
            <textarea
              rows={18}
              aria-labelledby="letter-body-title"
              aria-describedby="letter-body-hint"
              readOnly={busy}
              value={letter.body}
              onChange={(event) => update({ body: event.target.value })}
            />
            <p id="letter-body-hint" className="hint">
              {/\[[^\]]+\]/.test(letter.body)
                ? 'Replace the text in [brackets] before you export.'
                : 'Leave an empty line between paragraphs.'}
            </p>
          </section>
        </div>
        <div className="preview">
          <Preview cv={fitted} letter={letter.body} />
          <PageCount pdf={pdf} advice="Shorten the letter." />
        </div>
      </main>
    </div>
  );
}
