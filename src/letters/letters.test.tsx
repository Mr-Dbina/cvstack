// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { sampleCv } from '../cv/sample';
import type { Cv } from '../cv/schema';

const renderPdf = vi.hoisted(() => vi.fn());
vi.mock('../templates/CvPdf', () => ({ registerPdfFonts: () => {}, renderPdf }));

// Runs the whole app against a real IndexedDB, so a reload reads only what was saved.
let signedIn = false;
let sent: { method: string; path: string; body: any }[] = [];
let answer: () => Response | Promise<Response>;
const memoryStorage = () => {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
};
const cv: Cv = { ...sampleCv('centered'), title: 'Web CV' };

const openApp = async () => {
  cleanup();
  vi.resetModules(); // The storage module keeps its database connection.
  const { App } = await import('../App');
  render(<App />);
  await waitFor(() => expect(document.querySelector('h1')).toBeTruthy());
};
const addCv = async () => {
  vi.resetModules();
  await (await import('../cv/storage')).saveCv(cv);
};
const go = async (hash: string, heading: string) => {
  location.hash = hash;
  await screen.findByRole('heading', { level: 1, name: heading });
};
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const body = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Your letter' });
const saved = () => screen.findByText('Saved on this device');
const fillJob = () => {
  type('Job title', 'Web Developer');
  type('Company', 'Harbor');
};

beforeEach(async () => {
  signedIn = false;
  sent = [];
  answer = () => Response.json({ paragraphs: ['I built an order form.'] });
  renderPdf.mockReset().mockResolvedValue({ blob: new Blob(['pdf']), pageCount: 1, fit: 1 });
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('scrollTo', () => {});
  vi.stubGlobal('confirm', () => true);
  // jsdom can lack the modal methods of dialogs.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    if (path === '/api/generate/cover-letter') return answer();
    if (!signedIn) return new Response(null, { status: 401 });
    if (path === '/api/me') return Response.json({ id: 'user-1', email: 'user@example.com', name: 'User' });
    if (!init.method) return Response.json([]);
    sent.push({ method: init.method, path, body: init.body ? JSON.parse(String(init.body)) : null });
    return new Response(null, { status: 204 });
  });
  location.hash = '#/letters/new';
  await addCv();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('generates a letter from the newest CV, and keeps it and its edits after a reload', async () => {
  await openApp();
  expect(screen.getByLabelText<HTMLSelectElement>('CV').value).toBe(cv.id);
  fillJob();
  click('Generate with AI');
  await screen.findByText(/Your letter is ready/);
  expect(body().value).toBe('Dear Hiring Manager,\n\nI built an order form.\n\nSincerely,\nMariel Santos');
  fireEvent.change(body(), { target: { value: `${body().value}\nPS` } });
  await saved();

  await openApp();
  expect(location.hash).not.toBe('#/letters/new');
  expect(body().value).toMatch(/order form[^]*PS$/);
  const preview = within(screen.getByRole('article', { name: 'Cover letter preview' }));
  expect(preview.getByRole('heading', { name: 'Mariel Santos' })).toBeTruthy();
  expect(preview.getByText('mariel.santos@example.com')).toBeTruthy();
  expect(preview.getByText('I built an order form.')).toBeTruthy();
});

it.each([
  ['the quota', () => Response.json({ error: 'quota' }, { status: 429 }), /today's AI limit.*Here is an outline/],
  ['an outage', () => new Response('', { status: 503 }), /not available right now.*Here is an outline/],
  ['no connection', () => Promise.reject(new TypeError('offline')), /not available right now.*Here is an outline/],
])('opens an outline that can be exported after %s', async (_, response, text) => {
  const links: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    links.push(this.download);
  });
  URL.createObjectURL = () => 'blob:x';
  URL.revokeObjectURL = () => {};
  answer = response;
  await openApp();
  fillJob();
  click('Generate with AI');
  await screen.findByText(text);
  expect(body().value).toContain('the Web Developer position at Harbor');
  expect(body().value).toMatch(/Sincerely,\nMariel Santos$/);
  expect(screen.getByText(/Replace the text in \[brackets\]/)).toBeTruthy();
  click('Export PDF');
  await waitFor(() => expect(links).toEqual(['Mariel Santos Cover Letter Harbor.pdf']));
  expect(renderPdf).toHaveBeenLastCalledWith(expect.objectContaining({ id: cv.id }), body().value);
  vi.restoreAllMocks();
});

it('asks for a rating after an export, only once', async () => {
  vi.stubGlobal('localStorage', memoryStorage());
  signedIn = true;
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  URL.createObjectURL = () => 'blob:x';
  URL.revokeObjectURL = () => {};
  const events = () => sent.filter(({ path }) => path === '/api/events').map((event) => event.body);
  const exportCv = async () => {
    location.hash = `#/cvs/${cv.id}`;
    await openApp();
    expect(screen.queryByRole('region', { name: 'Rating' })).toBeNull();
    const before = events().length;
    click('Export PDF');
    await waitFor(() => expect(events().slice(before)).toEqual([{ name: 'cv_exported' }]));
  };

  await exportCv();
  click('4 stars');
  expect(events().at(-1)).toEqual({ name: 'rating_submitted', rating: 4 });
  expect(screen.getByText('Thanks for your rating.')).toBeTruthy();
  click('Close rating');
  expect(screen.queryByRole('region', { name: 'Rating' })).toBeNull();

  await exportCv();
  expect(screen.queryByRole('region', { name: 'Rating' })).toBeNull();
  vi.restoreAllMocks();
});

it('never replaces a written letter after a failure or without a yes', async () => {
  await openApp();
  fillJob();
  fireEvent.change(body(), { target: { value: 'My own words' } });
  vi.stubGlobal('confirm', () => false);
  click('Generate with AI');
  vi.stubGlobal('confirm', () => true);
  answer = () => new Response('', { status: 503 });
  click('Generate with AI');
  await screen.findByText(/Your letter did not change/);
  expect(body().value).toBe('My own words');
});

it('keeps edits made while the AI writes', async () => {
  let finish!: (response: Response) => void;
  answer = () => new Promise((resolve) => (finish = resolve));
  await openApp();
  fillJob();
  click('Generate with AI');
  await waitFor(() => expect(finish).toBeTruthy());
  type(/Job description/, 'Typed later');
  finish(Response.json({ paragraphs: ['Done'] }));
  await screen.findByText(/Your letter is ready/);
  expect(screen.getByLabelText<HTMLTextAreaElement>(/Job description/).value).toBe('Typed later');
  expect(body().value).toContain('Done');
});

it('keeps a letter and an application usable after their CV is deleted', async () => {
  await openApp();
  fillJob();
  click('Start from an outline');
  const letterHash = await waitFor(() => {
    expect(location.hash).not.toBe('#/letters/new');
    return location.hash;
  });

  await go('#/applications', 'Your applications');
  click('Add application');
  fillJob();
  type('CV you sent', cv.id);
  click('Save');
  expect((await screen.findByRole('link', { name: 'CV: Web CV' })).getAttribute('href')).toBe(`#/cvs/${cv.id}`);

  await go('#/cvs', 'Your CVs');
  click('Delete Web CV');
  click('Delete');
  await waitFor(() => expect(screen.queryByText('Web CV')).toBeNull());

  await openApp();
  await go('#/applications', 'Your applications');
  expect(await screen.findByText('The linked CV is no longer available')).toBeTruthy();
  expect(screen.queryByRole('link', { name: /^CV:/ })).toBeNull();
  click('Edit Web Developer at Harbor');
  expect(screen.getByLabelText<HTMLSelectElement>('CV you sent').selectedOptions[0]!.textContent).toBe('CV no longer available');
  type('CV you sent', '');
  click('Save');
  await waitFor(() => expect(screen.queryByText('The linked CV is no longer available')).toBeNull());

  await go(letterHash, 'Web Developer at Harbor');
  expect(body().value).toContain('Mariel Santos');
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Generate with AI' }).disabled).toBe(true);
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Export PDF' }).disabled).toBe(false);
});

it('lists letters, saves nothing for an untouched new one, and deletes after a yes', async () => {
  await openApp();
  await go('#/letters', 'Your cover letters');
  expect(screen.getByText('You have no cover letters yet')).toBeTruthy();
  await go('#/letters/new', 'Untitled cover letter');
  fillJob();
  await saved();
  await go('#/letters', 'Your cover letters');
  expect(screen.getByRole('link', { name: 'Web Developer at Harbor' })).toBeTruthy();
  click('Delete Web Developer at Harbor');
  const dialog = within(screen.getByRole('alertdialog', { name: 'Delete cover letter' }));
  expect(dialog.getByText(`Delete "Web Developer at Harbor"? This can't be undone.`)).toBeTruthy();
  click('Cancel');
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(screen.getByRole('link', { name: 'Web Developer at Harbor' })).toBeTruthy();
  click('Delete Web Developer at Harbor');
  click('Delete');
  await screen.findByText('You have no cover letters yet');
  await openApp();
  expect(screen.getByText('You have no cover letters yet')).toBeTruthy();
});

it('sends the letter to the account', async () => {
  signedIn = true;
  await openApp();
  fillJob();
  await waitFor(() => expect(sent.find(({ path }) => path.startsWith('/api/cover-letters/'))).toBeTruthy(), { timeout: 10_000 });
  expect(sent.at(-1)).toMatchObject({ method: 'PUT', body: { company: 'Harbor', cvId: cv.id } });
});
