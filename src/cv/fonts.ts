import { FONT_NAMES } from './schema';

// WOFF, not WOFF2: react-pdf cannot read WOFF2.
const files = import.meta.glob<string>(
  '/node_modules/@fontsource/*/files/*-{latin,latin-ext}-{400,700}-normal.woff',
  { query: '?url', import: 'default', eager: true },
);

const familyOf = (font: string) => `CV ${font}`;

const subsets = (font: string) => [familyOf(font), `${familyOf(font)} Ext`];

/** Ends with Inter because Lato, Open Sans and Lora have no ₱, and react-pdf prints a wrong character instead. */
export const fontStack = (font: string) => [...new Set([...subsets(font), ...subsets('Inter')])];

export const fontFaces = FONT_NAMES.flatMap((font) => {
  const slug = font.toLowerCase().replaceAll(' ', '-');
  return (['latin', 'latin-ext'] as const).flatMap((subset) =>
    ([400, 700] as const).map((weight) => ({
      family: subsets(font)[subset === 'latin' ? 0 : 1]!,
      weight,
      url: files[`/node_modules/@fontsource/${slug}/files/${slug}-${subset}-${weight}-normal.woff`]!,
    })),
  );
});

/** Browsers download each file only when the preview first uses it. */
export function registerPreviewFonts() {
  for (const { family, weight, url } of fontFaces) {
    document.fonts.add(new FontFace(family, `url("${url}")`, { weight: String(weight), display: 'swap' }));
  }
}
