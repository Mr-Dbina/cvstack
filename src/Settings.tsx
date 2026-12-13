import type { Account } from './cv/storage';

export function Settings({ account }: { account: Account | null }) {
  return (
    <main className="picker">
      <div className="picker-head">
        <div>
          <h1>Settings</h1>
          <p>
            {account
              ? `You are signed in as ${account.email}`
              : 'You are not signed in. Your CVs, cover letters and applications stay on this device.'}
          </p>
        </div>
      </div>
    </main>
  );
}
