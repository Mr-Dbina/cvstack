import { Document, Font, Image, Link, Page, pdf, Text, View } from '@react-pdf/renderer';
import { Fragment, type ReactNode } from 'react';
import { fontFaces, fontStack } from '../cv/fonts';
import type { Cv } from '../cv/schema';
import { toParagraphs } from '../letters/schema';
import {
  getCenteredContacts,
  getCenteredSections,
  getContacts,
  getSections,
  type CenteredEntry,
  type CenteredSection,
  type Entry,
  type Section,
} from '../cv/sections';
import { cvMetrics } from '../cv/style';

const LONG_WORD = 24;

/** `toSrc` lets the tests map bundled URLs to files on disk. */
export function registerPdfFonts(toSrc = (url: string) => url) {
  for (const { family, weight, url } of fontFaces) {
    Font.register({ family, fontWeight: weight, src: toSrc(url) });
  }
  // Whole words only, so ATS software never reads a split word. Long emails and
  // URLs may break without a hyphen, because a hyphen would change the address.
  Font.registerHyphenationCallback((word) =>
    word.length <= LONG_WORD
      ? [word]
      : word
          .split(/(?<=[@./_-])/)
          .flatMap((part) => (part.length <= LONG_WORD ? [part] : [...part]))
          .map((string) => ({ string, hyphen: null })),
  );
}

function MaybeLink({ href, color, children }: { href?: string; color: string; children: string }) {
  return href ? (
    <Link src={href} style={{ color, textDecoration: 'none' }}>
      {children}
    </Link>
  ) : (
    <>{children}</>
  );
}

function CenteredBody({ cv, canKeepTogether }: { cv: Cv; canKeepTogether: (entry: { lines: string[] }) => boolean }) {
  const { theme, data } = cv;
  const { margin, centered: m } = cvMetrics(cv);
  const contacts = getCenteredContacts(data);
  const caps = { fontWeight: 700, textTransform: 'uppercase' } as const;

  const heading = (title: string) => (
    <View
      minPresenceAhead={40}
      style={{
        borderBottomWidth: theme.borderWidth,
        borderBottomColor: theme.borderColor,
        borderBottomStyle: theme.borderStyle,
        paddingBottom: 1,
        marginBottom: 5,
      }}
    >
      <Text style={{ ...caps, fontSize: m.heading, lineHeight: m.lineHeight, color: theme.heading }}>{title}</Text>
    </View>
  );

  const entryView = (entry: CenteredEntry, bullets: boolean, gap: number) => (
    <View key={entry.id} wrap={!canKeepTogether(entry)} style={{ marginTop: gap }}>
      <View wrap={false}>
        {entry.rows.map(([left, right], index) => (
          <View key={index} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              {index === 0 ? (
                <Text style={{ ...caps, color: theme.heading }}>{left}</Text>
              ) : (
                <Text style={{ color: theme.accent }}>
                  <MaybeLink href={entry.href} color={theme.accent}>
                    {left}
                  </MaybeLink>
                </Text>
              )}
            </View>
            {right ? <Text style={{ maxWidth: m.rightWidth, textAlign: 'right' }}>{right}</Text> : null}
          </View>
        ))}
      </View>
      {entry.lines.map((line, index) =>
        bullets ? (
          <View key={index} style={{ flexDirection: 'row' }}>
            <Text style={{ width: m.bulletIndent }}>•</Text>
            <Text style={{ flex: 1 }}>{line}</Text>
          </View>
        ) : (
          <Text key={index} style={{ marginLeft: m.detailIndent }}>
            {line}
          </Text>
        ),
      )}
    </View>
  );

  const sectionView = (section: CenteredSection) => {
    if (section.kind === 'entries') {
      const [head, ...rest] = section.entries;
      return (
        <View key={section.key} style={{ marginTop: m.sectionGap }}>
          {/* Keeps a heading on the same page as its first entry. */}
          <View wrap={!canKeepTogether(head!)}>
            {heading(section.title)}
            {entryView(head!, section.bullets, 0)}
          </View>
          {rest.map((entry) => entryView(entry, section.bullets, m.entryGap))}
        </View>
      );
    }
    return (
      <View key={section.key} style={{ marginTop: m.sectionGap }}>
        {heading(section.title)}
        {section.kind === 'text'
          ? section.lines.map((line, index) => <Text key={index}>{line}</Text>)
          : section.rows.map(({ label, text }, index) => (
              <Text key={index}>
                <Text style={{ fontWeight: 700 }}>{label}:</Text> {text}
              </Text>
            ))}
      </View>
    );
  };

  const boxed = theme.boxBackground.toUpperCase() !== '#FFFFFF';
  return (
    <View style={{ paddingHorizontal: margin, fontSize: m.body, lineHeight: m.lineHeight }}>
      <View style={{ backgroundColor: theme.boxBackground, padding: boxed ? 14 : 0, textAlign: 'center' }}>
        {data.fullName.trim() ? (
          // react-pdf does not scale an inherited lineHeight to a new fontSize, so each size sets its own.
          <Text style={{ ...caps, fontSize: m.name, lineHeight: m.lineHeight, color: theme.heading }}>
            {data.fullName.trim()}
          </Text>
        ) : null}
        {data.headline.trim() ? <Text style={{ color: theme.accent }}>{data.headline.trim()}</Text> : null}
        {contacts.length ? (
          <Text>
            {contacts.map((contact, index) => (
              <Fragment key={contact.key}>
                {index > 0 ? ' | ' : ''}
                <MaybeLink href={contact.href} color={theme.text}>
                  {contact.text}
                </MaybeLink>
              </Fragment>
            ))}
          </Text>
        ) : null}
      </View>
      {getCenteredSections(data).map(sectionView)}
    </View>
  );
}

/** With a `letter`, the page has the header of the Classic template and the letter in place of the CV sections. */
function CvDocument({ cv, letter }: { cv: Cv; letter?: string }) {
  const { theme, data } = cv;
  const m = cvMetrics(cv);
  const sidebar = cv.templateId === 'sidebar' && letter === undefined;
  const sections = getSections(data);
  const contacts = getContacts(data);
  const bold = { fontWeight: 700 } as const;
  const rule = {
    borderBottomWidth: theme.borderWidth,
    borderBottomColor: theme.borderColor,
    borderBottomStyle: theme.borderStyle,
  };

  const lines = (items: string[]) =>
    items.length === 1 ? (
      <Text>{items[0]}</Text>
    ) : (
      items.map((line, index) => (
        <View key={index} style={{ flexDirection: 'row' }}>
          <Text style={{ width: 10 }}>•</Text>
          <Text style={{ flex: 1 }}>{line}</Text>
        </View>
      ))
    );

  // An unbreakable block taller than the page would be cut off, so long entries may split.
  const canKeepTogether = (entry: Pick<Entry, 'lines'>, side: boolean) =>
    entry.lines.reduce((total, line) => total + Math.ceil((line.length * theme.scale) / (side ? 25 : 55)), 0) < 25;

  const entryView = (entry: Entry, side: boolean, gap: number) => (
    <View key={entry.id} wrap={!canKeepTogether(entry, side)} style={{ marginTop: gap }}>
      <View wrap={false} style={side ? {} : { flexDirection: 'row', justifyContent: 'space-between' }}>
        <View style={side ? {} : { flex: 1, paddingRight: 12 }}>
          {entry.title ? <Text style={{ ...bold, fontSize: m.entryTitle }}>{entry.title}</Text> : null}
          {entry.subtitle ? (
            <Text style={{ color: theme.accent }}>
              <MaybeLink href={entry.href} color={theme.accent}>
                {entry.subtitle}
              </MaybeLink>
            </Text>
          ) : null}
        </View>
        {entry.dates ? <Text style={{ fontSize: m.small, maxWidth: 150 }}>{entry.dates}</Text> : null}
      </View>
      {lines(entry.lines)}
    </View>
  );

  const heading = (title: string) => (
    <View minPresenceAhead={40} style={{ ...rule, paddingBottom: 2, marginBottom: 5 }}>
      <Text style={{ ...bold, fontSize: m.heading, color: theme.heading }}>{title}</Text>
    </View>
  );

  const sectionView = (section: Section, side: boolean, first: boolean) => {
    const style = { marginTop: first ? 0 : m.sectionGap };
    if (section.kind === 'entries') {
      const [head, ...rest] = section.entries;
      return (
        <View key={section.key} style={style}>
          {/* Keeps a heading on the same page as its first entry. */}
          <View wrap={!canKeepTogether(head!, side)}>
            {heading(section.title)}
            {entryView(head!, side, 0)}
          </View>
          {rest.map((entry) => entryView(entry, side, m.entryGap))}
        </View>
      );
    }
    return (
      <View key={section.key} style={style}>
        {heading(section.title)}
        {section.kind === 'text' ? (
          lines(section.lines)
        ) : side ? (
          section.items.map((item, index) => <Text key={index}>{item}</Text>)
        ) : (
          <Text>{section.items.join(', ')}</Text>
        )}
      </View>
    );
  };

  const title = (
    <>
      {data.fullName.trim() ? (
        <Text style={{ ...bold, fontSize: m.name, lineHeight: 1.2, color: theme.heading }}>{data.fullName.trim()}</Text>
      ) : null}
      {data.headline.trim() ? (
        <Text style={{ fontSize: m.headline, color: theme.accent }}>{data.headline.trim()}</Text>
      ) : null}
    </>
  );

  const pageStyle = {
    fontFamily: fontStack(theme.font),
    fontSize: m.body,
    lineHeight: m.lineHeight,
    color: theme.text,
    backgroundColor: '#FFFFFF',
    paddingVertical: m.margin,
  };

  let body: ReactNode;
  if (sidebar) {
    const main = sections.filter((section) => !section.side);
    const side = sections.filter((section) => section.side);
    body = (
      <>
        <View
          fixed
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: 0,
            width: m.sideWidth,
            backgroundColor: theme.boxBackground,
            borderRightWidth: theme.borderWidth,
            borderRightColor: theme.borderColor,
            borderRightStyle: theme.borderStyle,
          }}
        />
        {/* Main column first in the file, so ATS software reads the name before the sidebar. */}
        <View style={{ flexDirection: 'row-reverse' }}>
          <View style={{ flex: 1, paddingLeft: m.sidePadding, paddingRight: m.margin }}>
            <View style={{ marginBottom: main.length ? m.sectionGap : 0 }}>{title}</View>
            {main.map((section, index) => sectionView(section, false, index === 0))}
          </View>
          <View style={{ width: m.sideWidth, paddingHorizontal: m.sidePadding }}>
            {cv.photo ? (
              <Image src={cv.photo} style={{ width: m.photo, height: m.photo, marginBottom: m.sectionGap }} />
            ) : null}
            {contacts.length ? (
              <View>
                {heading('Contact')}
                {contacts.map((contact) => (
                  <Text key={contact.key} style={{ marginBottom: 3 }}>
                    <MaybeLink href={contact.href} color={theme.text}>
                      {contact.text}
                    </MaybeLink>
                  </Text>
                ))}
              </View>
            ) : null}
            {side.map((section, index) => sectionView(section, true, index === 0 && !contacts.length))}
          </View>
        </View>
      </>
    );
  } else if (cv.templateId === 'centered' && letter === undefined) {
    body = <CenteredBody cv={cv} canKeepTogether={(entry) => canKeepTogether(entry, false)} />;
  } else {
    const boxed = theme.boxBackground.toUpperCase() !== '#FFFFFF';
    body = (
      <View style={{ paddingHorizontal: m.margin }}>
        <View
          style={{
            ...rule,
            backgroundColor: theme.boxBackground,
            padding: boxed ? 14 : 0,
            paddingBottom: boxed ? 14 : 10,
            marginBottom: m.sectionGap,
          }}
        >
          {title}
          {contacts.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 4, columnGap: 14 }}>
              {contacts.map((contact) => (
                <Text key={contact.key} style={{ fontSize: m.small }}>
                  <MaybeLink href={contact.href} color={theme.text}>
                    {contact.text}
                  </MaybeLink>
                </Text>
              ))}
            </View>
          ) : null}
        </View>
        {letter === undefined
          ? sections.map((section, index) => sectionView(section, false, index === 0))
          : toParagraphs(letter).map((paragraph, index) => (
              <Text key={index} style={{ marginBottom: m.paragraphGap }}>
                {paragraph}
              </Text>
            ))}
      </View>
    );
  }

  return (
    <Document title={letter === undefined ? cv.title : 'Cover letter'} author={data.fullName} creator="CV Stack" producer="CV Stack">
      <Page size={cv.paperSize} style={pageStyle}>
        {body}
      </Page>
    </Document>
  );
}

/** Body text is about 7pt here. Smaller is too hard to read. */
const MIN_SCALE = 0.7;

async function renderAt(cv: Cv, scale: number, letter?: string) {
  const blob = await pdf(<CvDocument cv={{ ...cv, theme: { ...cv.theme, scale } }} letter={letter} />).toBlob();
  const pageCount = (await blob.text()).match(/\/Type \/Page\b/g)?.length ?? 0;
  return { blob, pageCount, fit: scale / cv.theme.scale };
}

/** Shrinks the text until the CV, or its letter, fits one page, but never below MIN_SCALE. `fit` is the reduction, 1 for none. */
export async function renderPdf(cv: Cv, letter?: string) {
  let high = cv.theme.scale;
  const full = await renderAt(cv, high, letter);
  if (full.pageCount <= 1) return full;

  let low = MIN_SCALE;
  let best = await renderAt(cv, low, letter);
  if (best.pageCount > 1) return best;

  while (high - low > 0.01) {
    const middle = (low + high) / 2;
    const result = await renderAt(cv, middle, letter);
    if (result.pageCount > 1) {
      high = middle;
    } else {
      low = middle;
      best = result;
    }
  }
  return best;
}
