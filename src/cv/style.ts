import type { Cv, Theme } from './schema';

export const PAPER = {
  A4: { width: 595.28, height: 841.89 },
  LETTER: { width: 612, height: 792 },
} as const;

/** All measurements in points, shared by the preview and the PDF. */
export function cvMetrics({ theme, paperSize }: Pick<Cv, 'theme' | 'paperSize'>) {
  const size = (value: number) => value * theme.scale;
  return {
    paper: PAPER[paperSize],
    margin: 40,
    sideWidth: 186,
    sidePadding: 22,
    photo: 142, // The width between the side paddings.
    sectionGap: 16,
    entryGap: 9,
    paragraphGap: 10,
    lineHeight: 1.4,
    name: size(25),
    headline: size(12.5),
    heading: size(12.5),
    entryTitle: size(10.5),
    body: size(10),
    small: size(9.5),
    centered: {
      lineHeight: 1.2,
      name: size(16),
      heading: size(11),
      body: size(10.5),
      sectionGap: 13,
      entryGap: 11,
      bulletIndent: 14,
      detailIndent: 36,
      rightWidth: 200,
    },
  };
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

export function contrastRatio(a: string, b: string) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light! + 0.05) / (dark! + 0.05);
}

export interface ContrastWarning {
  role: string;
  background: string;
  ratio: number;
}

/** Text colors below 4.5:1 on the white page or on the box background. */
export function contrastWarnings(theme: Theme): ContrastWarning[] {
  const roles = { Text: theme.text, Headings: theme.heading, Accent: theme.accent };
  const backgrounds = { 'the page': '#FFFFFF', 'the box': theme.boxBackground };
  return Object.entries(roles).flatMap(([role, color]) =>
    Object.entries(backgrounds)
      .map(([background, hex]) => ({ role, background, ratio: contrastRatio(color, hex) }))
      .filter(({ ratio }) => ratio < 4.5),
  );
}
