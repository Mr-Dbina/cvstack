import { RefreshCw } from 'lucide-react';
import type { SyncResult } from './cv/sync';
import type { Account } from './cv/storage';

export type SyncState = SyncResult | 'syncing';

const SYNC_LABELS: Record<SyncState, string> = {
  guest: '',
  syncing: 'Syncing…',
  synced: 'Synced',
  expired: 'Not synced',
  failed: 'Not synced',
};

/** Why the items are not synced, empty when there is nothing to explain. */
export function syncReason(state: SyncState, problem: string) {
  if (state === 'expired') return 'Your session has ended. Sign in again to sync.';
  if (state === 'failed') return `${problem} Your changes are safe on this device.`;
  return '';
}

/** The first and last initial, or the first letter of the email. */
function initials({ name, email }: Account) {
  const words = name?.trim().split(/\s+/).filter(Boolean) ?? [];
  const letters = words.length ? [words[0]!, ...words.slice(1).slice(-1)] : [email];
  return letters.map((word) => [...word][0]!.toUpperCase()).join('');
}

interface Props {
  account: Account | null;
  syncState: SyncState;
  syncProblem: string;
  signInFailed: boolean;
  onSync: () => void;
  onSignOut: () => void;
}

export function AccountBar({ account, syncState, syncProblem, signInFailed, onSync, onSignOut }: Props) {
  if (!account) {
    return (
      <div className="account">
        {signInFailed && (
          <p className="hint error" role="alert">
            Sign-in did not finish. Your CVs are still on this device. Try again.
          </p>
        )}
        <a className="button" href="/api/auth/google">
          Sign in with Google
        </a>
      </div>
    );
  }
  const reason = syncReason(syncState, syncProblem);
  return (
    <div className="account account-card">
      <span className="avatar" aria-hidden>
        {initials(account)}
      </span>
      <div className="account-details">
        {account.name && <p className="account-name">{account.name}</p>}
        <p className="account-email" title={account.email}>
          {account.email}
        </p>
        <p role="status">
          <span className="sync-pill" data-state={syncState} title={reason || undefined}>
            {SYNC_LABELS[syncState]}
          </span>
          {reason && <span className="sr-only"> {reason}</span>}
        </p>
      </div>
      <div className="account-actions">
        {syncState === 'expired' ? (
          <a className="button" href="/api/auth/google">
            Sign in
          </a>
        ) : (
          <button type="button" className="button" aria-disabled={syncState === 'syncing'} onClick={onSync}>
            <RefreshCw aria-hidden /> Sync
          </button>
        )}
        <button type="button" className="button" onClick={onSignOut}>
          Sign out
        </button>
      </div>
    </div>
  );
}
