// Run with KEEP_PDF=<folder> to keep the files for visual inspection.
import { writeFileSync } from 'node:fs';
import { getDocument, VerbosityLevel } from 'pdfjs-dist/legacy/build/pdf.mjs';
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

async function read(cv: Cv, name: string) {
  const { blob, pageCount, fit } = await renderPdf(cv);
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
