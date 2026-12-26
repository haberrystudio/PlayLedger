'use client';

import { useState } from 'react';

declare global {
  interface Window {
    counterAccess?: { submit: (pin: string, setup: boolean) => Promise<boolean> };
  }
}

export default function CounterAccess({ setup = false }: { setup?: boolean }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const field =
    'mt-2 mb-5 w-full rounded-xl border border-white/20 bg-black p-4 text-center text-xl tracking-widest';
  return (
    <main className="grid min-h-screen place-items-center bg-[#0e0d0c] p-6 text-white">
      <form
        className="w-full max-w-sm rounded-3xl border border-white/10 bg-[#191919] p-8"
        onSubmit={async (e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const pin = String(data.get('pin'));
          if (setup && pin !== data.get('confirm')) return setError('PINs must match.');
          setBusy(true);
          try {
            if (await window.counterAccess?.submit(pin, setup)) return location.replace('/center-admin');
            setError(
              setup
                ? 'Sign in online and wait for counter activation first.'
                : 'Check your PIN or sign in online. After five attempts, wait 30 seconds.',
            );
          } catch {
            setError('Access unavailable. Sign in online.');
          } finally {
            setBusy(false);
          }
        }}
      >
        <p className="mb-6 font-bold text-lime-300">PlayLedger Counter</p>
        <h1 className="mb-3 text-2xl font-bold">{setup ? 'Set a device PIN' : 'Unlock this counter'}</h1>
        <p className="mb-6 text-sm text-zinc-400">
          {setup
            ? 'Use 6–12 digits to reopen this account offline.'
            : 'Saved activity stays on this device until it can sync.'}
        </p>
        <label>
          Device PIN
          <input
            className={field}
            name="pin"
            type="password"
            inputMode="numeric"
            pattern="[0-9]{6,12}"
            autoComplete="off"
            required
            autoFocus
          />
        </label>
        {setup && (
          <label>
            Confirm PIN
            <input
              className={field}
              name="confirm"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              required
            />
          </label>
        )}
        {error && (
          <p role="alert" className="mb-4 text-sm text-amber-300">
            {error}
          </p>
        )}
        <button disabled={busy} className="w-full rounded-xl bg-lime-300 p-4 font-bold text-black">
          {busy ? 'Checking…' : setup ? 'Save PIN' : 'Unlock'}
        </button>
        <a
          className="mt-5 block text-center text-sm underline"
          href={setup ? '/center-admin' : '/center-admin/login'}
        >
          {setup ? 'Cancel' : 'Sign in online'}
        </a>
      </form>
    </main>
  );
}
