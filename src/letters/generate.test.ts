import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import { z } from 'zod';
import type { AppEnv } from '../../api/src/auth';
import app from '../../api/src/index';
import { sampleCv } from '../cv/sample';
import { emptyCv, type CvData } from '../cv/schema';
import { generate, generateReplySchema, outline } from './generate';
import { blankLetter } from './schema';

// Runs the browser code against the real Worker code. Only Groq is fake.
let platform: Awaited<ReturnType<typeof getPlatformProxy<AppEnv['Bindings']>>>;
let env: AppEnv['Bindings'];
let groq: () => Response | Promise<Response>;
let sent: any[] = [];

const groqReply = (reply: unknown) => Response.json({ choices: [{ message: { content: JSON.stringify(reply) } }] });
const post = (path: string, body: unknown) => app.request(path, { method: 'POST', body: JSON.stringify(body) }, env);
const calls = () => env.DB.prepare('SELECT calls FROM ai_usage').first<number>('calls');
const letter = { ...blankLetter(''), role: 'Web Developer', company: 'Harbor', jobDescription: 'Needs 5 years of Kubernetes' };
const { data } = sampleCv('classic');
const write = (change: Partial<CvData> = {}, job = letter) =>
  generate(job, { ...data, ...change }, new AbortController().signal);

beforeAll(async () => {
  platform = await getPlatformProxy<AppEnv['Bindings']>({ persist: false });
  env = { ...platform.env, GROQ_API_KEY: 'key', GROQ_MODEL: 'openai/gpt-oss-20b', IP_HASH_SECRET: 'salt' };
  const sql = ['0001_accounts_and_cvs', '0002_ai_usage']
    .map((name) => readFileSync(`api/migrations/${name}.sql`, 'utf8').replace(/--.*/g, ''))
    .join('');
  await env.DB.batch(sql.split(';').filter((part) => part.trim()).map((part) => env.DB.prepare(part)));
});

afterAll(() => platform.dispose());

beforeEach(async () => {
  await env.DB.exec('DELETE FROM ai_usage');
  sent = [];
  groq = () => groqReply({ paragraphs: ['I built an order form.', 'I would like to help.'] });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.startsWith('/api/')) return app.request(url, init, env);
    sent.push(JSON.parse(init.body as string));
    return groq();
  });
});

it('grounds the letter in the CV and adds the greeting and the name on the device', async () => {
  expect(await write()).toEqual({
    kind: 'letter',
    body: 'Dear Hiring Manager,\n\nI built an order form.\n\nI would like to help.\n\nSincerely,\nMariel Santos',
  });
  const [system, user] = sent[0].messages;
  expect(sent[0].model).toBe('openai/gpt-oss-20b');
  expect(system.content).toContain('Every statement about the applicant must come from "cv"');
  expect(system.content).toMatch(/Never invent .*experience.*skills.*metrics.*credentials/);
  const { cv, job } = JSON.parse(user.content);
  const { id: _, ...internship } = data.experience[0]!;
  expect(cv.experience).toEqual([internship]);
  expect(cv.skills).toContainEqual({ name: 'PHP' });
  expect(job).toEqual({ role: 'Web Developer', company: 'Harbor', description: 'Needs 5 years of Kubernetes' });
  expect(z.toJSONSchema(generateReplySchema)).toMatchObject({ required: ['paragraphs'], additionalProperties: false });
});

it('sends no name or contact details, also when they are inside other text', async () => {
  await write(
    {
      phone: '555 0123',
      summary: 'Reach me at mariel.santos@example.com, +63 900 111 2222, 555 0123 or mariel.example.com. I like PHP.',
      experience: [{ ...data.experience[0]!, start: '2022', description: 'Shown on https://shop.example/a and linkedin.com/in/mariel' }],
    },
    { ...letter, jobDescription: 'Write to jobs@harbor.example or call (052) 480 1234' },
  );
  const { content } = sent[0].messages[1];
  for (const secret of ['Mariel Santos', 'mariel', '@', '900', '2222', '555', '480', 'Legazpi City, Albay', 'shop.example', 'github.com']) {
    expect(content).not.toContain(secret);
  }
  expect(content).toContain('I like PHP.');
});

it('keeps dates, numbers and product names that look like contact details', async () => {
  const summary = 'Node.js/Express and ASP.NET/C# from 2022 - 2026, cut costs by 25% for 1500 users';
  await write({ summary });
  expect(JSON.parse(sent[0].messages[1].content).cv.summary).toBe(summary);
});

it('drops contact fields that a changed browser sends', async () => {
  const response = await post('/api/generate/cover-letter', {
    cv: { ...data, summary: 'Mail me: ana@example.com' },
    job: { role: 'Developer', company: 'Harbor', description: '' },
  });
  expect(response.status).toBe(200);
  expect(sent[0].messages[1].content).not.toMatch(/Mariel|@|\+63|mariel/);
});

it('asks nothing from a CV without facts, because the AI could only invent some', async () => {
  const cv = { ...emptyCv('classic').data, fullName: 'Ana', headline: 'Nurse' };
  expect(await generate(letter, cv, new AbortController().signal)).toEqual({ kind: 'empty-cv' });
  expect((await post('/api/generate/cover-letter', { cv, job: { role: 'a', company: 'b', description: '' } })).status).toBe(400);
  expect(sent).toEqual([]);
  expect(await calls()).toBeNull();
});

it('shares one daily quota with the interview', async () => {
  groq = () => groqReply({ status: 'none', data: { summary: '' } });
  expect((await post('/api/interview/extract', { topic: 'summary', answer: 'none' })).status).toBe(200);
  groq = () => groqReply({ paragraphs: ['Hello'] });
  expect((await write()).kind).toBe('letter');
  expect(await calls()).toBe(2);
  await env.DB.exec('UPDATE ai_usage SET calls = 40');
  expect(await write()).toEqual({ kind: 'quota' });
  expect((await post('/api/interview/extract', { topic: 'summary', answer: 'none' })).status).toBe(429);
  expect(sent).toHaveLength(2);
});

it.each([
  ['an outage', () => new Response('', { status: 500 }), 0],
  ['a timeout', () => Promise.reject(new DOMException('timeout', 'TimeoutError')), 0],
  ['a Groq limit', () => new Response('', { status: 429 }), 1],
  ['an empty letter', () => groqReply({ paragraphs: [' '] }), 1],
])('reports %s', async (_, answer, counted) => {
  groq = answer;
  expect(await write()).toEqual({ kind: 'unavailable' });
  expect(await calls()).toBe(counted);
});

it('replaces the hyphens and spaces that the PDF fonts do not have', async () => {
  groq = () => groqReply({ paragraphs: ['A four‑person team and 25 %'] });
  expect(await write()).toMatchObject({ body: expect.stringContaining('A four-person team and 25 %') });
});

it('fills the outline with the name, job and company', () => {
  const text = outline(letter, 'Ana Cruz');
  expect(text).toContain('the Web Developer position at Harbor');
  expect(text).toMatch(/^Dear Hiring Manager,/);
  expect(text).toMatch(/Sincerely,\nAna Cruz$/);
  expect(outline(blankLetter(''), ' ')).toMatch(/\[job title\][^]*\[company\][^]*\[Your name\]$/);
});
