"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { centerSignIn } from "../actions";
import { GoogleAuthButton } from "../components/google-auth-button";

export function CenterLoginForm({ resetSuccess = false }: { resetSuccess?: boolean }) {
  const [stateMessage, action, pending] = useActionState(centerSignIn, "");
  const [googleError, setGoogleError] = useState("");
  const [googleMfaToken, setGoogleMfaToken] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const actionMfaToken = stateMessage.startsWith("MFA_REQUIRED:")
    ? stateMessage.slice("MFA_REQUIRED:".length)
    : "";
  const activeMfaToken = googleMfaToken || actionMfaToken;
  const error =
    googleError ||
    (stateMessage.startsWith("MFA_REQUIRED:") ? "" : stateMessage);

  return (
    <form action={action} className="space-y-3 w-full">
      {resetSuccess && !error && (
        <p className="text-xs text-[#e3f98a] text-center font-medium bg-[#161616] border border-[#171717] rounded-full py-1.5 px-3">
          Password updated successfully. Please log in.
        </p>
      )}

      {activeMfaToken ? (
        <div className="space-y-3">
          <input type="hidden" name="mfaToken" value={activeMfaToken} />
          <div className="rounded-2xl border border-zinc-800 bg-zinc-950/80 px-4 py-3 text-center">
            <p className="text-xs font-semibold text-[#e3f98a]">
              Two-factor verification required
            </p>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              Enter your 6-digit authenticator code or a 24-character recovery code.
            </p>
          </div>
          <input
            name="factor"
            autoComplete="one-time-code"
            maxLength={24}
            required
            autoFocus
            placeholder="6-digit code or recovery code"
            aria-label="Authenticator or recovery code"
            className="w-full rounded-full border border-zinc-700 bg-zinc-900 px-5 py-3 text-center font-mono text-sm text-white outline-none focus:border-[#c8f031] focus:ring-2 focus:ring-[#c8f031]/30"
          />
          {error && (
            <p
              className="text-xs text-red-600 text-center font-medium bg-red-50 border border-red-200 rounded-full py-1.5 px-3"
              role="alert"
            >
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={pending}
            className="w-full rounded-full bg-[#c8f031] text-zinc-950 font-semibold py-3 text-sm transition shadow-sm cursor-pointer disabled:opacity-60"
          >
            {pending ? "Verifying…" : "Verify & Log in"}
          </button>
          <button
            type="button"
            onClick={() => {
              setGoogleMfaToken("");
              window.location.href = "/center-admin/login";
            }}
            className="w-full text-xs text-zinc-400 hover:text-zinc-200 py-1 cursor-pointer"
          >
            ← Back to sign-in
          </button>
        </div>
      ) : (
        <>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            maxLength={254}
            required
            placeholder="Email address"
            aria-label="Email address"
            className="w-full rounded-full border border-zinc-800 bg-zinc-900 px-5 py-3 text-sm text-zinc-50 placeholder:text-zinc-400 outline-none focus:border-[#c8f031] focus:ring-2 focus:ring-[#c8f031]/30 transition"
          />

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
              className="w-full rounded-full border border-zinc-800 bg-zinc-900 pl-5 pr-11 py-3 text-sm text-zinc-50 placeholder:text-zinc-400 outline-none focus:border-[#c8f031] focus:ring-2 focus:ring-[#c8f031]/30 transition"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-4 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-300 p-1"
            >
              {showPassword ? (
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                </svg>
              ) : (
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                </svg>
              )}
            </button>
          </div>

          <div className="flex justify-end px-2">
            <Link
              href="/center-admin/forgot-password"
              className="text-xs text-[#e3f98a] hover:text-[#e3f98a] font-semibold hover:underline"
            >
              Forgot password?
            </Link>
          </div>

          {error && (
            <p
              className="text-xs text-red-600 text-center font-medium bg-red-50 border border-red-200 rounded-full py-1.5 px-3"
              role="alert"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={pending}
            className="w-full rounded-full bg-[#c8f031] hover:bg-[#c8f031] active:scale-[0.99] text-zinc-950 font-semibold py-3 text-sm transition shadow-sm cursor-pointer disabled:opacity-60"
          >
            {pending ? "Signing in…" : "Log in"}
          </button>

          <GoogleAuthButton
            mode="login"
            disabled={pending}
            onError={setGoogleError}
            onMfaRequired={(token) => setGoogleMfaToken(token)}
          />
        </>
      )}
    </form>
  );
}
