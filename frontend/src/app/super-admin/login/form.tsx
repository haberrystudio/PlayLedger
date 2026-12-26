"use client";

import { useActionState, useEffect, useState } from "react";
import {
  confirmPlatformMfaEnrollAction,
  signIn,
  startPlatformMfaEnrollAction,
} from "../actions";

export function LoginForm() {
  const [stateMsg, action, pending] = useActionState(signIn, "");
  const [showPassword, setShowPassword] = useState(false);

  // Restricted mandatory MFA enrollment state (no full session granted until enrolled)
  const enrollmentToken = stateMsg.startsWith("MFA_ENROLL:")
    ? stateMsg.slice("MFA_ENROLL:".length)
    : "";
  const [enrollDraft, setEnrollDraft] = useState<{
    manualKey: string;
    qrDataUrl: string;
    ticket: string;
  } | null>(null);
  const [enrollCode, setEnrollCode] = useState("");
  const [enrollError, setEnrollError] = useState("");
  const [enrollBusy, setEnrollBusy] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);

  useEffect(() => {
    if (!enrollmentToken) return;
    let active = true;
    setEnrollError("");
    void startPlatformMfaEnrollAction(enrollmentToken).then((res) => {
      if (!active) return;
      if (!res.ok) {
        setEnrollError(res.error);
        return;
      }
      setEnrollDraft({
        manualKey: res.manualKey,
        qrDataUrl: res.qrDataUrl,
        ticket: res.ticket,
      });
    });
    return () => {
      active = false;
    };
  }, [enrollmentToken]);

  const error = stateMsg.startsWith("MFA_ENROLL:") ? "" : stateMsg;

  if (recoveryCodes.length > 0) {
    return (
      <div className="space-y-4 w-full rounded-2xl border border-orange-500/40 bg-zinc-900 p-5 text-zinc-100">
        <h2 className="text-base font-bold text-orange-400">
          Authenticator enabled — save your recovery codes
        </h2>
        <p className="text-xs text-zinc-400">
          Each code works once. Store these privately before continuing to sign in.
        </p>
        <pre className="rounded-xl bg-black/60 p-3 text-xs font-mono text-orange-200 overflow-x-auto">
          {recoveryCodes.join("\n")}
        </pre>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void navigator.clipboard?.writeText(recoveryCodes.join("\n"))}
            className="flex-1 rounded-full border border-zinc-700 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 cursor-pointer"
          >
            Copy codes
          </button>
          <button
            type="button"
            onClick={() => {
              const blob = new Blob([recoveryCodes.join("\n") + "\n"], {
                type: "text/plain",
              });
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = "playledger-superadmin-recovery-codes.txt";
              a.click();
              URL.revokeObjectURL(url);
            }}
            className="flex-1 rounded-full border border-zinc-700 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800 cursor-pointer"
          >
            Download .txt
          </button>
        </div>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="w-full rounded-full bg-orange-500 hover:bg-orange-400 text-zinc-950 font-bold py-2.5 text-sm cursor-pointer"
        >
          Continue to MFA Sign-In
        </button>
      </div>
    );
  }

  if (enrollmentToken) {
    return (
      <div className="space-y-3 w-full rounded-2xl border border-orange-500/40 bg-zinc-900 p-5 text-zinc-100">
        <p className="text-xs font-bold uppercase tracking-wider text-orange-400">
          Mandatory Platform MFA Setup
        </p>
        <p className="text-xs text-zinc-400">
          Scan this QR code or enter the manual key in Google Authenticator, Microsoft Authenticator, or Authy, then confirm with a 6-digit code.
        </p>
        {enrollDraft?.qrDataUrl && (
          <div className="flex justify-center bg-white rounded-xl p-2 w-fit mx-auto">
            <img
              src={enrollDraft.qrDataUrl}
              alt="Platform MFA QR code"
              className="w-40 h-40"
            />
          </div>
        )}
        {enrollDraft?.manualKey && (
          <code className="block rounded-xl bg-black/50 p-2.5 text-[11px] font-mono text-orange-200 break-all text-center">
            {enrollDraft.manualKey}
          </code>
        )}
        <input
          type="text"
          inputMode="numeric"
          maxLength={6}
          value={enrollCode}
          onChange={(e) => setEnrollCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          placeholder="Enter 6-digit code"
          aria-label="6-digit authenticator code"
          className="w-full rounded-full bg-zinc-950 border border-zinc-700 px-5 py-2.5 text-center font-mono text-sm text-white outline-none focus:border-orange-500"
        />
        {enrollError && (
          <p className="text-xs text-red-400 text-center" role="alert">
            {enrollError}
          </p>
        )}
        <button
          type="button"
          disabled={enrollBusy || !enrollDraft || enrollCode.length !== 6}
          onClick={async () => {
            if (!enrollDraft) return;
            setEnrollBusy(true);
            setEnrollError("");
            const res = await confirmPlatformMfaEnrollAction({
              enrollmentToken,
              ticket: enrollDraft.ticket,
              code: enrollCode,
            });
            setEnrollBusy(false);
            if (!res.ok) {
              setEnrollError(res.error);
              return;
            }
            setRecoveryCodes(res.codes || []);
          }}
          className="w-full rounded-full bg-orange-500 hover:bg-orange-400 text-zinc-950 font-bold py-2.5 text-sm disabled:opacity-50 cursor-pointer"
        >
          {enrollBusy ? "Activating MFA…" : "Verify & Activate MFA"}
        </button>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4 w-full">
      <div className="relative">
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          maxLength={254}
          required
          placeholder="Username or work email"
          aria-label="Work email"
          className="w-full rounded-full bg-zinc-900 border border-zinc-800 pl-5 pr-11 py-3 text-sm text-zinc-50 placeholder:text-zinc-400 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/30 transition"
        />
        <span
          className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-white"
          aria-hidden="true"
        >
          <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
            <path d="M12 12c2.761 0 5-2.239 5-5s-2.239-5-5-5-5 2.239-5 5 2.239 5 5 5zm0 2c-3.866 0-7 2.239-7 5v1h14v-1c0-2.761-3.134-5-7-5z" />
          </svg>
        </span>
      </div>

      <div className="relative">
        <input
          id="password"
          name="password"
          type={showPassword ? "text" : "password"}
          autoComplete="current-password"
          maxLength={128}
          required
          placeholder="Password"
          aria-label="Password"
          className="w-full rounded-full bg-zinc-900 border border-zinc-800 pl-5 pr-11 py-3 text-sm text-zinc-50 placeholder:text-zinc-400 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/30 transition"
        />
        <button
          type="button"
          onClick={() => setShowPassword((v) => !v)}
          aria-label={showPassword ? "Hide password" : "Show password"}
          title={showPassword ? "Hide password" : "Show password"}
          className="absolute right-4 top-1/2 -translate-y-1/2 text-white/95 hover:text-white cursor-pointer p-0.5"
        >
          {showPassword ? (
            <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
              <path d="M18 8h-1V6c0-2.76-2.24-5-5-5-2.28 0-4.27 1.54-4.84 3.75-.14.54.18 1.08.72 1.22.53.14 1.08-.18 1.22-.72C9.44 3.93 10.63 3 12 3c1.65 0 3 1.35 3 3v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2z" />
            </svg>
          ) : (
            <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
              <path d="M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zM9 8V6c0-1.66 1.34-3 3-3s3 1.34 3 3v2H9z" />
            </svg>
          )}
        </button>
      </div>

      <input
        name="factor"
        autoComplete="one-time-code"
        maxLength={24}
        placeholder="Authenticator or recovery code (required if enrolled)"
        aria-label="Authenticator or recovery code"
        className="w-full rounded-full border border-zinc-700 bg-zinc-900 px-5 py-3 text-sm text-white"
      />
      {error && (
        <p
          role="alert"
          className="rounded-full bg-red-500/10 border border-red-500/30 px-3.5 py-1.5 text-center text-xs font-semibold text-red-400"
        >
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-full bg-orange-500 hover:bg-orange-400 active:scale-[0.99] text-zinc-950 font-bold py-3 text-sm transition shadow-md cursor-pointer disabled:opacity-60"
      >
        {pending ? "Signing in…" : "Login"}
      </button>
    </form>
  );
}
