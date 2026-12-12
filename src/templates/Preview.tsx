import { memo, type CSSProperties } from 'react';
import { fontStack } from '../cv/fonts';
import type { Cv } from '../cv/schema';
import { getContacts, getSections, type Entry, type Section } from '../cv/sections';
import { cvMetrics } from '../cv/style';

/** One PDF point, scaled so the paper fills its container. --pt is set in app.css. */
const pt = (value: number) => `calc(${value} * var(--pt))`;

function MaybeLink({ href, children }: { href?: string; children: string }) {
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ) : (
    children
  );
}

/** HTML twin of CvPdf.tsx. Change both together. */
export const Preview = memo(function Preview({ cv }: { cv: Cv }) {
  const { theme, data } = cv;
  const m = cvMetrics(cv);
  const sidebar = cv.templateId === 'sidebar';
  const sections = getSections(data);
  const contacts = getContacts(data);
  const border = `${pt(theme.borderWidth)} ${theme.borderStyle} ${theme.borderColor}`;

  const lines = (items: string[]) =>
    items.length === 1 ? (
      <p>{items[0]}</p>
    ) : (
      items.map((line, index) => (
        <div key={index} style={{ display: 'flex' }}>
          <span style={{ flex: `0 0 ${pt(10)}` }}>•</span>
          <p style={{ flex: 1, minWidth: 0 }}>{line}</p>
        </div>
      ))
    );

  const entryView = (entry: Entry, side: boolean, gap: number) => (
    <div key={entry.id} style={{ marginTop: pt(gap) }}>
      <div style={side ? undefined : { display: 'flex', justifyContent: 'space-between' }}>
        <div style={side ? undefined : { flex: 1, minWidth: 0, paddingRight: pt(12) }}>
          {entry.title && <p style={{ fontWeight: 700, fontSize: pt(m.entryTitle) }}>{entry.title}</p>}
          {entry.subtitle && (
            <p style={{ color: theme.accent }}>
              <MaybeLink href={entry.href}>{entry.subtitle}</MaybeLink>
            </p>
          )}
        </div>
        {entry.dates && <p style={{ fontSize: pt(m.small), maxWidth: pt(150) }}>{entry.dates}</p>}
      </div>
      {lines(entry.lines)}
    </div>
  );

  const heading = (title: string) => (
    <h3
      style={{
        fontSize: pt(m.heading),
        color: theme.heading,
        borderBottom: border,
        paddingBottom: pt(2),
        marginBottom: pt(5),
      }}
    >
      {title}
    </h3>
  );

  const sectionView = (section: Section, side: boolean, first: boolean) => (
    <section key={section.key} style={{ marginTop: first ? 0 : pt(m.sectionGap) }}>
      {heading(section.title)}
      {section.kind === 'entries' &&
        section.entries.map((entry, index) => entryView(entry, side, index === 0 ? 0 : m.entryGap))}
      {section.kind === 'text' && lines(section.lines)}
      {section.kind === 'list' &&
        (side ? section.items.map((item, index) => <p key={index}>{item}</p>) : <p>{section.items.join(', ')}</p>)}
    </section>
  );

  const title = (
    <>
      {data.fullName.trim() && (
        <h2 style={{ fontSize: pt(m.name), lineHeight: 1.2, color: theme.heading }}>{data.fullName.trim()}</h2>
      )}
      {data.headline.trim() && (
        <p style={{ fontSize: pt(m.headline), color: theme.accent }}>{data.headline.trim()}</p>
      )}
    </>
  );

  const paper: CSSProperties = {
    minHeight: pt(m.paper.height),
    fontFamily: fontStack(theme.font)
      .map((family) => `"${family}"`)
      .join(', '),
    fontSize: pt(m.body),
    lineHeight: m.lineHeight,
    color: theme.text,
  };

  const main = sections.filter((section) => !sidebar || !section.side);
  const side = sections.filter((section) => sidebar && section.side);
  const boxed = theme.boxBackground.toUpperCase() !== '#FFFFFF';

  return (
    <div className="paper-fit" style={{ '--paper-width': m.paper.width } as CSSProperties}>
      <article className="paper" aria-label="CV preview" style={paper}>
        {sidebar ? (
          <div style={{ display: 'flex', flexDirection: 'row-reverse', minHeight: 'inherit' }}>
            <div
              style={{
                flex: 1,
                minWidth: 0,
                padding: `${pt(m.margin)} ${pt(m.margin)} ${pt(m.margin)} ${pt(m.sidePadding)}`,
              }}
            >
              <div style={{ marginBottom: main.length ? pt(m.sectionGap) : 0 }}>{title}</div>
              {main.map((section, index) => sectionView(section, false, index === 0))}
            </div>
            <div
              style={{
                position: 'relative',
                flex: `0 0 ${pt(m.sideWidth)}`,
                minWidth: 0,
                padding: `${pt(m.margin)} ${pt(m.sidePadding)}`,
                background: theme.boxBackground,
              }}
            >
              {/* Its own layer, so a wide border does not squeeze the text. */}
              <div style={{ position: 'absolute', inset: '0 0 0 auto', borderRight: border }} />
              {contacts.length > 0 && (
                <section>
                  {heading('Contact')}
                  {contacts.map((contact) => (
                    <p key={contact.key} style={{ marginBottom: pt(3) }}>
                      <MaybeLink href={contact.href}>{contact.text}</MaybeLink>
                    </p>
                  ))}
                </section>
              )}
              {side.map((section, index) => sectionView(section, true, index === 0 && contacts.length === 0))}
            </div>
          </div>
        ) : (
          <div style={{ padding: pt(m.margin) }}>
            <header
              style={{
                background: theme.boxBackground,
                borderBottom: border,
                padding: boxed ? pt(14) : `0 0 ${pt(10)}`,
                marginBottom: pt(m.sectionGap),
              }}
            >
              {title}
              {contacts.length > 0 && (
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    columnGap: pt(14),
                    marginTop: pt(4),
                    fontSize: pt(m.small),
                  }}
                >
                  {contacts.map((contact) => (
                    <p key={contact.key}>
                      <MaybeLink href={contact.href}>{contact.text}</MaybeLink>
                    </p>
                  ))}
                </div>
              )}
            </header>
            {main.map((section, index) => sectionView(section, false, index === 0))}
          </div>
        )}
      </article>
    </div>
  );
});
