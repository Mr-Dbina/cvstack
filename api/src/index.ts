import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';
import { applicationSchema } from '../../src/applications/schema';
import { letterSchema } from '../../src/letters/schema';
import { auth, type AppEnv } from './auth';
import { cvs } from './cvs';
import { events } from './events';
import { generate } from './generate';
import { interview } from './interview';
import { itemRoutes } from './items';

const app = new Hono<AppEnv>();

app.use(async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store');
});
// The site itself uses the Vercel proxy, which needs no CORS. The session cookie is SameSite=Lax, so it only works there.
app.use(
  cors({
    origin: 'https://cvstack-beryl.vercel.app',
    credentials: true,
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE'],
    allowHeaders: ['Content-Type', 'X-User-Id'],
  }),
);
app.route('/', auth);
app.route('/api/cvs', cvs);
app.route('/api/applications', itemRoutes('applications', applicationSchema));
app.route('/api/cover-letters', itemRoutes('cover_letters', letterSchema));
app.route('/api/events', events);
app.route('/api/generate', generate);
app.route('/api/interview', interview);
app.notFound((c) => c.json({ error: 'Not found' }, 404));
app.onError((error, c) => {
  if (error instanceof HTTPException) return error.getResponse();
  console.error(error);
  return c.json({ error: 'Something went wrong' }, 500);
});

export default app;
