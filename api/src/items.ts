import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { requireSameUser, requireUser, type AppEnv } from './auth';

const MAX_BODY = 1024 * 1024;

/**
 * Stores items that are only JSON. CVs have their own routes, because their photos are in R2.
 * The table needs the columns of `applications`. Its name goes into the SQL, so it must never come from a request.
 */
export function itemRoutes(table: 'applications' | 'cover_letters', schema: z.ZodType<{ id: string; updatedAt: string }>) {
  /** Last write wins. False when the stored version is newer. */
  const write = async (env: AppEnv['Bindings'], userId: string, id: string, updatedAt: string, data: string | null) => {
    const { meta } = await env.DB.prepare(
      `INSERT INTO ${table} (user_id, id, data, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (user_id, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at
       WHERE ${table}.updated_at <= excluded.updated_at`,
    )
      .bind(userId, id, data, updatedAt)
      .run();
    return meta.changes > 0;
  };

  return new Hono<AppEnv>()
    .use(requireUser, requireSameUser)
    .get('/', async (c) => {
      const { results } = await c.env.DB.prepare(
        `SELECT id, updated_at AS updatedAt, data IS NULL AS deleted FROM ${table} WHERE user_id = ?`,
      )
        .bind(c.var.user.id)
        .all<{ id: string; updatedAt: string; deleted: number }>();
      return c.json(results.map((row) => ({ ...row, deleted: row.deleted === 1 })));
    })
    .get('/:id', async (c) => {
      const data = await c.env.DB.prepare(`SELECT data FROM ${table} WHERE user_id = ? AND id = ?`)
        .bind(c.var.user.id, c.req.param('id'))
        .first<string | null>('data');
      return data ? c.json(JSON.parse(data)) : c.json({ error: 'Not found' }, 404);
    })
    .put('/:id', bodyLimit({ maxSize: MAX_BODY }), async (c) => {
      const parsed = schema.safeParse(await c.req.json().catch(() => null));
      if (!parsed.success || parsed.data.id !== c.req.param('id')) return c.json({ error: 'Not a valid item' }, 400);
      const { id, updatedAt } = parsed.data;
      const written = await write(c.env, c.var.user.id, id, updatedAt, JSON.stringify(parsed.data));
      return written ? c.body(null, 204) : c.json({ error: 'A newer version exists' }, 409);
    })
    .delete('/:id', async (c) => {
      const updatedAt = z.iso.datetime().safeParse(c.req.query('updatedAt'));
      if (!updatedAt.success) return c.json({ error: 'updatedAt is missing' }, 400);
      const written = await write(c.env, c.var.user.id, c.req.param('id'), updatedAt.data, null);
      return written ? c.body(null, 204) : c.json({ error: 'A newer version exists' }, 409);
    });
}
