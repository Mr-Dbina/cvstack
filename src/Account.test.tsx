// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { sampleCv } from './cv/sample';

const EMAIL = 'a.very.long.address@example.com';
/** The status of each path that does not work. */
let broken: Record<string, number> = {};
let signedIn = true;
let deletions = 0;

const openApp = async (hash: string) => {
  location.hash = hash;
  vi.resetModules(); // The storage module keeps its database connection.
  const storage = await import('./cv/storage');
  await storage.saveCv({ ...sampleCv('classic'), id: 'one', title: 'Web CV' });
  const { App } = await import('./App');
  render(<App />);
  await screen.findByRole('navigation', { name: 'Main' });
  return storage;
};
const pill = (text: string) => screen.findByText(text, { selector: '.sync-pill' });
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  broken = {};
  signedIn = true;
  deletions = 0;
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('scrollTo', () => {});
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    if (broken[path]) return new Response(null, { status: broken[path] });
    if (!signedIn) return new Response(null, { status: 401 });
    if (path === '/api/me' && init.method === 'DELETE') {
      deletions++;
      signedIn = false;
    } else if (path === '/api/me') return Response.json({ id: 'user-1', email: EMAIL, name: 'Ana Maria Cruz' });
    return init.method ? new Response(null, { status: 204 }) : Response.json([]);
  });
  // jsdom can lack the modal methods of dialogs.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('shows the account and explains a failed sync until it works again', async () => {
  broken['/api/cover-letters'] = 500;
  await openApp('#/');
  expect((await pill('Not synced')).title).toBe(
    'Some cover letters did not sync (error 500). Your changes are safe on this device.',
  );
  expect(screen.getByText('AC')).toBeTruthy();
  expect(screen.getByText(EMAIL).title).toBe(EMAIL);

  broken = {};
  click('Sync');
  expect((await pill('Synced')).title).toBe('');

  signedIn = false;
  click('Sync');
  expect((await pill('Not synced')).title).toMatch(/session has ended/);
  expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/api/auth/google');
});

it('puts the name before the link, and never fills in one from the other', async () => {
  await openApp('#/cvs/one');
  await screen.findByRole('heading', { level: 1, name: 'Web CV' });
  click('Add link');
  const link = within(screen.getByRole('group', { name: 'link 2' }));
  const [name, url] = link.getAllByRole<HTMLInputElement>('textbox');
  expect([name!.placeholder, url!.placeholder]).toEqual(['Facebook', 'https://facebook.com/yourprofile']);
  expect([link.getByLabelText('Name'), link.getByLabelText('Link')]).toEqual([name, url]);
  expect(screen.queryByText(/fills itself in/)).toBeNull();

  fireEvent.change(url!, { target: { value: 'https://github.com/ana' } });
  expect([url!.value, name!.value]).toEqual(['https://github.com/ana', '']);
  fireEvent.change(name!, { target: { value: 'Code' } });
  fireEvent.change(url!, { target: { value: 'https://facebook.com/ana' } });
  expect([url!.value, name!.value]).toEqual(['https://facebook.com/ana', 'Code']);
  const shown = await screen.findByRole('link', { name: 'Code: https://facebook.com/ana' });
  expect(shown.getAttribute('href')).toBe('https://facebook.com/ana');
});

it('deletes the account only after a confirmation, and clears the device', async () => {
  const storage = await openApp('#/settings');
  await pill('Synced');
  sessionStorage.setItem('cvstack.interview', 'x');
  click('Delete account');
  const dialog = screen.getByRole('dialog', { name: 'Delete your account?' });
  expect(dialog.textContent).toContain(EMAIL);
  click('Cancel');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(deletions).toBe(0);

  click('Delete account');
  broken['/api/me'] = 500;
  click('Delete everything');
  expect((await within(dialog).findByRole('alert')).textContent).toMatch(/could not be deleted/);
  expect((await storage.loadCvs()).cvs).toHaveLength(1);

  broken = {};
  click('Delete everything');
  await screen.findByText(/Your account and all its data were deleted/);
  expect(deletions).toBe(1);
  expect(screen.getByRole('link', { name: 'Sign in with Google' })).toBeTruthy();
  expect(screen.queryByText(EMAIL)).toBeNull();
  expect(await storage.loadCvs()).toMatchObject({ cvs: [], account: null });
  await waitFor(() => expect(sessionStorage.length).toBe(0));
});
