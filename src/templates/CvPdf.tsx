import { Document, Font, Link, Page, pdf, Text, View } from '@react-pdf/renderer';
import type { ReactNode } from 'react';
import { fontFaces, fontStack } from '../cv/fonts';
import type { Cv } from '../cv/schema';
import { getContacts, getSections, type Entry, type Section } from '../cv/sections';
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

function CvDocument({ cv }: { cv: Cv }) {
  const { theme, data } = cv;
  const m = cvMetrics(cv);
  const sidebar = cv.templateId === 'sidebar';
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
  const canKeepTogether = (entry: Entry, side: boolean) =>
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
        {sections.map((section, index) => sectionView(section, false, index === 0))}
      </View>
    );
  }

  return (
    <Document title={cv.title} author={data.fullName} creator="CV Stack" producer="CV Stack">
      <Page size={cv.paperSize} style={pageStyle}>
        {body}
      </Page>
    </Document>
  );
}

export async function renderPdf(cv: Cv) {
  const blob = await pdf(<CvDocument cv={cv} />).toBlob();
  const pageCount = (await blob.text()).match(/\/Type \/Page\b/g)?.length ?? 0;
  return { blob, pageCount };
}
