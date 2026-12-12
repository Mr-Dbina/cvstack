import { Download } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import logo from '../assets/cvstack-logo.png';
import type { Cv } from '../cv/schema';
import { unsupportedCharacters } from '../cv/sections';
import { saveCv } from '../cv/storage';
import { Preview } from '../templates/Preview';
import { CvForm } from './CvForm';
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

export function Editor({ cv, onChange }: { cv: Cv; onChange: (cv: Cv) => void }) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('edit');
  const [saved, setSaved] = useState(true);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [fit, setFit] = useState(1);
  const [exporting, setExporting] = useState<'idle' | 'busy' | 'failed'>('idle');
  // The preview uses the PDF's fitted size. The saved CV keeps the chosen one.
  const fittedCv = useMemo(() => ({ ...cv, theme: { ...cv.theme, scale: cv.theme.scale * fit } }), [cv, fit]);
  const unsupported = unsupportedCharacters(cv.data);

  const save = () => {
    try {
      saveCv(cv);
      setSaved(true);
    } catch {
      setSaved(false);
    }
  };
  useEffect(save, [cv]);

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

  const update = (next: Cv) => onChange({ ...next, updatedAt: new Date().toISOString() });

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
        <h1 className="brand">
          <img src={logo} alt="" width={64} height={64} />
          CV Stack
        </h1>
        <p className="status" role="status">
          {saved ? 'Saved on this device' : 'Not saved'}
        </p>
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

      {!saved && (
        <div className="notice" role="alert">
          <p>Your browser blocked saving. Export a PDF before you close this page.</p>
          <button type="button" className="button" onClick={save}>
            Try again
          </button>
        </div>
      )}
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
