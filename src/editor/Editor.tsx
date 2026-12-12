import { ArrowLeft, Download } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { SaveState } from '../App';
import { nextTime, type Cv } from '../cv/schema';
import { unsupportedCharacters } from '../cv/sections';
import { SaveNotice } from '../SaveNotice';
import { Preview } from '../templates/Preview';
import { CvForm } from './CvForm';
import { PhotoField } from './PhotoField';
import { StylePanel } from './StylePanel';

let fontsRegistered = false;

/** The PDF library is large, so it loads after the editor is on screen. */
async function renderPdf(cv: Cv) {
  const module = await import('../templates/CvPdf');
  if (!fontsRegistered) {
    module.registerPdfFonts();
    fontsRegistered = true;
  }
  return module.renderPdf(cv);
}

function download(blob: Blob, name: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${name.replace(/[\\/:*?"<>|]/g, '').trim() || 'CV'}.pdf`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

const TABS = [
  ['edit', 'Edit'],
  ['style', 'Style'],
  ['preview', 'Preview'],
] as const;

const SAVE_LABELS: Record<SaveState, string> = {
  saved: 'Saved on this device',
  saving: 'Saving',
  failed: 'Not saved',
};

interface Props {
  cv: Cv;
  onChange: (cv: Cv) => void;
  saveState: SaveState;
  onRetrySave: () => void;
}

export function Editor({ cv, onChange, saveState, onRetrySave }: Props) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('edit');
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [fit, setFit] = useState(1);
  const [exporting, setExporting] = useState<'idle' | 'busy' | 'failed'>('idle');
  // The preview uses the PDF's fitted size. The saved CV keeps the chosen one.
  const fittedCv = useMemo(() => ({ ...cv, theme: { ...cv.theme, scale: cv.theme.scale * fit } }), [cv, fit]);
  const unsupported = unsupportedCharacters(cv.data);

  useEffect(() => {
    let stale = false;
    const timer = setTimeout(async () => {
      const result = await renderPdf(cv).catch(() => null);
      if (stale) return;
      setPageCount(result?.pageCount ?? null);
      if (result) setFit(result.fit);
    }, 800);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [cv]);

  const update = (next: Cv) => onChange({ ...next, updatedAt: nextTime(next.updatedAt) });

  const exportPdf = async () => {
    setExporting('busy');
    try {
      const { blob } = await renderPdf(cv);
      download(blob, cv.data.fullName.trim() ? `${cv.data.fullName} CV` : cv.title);
      setExporting('idle');
    } catch {
      setExporting('failed');
    }
  };

  return (
    <div className="editor" data-tab={tab}>
      <header className="topbar">
        <a className="icon-button" href="#/cvs" aria-label="All CVs">
          <ArrowLeft aria-hidden />
        </a>
        <h1 className="cv-title">{cv.title}</h1>
        {/* Not a live region, because it changes on every key press. SaveNotice announces failures. */}
        <p className="status">{SAVE_LABELS[saveState]}</p>
        <select
          aria-label="Paper size"
          value={cv.paperSize}
          onChange={(event) => update({ ...cv, paperSize: event.target.value as Cv['paperSize'] })}
        >
          <option value="A4">A4</option>
          <option value="LETTER">Letter</option>
        </select>
        <button type="button" className="button primary" disabled={exporting === 'busy'} onClick={exportPdf}>
          <Download aria-hidden /> {exporting === 'busy' ? 'Exporting' : 'Export PDF'}
        </button>
      </header>

      {saveState === 'failed' && <SaveNotice onRetry={onRetrySave} />}
      {exporting === 'failed' && (
        <div className="notice" role="alert">
          <p>The PDF could not be created. Check your connection and try again.</p>
          <button type="button" className="button" onClick={exportPdf}>
            Try again
          </button>
        </div>
      )}
      {unsupported.length > 0 && (
        <div className="notice" role="status">
          <p>The PDF cannot print these characters, so replace them: {unsupported.slice(0, 10).join(' ')}</p>
        </div>
      )}

      <nav className="tabs" aria-label="Editor views">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" data-key={key} aria-pressed={tab === key} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </nav>

      <main className="workspace">
        <div className="controls">
          <div hidden={tab === 'style'}>
            {cv.templateId === 'sidebar' && (
              <PhotoField photo={cv.photo} onChange={(photo) => update({ ...cv, photo })} />
            )}
            <CvForm data={cv.data} onChange={(data) => update({ ...cv, data })} />
          </div>
          <div hidden={tab !== 'style'}>
            <StylePanel cv={cv} onChange={update} />
          </div>
        </div>
        <div className="preview">
          <Preview cv={fittedCv} />
          <p className="page-count" role="status">
            {pageCount !== null &&
              (pageCount > 1
                ? `Too long for one page, even at the smallest text size. Shorten some entries. The PDF has ${pageCount} pages.`
                : `1 page in the PDF${fit < 1 ? `, text reduced to ${Math.round(fit * 100)}% to fit` : ''}`)}
          </p>
        </div>
      </main>
    </div>
  );
}
