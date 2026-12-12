// Run with KEEP_PDF=<folder> to keep the files for visual inspection.
import { writeFileSync } from 'node:fs';
import { getDocument, VerbosityLevel } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { beforeAll, describe, expect, it } from 'vitest';
import { sampleCv } from '../cv/sample';
import { FONT_NAMES, type Cv } from '../cv/schema';
import { registerPdfFonts, renderPdf } from './CvPdf';

const LONG_EMAIL = 'maria.cristina.santos-delacruz.2026@students.example-university.edu.ph';

function longCv(templateId: Cv['templateId']): Cv {
  const cv = sampleCv(templateId);
  const job = cv.data.experience[0]!;
  return {
    ...cv,
    data: {
      ...cv.data,
      email: LONG_EMAIL,
      experience: Array.from({ length: 9 }, (_, i) => ({
        ...job,
        id: `x${i}`,
        role: `Role${i}`,
        description: `FIRST${i} ${job.description} LAST${i}`,
      })),
    },
  };
}

async function read(cv: Cv, name: string) {
  const { blob, pageCount } = await renderPdf(cv);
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
  return { pages, text: pages.join(' ').replace(/\s+/g, ' '), width, height };
}

beforeAll(() => registerPdfFonts((url) => process.cwd() + url));

describe.each(['classic', 'sidebar'] as const)('%s PDF', (templateId) => {
  it('has selectable text in reading order', async () => {
    const { pages, text } = await read(sampleCv(templateId), `${templateId}-sample`);
    expect(pages).toHaveLength(1);
    const order = ['Mariel Santos', 'Profile', 'Experience', 'Education', 'Projects', 'Skills', 'Certifications'];
    const positions = order.map((word) => text.indexOf(word));
    expect(positions).not.toContain(-1);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(text).toContain('mariel.santos@example.com');
  });

  it('keeps entries whole across pages', async () => {
    const { pages, text } = await read(longCv(templateId), `${templateId}-long`);
    expect(pages.length).toBeGreaterThan(1);
    for (let i = 0; i < 9; i++) {
      const page = pages.find((content) => content.includes(`Role${i}`));
      expect(page).toContain(`FIRST${i}`);
      expect(page).toContain(`LAST${i}`);
    }
    expect(text.replaceAll(' ', '')).toContain(LONG_EMAIL);
  });

  it('splits an entry taller than a page without losing text', async () => {
    const cv = sampleCv(templateId);
    const words = Array.from({ length: 1500 }, (_, i) => `w${i}`);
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
