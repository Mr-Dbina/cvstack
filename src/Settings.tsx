import { useRef, useState } from 'react';
import { syncReason, type SyncState } from './AccountBar';
import type { Account } from './cv/storage';

interface Props {
  account: Account | null;
  syncState: SyncState;
  syncProblem: string;
  /** Resolves to what went wrong, null when the account is gone. */
  onDelete: () => Promise<string | null>;
}

export function Settings({ account, syncState, syncProblem, onDelete }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [deleting, setDeleting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [deleted, setDeleted] = useState(false);

  const confirmDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    setProblem(null);
    const result = await onDelete().catch(() => 'Something went wrong. Reload the page to see if your account is gone.');
    setDeleting(false);
    setProblem(result);
    if (result) return;
    dialog.current?.close();
    setDeleted(true);
  };

  return (
    <main className="picker settings">
      <div className="picker-head">
        <div>
          <h1>Settings</h1>
          {!account && !deleted && (
            <p>You are not signed in. Your CVs, cover letters and applications stay on this device.</p>
          )}
        </div>
      </div>
      {!account && deleted && (
        <p className="notice" role="status">
          Your account and all its data were deleted. You are signed out.
        </p>
      )}
      {account && (
        <>
          <section className="settings-card" aria-labelledby="settings-account">
            <h2 id="settings-account">Account</h2>
            <dl>
              {account.name && (
                <div>
                  <dt>Name</dt>
                  <dd>{account.name}</dd>
                </div>
              )}
              <div>
                <dt>Email</dt>
                <dd>{account.email}</dd>
              </div>
              <div>
                <dt>Signed in with</dt>
                <dd>Google</dd>
              </div>
              <div>
                <dt>Sync</dt>
                <dd>
                  {syncReason(syncState, syncProblem) ||
                    (syncState === 'syncing' ? 'Syncing…' : 'Everything is saved to your account')}
                </dd>
              </div>
            </dl>
          </section>
          <section className="settings-card" aria-labelledby="settings-delete">
            <h2 id="settings-delete">Delete account</h2>
            <p>Deletes your account with all its CVs, cover letters, applications and photos. This can't be undone.</p>
            <button
              type="button"
              className="button danger"
              onClick={() => {
                setProblem(null);
                dialog.current!.showModal();
              }}
            >
              Delete account
            </button>
          </section>
          <dialog
            ref={dialog}
            className="dialog"
            aria-labelledby="delete-title"
            aria-describedby="delete-text"
            onCancel={(event) => deleting && event.preventDefault()}
          >
            <h2 id="delete-title">Delete your account?</h2>
            <div id="delete-text" className="delete-text">
              <p>
                This deletes the account <strong>{account.email}</strong> with all its CVs, cover letters, applications
                and photos, also from this device. You can't get them back.
              </p>
              <p>Other devices keep their copy until you sign out there.</p>
            </div>
            {problem && (
              <p className="hint error" role="alert">
                {problem}
              </p>
            )}
            <div className="dialog-actions">
              <button type="button" className="button" autoFocus disabled={deleting} onClick={() => dialog.current!.close()}>
                Cancel
              </button>
              <button type="button" className="button danger" aria-disabled={deleting} onClick={confirmDelete}>
                {deleting ? 'Deleting…' : 'Delete everything'}
              </button>
            </div>
          </dialog>
        </>
      )}
    </main>
  );
}
