import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { auth, type AppEnv } from './auth';
import { cvs } from './cvs';
import { interview } from './interview';

const app = new Hono<AppEnv>();

app.use(async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store');
});
app.route('/', auth);
app.route('/api/cvs', cvs);
app.route('/api/interview', interview);
app.notFound((c) => c.json({ error: 'Not found' }, 404));
app.onError((error, c) => {
  if (error instanceof HTTPException) return error.getResponse();
  console.error(error);
  return c.json({ error: 'Something went wrong' }, 500);
});

export default app;
