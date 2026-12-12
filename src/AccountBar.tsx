import type { SyncResult } from './cv/sync';
import type { Account } from './cv/storage';

export type SyncState = SyncResult | 'syncing';

const SYNC_LABELS: Record<SyncState, string> = {
  guest: '',
  syncing: 'Syncing',
  synced: 'Synced',
  expired: 'Sign in again to sync',
  failed: 'Not synced',
};

interface Props {
  account: Account | null;
  syncState: SyncState;
  signInFailed: boolean;
  onSync: () => void;
  onSignOut: () => void;
}

export function AccountBar({ account, syncState, signInFailed, onSync, onSignOut }: Props) {
  return (
    <div className="account">
      {account && (
        <p>
          <span className="account-email">{account.email}</span>
          <span className="account-status" role="status">
            {SYNC_LABELS[syncState]}
          </span>
        </p>
      )}
      {signInFailed && !account && (
        <p className="hint error" role="alert">
          Sign-in did not finish. Your CVs are still on this device. Try again.
        </p>
      )}
      {account && syncState === 'failed' && (
        <button type="button" className="button" onClick={onSync}>
          Try again
        </button>
      )}
      {(!account || syncState === 'expired') && (
        <a className="button" href="/api/auth/google">
          Sign in with Google
        </a>
      )}
      {account && (
        <button type="button" className="button" onClick={onSignOut}>
          Sign out
        </button>
      )}
    </div>
  );
}
