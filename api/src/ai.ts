import type { Context } from 'hono';
import { Buffer } from 'node:buffer';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { findUser, sha256, type AppEnv } from './auth';

const USER_LIMIT = 20;
// Higher than for users, because a whole campus can share one address.
const IP_LIMIT = 40;
const DAY = 24 * 60 * 60 * 1000;
const GROQ_TIMEOUT = 20_000;
// Some models write broken JSON now and then, even in strict mode.
const MAX_TRIES = 3;

const completionSchema = z.object({ choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1) });

interface Task<T> {
  name: string;
  system: string;
  user: string;
  schema: z.ZodType<T>;
}

/** Guests arrive through Vercel. Only a request with the shared secret may name the visitor's address. */
export function visitorIp(c: Context<AppEnv>) {
  const secret = c.env.ORIGIN_SECRET;
  const sent = c.req.header('X-Origin-Secret');
  const trusted = secret && sent && timingSafeEqual(Buffer.from(sha256(sent)), Buffer.from(sha256(secret)));
  const forwarded = trusted && c.req.header('X-Forwarded-For')?.split(',')[0]?.trim();
  return forwarded || c.req.header('CF-Connecting-IP') || 'unknown';
}

/** One home or phone gets a whole IPv6 /64, so its addresses count as one. */
export function ipGroup(ip: string) {
  if (!ip.includes(':')) return ip;
  if (ip.includes('.')) return ip.slice(ip.lastIndexOf(':') + 1); // IPv4 written as IPv6
  const [start = [], end = []] = ip.split('::').map((part) => part.split(':').filter(Boolean));
  const zeros = Array<string>(Math.max(0, 8 - start.length - end.length)).fill('0');
  return [...start, ...zeros, ...end]
    .slice(0, 4)
    .map((group) => parseInt(group, 16).toString(16))
    .join(':');
}

async function askGroq<T>(env: AppEnv['Bindings'], task: Task<T>, signal: AbortSignal) {
  const schema = z.toJSONSchema(task.schema);
  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: env.GROQ_MODEL,
      temperature: 0,
      // Reasoning counts as completion tokens, so more of it would cut off long answers.
      reasoning_effort: 'low',
      // Enough for the longest answer. Groq refuses requests that ask for over 1000 a minute on some accounts.
      max_completion_tokens: 900,
      messages: [
        { role: 'system', content: `${task.system}\nReply only with JSON that matches this schema:\n${JSON.stringify(schema)}` },
        { role: 'user', content: task.user },
      ],
      response_format: {
        type: 'json_schema',
        json_schema: { name: task.name, strict: true, schema },
      },
    }),
    signal,
  });
  const text = await response.text();
  // A cut-off reply can still be valid JSON with jobs missing. Trying again would cut it off again.
  const cutOff = /"finish_reason":\s*"length"/.test(text);
  return {
    status: response.status,
    retryAfter: Number(response.headers.get('Retry-After')),
    reply: response.ok && !cutOff ? parseReply(task, text) : null,
    brokenJson: !cutOff && (response.ok || text.includes('json_validate_failed')),
  };
}

function parseReply<T>(task: Task<T>, text: string) {
  try {
    const { choices } = completionSchema.parse(JSON.parse(text));
    return task.schema.parse(JSON.parse(choices[0]!.message.content));
  } catch {
    return null; // Not logged, because the error can quote the answer.
  }
}

/** One call for the quota, also when it takes more than one try. */
async function askUntilValid<T>(env: AppEnv['Bindings'], task: Task<T>) {
  const signal = AbortSignal.timeout(GROQ_TIMEOUT);
  let result = await askGroq(env, task, signal);
  for (let tries = 1; tries < MAX_TRIES && !result.reply && result.brokenJson; tries++) {
    result = await askGroq(env, task, signal);
  }
  return result;
}

/** Counts one call in the daily quota that all AI features share. Returns the reply, or the response for a refused or failed call. */
export async function askAi<T>(c: Context<AppEnv>, task: Task<T>) {
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  const user = await findUser(c);
  const subject = user
    ? `user:${user.id}`
    : `ip:${createHmac('sha256', c.env.IP_HASH_SECRET).update(`${day} ${ipGroup(visitorIp(c))}`).digest('hex')}`;

  // Checks and counts in one statement, so parallel requests cannot pass the limit.
  const [, counted] = await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM ai_usage WHERE day < ?').bind(day),
    c.env.DB.prepare(
      `INSERT INTO ai_usage (day, subject, calls) VALUES (?1, ?2, 1)
       ON CONFLICT (day, subject) DO UPDATE SET calls = calls + 1 WHERE calls < ?3
       RETURNING calls`,
    ).bind(day, subject, user ? USER_LIMIT : IP_LIMIT),
  ]);
  if (!counted!.results.length) {
    return c.json({ error: 'quota', resetsAt: new Date((Math.floor(now / DAY) + 1) * DAY).toISOString() }, 429);
  }

  const result = await askUntilValid(c.env, task).catch(() => null);
  if (!result || result.status >= 500) {
    await c.env.DB.prepare('UPDATE ai_usage SET calls = calls - 1 WHERE day = ? AND subject = ?').bind(day, subject).run();
  }
  if (!result?.reply) {
    console.error(`AI call for ${task.name} failed`, result?.status ?? 'no response');
    return c.json({ error: 'ai_unavailable', ...(result?.retryAfter ? { retryAfter: result.retryAfter } : {}) }, 503);
  }
  return result.reply;
}
