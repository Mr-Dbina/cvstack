import { ArrowLeft, Download } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { SaveState } from '../App';
import { nextTime, type Cv } from '../cv/schema';
import { SaveNotice } from '../SaveNotice';
import { Preview } from '../templates/Preview';
import { CvForm } from './CvForm';
import { PhotoField } from './PhotoField';
import { StylePanel } from './StylePanel';
import { PageCount, PdfNotices, usePdf } from './usePdf';

const TABS = [
  ['edit', 'Edit'],
  ['style', 'Style'],
  ['preview', 'Preview'],
] as const;

export const SAVE_LABELS: Record<SaveState, string> = {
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
  const pdf = usePdf(cv, cv.data.fullName.trim() ? `${cv.data.fullName} CV` : cv.title);
  const { fit, exporting, exportPdf } = pdf;
  // The preview uses the PDF's fitted size. The saved CV keeps the chosen one.
  const fittedCv = useMemo(() => ({ ...cv, theme: { ...cv.theme, scale: cv.theme.scale * fit } }), [cv, fit]);

  const update = (next: Cv) => onChange({ ...next, updatedAt: nextTime(next.updatedAt) });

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
      <PdfNotices pdf={pdf} content={cv.data} />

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
          <PageCount pdf={pdf} advice="Shorten some entries." />
        </div>
      </main>
    </div>
  );
}
