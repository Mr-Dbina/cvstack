import { describe, expect, it } from 'vitest';
import { cvSchema, DEFAULT_THEMES, emptyCv, hexColor, switchTemplate } from './schema';
import { sampleCv } from './sample';
import { getContacts, getSections, safeHref, unsupportedCharacters } from './sections';
import { loadCv, saveCv } from './storage';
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

it('finds characters the PDF cannot print', () => {
  const { data } = emptyCv('classic');
  expect(unsupportedCharacters({ ...data, summary: 'Peña “₱500” – a\tb\nc' })).toEqual([]);
  expect(unsupportedCharacters({ ...data, summary: '🚀 a → b 🚀', headline: '漢' })).toEqual(['漢', '🚀', '→']);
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
    expect(contrastWarnings({ ...DEFAULT_THEMES.classic, boxBackground: '#14181F' })).toHaveLength(3);
  });
});

describe('storage', () => {
  it('round-trips', () => {
    const storage = memoryStorage();
    const cv = sampleCv('classic');
    saveCv(cv, storage);
    expect(loadCv(storage)).toEqual(cv);
  });

  it.each(['{broken', '{"id":"old-shape"}'])('backs up unreadable data %s', (raw) => {
    const storage = memoryStorage();
    storage.setItem('cvstack.cv', raw);
    expect(loadCv(storage)).toBeNull();
    expect(storage.length).toBe(1);
    expect(storage.key(0)).toMatch(/^cvstack\.cv\.backup-/);
    expect(storage.getItem(storage.key(0)!)).toBe(raw);
  });
});
