// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Application } from './schema';

// Runs the whole app against a real IndexedDB, so a reload reads only what was saved.
let signedIn = false;
let sent: { method: string; path: string; body: Application | null }[] = [];

const openApp = async () => {
  cleanup();
  vi.resetModules(); // The storage module keeps its database connection.
  const { App } = await import('../App');
  render(<App />);
  await screen.findByRole('link', { name: 'Applications' });
};

const column = (name: string) => screen.getByRole('region', { name });
const cardIn = (name: string, role: string) => within(column(name)).findByRole('listitem', { name: new RegExp(role) });
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

const addCard = async (role: string, company = 'Bayview') => {
  click('Add application');
  type('Job title', role);
  type('Company', company);
  click('Save');
  await cardIn('Applied', role);
};

beforeEach(() => {
  signedIn = false;
  sent = [];
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('scrollTo', () => {});
  vi.stubGlobal('confirm', () => true);
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    if (!signedIn) return new Response(null, { status: 401 });
    if (path === '/api/me') return Response.json({ id: 'user-1', email: 'user@example.com', name: 'User' });
    if (!init.method) return Response.json([]);
    sent.push({ method: init.method, path, body: init.body ? JSON.parse(String(init.body)) : null });
    return new Response(null, { status: 204 });
  });
  // jsdom can lack the modal methods of dialogs.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
  location.hash = '#/applications';
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('opens from the dashboard and shows the five columns', async () => {
  location.hash = '';
  await openApp();
  expect(screen.getByRole('link', { name: 'Applications' }).getAttribute('href')).toBe('#/applications');
  location.hash = '#/applications';
  await screen.findByRole('heading', { name: 'Your applications' });
  expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual([
    'Applied',
    'Interview',
    'Offer',
    'Rejected',
    'Hired',
  ]);
});

it('keeps every field of a new card after a reload', async () => {
  await openApp();
  click('Add application');
  type('Job title', ' Web Intern ');
  type('Company', 'Bayview');
  type('Status', 'applied');
  type('Date applied', '2026-12-01');
  type('Link', 'bayview.example/jobs/1');
  type('Notes', 'Ask about the laptop');
  click('Save');
  await cardIn('Applied', 'Web Intern');

  await openApp();
  const card = within(await cardIn('Applied', 'Web Intern at Bayview'));
  expect(card.getByText('Dec 1, 2026')).toBeTruthy();
  expect(card.getByText('Ask about the laptop')).toBeTruthy();
  expect(card.getByRole('link').getAttribute('href')).toBe('https://bayview.example/jobs/1');
});

it('moves a card with its menu, keeps focus on the menu, and keeps the move after a reload', async () => {
  await openApp();
  await addCard('Web Intern');
  type('Move to… Web Intern at Bayview', 'interview');
  await cardIn('Interview', 'Web Intern');
  expect(within(column('Applied')).queryByRole('listitem')).toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Move to… Web Intern at Bayview')));

  await openApp();
  await cardIn('Interview', 'Web Intern');
  expect(within(column('Applied')).queryByRole('listitem')).toBeNull();
});

it('puts a moved card at the end of its new column', async () => {
  await openApp();
  await addCard('First');
  await addCard('Second');
  type('Move to… Second at Bayview', 'offer');
  await cardIn('Offer', 'Second');
  type('Move to… First at Bayview', 'offer');
  await cardIn('Offer', 'First');

  await openApp();
  const cards = within(column('Offer')).getAllByRole('listitem');
  expect(cards.map((card) => within(card).getByRole('heading').textContent)).toEqual(['Second', 'First']);
});

it('moves a card that is dropped on another column', async () => {
  await openApp();
  await addCard('Web Intern');
  const data = new Map<string, string>();
  const dataTransfer = {
    setData: (key: string, value: string) => data.set(key, value),
    getData: (key: string) => data.get(key) ?? '',
    get types() {
      return [...data.keys()];
    },
  };
  fireEvent.dragStart(await cardIn('Applied', 'Web Intern'), { dataTransfer });
  expect(fireEvent.dragOver(column('Hired'), { dataTransfer })).toBe(false); // False means the drop is allowed.
  fireEvent.drop(column('Hired'), { dataTransfer });
  await cardIn('Hired', 'Web Intern');
});

it('keeps an edited card after a reload', async () => {
  await openApp();
  await addCard('Web Intern');
  click('Edit Web Intern at Bayview');
  expect(screen.getByLabelText<HTMLInputElement>('Company').value).toBe('Bayview');
  type('Job title', 'Web Developer');
  type('Status', 'offer');
  click('Save');
  await cardIn('Offer', 'Web Developer');

  await openApp();
  await cardIn('Offer', 'Web Developer at Bayview');
  expect(screen.queryByText('Web Intern')).toBeNull();
});

it('deletes a card only after the user confirms', async () => {
  await openApp();
  await addCard('Web Intern');
  vi.stubGlobal('confirm', () => false);
  click('Delete Web Intern at Bayview');
  await cardIn('Applied', 'Web Intern');
  vi.stubGlobal('confirm', () => true);
  click('Delete Web Intern at Bayview');
  await waitFor(() => expect(screen.queryByText('Web Intern')).toBeNull());

  await openApp();
  expect(screen.queryByText('Web Intern')).toBeNull();
});

it('does not turn a script address into a link', async () => {
  await openApp();
  click('Add application');
  type('Job title', 'Web Intern');
  type('Company', 'Bayview');
  type('Link', 'javascript:alert(1)');
  click('Save');
  expect(within(await cardIn('Applied', 'Web Intern')).queryByRole('link')).toBeNull();
});

it('keeps the form open when the browser cannot save', async () => {
  await openApp();
  const alert = vi.fn();
  vi.stubGlobal('alert', alert);
  click('Add application');
  type('Job title', 'Web Intern');
  type('Company', 'Bayview');
  const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
    throw new DOMException('Full', 'QuotaExceededError');
  });
  click('Save');
  await waitFor(() => expect(alert).toHaveBeenCalledOnce());
  put.mockRestore();
  expect(screen.getByLabelText<HTMLInputElement>('Job title').value).toBe('Web Intern');
  click('Save');
  await cardIn('Applied', 'Web Intern');
});

it('sends a moved card to the account', async () => {
  signedIn = true;
  await openApp();
  await addCard('Web Intern');
  type('Move to… Web Intern at Bayview', 'hired');
  await cardIn('Hired', 'Web Intern');
  await waitFor(() => expect(sent.at(-1)?.body?.status).toBe('hired'), { timeout: 10_000 });
  expect(sent.at(-1)).toMatchObject({ method: 'PUT', path: expect.stringMatching(/^\/api\/applications\//) });
});

it('adds a card from a column, and counts it', async () => {
  await openApp();
  click('Add to Interview');
  expect(screen.getByLabelText<HTMLSelectElement>('Status').value).toBe('interview');
  type('Job title', 'Web Intern');
  type('Company', 'Bayview');
  click('Save');
  await cardIn('Interview', 'Web Intern');
  expect(screen.getByRole('list', { name: 'Summary' }).textContent).toBe('Total: 1Active: 1Interviews: 1');
});

it('shows the tab of a card after it moves', async () => {
  await openApp();
  const tab = (name: RegExp) => within(screen.getByRole('group', { name: 'Columns' })).getByRole('button', { name });
  expect(tab(/Applied/).getAttribute('aria-pressed')).toBe('true');
  await addCard('Web Intern');
  type('Move to… Web Intern at Bayview', 'offer');
  await waitFor(() => expect(tab(/Offer 1/).getAttribute('aria-pressed')).toBe('true'));
  expect(column('Offer').dataset.active).toBe('true');
  expect(column('Applied').dataset.active).toBe('false');
});

it('keeps a card from the removed Favourites column', async () => {
  vi.resetModules();
  const { saveItem } = await import('../cv/storage');
  const old = {
    id: 'old',
    company: 'Bayview',
    role: 'Web Intern',
    url: '',
    status: 'favourites',
    notes: 'Ask about the laptop',
    cvId: '',
    appliedOn: '',
    position: 1,
    updatedAt: '2026-12-01T10:00:00.000Z',
  };
  await saveItem('application', old as unknown as Application);
  await openApp();
  expect(within(await cardIn('Applied', 'Web Intern')).getByText('Ask about the laptop')).toBeTruthy();
});
