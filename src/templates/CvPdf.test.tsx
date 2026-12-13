// Run with KEEP_PDF=<folder> to keep the files for visual inspection.
import { writeFileSync } from 'node:fs';
import { getDocument, OPS, VerbosityLevel } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { beforeAll, describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { sampleCv } from '../cv/sample';
import { FONT_NAMES, type Cv } from '../cv/schema';
import { registerPdfFonts, renderPdf } from './CvPdf';
import { Preview } from './Preview';

const LONG_EMAIL = 'maria.cristina.santos-delacruz.2026@students.example-university.edu.ph';

function longCv(templateId: Cv['templateId'], jobs: number): Cv {
  const cv = sampleCv(templateId);
  const job = cv.data.experience[0]!;
  return {
    ...cv,
    data: {
      ...cv.data,
      email: LONG_EMAIL,
      experience: Array.from({ length: jobs }, (_, i) => ({
        ...job,
        id: `x${i}`,
        role: `Role${i}`,
        description: `FIRST${i} ${job.description} LAST${i}`,
      })),
    },
  };
}

async function read(cv: Cv, name: string, letter?: string) {
  const { blob, pageCount, fit } = await renderPdf(cv, letter);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (process.env.KEEP_PDF) writeFileSync(`${process.env.KEEP_PDF}/${name}.pdf`, bytes);
  const doc = await getDocument({ data: bytes, verbosity: VerbosityLevel.ERRORS }).promise;
  expect(pageCount).toBe(doc.numPages);
  const pages: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const { items } = await (await doc.getPage(n)).getTextContent();
    pages.push(items.map((item) => ('str' in item ? item.str + (item.hasEOL ? ' ' : '') : '')).join(''));
  }
  const [, , width, height] = (await doc.getPage(1)).view;
  return { pages, text: pages.join(' ').replace(/\s+/g, ' '), width, height, fit };
}

beforeAll(() => registerPdfFonts((url) => process.cwd() + url));

const ORDER = ['Mariel Santos', 'Profile', 'Experience', 'Education', 'Projects', 'Skills', 'Certifications'];

describe.each([
  { templateId: 'classic', order: ORDER },
  { templateId: 'sidebar', order: ORDER },
  {
    templateId: 'centered',
    order: ['MARIEL SANTOS', 'PROFILE', 'EDUCATION', 'WORK EXPERIENCE', 'PROJECTS', 'ADDITIONAL', 'Skills:', 'Certifications:'],
  },
] as const)('$templateId PDF', ({ templateId, order }) => {
  it('has selectable text in reading order', async () => {
    const { pages, text, fit } = await read(sampleCv(templateId), `${templateId}-sample`);
    expect(pages).toHaveLength(1);
    expect(fit).toBe(1);
    const positions = order.map((word) => text.indexOf(word));
    expect(positions).not.toContain(-1);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(text).toContain('mariel.santos@example.com');
  });

  it.each(['A4', 'LETTER'] as const)('shrinks the text to fit one %s page', async (paperSize) => {
    const cv = { ...longCv(templateId, 6), paperSize };
    const { pages, text, fit } = await read(cv, `${templateId}-fitted-${paperSize}`);
    expect(pages).toHaveLength(1);
    expect(fit).toBeLessThan(1);
    expect(fit).toBeGreaterThan(0.7);
    for (let i = 0; i < 6; i++) expect(text).toContain(`LAST${i}`);
  });

  it('keeps entries whole across pages when the smallest text is still too long', async () => {
    const { pages, text, fit } = await read(longCv(templateId, 25), `${templateId}-long`);
    expect(pages.length).toBeGreaterThan(1);
    expect(fit).toBe(0.7);
    for (let i = 0; i < 25; i++) {
      const page = pages.find((content) => content.includes(`FIRST${i} `));
      expect(page).toContain(`Role${i}`);
      expect(page).toContain(`LAST${i}`);
    }
    expect(text.replaceAll(' ', '')).toContain(LONG_EMAIL);
  });

  it('splits an entry taller than a page without losing text', async () => {
    const cv = sampleCv(templateId);
    const words = Array.from({ length: 4000 }, (_, i) => `w${i}`);
    cv.data.experience[0]!.description = words.join(' ');
    const { pages, text } = await read(cv, `${templateId}-tall`);
    expect(pages.length).toBeGreaterThan(1);
    expect(words.filter((word) => !text.split(' ').includes(word))).toEqual([]);
  });

  it('renders an empty CV', async () => {
    const cv = sampleCv(templateId);
    const data = { ...cv.data, fullName: '', headline: '', email: '', phone: '', address: '', summary: '' };
    for (const key of ['links', 'experience', 'education', 'projects', 'skills', 'certifications'] as const) data[key] = [];
    expect((await read({ ...cv, data }, `${templateId}-empty`)).pages).toHaveLength(1);
  });
});

it('supports both paper sizes', async () => {
  const cv = sampleCv('classic');
  expect(await read(cv, 'a4')).toMatchObject({ width: expect.closeTo(595.28, 1), height: expect.closeTo(841.89, 1) });
  expect(await read({ ...cv, paperSize: 'LETTER' }, 'letter')).toMatchObject({ width: 612, height: 792 });
});

it.each(FONT_NAMES)('renders accents and the peso sign in %s', async (font) => {
  const cv = sampleCv('classic');
  const name = 'José Peña ₱500 Łódź';
  const { text } = await read({ ...cv, theme: { ...cv.theme, font }, data: { ...cv.data, fullName: name } }, `font-${font}`);
  expect(text).toContain(name);
});

describe.each(['classic', 'sidebar', 'centered'] as const)('cover letter with a %s CV', (templateId) => {
  const body = 'Dear Hiring Manager,\n\nI built an order form.\n\nSincerely,\nMariel Santos';

  it('has the CV header and the letter as selectable text, the same as in the preview', async () => {
    const cv = { ...sampleCv(templateId), paperSize: 'LETTER' as const };
    const { pages, text, width } = await read(cv, `letter-${templateId}`, body);
    expect(pages).toHaveLength(1);
    expect(width).toBe(612);
    expect(text).toMatch(/^Mariel Santos.*mariel\.santos@example\.com.*Dear Hiring Manager,.*order form\..*Sincerely,.*Mariel Santos/);
    expect(text).not.toContain('Experience');
    const preview = renderToStaticMarkup(<Preview cv={cv} letter={body} />).replace(/<[^>]+>/g, '');
    expect(text.replace(/\s+/g, '')).toBe(preview.replace(/\s+/g, ''));
  });

  it('shrinks a long letter to one page and loses no text', async () => {
    const words = Array.from({ length: 1300 }, (_, i) => `w${i}`);
    const { pages, text, fit } = await read(sampleCv(templateId), `letter-long-${templateId}`, words.join(' '));
    expect(pages).toHaveLength(1);
    expect(fit).toBeLessThan(1);
    expect(words.filter((word) => !text.split(' ').includes(word))).toEqual([]);
  });
});

describe('photo', () => {
  const photo =
    'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD8qqKKKAP/2Q==';
  const contactTop = async (cv: Cv) => {
    const { blob } = await renderPdf(cv);
    const doc = await getDocument({ data: new Uint8Array(await blob.arrayBuffer()), verbosity: VerbosityLevel.ERRORS }).promise;
    const page = await doc.getPage(1);
    const item = (await page.getTextContent()).items.find((candidate) => 'str' in candidate && candidate.str === 'Contact');
    const { fnArray } = await page.getOperatorList();
    return { top: item && 'transform' in item ? (item.transform[5] as number) : NaN, hasImage: fnArray.includes(OPS.paintImageXObject) };
  };

  it('sits above the contacts in the sidebar and leaves no gap when removed', async () => {
    const cv = sampleCv('sidebar');
    const without = await contactTop({ ...cv, photo: undefined });
    const withPhoto = await contactTop({ ...cv, photo });
    expect(without.hasImage).toBe(false);
    expect(withPhoto.hasImage).toBe(true);
    expect(without.top - withPhoto.top).toBeCloseTo(142 + 16, 0);
    expect(renderToStaticMarkup(<Preview cv={{ ...cv, photo }} />)).toContain('alt="Photo of Mariel Santos"');
    expect(renderToStaticMarkup(<Preview cv={cv} />)).not.toContain('<img');
  });

  it.each(['classic', 'centered'] as const)('is hidden in %s', async (templateId) => {
    const cv = { ...sampleCv(templateId), photo };
    expect((await contactTop(cv)).hasImage).toBe(false);
    expect(renderToStaticMarkup(<Preview cv={cv} />)).not.toContain('<img');
  });
});

describe('centered template', () => {
  const previewText = (cv: Cv) => renderToStaticMarkup(<Preview cv={cv} />).replace(/<[^>]+>/g, '');
  // The PDF stores capitals as typed on the page, and both place spaces differently.
  const normalize = (text: string) => text.toUpperCase().replace(/\s+/g, '');

  it.each(['A4', 'LETTER'] as const)('has the same text in the preview and the %s PDF', async (paperSize) => {
    const cv = { ...sampleCv('centered'), paperSize };
    const { text } = await read(cv, `centered-${paperSize}`);
    expect(normalize(text)).toBe(normalize(previewText(cv)));
  });

  it('leaves a full line between the name and the job title', async () => {
    const { blob } = await renderPdf(sampleCv('centered'));
    const doc = await getDocument({ data: new Uint8Array(await blob.arrayBuffer()), verbosity: VerbosityLevel.ERRORS }).promise;
    const { items } = await (await doc.getPage(1)).getTextContent();
    const baseline = (text: string) => {
      const item = items.find((candidate) => 'str' in candidate && candidate.str.startsWith(text));
      return item && 'transform' in item ? (item.transform[5] as number) : NaN;
    };
    expect(baseline('MARIEL') - baseline('Junior')).toBeGreaterThan(12);
  });

  it('hides the headings of empty sections', async () => {
    const cv = sampleCv('centered');
    const data = { ...cv.data, summary: '', education: [], projects: [], skills: [], certifications: [] };
    const { text } = await read({ ...cv, data }, 'centered-partial');
    for (const content of [text, previewText({ ...cv, data }).toUpperCase()]) {
      expect(content).toContain('WORK EXPERIENCE');
      expect(content).not.toMatch(/PROFILE|EDUCATION|PROJECTS|ADDITIONAL/);
    }
  });

  it.each(FONT_NAMES)('renders accents and the peso sign in %s', async (font) => {
    const cv = sampleCv('centered');
    const name = 'José Peña ₱500 Łódź';
    const data = { ...cv.data, fullName: name, headline: name };
    const { text } = await read({ ...cv, theme: { ...cv.theme, font }, data }, `centered-font-${font}`);
    expect(text).toContain(name);
    expect(text).toContain(name.toUpperCase());
  });
});
