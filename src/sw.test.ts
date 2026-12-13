import { readFileSync } from 'node:fs';
import { beforeEach, expect, it } from 'vitest';

// Runs the real service worker file with a small cache and network.
let store: Map<string, Response>;
let network: (path: string) => Response;
let listeners: Record<string, (event: any) => void>;

const page = (asset: string) => new Response(`<script src="/assets/${asset}"></script>`, { headers: { 'Content-Type': 'text/html' } });
const script = (text: string) => new Response(text, { headers: { 'Content-Type': 'text/javascript' } });
const offline = () => {
  throw new TypeError('Failed to fetch');
};
const keyOf = (request: string | { url: string }) =>
  new URL(typeof request === 'string' ? request : request.url, 'https://cvstack.test').pathname;

const dispatch = async (type: string, request?: { method?: string; mode?: string; url: string }) => {
  const waits: Promise<unknown>[] = [];
  let answer: Promise<Response> | undefined;
  listeners[type]!({
    request: request && { method: 'GET', mode: 'cors', ...request },
    waitUntil: (work: Promise<unknown>) => waits.push(work),
    respondWith: (response: Promise<Response>) => (answer = response),
  });
  const response = await answer;
  await Promise.all(waits);
  return response;
};
const visit = (path: string, mode = 'cors', method = 'GET') =>
  dispatch('fetch', { url: `https://cvstack.test${path}`, mode, method });

beforeEach(async () => {
  store = new Map();
  listeners = {};
  const match = async (request: string) => store.get(keyOf(request))?.clone();
  const cache = { match, put: async (request: string, response: Response) => void store.set(keyOf(request), response) };
  const caches = { open: async () => cache, match, delete: async () => store.clear() };
  const self = {
    location: { origin: 'https://cvstack.test' },
    skipWaiting: () => {},
    clients: { claim: async () => {} },
    addEventListener: (type: string, listener: (event: any) => void) => (listeners[type] = listener),
  };
  new Function('self', 'caches', 'fetch', readFileSync('public/sw.js', 'utf8'))(self, caches, async (request: string) =>
    network(keyOf(request)),
  );
  network = (path) => (path === '/' ? page('one.js') : script('one'));
  await dispatch('install');
});

it('serves the page and its files offline', async () => {
  network = offline;
  expect(await (await visit('/', 'navigate'))!.text()).toContain('one.js');
  expect(await (await visit('/assets/one.js'))!.text()).toBe('one');
});

it('leaves the API, the sign-in and other sites to the browser', async () => {
  expect(await visit('/api/cvs')).toBeUndefined();
  expect(await visit('/api/auth/google', 'navigate')).toBeUndefined();
  expect(await visit('/assets/one.js', 'cors', 'POST')).toBeUndefined();
  expect(await dispatch('fetch', { url: 'https://example.com/assets/one.js' })).toBeUndefined();
});

it('replaces the files after a new release', async () => {
  network = (path) => (path === '/' ? page('two.js') : script('two'));
  expect(await (await visit('/', 'navigate'))!.text()).toContain('two.js');
  expect([...store.keys()].sort()).toEqual(['/', '/assets/two.js']);
});

it('never stores a page as a script', async () => {
  network = () => page('one.js');
  await visit('/assets/missing.js');
  expect(store.has('/assets/missing.js')).toBe(false);
});

it('keeps the old release when a file of the new one cannot load', async () => {
  network = (path) => (path === '/' ? page('two.js') : new Response(null, { status: 500 }));
  await visit('/', 'navigate');
  network = offline;
  expect(await (await visit('/', 'navigate'))!.text()).toContain('one.js');
  expect(await (await visit('/assets/one.js'))!.text()).toBe('one');
});
