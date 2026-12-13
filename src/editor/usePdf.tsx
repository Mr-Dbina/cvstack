import { useEffect, useState } from 'react';
import type { Cv } from '../cv/schema';
import { unsupportedCharacters } from '../cv/sections';
import { track } from '../events';
import { RatingPrompt } from './RatingPrompt';

let fontsRegistered = false;

/** The PDF library is large, so it loads after the editor is on screen. */
async function renderPdf(cv: Cv, letter?: string) {
  const module = await import('../templates/CvPdf');
  if (!fontsRegistered) {
    module.registerPdfFonts();
    fontsRegistered = true;
  }
  return module.renderPdf(cv, letter);
}

function download(blob: Blob, name: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${name.replace(/[\\/:*?"<>|]/g, '').trim() || 'CV'}.pdf`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

/** Counts the pages after each change and makes the download. With a `letter`, the PDF is that letter. */
export function usePdf(cv: Cv, fileName: string, letter?: string) {
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [fit, setFit] = useState(1);
  const [exported, setExported] = useState(false);
  const [exporting, setExporting] = useState<'idle' | 'busy' | 'failed'>('idle');

  useEffect(() => {
    let stale = false;
    const timer = setTimeout(async () => {
      const result = await renderPdf(cv, letter).catch(() => null);
      if (stale) return;
      setPageCount(result?.pageCount ?? null);
      if (result) setFit(result.fit);
    }, 800);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [cv, letter]);

  const exportPdf = async () => {
    setExporting('busy');
    try {
      const { blob } = await renderPdf(cv, letter);
      download(blob, fileName);
      setExporting('idle');
      setExported(true);
      track({ name: letter === undefined ? 'cv_exported' : 'letter_exported' });
    } catch {
      setExporting('failed');
    }
  };

  return { pageCount, fit, exporting, exported, exportPdf };
}

type Pdf = ReturnType<typeof usePdf>;

/** `content` is everything the PDF prints. */
export function PdfNotices({ pdf: { exporting, exported, exportPdf }, content }: { pdf: Pdf; content: unknown }) {
  const unsupported = unsupportedCharacters(content);
  return (
    <>
      {exporting === 'failed' && (
        <div className="notice" role="alert">
          <p>The PDF could not be created. Check your connection and try again.</p>
          <button type="button" className="button" onClick={exportPdf}>
            Try again
          </button>
        </div>
      )}
      {exported && <RatingPrompt />}
      {unsupported.length > 0 && (
        <div className="notice" role="status">
          <p>The PDF cannot print these characters, so replace them: {unsupported.slice(0, 10).join(' ')}</p>
        </div>
      )}
    </>
  );
}

export function PageCount({ pdf: { pageCount, fit }, advice }: { pdf: Pdf; advice: string }) {
  return (
    <p className="page-count" role="status">
      {pageCount !== null &&
        (pageCount > 1
          ? `Too long for one page, even at the smallest text size. ${advice} The PDF has ${pageCount} pages.`
          : `1 page in the PDF${fit < 1 ? `, text reduced to ${Math.round(fit * 100)}% to fit` : ''}`)}
    </p>
  );
}
