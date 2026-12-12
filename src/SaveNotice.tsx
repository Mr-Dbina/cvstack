export function SaveNotice({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="notice" role="alert">
      <p>Your browser blocked saving. Export a PDF before you close this page.</p>
      <button type="button" className="button" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}
