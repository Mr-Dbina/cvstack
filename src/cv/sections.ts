import type { CvData } from './schema';

export interface Entry {
  id: string;
  title: string;
  subtitle: string;
  dates: string;
  lines: string[];
  href?: string;
  organization?: string;
  location?: string;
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

const PLATFORMS: Record<string, string> = {
  'facebook.com': 'Facebook',
  'fb.com': 'Facebook',
  'linkedin.com': 'LinkedIn',
  'github.com': 'GitHub',
  'gitlab.com': 'GitLab',
  'instagram.com': 'Instagram',
  'x.com': 'X',
  'twitter.com': 'X',
  'youtube.com': 'YouTube',
  'youtu.be': 'YouTube',
  'tiktok.com': 'TikTok',
  'behance.net': 'Behance',
  'dribbble.com': 'Dribbble',
  'medium.com': 'Medium',
  'stackoverflow.com': 'Stack Overflow',
  'threads.net': 'Threads',
  'threads.com': 'Threads',
  'wa.me': 'WhatsApp',
  't.me': 'Telegram',
};

/** The platform a web address belongs to, "Website" for other sites, empty when it is not a web address. */
export function linkName(url: string): string {
  const href = safeHref(url);
  const host = href && new URL(href).hostname;
  if (!host) return '';
  const domain = Object.keys(PLATFORMS).find((known) => host === known || host.endsWith(`.${known}`));
  return domain ? PLATFORMS[domain]! : 'Website';
}

/** Names the link after its platform, unless the user typed their own name. */
export function setLinkUrl<T extends { label: string; url: string }>(link: T, url: string): T {
  const automatic = !link.label.trim() || link.label === linkName(link.url);
  return { ...link, url, label: automatic ? linkName(url) : link.label };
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
export const unsupportedCharacters = (data: unknown) => [...new Set(JSON.stringify(data).match(UNSUPPORTED))];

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
          organization: item.company.trim(),
          location: item.location.trim(),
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
          organization: item.school.trim(),
          location: item.location.trim(),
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

export interface CenteredEntry {
  id: string;
  /** Left and right text of each line above the description. */
  rows: [left: string, right: string][];
  href?: string;
  lines: string[];
}

export type CenteredSection = { key: string; title: string } & (
  | { kind: 'text'; lines: string[] }
  | { kind: 'entries'; bullets: boolean; entries: CenteredEntry[] }
  | { kind: 'labels'; rows: { label: string; text: string }[] }
);

function centeredEntry({ id, title, subtitle, dates, lines, href, organization, location = '' }: Entry): CenteredEntry {
  const first = organization || title;
  const second = organization ? title : organization === undefined ? subtitle : '';
  const rows: CenteredEntry['rows'] =
    second || location
      ? [
          [first, location],
          [second, dates],
        ]
      : [[first, dates]];
  return { id, rows, href, lines };
}

/** The sections in the order and grouping of the Centered template. */
export function getCenteredSections(data: CvData): CenteredSection[] {
  const sections = getSections(data);
  const entriesOf = (key: string) =>
    sections.flatMap((section) => (section.key === key && section.kind === 'entries' ? section.entries : []));
  const skills = sections.flatMap((section) => (section.kind === 'list' ? section.items : []));
  const groups = skills.map((skill) => /^([^:]+):\s+(.+)$/.exec(skill));

  const result: CenteredSection[] = [
    {
      key: 'summary',
      title: 'Profile',
      kind: 'text',
      lines: sections.flatMap((section) => (section.kind === 'text' ? section.lines : [])),
    },
    { key: 'education', title: 'Education', kind: 'entries', bullets: false, entries: entriesOf('education').map(centeredEntry) },
    { key: 'experience', title: 'Work Experience', kind: 'entries', bullets: true, entries: entriesOf('experience').map(centeredEntry) },
    { key: 'projects', title: 'Projects', kind: 'entries', bullets: true, entries: entriesOf('projects').map(centeredEntry) },
    {
      key: 'additional',
      title: 'Additional',
      kind: 'labels',
      rows: [
        { label: 'Skills', text: join(skills.filter((_, index) => !groups[index]), ', ') },
        ...groups.flatMap((group) => (group ? [{ label: group[1]!, text: group[2]! }] : [])),
        {
          label: 'Certifications',
          text: join(
            entriesOf('certifications').map((item) => join([item.title, item.subtitle, item.dates], ', ')),
            '; ',
          ),
        },
      ].filter((row) => row.text),
    },
  ];

  return result.filter((section) => {
    if (section.kind === 'text') return section.lines.length > 0;
    if (section.kind === 'labels') return section.rows.length > 0;
    return section.entries.length > 0;
  });
}

/** The address leads the contact line of the Centered template. */
export const getCenteredContacts = (data: CvData) =>
  getContacts(data).sort((a, b) => Number(b.key === 'address') - Number(a.key === 'address'));
