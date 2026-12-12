import { z } from 'zod';

const text = z.string();
const id = z.string().min(1);
export const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const FONT_NAMES = [
  'Inter',
  'Source Sans 3',
  'Lato',
  'Roboto',
  'Open Sans',
  'Merriweather',
  'Lora',
  'EB Garamond',
] as const;

export const themeSchema = z.object({
  font: z.enum(FONT_NAMES),
  scale: z.number().min(0.85).max(1.2),
  text: hexColor,
  heading: hexColor,
  accent: hexColor,
  boxBackground: hexColor,
  borderColor: hexColor,
  borderWidth: z.number().min(0).max(4),
  borderStyle: z.enum(['solid', 'dashed', 'dotted']),
});

export const cvDataSchema = z.object({
  fullName: text,
  headline: text,
  email: text,
  phone: text,
  address: text,
  links: z.array(z.object({ id, label: text, url: text })),
  summary: text,
  experience: z.array(
    z.object({ id, role: text, company: text, location: text, start: text, end: text, description: text }),
  ),
  education: z.array(
    z.object({ id, degree: text, school: text, location: text, start: text, end: text, description: text }),
  ),
  projects: z.array(z.object({ id, name: text, url: text, description: text })),
  skills: z.array(z.object({ id, name: text })),
  certifications: z.array(z.object({ id, name: text, issuer: text, date: text })),
});

export const cvSchema = z.object({
  id,
  title: text,
  templateId: z.enum(['classic', 'sidebar', 'centered']),
  paperSize: z.enum(['A4', 'LETTER']),
  /** Cropped square. Only Sidebar shows it, the other templates keep it. */
  photo: z.string().startsWith('data:image/jpeg;base64,').optional(),
  data: cvDataSchema,
  theme: themeSchema,
  updatedAt: z.iso.datetime(),
});

export type Theme = z.infer<typeof themeSchema>;
export type CvData = z.infer<typeof cvDataSchema>;
export type Cv = z.infer<typeof cvSchema>;
export type TemplateId = Cv['templateId'];

export const DEFAULT_THEMES: Record<TemplateId, Theme> = {
  classic: {
    font: 'Source Sans 3',
    scale: 1,
    text: '#23272E',
    heading: '#14181F',
    accent: '#4A5260',
    boxBackground: '#FFFFFF',
    borderColor: '#14181F',
    borderWidth: 1,
    borderStyle: 'solid',
  },
  sidebar: {
    font: 'Lato',
    scale: 1,
    text: '#24303C',
    heading: '#17324D',
    accent: '#1F5FA8',
    boxBackground: '#E9EFF5',
    borderColor: '#A9BDD0',
    borderWidth: 1,
    borderStyle: 'solid',
  },
  centered: {
    font: 'EB Garamond',
    scale: 1,
    text: '#000000',
    heading: '#404040',
    accent: '#404040',
    boxBackground: '#FFFFFF',
    borderColor: '#000000',
    borderWidth: 1,
    borderStyle: 'solid',
  },
};

export function emptyCv(templateId: TemplateId): Cv {
  return {
    id: crypto.randomUUID(),
    title: 'My CV',
    templateId,
    paperSize: 'A4',
    data: {
      fullName: '',
      headline: '',
      email: '',
      phone: '',
      address: '',
      links: [],
      summary: '',
      experience: [],
      education: [],
      projects: [],
      skills: [],
      certifications: [],
    },
    theme: DEFAULT_THEMES[templateId],
    updatedAt: new Date().toISOString(),
  };
}

/** Keeps a customised theme; an untouched one follows the new template's defaults. */
export function switchTemplate(cv: Cv, templateId: TemplateId): Cv {
  const old = DEFAULT_THEMES[cv.templateId];
  const untouched = (Object.keys(old) as (keyof Theme)[]).every((key) => cv.theme[key] === old[key]);
  return { ...cv, templateId, theme: untouched ? DEFAULT_THEMES[templateId] : cv.theme };
}

/** Always later than the old time, so an edit wins the sync even when this device's clock is behind. */
export const nextTime = (old: string) => new Date(Math.max(Date.now(), Date.parse(old) + 1)).toISOString();

export const duplicateCv = (cv: Cv): Cv => ({
  ...cv,
  id: crypto.randomUUID(),
  title: `${cv.title} (copy)`,
  updatedAt: new Date().toISOString(),
});
