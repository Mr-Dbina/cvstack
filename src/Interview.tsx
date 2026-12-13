import { ArrowLeft } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  answerDirectly,
  applyReply,
  extract,
  isTopic,
  keepInput,
  MAX_ANSWER,
  skip,
  STEP_NAMES,
  STEPS,
  type Draft,
  type Extraction,
} from './cv/interview';
import type { Cv } from './cv/schema';
import { track } from './events';
import { Preview } from './templates/Preview';

/** Seconds. A longer wait gets no "Try again", only the form. */
const MAX_WAIT = 60;

type Failure = Exclude<Extraction, { kind: 'reply' }>;

interface Props {
  draft: Draft;
  onChange: (draft: Draft) => void;
  /** Saves the CV and opens it in the editor. */
  onFinish: (cv: Cv) => void;
  onDiscard: () => void;
}

export function Interview({ draft, onChange, onFinish, onDiscard }: Props) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [waiting, setWaiting] = useState(false);
  const call = useRef<AbortController>(undefined);
  const threadEnd = useRef<HTMLDivElement>(null);
  const { cv, step, consented, messages, input } = draft;
  const answer = input.trim();
  const tooLong = isTopic(step) && answer.length > MAX_ANSWER;
  const toForm = () => onFinish(keepInput(draft));

  // An answer that arrives after the user left must not bring the draft back.
  useEffect(() => () => call.current?.abort(), []);

  useEffect(() => {
    threadEnd.current?.scrollIntoView({ block: 'nearest' });
  }, [messages.length, busy, failure]);

  useEffect(() => {
    const seconds = failure?.kind === 'unavailable' ? failure.retryAfter : 0;
    if (!seconds || seconds > MAX_WAIT) return;
    setWaiting(true);
    const timer = setTimeout(() => setWaiting(false), seconds * 1000);
    return () => {
      clearTimeout(timer);
      setWaiting(false);
    };
  }, [failure]);

  const send = async () => {
    if (busy || waiting || !answer || tooLong) return;
    if (!isTopic(step)) {
      onChange(answerDirectly(draft));
      return;
    }
    const controller = new AbortController();
    call.current = controller;
    setFailure(null);
    setBusy(true);
    const result = await extract(step, answer, controller.signal);
    if (controller.signal.aborted) return;
    setBusy(false);
    if (result.kind === 'reply') onChange(applyReply(draft, result.reply));
    else setFailure(result);
  };

  const startOver = () => {
    const answered = messages.length > 1 || answer;
    if (!answered || window.confirm('Start over? Your answers will be deleted.')) onDiscard();
  };

  const header = (
    <header className="topbar">
      <a className="icon-button" href="#/cvs" aria-label="All CVs">
        <ArrowLeft aria-hidden />
      </a>
      <h1 className="cv-title">Build your CV</h1>
      <button type="button" className="button" onClick={startOver}>
        Start over
      </button>
      {consented && step !== 'review' && (
        <button type="button" className="button" onClick={toForm}>
          Switch to form
        </button>
      )}
    </header>
  );

  if (!consented) {
    return (
      <main className="interview">
        {header}
        <section className="consent">
          <h2>Before you start</h2>
          <p>This interview uses Groq, an outside AI service, to sort some of your answers into a CV.</p>
          <ul>
            <li>
              <strong>Sent to Groq:</strong> your answers about experience, education, projects, certifications and your
              profile.
            </li>
            <li>
              <strong>Not sent to Groq:</strong> your name, job title, email, phone, city, links and skills.
            </li>
            <li>Leave contact details and ID numbers out of the answers that are sent.</li>
          </ul>
          <p>
            <a href="https://groq.com/privacy-policy" target="_blank" rel="noreferrer">
              Read the Groq privacy policy
            </a>
          </p>
          <div className="actions">
            <button
              type="button"
              className="button primary"
              onClick={() => {
                onChange({ ...draft, consented: true });
                track({ name: 'interview_started' });
              }}
            >
              I agree, start
            </button>
            <button type="button" className="button" onClick={toForm}>
              Use the form instead
            </button>
          </div>
        </section>
      </main>
    );
  }

  if (step === 'review') {
    const missing = STEPS.filter((key) => !cv.data[key].length);
    return (
      <main className="interview">
        {header}
        <section className="review">
          <h2>Check your CV</h2>
          <p>AI sorted some of your answers, so check that every fact is right. You can change anything in the editor.</p>
          {missing.length > 0 && <p className="hint">Still empty: {missing.map((key) => STEP_NAMES[key]).join(', ')}</p>}
          <button
            type="button"
            className="button primary"
            autoFocus
            onClick={() => {
              onFinish(cv);
              track({ name: 'interview_completed' });
            }}
          >
            Confirm & Open in Editor
          </button>
          <Preview cv={cv} />
        </section>
      </main>
    );
  }

  const number = STEPS.indexOf(step) + 1;
  const field = {
    id: 'answer',
    value: input,
    autoFocus: true,
    readOnly: busy,
    'aria-invalid': tooLong,
    'aria-describedby': tooLong ? 'answer-error' : undefined,
    onChange: (event: { target: { value: string } }) => onChange({ ...draft, input: event.target.value }),
  };

  return (
    <main className="interview">
      {header}
      <div className="interview-progress">
        <label htmlFor="progress">
          Question {number} of {STEPS.length}
        </label>
        <progress id="progress" max={STEPS.length} value={number - 1} />
      </div>
      <div className="thread" role="log">
        {messages.map(({ from, text }, index) => (
          <p key={index} className={`message ${from}`}>
            <span className="sr-only">{from === 'app' ? 'CV Stack:' : 'You:'} </span>
            {text}
          </p>
        ))}
        {busy && <p className="message app">Reading your answer…</p>}
      </div>
      {failure && (
        <div className="notice" role="alert">
          <p>
            {failure.kind === 'quota'
              ? "You've reached today's AI limit. You can keep going with the form."
              : 'The assistant is not available right now. Your answers are safe.'}
            {waiting && failure.kind === 'unavailable' && ` You can try again in ${Math.ceil(failure.retryAfter)} seconds.`}
          </p>
          <div className="actions">
            <button type="button" className="button primary" onClick={toForm}>
              Continue in the form
            </button>
            {failure.kind === 'unavailable' && failure.retryAfter <= MAX_WAIT && (
              <button type="button" className="button" disabled={waiting} onClick={send}>
                Try again
              </button>
            )}
          </div>
        </div>
      )}
      <form
        className="answer"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <div className="field">
          <label htmlFor="answer">{STEP_NAMES[step]}</label>
          {isTopic(step) || step === 'links' || step === 'skills' ? (
            <textarea key={step} rows={4} {...field} />
          ) : (
            <input key={step} type={step === 'email' ? 'email' : step === 'phone' ? 'tel' : 'text'} {...field} />
          )}
          {tooLong && (
            <p id="answer-error" className="hint error" role="alert">
              Shorten your answer to {MAX_ANSWER} characters. It has {answer.length}.
            </p>
          )}
        </div>
        <div className="actions">
          <button
            type="button"
            className="button"
            disabled={busy}
            onClick={() => {
              setFailure(null);
              onChange(skip(draft, failure !== null));
            }}
          >
            {failure ? 'Keep my text and go on' : 'Skip'}
          </button>
          {!failure && (
            <button type="submit" className="button primary" disabled={busy || !answer || tooLong}>
              Send
            </button>
          )}
        </div>
      </form>
      <div ref={threadEnd} />
    </main>
  );
}
