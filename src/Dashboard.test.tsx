// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Application } from './applications/schema';
import { sampleCv } from './cv/sample';
import { blankLetter } from './letters/schema';

// Runs the whole app against a real IndexedDB, so a reload reads only what was saved.
const openApp = async () => {
  cleanup();
  vi.resetModules(); // The storage module keeps its database connection.
  const { App } = await import('./App');
  render(<App />);
  await screen.findByRole('navigation', { name: 'Main' });
};
const storage = async () => {
  vi.resetModules();
  return import('./cv/storage');
};
const go = async (hash: string, heading: string) => {
  location.hash = hash;
  await screen.findByRole('heading', { level: 1, name: heading });
};
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const day = (n: number) => `2026-12-0${n}T10:00:00.000Z`;

const section = (name: string) => within(screen.getByRole('region', { name }));
const items = (name: string) =>
  section(name)
    .queryAllByRole('listitem')
    .map((item) => within(item).getByRole('link').textContent);
const counts = () =>
  section('Applications')
    .getAllByRole('listitem')
    .map((item) => item.textContent);
const boardCounts = () =>
  within(screen.getByRole('group', { name: 'Applications board' }))
    .getAllByRole('region')
    .map((column) => `${within(column).getByRole('heading', { level: 2 }).textContent} ${within(column).queryAllByRole('heading', { level: 3 }).length}`);

const application = (id: string, status: Application['status']): Application => ({
  id,
  company: 'Bayview',
  role: `Role ${id}`,
  url: '',
  status,
  notes: '',
  cvId: '',
  appliedOn: '',
  position: 1,
  updatedAt: day(1),
});

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('scrollTo', () => {});
  vi.stubGlobal('confirm', () => true);
  vi.stubGlobal('fetch', async () => new Response(null, { status: 401 }));
  // jsdom can lack the modal methods of dialogs.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
  location.hash = '';
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('shows a new user only the way to a first CV', async () => {
  await openApp();
  const main = within(screen.getByRole('main'));
  expect(main.getByRole('heading', { name: 'Dashboard' })).toBeTruthy();
  expect(main.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['#/cvs/new']);
  expect(main.queryByRole('region')).toBeNull();
});

it('shows the three newest CVs and letters, and the same counts as the board', async () => {
  const { saveCv, saveItem } = await storage();
  for (const n of [2, 4, 1, 3]) {
    await saveCv({ ...sampleCv('classic'), id: `cv-${n}`, title: `CV ${n}`, updatedAt: day(n) });
    await saveItem('letter', { ...blankLetter(''), id: `letter-${n}`, role: `Job ${n}`, updatedAt: day(n) });
  }
  await saveItem('application', application('a', 'applied'));
  await saveItem('application', application('b', 'applied'));
  await saveItem('application', application('c', 'hired'));
  await openApp();
  expect(items('Recent CVs')).toEqual(['CV 4', 'CV 3', 'CV 2']);
  expect(items('Recent cover letters')).toEqual(['Job 4', 'Job 3', 'Job 2']);
  expect(screen.getByRole('link', { name: 'CV 4' }).getAttribute('href')).toBe('#/cvs/cv-4');
  expect(screen.getByRole('link', { name: 'Job 4' }).getAttribute('href')).toBe('#/letters/letter-4');
  const shown = counts();
  expect(shown).toEqual(['Applied 2', 'Interview 0', 'Offer 0', 'Rejected 0', 'Hired 1']);
  await go('#/applications', 'Your applications');
  expect(boardCounts()).toEqual(shown);
});

it('follows edits, new items, moves and deletions', async () => {
  const { saveCv } = await storage();
  await saveCv({ ...sampleCv('classic'), id: 'old', title: 'Old CV', updatedAt: day(1) });
  await saveCv({ ...sampleCv('classic'), id: 'new', title: 'New CV', updatedAt: day(2) });
  await openApp();
  expect(items('Recent CVs')).toEqual(['New CV', 'Old CV']);

  await go('#/cvs', 'Your CVs');
  vi.stubGlobal('prompt', () => 'Renamed CV');
  click('Rename Old CV');
  await go('#/', 'Dashboard');
  expect(items('Recent CVs')).toEqual(['Renamed CV', 'New CV']);
  await go('#/cvs', 'Your CVs');
  // Cancel, Escape and the backdrop all keep the CV.
  for (const cancel of [
    () => click('Cancel'),
    (dialog: HTMLDialogElement) => dialog.close(), // What the browser does on Escape.
    (dialog: HTMLDialogElement) => fireEvent.click(dialog, { clientX: 5, clientY: 5 }), // jsdom gives the dialog no size.
  ]) {
    click('Delete New CV');
    const dialog = screen.getByRole<HTMLDialogElement>('alertdialog', { name: 'Delete CV' });
    expect(within(dialog).getByText(`Delete "New CV"? This can't be undone.`)).toBeTruthy();
    fireEvent.click(dialog, { clientX: 0, clientY: 0 }); // On the padding, so it stays open.
    expect(dialog.open).toBe(true);
    cancel(dialog);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.getByText('New CV')).toBeTruthy();
  }
  click('Delete New CV');
  click('Delete');
  await waitFor(() => expect(screen.queryByText('New CV')).toBeNull());

  await go('#/letters/new', 'Untitled cover letter');
  type('Job title', 'Web Developer');
  await screen.findByText('Saved on this device');

  await go('#/applications', 'Your applications');
  click('Add application');
  type('Job title', 'Web Intern');
  type('Company', 'Bayview');
  click('Save');
  fireEvent.change(await screen.findByLabelText('Move to… Web Intern at Bayview'), { target: { value: 'interview' } });
  await waitFor(() => expect(boardCounts()[1]).toBe('Interview 1'));

  await go('#/', 'Dashboard');
  const check = () => {
    expect(items('Recent CVs')).toEqual(['Renamed CV']);
    expect(items('Recent cover letters')).toEqual(['Web Developer']);
    expect(counts()).toEqual(['Applied 0', 'Interview 1', 'Offer 0', 'Rejected 0', 'Hired 0']);
  };
  check();
  await openApp();
  check();

  await go('#/applications', 'Your applications');
  click('Delete Web Intern at Bayview');
  await waitFor(() => expect(boardCounts()[1]).toBe('Interview 0'));
  await go('#/', 'Dashboard');
  expect(counts()[1]).toBe('Interview 0');
});

it('opens the form for a new application from the dashboard', async () => {
  const { saveCv } = await storage();
  await saveCv(sampleCv('classic'));
  await openApp();
  const main = within(screen.getByRole('main'));
  expect(main.getByRole('link', { name: 'Create new CV' }).getAttribute('href')).toBe('#/cvs/new');
  expect(main.getByRole('link', { name: 'Create cover letter' }).getAttribute('href')).toBe('#/letters/new');
  location.hash = main.getByRole('link', { name: 'Add application' }).getAttribute('href')!;
  await screen.findByRole('dialog', { name: 'Add application' });
  type('Job title', 'Web Intern');
  type('Company', 'Bayview');
  click('Save');
  await screen.findByRole('listitem', { name: 'Web Intern at Bayview' });
  await waitFor(() => expect(location.hash).toBe('#/applications'));
  expect(screen.queryByRole('dialog')).toBeNull();
  await go('#/', 'Dashboard');
  expect(counts()[0]).toBe('Applied 1');
});

it('marks the open section, and keeps the navigation on every page', async () => {
  const { saveCv } = await storage();
  await saveCv({ ...sampleCv('classic'), id: 'one', title: 'Web CV' });
  await openApp();
  for (const [hash, heading, name] of [
    ['#/', 'Dashboard', 'Dashboard'],
    ['#/cvs', 'Your CVs', 'CVs'],
    ['#/cvs/one', 'Web CV', 'CVs'],
    ['#/cvs/new', 'Pick a layout for your CV', 'CVs'],
    ['#/applications', 'Your applications', 'Applications'],
    ['#/letters', 'Your cover letters', 'Cover letters'],
    ['#/letters/new', 'Untitled cover letter', 'Cover letters'],
    ['#/settings', 'Settings', 'Settings'],
  ] as const) {
    await go(hash, heading);
    const links = within(screen.getByRole('navigation', { name: 'Main' })).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(['Dashboard', 'CVs', 'Applications', 'Cover letters', 'Settings']);
    expect(links.filter((link) => link.hasAttribute('aria-current')).map((link) => link.textContent)).toEqual([name]);
  }
});

// jsdom has no layout, so this applies the rules of the real stylesheet for one window width.
it.each([
  [360, '0px', 'row', 'fixed', 'none'],
  [767, '0px', 'row', 'fixed', 'none'],
  [768, '96px', 'column', 'fixed', 'flex'],
  [1280, '240px', 'column', 'static', 'flex'],
])('lays out the navigation at %ipx', async (width, sidebar, direction, position, inEditor) => {
  const applies = (media: string) =>
    [...media.matchAll(/\((min|max)-width: ([\d.]+)px\)/g)].every(([, side, value]) =>
      side === 'min' ? width >= Number(value) : width <= Number(value),
    );
  const sheet = document.createElement('style');
  sheet.textContent = readFileSync('src/app.css', 'utf8');
  document.head.append(sheet);
  const flat = [...sheet.sheet!.cssRules].flatMap((rule) =>
    rule instanceof CSSMediaRule ? (applies(rule.conditionText) ? [...rule.cssRules] : []) : [rule],
  );
  sheet.textContent = flat.map((rule) => rule.cssText).join('\n');
  try {
    const { saveCv } = await storage();
    await saveCv({ ...sampleCv('classic'), id: 'one', title: 'Web CV' });
    await openApp();
    const style = (selector: string) => getComputedStyle(document.querySelector(selector)!);
    expect(style('.shell').getPropertyValue('--sidebar')).toBe(sidebar);
    expect(style('.site-nav').flexDirection || 'row').toBe(direction);
    expect(style('.site-nav').position).toBe(position);
    expect(style('.site-nav').display).toBe('flex');
    await go('#/cvs/one', 'Web CV');
    expect(style('.site-nav').display).toBe(inEditor);
  } finally {
    sheet.remove();
  }
});
