import type { CvData } from './schema';

export interface Entry {
  id: string;
  title: string;
  subtitle: string;
  dates: string;
  lines: string[];
  href?: string;
}

export type Section = { key: string; title: string; side: boolean } & (
  | { kind: 'text'; lines: string[] }
  | { kind: 'entries'; entries: Entry[] }
  | { kind: 'list'; items: string[] }
);

export interface Contact {
  key: string;
  text: string;
  href?: string;
}

const join = (parts: string[], separator: string) =>
  parts.map((part) => part.trim()).filter(Boolean).join(separator);

const toLines = (value: string) =>
  value
    .split('\n')
    .map((line) => line.replace(/^\s*[-•*]\s+/, '').trim())
    .filter(Boolean);

/** Returns a clickable URL only for http, https and mailto. */
export function safeHref(raw: string): string | undefined {
  const value = raw.trim();
  if (!value) return undefined;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`);
  } catch {
    return undefined;
  }
  if (url.protocol === 'mailto:') return url.href;
  const isWeb = url.protocol === 'http:' || url.protocol === 'https:';
  return isWeb && url.hostname.includes('.') ? url.href : undefined;
}

export function getContacts(data: CvData): Contact[] {
  const email = data.email.trim();
  return [
    { key: 'email', text: email, href: email.includes('@') ? safeHref(`mailto:${email}`) : undefined },
    { key: 'phone', text: data.phone.trim() },
    { key: 'address', text: data.address.trim() },
    ...data.links.map((link) => ({
      key: link.id,
      text: join([link.label, link.url], ': '),
      href: safeHref(link.url),
    })),
  ].filter((contact) => contact.text);
}

// Characters in the bundled Inter files, the last fallback for every CV font.
const UNSUPPORTED =
  /[^ -~ -ňŊ-ǃǅ-ɏ̣̀́̃̄̈̉Ḁ-ẛẝ-ẟỲ-ỿ  ​–—‘-‚“-„†•…′″‹›⁄₠-₯₱-₵₸-₺₼-₿ℓ™↑↓−]/gu;

/** Characters the PDF would print wrongly, such as emoji. */
export const unsupportedCharacters = (data: CvData) => [...new Set(JSON.stringify(data).match(UNSUPPORTED))];

/** Ordered, non-empty sections. Both the preview and the PDF render from this. */
export function getSections(data: CvData): Section[] {
  const entries = (list: Entry[]) =>
    list.filter((entry) => entry.title || entry.subtitle || entry.dates || entry.lines.length);

  const sections: Section[] = [
    { key: 'summary', title: 'Profile', side: false, kind: 'text', lines: toLines(data.summary) },
    {
      key: 'experience',
      title: 'Experience',
      side: false,
      kind: 'entries',
      entries: entries(
        data.experience.map((item) => ({
          id: item.id,
          title: item.role.trim(),
          subtitle: join([item.company, item.location], ', '),
          dates: join([item.start, item.end], ' – '),
          lines: toLines(item.description),
        })),
      ),
    },
    {
      key: 'education',
      title: 'Education',
      side: false,
      kind: 'entries',
      entries: entries(
        data.education.map((item) => ({
          id: item.id,
          title: item.degree.trim(),
          subtitle: join([item.school, item.location], ', '),
          dates: join([item.start, item.end], ' – '),
          lines: toLines(item.description),
        })),
      ),
    },
    {
      key: 'projects',
      title: 'Projects',
      side: false,
      kind: 'entries',
      entries: entries(
        data.projects.map((item) => ({
          id: item.id,
          title: item.name.trim(),
          subtitle: item.url.trim(),
          dates: '',
          lines: toLines(item.description),
          href: safeHref(item.url),
        })),
      ),
    },
    {
      key: 'skills',
      title: 'Skills',
      side: true,
      kind: 'list',
      items: data.skills.map((skill) => skill.name.trim()).filter(Boolean),
    },
    {
      key: 'certifications',
      title: 'Certifications',
      side: true,
      kind: 'entries',
      entries: entries(
        data.certifications.map((item) => ({
          id: item.id,
          title: item.name.trim(),
          subtitle: item.issuer.trim(),
          dates: item.date.trim(),
          lines: [],
        })),
      ),
    },
  ];

  return sections.filter((section) => {
    if (section.kind === 'text') return section.lines.length > 0;
    if (section.kind === 'list') return section.items.length > 0;
    return section.entries.length > 0;
  });
}
