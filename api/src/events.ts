import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { eventSchema } from '../../src/events';
import { ipGroup, visitorIp } from './ai';
import { findUser, type AppEnv } from './auth';

export const events = new Hono<AppEnv>().post('/', bodyLimit({ maxSize: 1024 }), async (c) => {
  const parsed = eventSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: 'Not a valid event' }, 400);
  // Guests can send events, so without a limit anyone could fill the database.
  const { success } = await c.env.EVENT_LIMIT.limit({ key: ipGroup(visitorIp(c)) });
  if (!success) return c.json({ error: 'Too many events' }, 429);
  const user = await findUser(c);
  await c.env.DB.prepare('INSERT INTO events (name, rating, user_id, created_at) VALUES (?, ?, ?, ?)')
    .bind(
      parsed.data.name,
      'rating' in parsed.data ? parsed.data.rating : null,
      user?.id ?? null,
      new Date().toISOString(),
    )
    .run();
  return c.body(null, 204);
});
