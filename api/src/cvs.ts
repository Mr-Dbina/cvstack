import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { Buffer } from 'node:buffer';
import { z } from 'zod';
import { cvSchema } from '../../src/cv/schema';
import { requireUser, sha256, type AppEnv } from './auth';

const PHOTO_PREFIX = 'data:image/jpeg;base64,';
const MAX_BODY = 1024 * 1024;

interface Row {
  data: string | null;
  photo_key: string | null;
  updated_at: string;
}

const findRow = (c: Context<AppEnv>, id: string) =>
  c.env.DB.prepare('SELECT data, photo_key, updated_at FROM cvs WHERE user_id = ? AND id = ?')
    .bind(c.var.user.id, id)
    .first<Row>();

/** Last write wins. Answers 409 when the stored version is newer, or changed while this ran. */
async function writeCv(c: Context<AppEnv>, id: string, updatedAt: string, data: string | null, photo?: string) {
  const userId = c.var.user.id;
  const old = await findRow(c, id);
  if (old && old.updated_at > updatedAt) return c.json({ error: 'A newer version exists' }, 409);

  const oldKey = old?.photo_key ?? null;
  let key: string | null = null;
  if (photo) {
    const bytes = Buffer.from(photo.slice(PHOTO_PREFIX.length), 'base64');
    const prefix = `${userId}/${id}/${sha256(bytes)}/`;
    if (oldKey?.startsWith(prefix)) {
      key = oldKey;
    } else {
      // Unique, so a request that runs at the same time can never delete a photo this one uses.
      key = prefix + crypto.randomUUID();
      await c.env.PHOTOS.put(key, bytes, { httpMetadata: { contentType: 'image/jpeg' } });
    }
  }

  const { meta } = await c.env.DB.prepare(
    `INSERT INTO cvs (user_id, id, data, photo_key, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)
     ON CONFLICT (user_id, id) DO UPDATE
     SET data = excluded.data, photo_key = excluded.photo_key, updated_at = excluded.updated_at
     WHERE cvs.updated_at <= excluded.updated_at AND cvs.photo_key IS ?6`,
  )
    .bind(userId, id, data, key, updatedAt, oldKey)
    .run();
  const written = meta.changes > 0;
  const unused = written ? oldKey : key;
  if (unused && oldKey !== key) await c.env.PHOTOS.delete(unused);
  return written ? c.body(null, 204) : c.json({ error: 'The CV changed during the save' }, 409);
}

export const cvs = new Hono<AppEnv>()
  .use(requireUser)
  // Another tab can switch accounts during a sync. The CVs of one account must not reach the other.
  .use(async (c, next) => {
    if (c.req.header('X-User-Id') !== c.var.user.id) return c.json({ error: 'The account changed' }, 401);
    await next();
  })
  .get('/', async (c) => {
    const { results } = await c.env.DB.prepare(
      'SELECT id, updated_at AS updatedAt, data IS NULL AS deleted FROM cvs WHERE user_id = ?',
    )
      .bind(c.var.user.id)
      .all<{ id: string; updatedAt: string; deleted: number }>();
    return c.json(results.map((row) => ({ ...row, deleted: row.deleted === 1 })));
  })
  .get('/:id', async (c) => {
    const row = await findRow(c, c.req.param('id'));
    if (!row?.data) return c.json({ error: 'Not found' }, 404);
    const cv = JSON.parse(row.data);
    if (row.photo_key) {
      const photo = await c.env.PHOTOS.get(row.photo_key);
      // Without this the browser would store the CV as one that has no photo.
      if (!photo) throw new Error('The photo of a CV is missing');
      cv.photo = PHOTO_PREFIX + Buffer.from(await photo.arrayBuffer()).toString('base64');
    }
    return c.json(cv);
  })
  .put('/:id', bodyLimit({ maxSize: MAX_BODY }), async (c) => {
    const parsed = cvSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success || parsed.data.id !== c.req.param('id')) return c.json({ error: 'Not a valid CV' }, 400);
    const { photo, ...cv } = parsed.data;
    return writeCv(c, cv.id, cv.updatedAt, JSON.stringify(cv), photo);
  })
  .delete('/:id', async (c) => {
    const updatedAt = z.iso.datetime().safeParse(c.req.query('updatedAt'));
    if (!updatedAt.success) return c.json({ error: 'updatedAt is missing' }, 400);
    return writeCv(c, c.req.param('id'), updatedAt.data, null);
  });
