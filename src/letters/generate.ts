import { z } from 'zod';
import { cvDataSchema, type CvData } from '../cv/schema';
import { safeHref } from '../cv/sections';
import type { CoverLetter } from './schema';

export const MAX_JOB_DESCRIPTION = 6000;
export const MAX_TARGET = 200;

const WAIT = 30_000;

/** A run of digits that can be a phone number. Two years or dates, such as "2022 - 2026", are not one. */
const PHONE = /\+?\(?\d[\d\s().-]{6,}\d/g;
const isPhone = (text: string) => text.replace(/\D/g, '').length >= 9 && !/^(19|20)\d\d\s*-\s*\d/.test(text);

/** Takes emails, web addresses and phone numbers out of free text. "Node.js" and "ASP.NET/C#" stay. */
const withoutContacts = (text: string) =>
  text
    .replace(/[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>(),;]+/g, '')
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, '')
    .replace(/\b(?:[\w-]+\.)+(?!(?:js|ts|py)\/)[a-z]{2,}\/\S*/g, '')
    .replace(PHONE, (match) => (isPhone(match) ? '' : match));

/** Changes every text in a value of lists and objects. */
function mapText<T>(value: T, change: (text: string) => string): T {
  if (typeof value === 'string') return change(value) as T;
  if (Array.isArray(value)) return value.map((item) => mapText(item, change)) as T;
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, part]) => [key, mapText(part, change)])) as T;
}

const { headline, summary, experience, education, projects, skills, certifications } = cvDataSchema.shape;

/** The only parts of a CV that go to the AI. Zod drops every other field, such as the name, email, phone and links. */
const factsSchema = z
  .object({
    headline,
    summary,
    experience: z.array(experience.element.omit({ id: true })),
    education: z.array(education.element.omit({ id: true })),
    projects: z.array(projects.element.omit({ id: true, url: true })),
    skills: z.array(skills.element.omit({ id: true })),
    certifications: z.array(certifications.element.omit({ id: true })),
  })
  .transform((facts) => mapText(facts, withoutContacts))
  // Without facts the AI could only invent some. A job title alone is not enough.
  .refine(({ summary, experience, education, projects, skills, certifications }) =>
    [{ summary }, ...experience, ...education, ...projects, ...skills, ...certifications].some((fact) =>
      Object.values(fact).some((text) => text.trim()),
    ),
  );

const target = z.string().trim().min(1).max(MAX_TARGET);

export const generateRequestSchema = z.object({
  cv: factsSchema,
  job: z
    .object({ role: target, company: target, description: z.string().trim().max(MAX_JOB_DESCRIPTION) })
    .transform((job) => mapText(job, withoutContacts)),
});

export const generateReplySchema = z.object({ paragraphs: z.array(z.string()) });

/** Also takes out the contact details of this CV that have no common pattern, such as "mariel.example.com". */
function getFacts(data: CvData) {
  const contacts = [data.email, data.phone, ...data.links.map(({ url }) => url).filter(safeHref)]
    .map((contact) => contact.trim())
    .filter(Boolean);
  return factsSchema.safeParse(
    mapText(data, (text) => contacts.reduce((result, contact) => result.replaceAll(contact, ''), text)),
  ).data;
}

/** The name stays on this device, so the greeting and the sign-off are added here. */
const frame = (paragraphs: string[], fullName: string) =>
  ['Dear Hiring Manager,', ...paragraphs, `Sincerely,\n${fullName.trim() || '[Your name]'}`].join('\n\n');

export function outline({ role, company }: CoverLetter, fullName: string) {
  const job = role.trim() || '[job title]';
  const employer = company.trim() || '[company]';
  return frame(
    [
      `I am applying for the ${job} position at ${employer}. [Say in one sentence why this job interests you.]`,
      '[Describe the experience, project or course that fits this job best. Say what you did and what came of it.]',
      `[Name two or three of your skills that the job asks for, and how you would use them at ${employer}.]`,
      `Thank you for reading my application. I would welcome the chance to talk about the ${job} position.`,
    ],
    fullName,
  );
}

export type Generated = { kind: 'letter'; body: string } | { kind: 'quota' | 'unavailable' | 'empty-cv' };

export async function generate(letter: CoverLetter, data: CvData, signal: AbortSignal): Promise<Generated> {
  const cv = getFacts(data);
  if (!cv) return { kind: 'empty-cv' };
  const job = { role: letter.role, company: letter.company, description: letter.jobDescription };
  try {
    const response = await fetch('/api/generate/cover-letter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cv, job }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(WAIT)]),
    });
    if (response.status === 429) return { kind: 'quota' };
    if (!response.ok) return { kind: 'unavailable' };
    return { kind: 'letter', body: frame(generateReplySchema.parse(await response.json()).paragraphs, data.fullName) };
  } catch {
    return { kind: 'unavailable' };
  }
}
