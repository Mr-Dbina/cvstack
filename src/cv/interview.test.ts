import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import { z } from 'zod';
import { sha256, type AppEnv } from '../../api/src/auth';
import app from '../../api/src/index';
import { ipGroup } from '../../api/src/interview';
import {
  answerDirectly,
  applyReply,
  extract,
  keepInput,
  loadDraft,
  newDraft,
  replySchema,
  skip,
  STEPS,
  storeDraft,
  type Draft,
  type Reply,
  type Topic,
} from './interview';
import { cvSchema } from './schema';

const JOB = { role: 'Web Intern', company: 'Bayview', location: '', start: 'Jan 2026', end: '', description: 'Made a form' };
const groqReply = (reply: unknown) => Response.json({ choices: [{ message: { content: JSON.stringify(reply) } }] });
const answered = () => groqReply({ status: 'answered', data: { experience: [JOB] } });

let platform: Awaited<ReturnType<typeof getPlatformProxy<AppEnv['Bindings']>>>;
let env: AppEnv['Bindings'];
let groq: (body: any) => Response | Promise<Response>;
let groqCalls = 0;

const ask = async (headers: Record<string, string> = {}, body: unknown = { topic: 'experience', answer: 'I was an intern' }) =>
  app.request('/api/interview/extract', { method: 'POST', headers, body: JSON.stringify(body) }, env);
const usage = async () =>
  (await env.DB.prepare('SELECT day, subject, calls FROM ai_usage').all<{ day: string; subject: string; calls: number }>())
    .results;

beforeAll(async () => {
  platform = await getPlatformProxy<AppEnv['Bindings']>({ persist: false });
  env = { ...platform.env, GROQ_API_KEY: 'key', GROQ_MODEL: 'model', IP_HASH_SECRET: 'salt', ORIGIN_SECRET: 'origin' };
  const sql = ['0001_accounts_and_cvs', '0002_ai_usage']
    .map((name) => readFileSync(`api/migrations/${name}.sql`, 'utf8').replace(/--.*/g, ''))
    .join('');
  await env.DB.batch(sql.split(';').filter((part) => part.trim()).map((part) => env.DB.prepare(part)));
});

afterAll(() => platform.dispose());

beforeEach(async () => {
  await env.DB.exec('DELETE FROM ai_usage');
  groq = answered;
  groqCalls = 0;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    groqCalls++;
    return groq(JSON.parse(init.body as string));
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('asks Groq for the strict schema of the CV and returns its data', async () => {
  let sent: any;
  groq = (body) => {
    sent = body;
    return answered();
  };
  const response = await ask();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: 'answered', data: { experience: [JOB] } });
  expect(sent.model).toBe('model');
  expect(sent.reasoning_effort).toBe('low');
  expect(sent.response_format.type).toBe('json_schema');
  expect(sent.response_format.json_schema.strict).toBe(true);
  const job = sent.response_format.json_schema.schema.properties.data.properties.experience.items;
  expect(job.required).toEqual(['role', 'company', 'location', 'start', 'end', 'description']);
  expect(job.additionalProperties).toBe(false);
});

it.each(['experience', 'education', 'projects', 'certifications', 'summary'] as Topic[])(
  'makes a schema for %s that strict mode accepts',
  (topic) => {
    const check = (node: any) => {
      if (node.type === 'object') {
        expect(node.additionalProperties).toBe(false);
        expect(node.required).toEqual(Object.keys(node.properties));
        Object.values(node.properties).forEach(check);
      }
      if (node.type === 'array') check(node.items);
    };
    check(z.toJSONSchema(replySchema(topic)));
  },
);

it.each([
  { topic: 'email', answer: 'ana@example.com' },
  { topic: 'experience', answer: '   ' },
  { topic: 'experience', answer: 'x'.repeat(2001) },
  null,
])('rejects %j without a call', async (body) => {
  expect((await ask({}, body)).status).toBe(400);
  expect(groqCalls).toBe(0);
  expect(await usage()).toEqual([]);
});

it('lets exactly 40 parallel guest calls through and stores no address', async () => {
  const statuses = await Promise.all(
    Array.from({ length: 45 }, () => ask({ 'CF-Connecting-IP': '203.0.113.7' }).then(({ status }) => status)),
  );
  expect(statuses.filter((status) => status === 200)).toHaveLength(40);
  expect(statuses.filter((status) => status === 429)).toHaveLength(5);
  expect(groqCalls).toBe(40);
  const rows = await usage();
  expect(rows).toEqual([{ day: expect.any(String), subject: expect.stringMatching(/^ip:[0-9a-f]{64}$/), calls: 40 }]);
  expect((await ask({ 'CF-Connecting-IP': '203.0.113.8' })).status).toBe(200);
});

it('gives a signed-in user 20 calls on any address', async () => {
  await env.DB.batch([
    env.DB.prepare("INSERT INTO users VALUES ('ana', 'ana', 'ana@example.com', 'Ana', '')"),
    env.DB.prepare('INSERT INTO sessions VALUES (?, ?, ?)').bind(sha256('token'), 'ana', Date.now() + 60_000),
  ]);
  for (let count = 0; count < 20; count++) {
    expect((await ask({ Cookie: '__Host-session=token', 'CF-Connecting-IP': `203.0.113.${count}` })).status).toBe(200);
  }
  expect((await ask({ Cookie: '__Host-session=token' })).status).toBe(429);
  expect(await usage()).toEqual([{ day: expect.any(String), subject: 'user:ana', calls: 20 }]);
});

it('trusts the forwarded address only with the origin secret', async () => {
  const proxy = { 'CF-Connecting-IP': '198.51.100.1' };
  const subjects = async () => (await usage()).length;
  await ask({ ...proxy, 'X-Forwarded-For': '203.0.113.1' });
  await ask({ ...proxy, 'X-Forwarded-For': '203.0.113.2', 'X-Origin-Secret': 'forged' });
  expect(await subjects()).toBe(1);
  await ask({ ...proxy, 'X-Forwarded-For': '203.0.113.1, 198.51.100.1', 'X-Origin-Secret': 'origin' });
  await ask({ ...proxy, 'X-Forwarded-For': '203.0.113.2, 198.51.100.1', 'X-Origin-Secret': 'origin' });
  expect(await subjects()).toBe(3);
});

it.each([
  ['a 500', () => new Response('', { status: 500 }), 0],
  ['a network error', () => Promise.reject(new TypeError('network')), 0],
  ['a timeout', () => Promise.reject(new DOMException('timeout', 'TimeoutError')), 0],
  ['a 429', () => new Response('', { status: 429, headers: { 'Retry-After': '7' } }), 1],
  ['a 400', () => new Response('', { status: 400 }), 1],
  ['text that is not JSON', () => Response.json({ choices: [{ message: { content: 'my secret' } }] }), 1],
  ['the wrong fields', () => groqReply({ status: 'answered', data: { education: [] } }), 1],
])('answers 503 after %s and counts it correctly', async (name, answer, calls) => {
  groq = answer;
  const response = await ask();
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: 'ai_unavailable', ...(name === 'a 429' && { retryAfter: 7 }) });
  expect((await usage())[0]!.calls).toBe(calls);
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('secret');
});

it('tries again when the JSON is broken and counts one call', async () => {
  const broken = () => Response.json({ error: { code: 'json_validate_failed' } }, { status: 400 });
  groq = () => (groqCalls < 3 ? broken() : answered());
  expect((await ask()).status).toBe(200);
  expect(groqCalls).toBe(3);
  expect((await usage())[0]!.calls).toBe(1);
  groqCalls = 0;
  groq = broken;
  expect((await ask()).status).toBe(503);
  expect(groqCalls).toBe(3);
});

it('refuses a reply that was cut off, even when its JSON is valid, and does not try again', async () => {
  const content = JSON.stringify({ status: 'answered', data: { experience: [JOB] } });
  groq = () => Response.json({ choices: [{ message: { content }, finish_reason: 'length' }] });
  const response = await ask();
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: 'ai_unavailable' });
  expect(groqCalls).toBe(1);
});

it('starts a new quota on the next UTC day', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-13T23:59:59Z') });
  for (let count = 0; count < 40; count++) await ask();
  const refused = await ask();
  expect(refused.status).toBe(429);
  expect(await refused.json()).toEqual({ error: 'quota', resetsAt: '2026-12-14T00:00:00.000Z' });
  vi.setSystemTime(new Date('2026-12-14T00:00:00Z'));
  expect((await ask()).status).toBe(200);
  expect(await usage()).toEqual([{ day: '2026-12-14', subject: expect.any(String), calls: 1 }]);
});

it('groups IPv6 addresses by /64', () => {
  expect(ipGroup('2001:db8:1:2:aaaa::1')).toBe(ipGroup('2001:0db8:1:2::ffff'));
  expect(ipGroup('2001:db8:1:2::1')).not.toBe(ipGroup('2001:db8:1:3::1'));
  expect(ipGroup('2001:db8::1')).toBe('2001:db8:0:0');
  expect(ipGroup('::ffff:203.0.113.7')).toBe('203.0.113.7');
});

const at = (step: Draft['step'], input: string): Draft => ({ ...newDraft('classic'), consented: true, step, input });

it('fills simple answers without the AI', () => {
  const named = answerDirectly(at('fullName', ' Ana Cruz '));
  expect(named.cv.data.fullName).toBe('Ana Cruz');
  expect(named).toMatchObject({ step: 'headline', input: '' });
  expect(answerDirectly(at('skills', 'PHP, SQL\nCSS,')).cv.data.skills.map(({ name }) => name)).toEqual(['PHP', 'SQL', 'CSS']);
  const links = answerDirectly(at('links', 'my github is github.com/ana, and ana@example.com.')).cv.data.links;
  expect(links).toEqual([{ id: expect.any(String), label: 'GitHub', url: 'github.com/ana' }]);
});

it('merges a reply, and asks again when it is unclear', () => {
  const done = applyReply(at('experience', 'intern'), { status: 'answered', data: { experience: [JOB] } });
  expect(done.cv.data.experience).toEqual([{ ...JOB, id: expect.any(String) }]);
  expect(done.step).toBe('education');

  const unclear: Reply = { status: 'unclear', data: { experience: [JOB] } };
  const once = applyReply(at('experience', 'pizza'), unclear);
  expect(once).toMatchObject({ step: 'experience', input: 'pizza' });
  expect(once.cv.data.experience).toEqual([]);
  const twice = applyReply(once, unclear);
  expect(twice.messages.at(-1)!.text).toContain('skip');
  expect(applyReply(at('summary', 'none'), { status: 'none', data: { summary: 'x' } })).toMatchObject({
    step: 'review',
    cv: { data: { summary: '' } },
  });
});

it.each(STEPS)('keeps the typed %s answer when the user goes to the form', (step) => {
  const cv = keepInput(at(step, 'my own words'));
  expect(cvSchema.safeParse(cv).success).toBe(true);
  expect(JSON.stringify(cv.data[step])).toContain('my own words');
});

it('keeps a failed answer but not a skipped one', () => {
  expect(skip(at('projects', 'An app'), true).cv.data.projects[0]!.description).toBe('An app');
  expect(skip(at('projects', 'An app'), false)).toMatchObject({ step: 'skills', input: '', cv: { data: { projects: [] } } });
});

it('restores the draft after a reload and ignores a damaged one', () => {
  const items = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value),
    removeItem: (key: string) => items.delete(key),
  });
  const draft = at('experience', 'half an ans');
  storeDraft(draft);
  expect(loadDraft()).toEqual(draft);
  items.set([...items.keys()][0]!, '{"step":"experience"}');
  expect(loadDraft()).toBeNull();
  storeDraft(null);
  expect(items.size).toBe(0);
});

it('tells the quota apart from an AI failure in the browser', async () => {
  const answer = (response: () => Response) => {
    vi.stubGlobal('fetch', async () => response());
    return extract('experience', 'x');
  };
  expect(await answer(() => Response.json({ error: 'quota' }, { status: 429 }))).toEqual({ kind: 'quota' });
  expect(await answer(() => Response.json({ retryAfter: 7 }, { status: 503 }))).toEqual({ kind: 'unavailable', retryAfter: 7 });
  expect(await answer(() => new Response('<html>'))).toEqual({ kind: 'unavailable', retryAfter: 0 });
});
