import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cropSquare, dragCrop, photoError } from './photo';
import { cvSchema, DEFAULT_THEMES, duplicateCv, emptyCv, hexColor, switchTemplate } from './schema';
import { sampleCv } from './sample';
import { getCenteredSections, getContacts, getSections, linkName, safeHref, setLinkUrl, unsupportedCharacters } from './sections';
import { contrastRatio, contrastWarnings } from './style';

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key) => map.get(key) ?? null,
    key: (index) => [...map.keys()][index] ?? null,
    removeItem: (key) => void map.delete(key),
    setItem: (key, value) => void map.set(key, value),
  };
}

describe('schema', () => {
  it('accepts new and sample CVs', () => {
    expect(cvSchema.parse(emptyCv('classic')).templateId).toBe('classic');
    expect(cvSchema.safeParse(sampleCv('sidebar')).success).toBe(true);
  });

  it.each(['#12345', 'red', '#12345G', '#1234567', '#123456;x'])('rejects color %s', (value) => {
    expect(hexColor.safeParse(value).success).toBe(false);
  });

  it('switches default themes but keeps a customised one', () => {
    const cv = emptyCv('classic');
    expect(switchTemplate(cv, 'sidebar').theme).toEqual(DEFAULT_THEMES.sidebar);
    const custom = { ...cv, theme: { ...cv.theme, accent: '#AA0000' } };
    expect(switchTemplate(custom, 'sidebar').theme.accent).toBe('#AA0000');
  });
});

describe('links', () => {
  it.each(['javascript:alert(1)', ' JavaScript:alert(1)', 'java\nscript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'my site', ''])(
    'does not link %j',
    (value) => expect(safeHref(value)).toBeUndefined(),
  );

  it('links web and mail addresses', () => {
    expect(safeHref('linkedin.com/in/me')).toBe('https://linkedin.com/in/me');
    expect(safeHref('http://example.com')).toBe('http://example.com/');
    expect(safeHref('mailto:a@example.com')).toBe('mailto:a@example.com');
  });

  it.each([
    ['https://www.facebook.com/finixh9999/', 'Facebook'],
    ['m.facebook.com/someone', 'Facebook'],
    ['linkedin.com/in/me', 'LinkedIn'],
    ['HTTPS://GitHub.com/me', 'GitHub'],
    ['https://youtu.be/abc', 'YouTube'],
    ['https://notfacebook.com/me', 'Website'],
    ['https://facebook.com.example.com', 'Website'],
    ['mariel.example.com', 'Website'],
    ['facebook', ''],
    ['javascript:alert("facebook.com")', ''],
    ['mailto:me@facebook.com', ''],
    ['', ''],
  ])('names %j as %j', (url, name) => expect(linkName(url)).toBe(name));

  it('fills the link name until the user types their own', () => {
    const blank = { id: '1', label: '', url: '' };
    const facebook = setLinkUrl(blank, 'https://www.facebook.com/me');
    expect(facebook).toEqual({ id: '1', label: 'Facebook', url: 'https://www.facebook.com/me' });
    expect(setLinkUrl(facebook, 'github.com/me').label).toBe('GitHub');
    expect(setLinkUrl(facebook, '').label).toBe('');
    expect(setLinkUrl({ ...facebook, label: 'My page' }, 'github.com/me').label).toBe('My page');
  });

  it('keeps an unsafe link as plain text', () => {
    const { data } = emptyCv('classic');
    const contacts = getContacts({ ...data, links: [{ id: '1', label: 'Site', url: 'javascript:alert(1)' }] });
    expect(contacts).toEqual([{ key: '1', text: 'Site: javascript:alert(1)', href: undefined }]);
  });
});

describe('sections', () => {
  it('hides empty sections and blank entries', () => {
    const { data } = emptyCv('classic');
    expect(getSections(data)).toEqual([]);
    const blank = { id: '1', role: ' ', company: '', location: '', start: '', end: '', description: '\n' };
    expect(getSections({ ...data, experience: [blank], skills: [{ id: '2', name: ' ' }] })).toEqual([]);
  });

  it('strips typed bullets but not negative numbers', () => {
    const { data } = emptyCv('classic');
    const [section] = getSections({ ...data, summary: '- one\n• two\n\n-5 degrees' });
    expect(section).toMatchObject({ lines: ['one', 'two', '-5 degrees'] });
  });
});

describe('centered sections', () => {
  const { data } = sampleCv('centered');
  const job = data.experience[0]!;
  const firstEntry = (patch: Partial<typeof job>) => {
    const section = getCenteredSections({ ...emptyCv('centered').data, experience: [{ ...job, ...patch }] })[0]!;
    return section.kind === 'entries' ? section.entries[0]!.rows : null;
  };

  it('puts the place beside the employer and the dates beside the role', () => {
    const dates = 'January 2026 – April 2026';
    expect(firstEntry({})).toEqual([
      ['Bayview Print Shop', 'Legazpi City'],
      ['Web Development Intern', dates],
    ]);
    expect(firstEntry({ company: '', location: '' })).toEqual([['Web Development Intern', dates]]);
    expect(firstEntry({ company: '' })).toEqual([
      ['Web Development Intern', 'Legazpi City'],
      ['', dates],
    ]);
  });

  it('gives skills typed as "Group: items" their own labelled row', () => {
    const skills = ['React', 'Tools: Git, Figma', 'PHP'].map((name, i) => ({ id: `${i}`, name }));
    expect(getCenteredSections({ ...emptyCv('centered').data, skills })).toMatchObject([
      {
        title: 'Additional',
        rows: [
          { label: 'Skills', text: 'React, PHP' },
          { label: 'Tools', text: 'Git, Figma' },
        ],
      },
    ]);
  });
});

it('keeps typed content when switching through all templates', () => {
  const cv = { ...sampleCv('classic'), photo: 'data:image/jpeg;base64,AAAA' };
  const back = (['sidebar', 'centered', 'classic'] as const).reduce(switchTemplate, cv);
  expect(back).toEqual(cv);
  expect(cvSchema.safeParse(switchTemplate(cv, 'centered')).success).toBe(true);
});

it('finds characters the PDF cannot print', () => {
  const { data } = emptyCv('classic');
  expect(unsupportedCharacters({ ...data, summary: 'Peña “₱500” – a\tb\nc' })).toEqual([]);
  expect(unsupportedCharacters({ ...data, summary: '🚀 a → b 🚀', headline: '漢' })).toEqual(['漢', '🚀', '→']);
});

describe('photo', () => {
  const limit = 10 * 1024 * 1024;

  it.each(['image/jpeg', 'image/png', 'image/webp'])('accepts %s up to 10 MB', (type) => {
    expect(photoError({ type, size: limit })).toBeNull();
    expect(photoError({ type, size: limit + 1 })).toMatch(/too large.*10 MB/);
  });

  it.each(['image/gif', 'image/svg+xml', 'application/pdf', ''])('rejects type %j', (type) => {
    expect(photoError({ type, size: 1 })).toMatch(/file type.*10 MB/);
  });

  it('crops a square and keeps it inside the image', () => {
    const image = { width: 400, height: 200 };
    const centered = { zoom: 1, x: 0.5, y: 0.5 };
    expect(cropSquare(image, centered)).toEqual({ left: 100, top: 0, side: 200 });
    expect(cropSquare(image, { zoom: 2, x: 1, y: 1 })).toEqual({ left: 300, top: 100, side: 100 });
    // Dragging right shows more of the left side. There is no room to move up or down.
    expect(dragCrop(image, centered, 0.25, 0.25)).toEqual({ zoom: 1, x: 0.25, y: 0.5 });
    expect(dragCrop(image, centered, -9, 0).x).toBe(1);
  });

  it('only stores embedded JPEG photos', () => {
    const cv = emptyCv('sidebar');
    expect(cvSchema.safeParse({ ...cv, photo: 'https://example.com/me.jpg' }).success).toBe(false);
    expect(cvSchema.safeParse({ ...cv, photo: undefined }).success).toBe(true);
  });
});

describe('contrast', () => {
  it('matches known ratios around 4.5', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21);
    expect(contrastRatio('#767676', '#FFFFFF')).toBeGreaterThan(4.5);
    expect(contrastRatio('#777777', '#FFFFFF')).toBeLessThan(4.5);
  });

  it('defaults pass, and a dark box is reported', () => {
    expect(contrastWarnings(DEFAULT_THEMES.classic)).toEqual([]);
    expect(contrastWarnings(DEFAULT_THEMES.sidebar)).toEqual([]);
    expect(contrastWarnings(DEFAULT_THEMES.centered)).toEqual([]);
    expect(contrastWarnings({ ...DEFAULT_THEMES.classic, boxBackground: '#14181F' })).toHaveLength(3);
  });
});

describe('storage', () => {
  let store: typeof import('./storage');
  let old: Storage;
  const load = () => store.loadCvs(() => old);

  beforeEach(async () => {
    vi.unstubAllGlobals();
    vi.stubGlobal('indexedDB', new IDBFactory());
    vi.resetModules(); // The module keeps its database connection.
    store = await import('./storage');
    old = memoryStorage();
  });

  it('saves, changes, duplicates and deletes CVs', async () => {
    const cv = sampleCv('classic');
    const copy = duplicateCv(cv);
    expect(copy.title).toBe(`${cv.title} (copy)`);
    expect(copy.id).not.toBe(cv.id);
    await store.saveCv(cv);
    await store.saveCv(copy);
    await store.saveCv({ ...cv, title: 'Renamed' });
    expect((await load()).cvs).toHaveLength(2);
    expect((await load()).cvs).toContainEqual({ ...cv, title: 'Renamed' });
    await store.deleteCv(cv.id);
    expect(await load()).toEqual({ cvs: [copy], account: null, available: true });
  });

  it('moves the CV of an older version once', async () => {
    const cv = sampleCv('classic');
    old.setItem('cvstack.cv', JSON.stringify(cv));
    expect((await load()).cvs).toEqual([cv]);
    expect(old.length).toBe(0);
    expect((await load()).cvs).toEqual([cv]);
  });

  it('does not replace newer edits with the old copy', async () => {
    const cv = sampleCv('classic');
    await store.saveCv({ ...cv, title: 'Newer' });
    old.setItem('cvstack.cv', JSON.stringify(cv));
    expect((await load()).cvs.map(({ title }) => title)).toEqual(['Newer']);
  });

  it('keeps the old copy when the new storage is blocked', async () => {
    const cv = sampleCv('classic');
    old.setItem('cvstack.cv', JSON.stringify(cv));
    vi.stubGlobal('indexedDB', undefined);
    expect(await load()).toEqual({ cvs: [cv], account: null, available: false });
    expect(old.getItem('cvstack.cv')).toBe(JSON.stringify(cv));
    await expect(store.saveCv(cv)).rejects.toThrow();
  });

  it.each(['{broken', '{"id":"old-shape"}'])('backs up unreadable data %s', async (raw) => {
    old.setItem('cvstack.cv', raw);
    expect((await load()).cvs).toEqual([]);
    expect(old.length).toBe(1);
    expect(old.key(0)).toMatch(/^cvstack\.cv\.backup-/);
    expect(old.getItem(old.key(0)!)).toBe(raw);
  });
});
