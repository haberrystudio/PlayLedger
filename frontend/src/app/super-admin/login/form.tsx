"use client";

import { useActionState, useState } from "react";
import { signIn } from "../actions";

export function LoginForm() {
  const [error, action, pending] = useActionState(signIn, "");
  const [showPassword, setShowPassword] = useState(false);

  return (
    <form action={action} className="space-y-4 w-full">
      {/* Work Email / Username Pill Input */}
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
          className="w-full rounded-full bg-[#4b8a57]/85 border border-white/10 pl-5 pr-11 py-3 text-sm text-white placeholder:text-white/80 outline-none focus:bg-[#539660] focus:border-white/40 focus:ring-2 focus:ring-white/25 transition"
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

      {/* Password Pill Input */}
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
          className="w-full rounded-full bg-[#4b8a57]/85 border border-white/10 pl-5 pr-11 py-3 text-sm text-white placeholder:text-white/80 outline-none focus:bg-[#539660] focus:border-white/40 focus:ring-2 focus:ring-white/25 transition"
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

      <div className="flex items-center justify-between px-2 pt-0.5">
        <span className="text-xs font-medium text-white/90">
          Platform Admin Access
        </span>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-full bg-[#fef2f2] border border-[#fecaca] px-3.5 py-1.5 text-center text-xs font-semibold text-[#991b1b]"
        >
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-full bg-white hover:bg-[#f2fceb] active:scale-[0.99] text-[#074d1e] font-bold py-3 text-sm transition shadow-md cursor-pointer disabled:opacity-60"
      >
        {pending ? "Signing in…" : "Login"}
      </button>
    </form>
  );
}
