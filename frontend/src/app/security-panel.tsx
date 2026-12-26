'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { GoogleAuthButton } from './center-admin/components/google-auth-button';
import { securityRequest } from './security-action';

type EventRow = {
  id: string;
  subject: string;
  action: string;
  outcome?: string;
  deviceLabel?: string | null;
  ipPrefix?: string | null;
  at: string;
};

type DeviceRow = {
  id: string;
  name: string;
  machineId: string;
  deviceType: string;
  appVersion: string;
  status: string;
  lastHeartbeatAt: string;
  lastSyncStatus: string;
  venueName: string;
};

type Overview = {
  failedMail: number;
  pendingMail: number;
  enrolled: number;
  totalAdmins: number;
  loginSuccess24h: number;
  loginFailure24h: number;
  suspicious24h: number;
  otpRequests24h: number;
  recoveryEvents24h: number;
  devicesRegistered: number;
  devicesRevoked: number;
  activeCenterSessions: number;
  activePlatformSessions: number;
  rateLimitBuckets: number;
  page: number;
  pageSize: number;
  totalEvents: number;
  recent: EventRow[];
};

type Summary = {
  google?: boolean;
  hasPassword?: boolean;
  canManageDevices?: boolean;
  stepUpValid?: boolean;
  mfa: boolean;
  remaining: number;
  devices?: DeviceRow[];
  sessions: {
    id: string;
    current: boolean;
    lastSeen: string;
    startedAt: string;
    deviceLabel?: string;
    ipPrefix?: string | null;
  }[];
  events: EventRow[];
  overview?: Overview;
};

const field =
  'w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 outline-none focus:border-[#c8f031]';
const card =
  'rounded-2xl border border-zinc-800/90 bg-zinc-900/70 p-5 space-y-4';

function outcomeBadge(outcome?: string) {
  if (outcome === 'failure')
    return 'bg-red-500/15 text-red-300 border-red-500/30';
  if (outcome === 'warning')
    return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
  if (outcome === 'success')
    return 'bg-lime-400/15 text-lime-300 border-lime-400/30';
  return 'bg-zinc-800 text-zinc-300 border-zinc-700';
}

export default function Security({ platform }: { platform: boolean }) {
  const [view, setView] = useState<Summary>();
  const [setup, setSetup] = useState<{
    manualKey: string;
    qrDataUrl?: string;
    ticket: string;
  }>();
  const [codes, setCodes] = useState<string[]>([]);
  const [newPassword, setNewPassword] = useState('');
  const [notice, setNotice] = useState('');
  const [noticeTone, setNoticeTone] = useState<'ok' | 'err'>('ok');
  const [busy, setBusy] = useState(false);

  // Super Admin Security Center filters
  const [filterAction, setFilterAction] = useState('');
  const [filterSubject, setFilterSubject] = useState('');
  const [filterOutcome, setFilterOutcome] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);

  const password = useRef<HTMLInputElement>(null);
  const factor = useRef<HTMLInputElement>(null);

  const accentBtn = platform
    ? 'rounded-full bg-orange-500 hover:bg-orange-400 px-4 py-2 text-xs sm:text-sm font-semibold text-zinc-950 disabled:opacity-50 cursor-pointer transition'
    : 'rounded-full bg-[#c8f031] hover:bg-[#d4f553] px-4 py-2 text-xs sm:text-sm font-semibold text-zinc-950 disabled:opacity-50 cursor-pointer transition';

  const subtleBtn =
    'rounded-full border border-zinc-700 bg-zinc-950 hover:bg-zinc-800 px-4 py-2 text-xs font-semibold text-zinc-200 disabled:opacity-50 cursor-pointer transition';

  const loadView = useCallback(
    async (targetPage = page) => {
      const result = await securityRequest(platform, {
        action: 'view',
        filterAction,
        filterSubject,
        filterOutcome,
        from: fromDate,
        to: toDate,
        page: targetPage,
        pageSize: 20,
      });
      if (result.error) {
        setNoticeTone('err');
        setNotice(result.error);
      } else {
        setView(result);
      }
    },
    [platform, filterAction, filterSubject, filterOutcome, fromDate, toDate, page],
  );

  async function run(
    action: string,
    extra: Record<string, unknown> = {},
    confirmText?: string,
  ) {
    if (confirmText && typeof window !== 'undefined' && !window.confirm(confirmText)) {
      return;
    }
    setBusy(true);
    setNotice('');
    try {
      if (action !== 'view') {
        const credentials =
          action === 'revoke'
            ? {}
            : {
                password: password.current?.value || '',
                factor: factor.current?.value || '',
                ticket: setup?.ticket || '',
              };
        const result = await securityRequest(platform, {
          action,
          ...credentials,
          ...extra,
        });
        if (result.error) {
          setNoticeTone('err');
          setNotice(result.error);
          return;
        }
        if (result.manualKey) {
          setSetup(result);
          return;
        }
        if (result.codes) setCodes(result.codes);
        setNewPassword('');
        if (password.current) password.current.value = '';
        if (factor.current) factor.current.value = '';
        setSetup(undefined);
        setNoticeTone('ok');
        setNotice('Security settings updated.');
      }
      await loadView(page);
    } catch {
      setNoticeTone('err');
      setNotice('Could not reach PlayLedger. Try again.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void loadView(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [platform]);

  const overview = view?.overview;
  const newPassLen = Array.from(newPassword).length;
  const totalPages = overview
    ? Math.max(1, Math.ceil(overview.totalEvents / overview.pageSize))
    : 1;

  return (
    <main className="min-h-screen bg-[#0e0d0c] text-zinc-100 p-4 sm:p-8 lg:p-10">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <a
              href={platform ? '/super-admin' : '/center-admin'}
              className={`text-xs font-semibold hover:underline ${
                platform ? 'text-orange-400' : 'text-[#c8f031]'
              }`}
            >
              ← Back to Dashboard
            </a>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight mt-1">
              {platform ? 'Platform Security & Audit Center' : 'Security & Devices'}
            </h1>
          </div>
          {view && (
            <span
              className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                view.stepUpValid
                  ? 'border-lime-500/30 bg-lime-500/10 text-lime-300'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-400'
              }`}
            >
              {view.stepUpValid ? 'Recent verification active' : 'Step-up required for sensitive actions'}
            </span>
          )}
        </div>

        {notice && (
          <p
            role="status"
            className={`rounded-xl border px-4 py-2.5 text-sm font-medium ${
              noticeTone === 'err'
                ? 'border-red-500/30 bg-red-500/10 text-red-300'
                : 'border-lime-500/30 bg-lime-500/10 text-lime-200'
            }`}
          >
            {notice}
          </p>
        )}

        {codes.length > 0 && (
          <section className="space-y-3 rounded-2xl border border-[#c8f031]/50 bg-zinc-900 p-5">
            <h2 className="text-base font-bold text-[#e3f98a]">
              Save your single-use recovery codes now
            </h2>
            <p className="text-xs text-zinc-400">
              Each code works once and cannot be viewed again after you dismiss this box.
            </p>
            <pre className="rounded-xl bg-black/60 p-3.5 text-xs sm:text-sm font-mono text-lime-200 overflow-x-auto">
              {codes.join('\n')}
            </pre>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={subtleBtn}
                onClick={() => void navigator.clipboard?.writeText(codes.join('\n'))}
              >
                Copy codes
              </button>
              <button
                type="button"
                className={subtleBtn}
                onClick={() => {
                  const blob = new Blob([codes.join('\n') + '\n'], {
                    type: 'text/plain',
                  });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = 'playledger-recovery-codes.txt';
                  a.click();
                  URL.revokeObjectURL(url);
                }}
              >
                Download .txt
              </button>
              <button
                type="button"
                className={accentBtn}
                onClick={() => setCodes([])}
              >
                I saved my codes
              </button>
            </div>
          </section>
        )}

        {!view ? (
          <div className={card}>
            <p className="text-sm text-zinc-400">Loading security settings…</p>
          </div>
        ) : (
          <>
            {/* Reauthentication / Credentials Bar */}
            <section className={card}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold">Verify identity for changes</h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    {view.hasPassword === false
                      ? 'This account was created with Google. Set a passphrase via password recovery or confirm with Google/MFA below.'
                      : 'Confirm your current password (and authenticator code if MFA is enabled). Security changes sign out other active sessions.'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  className={subtleBtn}
                  onClick={() => void run('step_up')}
                >
                  Verify step-up
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  ref={password}
                  className={field}
                  type="password"
                  autoComplete="current-password"
                  placeholder={
                    view.hasPassword === false
                      ? 'No password set yet'
                      : 'Current password'
                  }
                  aria-label="Current password"
                />
                <input
                  ref={factor}
                  className={field}
                  autoComplete="one-time-code"
                  placeholder="Authenticator or recovery code (if MFA enabled)"
                  aria-label="Authenticator or recovery code"
                />
              </div>
            </section>

            {/* Password & MFA & Recovery */}
            <div className="grid gap-5 md:grid-cols-2">
              <section className={card}>
                <h2 className="text-lg font-semibold">
                  {view.hasPassword === false ? 'Set password' : 'Change password'}
                </h2>
                <p className="text-xs text-zinc-400">
                  Use 8–128 characters. Spaces and Unicode are allowed; avoid common passwords.
                </p>
                <input
                  className={field}
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  maxLength={128}
                  placeholder="New password (8+ characters)"
                  aria-label="New password"
                />
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span>Length: {newPassLen}/8 minimum</span>
                  <span
                    className={
                      newPassLen >= 14
                        ? 'text-lime-300'
                        : newPassLen >= 8
                        ? 'text-amber-300'
                        : 'text-zinc-500'
                    }
                  >
                    {newPassLen >= 14 ? 'Strong' : newPassLen >= 8 ? 'Acceptable' : 'Too short'}
                  </span>
                </div>
                <button
                  type="button"
                  className={accentBtn}
                  disabled={busy || newPassLen < 8}
                  onClick={() => void run('password', { newPassword })}
                >
                  Update password
                </button>
              </section>

              <section className={card}>
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-semibold">Authenticator (TOTP MFA)</h2>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      view.mfa
                        ? 'bg-lime-400/15 text-lime-300'
                        : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    {view.mfa ? 'Enabled' : 'Off'}
                  </span>
                </div>
                {view.mfa && (
                  <p className="text-xs text-zinc-300">
                    {view.remaining} single-use recovery code{view.remaining === 1 ? '' : 's'} remaining.
                  </p>
                )}
                {setup ? (
                  <div className="space-y-3">
                    <p className="text-xs text-zinc-400">
                      Scan with Google Authenticator, Microsoft Authenticator, or Authy, then enter the 6-digit code in the box above and click Confirm.
                    </p>
                    {setup.qrDataUrl && (
                      <div className="bg-white rounded-xl p-2 w-fit">
                        <img
                          src={setup.qrDataUrl}
                          alt="Authenticator setup QR code"
                          className="w-36 h-36"
                        />
                      </div>
                    )}
                    <div className="flex items-center gap-2">
                      <code className="flex-1 rounded-xl bg-black/50 p-2.5 text-xs font-mono text-lime-200 break-all">
                        {setup.manualKey}
                      </code>
                      <button
                        type="button"
                        className={subtleBtn}
                        onClick={() => void navigator.clipboard?.writeText(setup.manualKey)}
                      >
                        Copy
                      </button>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        className={accentBtn}
                        onClick={() => void run('confirm')}
                      >
                        Confirm setup
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        className={subtleBtn}
                        onClick={() => setSetup(undefined)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {!view.mfa ? (
                      <button
                        type="button"
                        disabled={busy}
                        className={accentBtn}
                        onClick={() => void run('setup')}
                      >
                        Set up authenticator
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          className={accentBtn}
                          onClick={() =>
                            void run(
                              'regenerate_codes',
                              {},
                              'Regenerate all 8 recovery codes? Previous unused codes will stop working immediately.',
                            )
                          }
                        >
                          Regenerate recovery codes
                        </button>
                        {!platform && (
                          <button
                            type="button"
                            disabled={busy}
                            className={subtleBtn}
                            onClick={() =>
                              void run(
                                'disable',
                                {},
                                'Disable authenticator MFA on your account?',
                              )
                            }
                          >
                            Disable MFA
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )}
              </section>
            </div>

            {/* Google Account */}
            {!platform && (
              <section className={card}>
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-semibold">Connected Google account</h2>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      view.google
                        ? 'bg-lime-400/15 text-lime-300'
                        : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    {view.google ? 'Linked' : 'Unlinked'}
                  </span>
                </div>
                <p className="text-xs text-zinc-400">
                  Google sign-in only matches a Google account explicitly linked to your verified PlayLedger email.
                </p>
                {view.google ? (
                  <button
                    type="button"
                    disabled={busy}
                    className={subtleBtn}
                    onClick={() =>
                      void run(
                        'unlink',
                        {},
                        'Unlink Google sign-in from this account?',
                      )
                    }
                  >
                    Unlink Google account
                  </button>
                ) : (
                  <GoogleAuthButton
                    disabled={busy}
                    onCredential={(idToken) => run('link', { idToken })}
                  />
                )}
              </section>
            )}

            {/* Active Sessions */}
            <section className={card}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold">Active sessions</h2>
                <button
                  type="button"
                  className={subtleBtn}
                  disabled={busy || view.sessions.length <= 1}
                  onClick={() =>
                    void run(
                      'revoke',
                      { target: 'others' },
                      'Sign out all other active sessions?',
                    )
                  }
                >
                  Sign out other sessions
                </button>
              </div>
              <div className="space-y-2">
                {view.sessions.map((row) => (
                  <div
                    key={row.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5 text-sm"
                  >
                    <div>
                      <p className="font-medium text-zinc-100">
                        {row.deviceLabel || 'Web / Desktop client'}{' '}
                        {row.current && (
                          <span className="ml-1.5 rounded-full bg-lime-400/15 px-2 py-0.5 text-[10px] font-semibold text-lime-300">
                            This session
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-zinc-400">
                        Signed in {new Date(row.startedAt).toLocaleString()} · Last active{' '}
                        {new Date(row.lastSeen).toLocaleString()}
                        {row.ipPrefix ? ` · Network ${row.ipPrefix}` : ''}
                      </p>
                    </div>
                    {!row.current && (
                      <button
                        type="button"
                        disabled={busy}
                        className={subtleBtn}
                        onClick={() => void run('revoke', { target: row.id })}
                      >
                        Sign out
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>

            {/* Trusted Desktop Devices (Center Owners / Managers) */}
            {!platform && view.canManageDevices && (
              <section className={card}>
                <h2 className="text-lg font-semibold">Trusted desktop counter devices</h2>
                <p className="text-xs text-zinc-400">
                  Revoking a lost or stolen counter PC prevents new offline leases and blocks future syncs immediately on next connection.
                </p>
                {!view.devices || view.devices.length === 0 ? (
                  <p className="text-xs text-zinc-500">No desktop counter devices registered yet.</p>
                ) : (
                  <div className="space-y-2">
                    {view.devices.map((d) => (
                      <div
                        key={d.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5 text-xs"
                      >
                        <div>
                          <p className="text-sm font-semibold text-zinc-100">
                            {d.name}{' '}
                            <span
                              className={`ml-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                d.status === 'revoked'
                                  ? 'bg-red-500/15 text-red-300'
                                  : 'bg-lime-400/15 text-lime-300'
                              }`}
                            >
                              {d.status}
                            </span>
                          </p>
                          <p className="text-zinc-400">
                            {d.venueName} · ID {d.machineId.slice(0, 12)} · App {d.appVersion} · Last seen{' '}
                            {new Date(d.lastHeartbeatAt).toLocaleString()}
                          </p>
                        </div>
                        {d.status !== 'revoked' && (
                          <button
                            type="button"
                            disabled={busy}
                            className="rounded-full border border-red-500/40 bg-red-500/10 hover:bg-red-500/20 px-3.5 py-1.5 text-xs font-semibold text-red-300 cursor-pointer"
                            onClick={() =>
                              void run(
                                'revoke_device',
                                { deviceId: d.id },
                                `Revoke counter device "${d.name}"? This device will be blocked from syncing.`,
                              )
                            }
                          >
                            Revoke device
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Super Admin Security Center */}
            {overview && (
              <section className={card}>
                <h2 className="text-lg font-semibold text-orange-400">
                  Platform Security Center (24h &amp; Fleet Health)
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
                    <p className="text-zinc-400">24h Login Success</p>
                    <p className="text-xl font-bold text-lime-300 mt-1">{overview.loginSuccess24h}</p>
                  </div>
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
                    <p className="text-zinc-400">24h Login Failures</p>
                    <p className="text-xl font-bold text-red-300 mt-1">{overview.loginFailure24h}</p>
                  </div>
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
                    <p className="text-zinc-400">24h Suspicious</p>
                    <p className="text-xl font-bold text-amber-300 mt-1">{overview.suspicious24h}</p>
                  </div>
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
                    <p className="text-zinc-400">24h OTP / Recovery</p>
                    <p className="text-xl font-bold text-zinc-100 mt-1">
                      {overview.otpRequests24h} / {overview.recoveryEvents24h}
                    </p>
                  </div>
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
                    <p className="text-zinc-400">MFA Adoption</p>
                    <p className="text-xl font-bold text-zinc-100 mt-1">
                      {overview.enrolled}/{overview.totalAdmins}
                    </p>
                  </div>
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
                    <p className="text-zinc-400">Active Sessions</p>
                    <p className="text-xl font-bold text-zinc-100 mt-1">
                      {overview.activeCenterSessions + overview.activePlatformSessions}
                    </p>
                  </div>
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
                    <p className="text-zinc-400">Devices (Active / Revoked)</p>
                    <p className="text-xl font-bold text-zinc-100 mt-1">
                      {overview.devicesRegistered} / {overview.devicesRevoked}
                    </p>
                  </div>
                  <div className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
                    <p className="text-zinc-400">Mail Queue / Dead-Letter</p>
                    <p className="text-xl font-bold text-zinc-100 mt-1">
                      {overview.pendingMail} / {overview.failedMail}
                    </p>
                  </div>
                </div>

                <div className="grid gap-2 sm:grid-cols-6 pt-2">
                  <input
                    className={field}
                    value={filterAction}
                    onChange={(e) => setFilterAction(e.target.value)}
                    placeholder="Filter action…"
                  />
                  <input
                    className={field}
                    value={filterSubject}
                    onChange={(e) => setFilterSubject(e.target.value)}
                    placeholder="Filter subject…"
                  />
                  <select
                    className={field}
                    value={filterOutcome}
                    onChange={(e) => setFilterOutcome(e.target.value)}
                  >
                    <option value="">All outcomes</option>
                    <option value="success">Success</option>
                    <option value="failure">Failure</option>
                    <option value="warning">Warning</option>
                    <option value="info">Info</option>
                  </select>
                  <input
                    className={field}
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    aria-label="From date"
                  />
                  <input
                    className={field}
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    aria-label="To date"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    className={accentBtn}
                    onClick={() => {
                      setPage(1);
                      void loadView(1);
                    }}
                  >
                    Apply filters
                  </button>
                </div>

                <div className="space-y-2 pt-2">
                  {overview.recent.map((row) => (
                    <div
                      key={row.id}
                      className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 pt-2.5 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${outcomeBadge(
                              row.outcome,
                            )}`}
                          >
                            {row.outcome || 'info'}
                          </span>
                          <span className="font-medium text-zinc-100">{row.action}</span>
                        </div>
                        <p className="text-zinc-500">
                          {row.subject}
                          {row.deviceLabel ? ` · ${row.deviceLabel}` : ''}
                          {row.ipPrefix ? ` · ${row.ipPrefix}` : ''}
                        </p>
                      </div>
                      <span className="text-zinc-400">
                        {new Date(row.at).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between text-xs text-zinc-400 pt-2">
                  <span>
                    Page {overview.page} of {totalPages} ({overview.totalEvents} events)
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className={subtleBtn}
                      disabled={busy || page <= 1}
                      onClick={() => {
                        const next = Math.max(1, page - 1);
                        setPage(next);
                        void loadView(next);
                      }}
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      className={subtleBtn}
                      disabled={busy || page >= totalPages}
                      onClick={() => {
                        const next = Math.min(totalPages, page + 1);
                        setPage(next);
                        void loadView(next);
                      }}
                    >
                      Next
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* Personal Security History */}
            <section className={card}>
              <h2 className="text-lg font-semibold">Your recent security activity</h2>
              {view.events.length === 0 ? (
                <p className="text-xs text-zinc-500">No security events recorded yet.</p>
              ) : (
                <div className="space-y-2">
                  {view.events.map((row) => (
                    <div
                      key={row.id}
                      className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 pt-2.5 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${outcomeBadge(
                            row.outcome,
                          )}`}
                        >
                          {row.outcome || 'info'}
                        </span>
                        <span className="text-zinc-100 font-medium">{row.action}</span>
                        {row.deviceLabel && (
                          <span className="text-zinc-500">· {row.deviceLabel}</span>
                        )}
                      </div>
                      <span className="text-zinc-400">
                        {new Date(row.at).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}
