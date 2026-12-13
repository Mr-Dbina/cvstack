import { z } from 'zod';
import { cvDataSchema, cvSchema, emptyCv, type Cv, type CvData, type TemplateId } from './schema';
import { safeHref, setLinkUrl } from './sections';

export const MAX_ANSWER = 2000;

const { experience, education, projects, certifications, summary } = cvDataSchema.shape;

/** What the AI returns for each topic. The browser adds the IDs. */
const topicSchemas = {
  experience: z.object({ experience: z.array(experience.element.omit({ id: true })) }),
  education: z.object({ education: z.array(education.element.omit({ id: true })) }),
  projects: z.object({ projects: z.array(projects.element.omit({ id: true })) }),
  certifications: z.object({ certifications: z.array(certifications.element.omit({ id: true })) }),
  summary: z.object({ summary }),
};

export type Topic = keyof typeof topicSchemas;

export const isTopic = (step: string): step is Topic => Object.hasOwn(topicSchemas, step);

export const extractRequestSchema = z.object({
  topic: z.enum(Object.keys(topicSchemas) as Topic[]),
  answer: z.string().trim().min(1).max(MAX_ANSWER),
});

export const replySchema = (topic: Topic) =>
  z.object({ status: z.enum(['answered', 'none', 'unclear']), data: topicSchemas[topic] });

export type Reply = z.infer<ReturnType<typeof replySchema>>;

/** The questions in order. Only the topics above go to the AI. */
export const QUESTIONS = {
  fullName: 'What is your full name?',
  headline: 'What job title are you applying for?',
  email: 'What is your email address?',
  phone: 'What is your phone number?',
  address: 'Which city do you live in?',
  links: 'Do you have links to show, such as LinkedIn, GitHub or a portfolio? Paste them here.',
  experience:
    'Tell me about your work experience, including internships. For each job, give the title, company, place, dates and what you did. If you have none, say so.',
  education: 'Tell me about your education. Give the course, school, place, dates and any honors.',
  projects: 'Which projects have you worked on? Say what each one does and what your part was.',
  skills: 'What are your skills? Separate them with commas.',
  certifications: 'Do you have certifications? Give the name, who issued it and the date.',
  summary: 'Last one. In a few sentences, what do you do well and what work do you want next?',
} as const;

type Question = keyof typeof QUESTIONS;
export const STEPS = Object.keys(QUESTIONS) as Question[];

export const STEP_NAMES: Record<Question, string> = {
  fullName: 'Name',
  headline: 'Job title',
  email: 'Email',
  phone: 'Phone',
  address: 'City',
  links: 'Links',
  experience: 'Experience',
  education: 'Education',
  projects: 'Projects',
  skills: 'Skills',
  certifications: 'Certifications',
  summary: 'Profile',
};

const draftSchema = z.object({
  cv: cvSchema,
  step: z.enum([...STEPS, 'review']),
  consented: z.boolean(),
  messages: z.array(z.object({ from: z.enum(['app', 'user']), text: z.string() })),
  /** The answer being typed. A failed answer stays here, so it is never lost. */
  input: z.string(),
});

export type Draft = z.infer<typeof draftSchema>;

const ASK_AGAIN = 'I could not use that answer. Could you add a few details?';
const OFFER_SKIP = 'That is still not clear to me. Try once more, or skip this question and fill it in later.';
const REVIEW = 'That is everything. Check your CV, then open it in the editor.';

export const newDraft = (templateId: TemplateId): Draft => ({
  cv: emptyCv(templateId),
  step: 'fullName',
  consented: false,
  messages: [{ from: 'app', text: QUESTIONS.fullName }],
  input: '',
});

const withData = (cv: Cv, data: Partial<CvData>): Cv => ({ ...cv, data: { ...cv.data, ...data } });

function advance(draft: Draft, cv: Cv, said: string): Draft {
  const step = draft.step === 'review' ? 'review' : (STEPS[STEPS.indexOf(draft.step) + 1] ?? 'review');
  return {
    ...draft,
    cv,
    step,
    messages: [
      ...draft.messages,
      { from: 'user', text: said },
      { from: 'app', text: step === 'review' ? REVIEW : QUESTIONS[step] },
    ],
    input: '',
  };
}

const parseLinks = (text: string) =>
  text
    .split(/[\s,;]+/)
    .map((part) => part.replace(/[.)]+$/, ''))
    .filter((part) => safeHref(part) && !/^[^/]+@/.test(part))
    .map((url) => setLinkUrl({ id: crypto.randomUUID(), label: '', url: '' }, url));

const parseSkills = (text: string) =>
  text
    .split(/[,;\n]+/)
    .map((name) => name.trim())
    .filter(Boolean)
    .map((name) => ({ id: crypto.randomUUID(), name }));

const unclear = (draft: Draft): Draft => ({
  ...draft,
  messages: [
    ...draft.messages,
    { from: 'user', text: draft.input.trim() },
    { from: 'app', text: draft.messages.at(-1)?.text === ASK_AGAIN ? OFFER_SKIP : ASK_AGAIN },
  ],
});

/** The CV with the typed answer added word for word, without the AI. */
export function keepInput({ cv, step, input }: Draft): Cv {
  const text = input.trim();
  if (!text || step === 'review') return cv;
  const id = crypto.randomUUID();
  const dated = { id, location: '', start: '', end: '', description: text };
  switch (step) {
    case 'links': {
      const links = parseLinks(text);
      return withData(cv, { links: links.length ? links : [{ id, label: '', url: text }] });
    }
    case 'skills':
      return withData(cv, { skills: parseSkills(text) });
    case 'experience':
      return withData(cv, { experience: [{ ...dated, role: '', company: '' }] });
    case 'education':
      return withData(cv, { education: [{ ...dated, degree: '', school: '' }] });
    case 'projects':
      return withData(cv, { projects: [{ id, name: '', url: '', description: text }] });
    case 'certifications':
      return withData(cv, { certifications: [{ id, name: text, issuer: '', date: '' }] });
    default:
      return withData(cv, { [step]: text });
  }
}

/** Handles an answer that does not need the AI. */
export function answerDirectly(draft: Draft): Draft {
  if (draft.step === 'links' && !parseLinks(draft.input).length) return unclear(draft);
  return advance(draft, keepInput(draft), draft.input.trim());
}

export function applyReply(draft: Draft, { status, data }: Reply): Draft {
  if (status === 'unclear') return unclear(draft);
  if (status === 'none') return advance(draft, draft.cv, draft.input.trim());
  const filled = Object.fromEntries(
    Object.entries(data).map(([key, value]) => [
      key,
      Array.isArray(value) ? value.map((item) => ({ ...item, id: crypto.randomUUID() })) : value,
    ]),
  );
  return advance(draft, withData(draft.cv, filled), draft.input.trim());
}

/** A skip leaves the topic empty, except after a failed call. Then the CV gets the answer as typed. */
export const skip = (draft: Draft, failed: boolean): Draft =>
  failed ? advance(draft, keepInput(draft), draft.input.trim()) : advance(draft, draft.cv, 'Skipped');

export type Extraction =
  | { kind: 'reply'; reply: Reply }
  | { kind: 'quota' }
  | { kind: 'unavailable'; retryAfter: number };

const errorSchema = z.object({ retryAfter: z.number().optional() });

export async function extract(topic: Topic, answer: string, signal?: AbortSignal): Promise<Extraction> {
  try {
    const response = await fetch('/api/interview/extract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic, answer }),
      signal,
    });
    if (response.status === 429) return { kind: 'quota' };
    const body: unknown = await response.json();
    if (response.ok) return { kind: 'reply', reply: replySchema(topic).parse(body) };
    return { kind: 'unavailable', retryAfter: errorSchema.safeParse(body).data?.retryAfter ?? 0 };
  } catch {
    return { kind: 'unavailable', retryAfter: 0 };
  }
}

const DRAFT_KEY = 'cvstack.interview';

export function loadDraft(): Draft | null {
  try {
    return draftSchema.safeParse(JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? 'null')).data ?? null;
  } catch {
    return null;
  }
}

export function storeDraft(draft: Draft | null) {
  try {
    if (draft) sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    else sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    // Storage is blocked or full. The interview still works until the page closes.
  }
}
