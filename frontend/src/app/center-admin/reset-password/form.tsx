"use client";

import { useState } from "react";
import { resetCenterPasswordAction } from "../actions";

export function ResetPasswordForm() {
  const [newPassword, setNewPassword] = useState("");
  const [factor,setFactor]=useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState("");
  const [isUpdating, setIsUpdating] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isUpdating) return;
    setError("");

    if (newPassword.length < 15) {
      setError("Password must be at least 15 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setIsUpdating(true);
    try {
      const res = await resetCenterPasswordAction({ newPassword, confirmPassword, factor });
      if (res && !res.ok) {
        setError(res.error);
      }
    } catch (err: any) {
      if (err?.digest?.startsWith("NEXT_REDIRECT")) throw err;
      setError(err?.message || "Failed to update password.");
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3.5 w-full">
      {newPassword && <p className="text-xs text-zinc-300" aria-live="polite">Password length · {Array.from(newPassword).length}/8 minimum.</p>}
      <div className="relative">
        <input
          id="newPassword"
          name="newPassword"
          type={showNew ? "text" : "password"}
          autoComplete="new-password"
          minLength={15}
          maxLength={128}
          required
          autoFocus
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          placeholder="New password (8+ characters)"
          aria-label="New password"
          className="w-full rounded-full border border-zinc-800 bg-zinc-900 pl-5 pr-11 py-3 text-sm text-zinc-50 placeholder:text-zinc-400 outline-none focus:border-[#c8f031] focus:ring-2 focus:ring-[#c8f031]/30 transition"
        />
        <button
          type="button"
          onClick={() => setShowNew((v) => !v)}
          aria-label={showNew ? "Hide new password" : "Show new password"}
          className="absolute right-4 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-300 p-1"
        >
          {showNew ? (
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

      <div className="relative">
        <input
          id="confirmNewPassword"
          name="confirmPassword"
          type={showConfirm ? "text" : "password"}
          autoComplete="new-password"
          minLength={15}
          maxLength={128}
          required
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          placeholder="Confirm new password"
          aria-label="Confirm new password"
          className="w-full rounded-full border border-zinc-800 bg-zinc-900 pl-5 pr-11 py-3 text-sm text-zinc-50 placeholder:text-zinc-400 outline-none focus:border-[#c8f031] focus:ring-2 focus:ring-[#c8f031]/30 transition"
        />
        <button
          type="button"
          onClick={() => setShowConfirm((v) => !v)}
          aria-label={showConfirm ? "Hide confirm password" : "Show confirm password"}
          className="absolute right-4 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-300 p-1"
        >
          {showConfirm ? (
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

      <input name="factor" value={factor} onChange={e=>setFactor(e.target.value)} autoComplete="one-time-code" maxLength={24} placeholder="Authenticator or recovery code (if enabled)" aria-label="Authenticator or recovery code" className="w-full rounded-full border border-zinc-700 bg-zinc-900 px-5 py-3 text-sm text-white" />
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
        disabled={isUpdating}
        className="w-full rounded-full bg-[#c8f031] hover:bg-[#c8f031] active:scale-[0.99] text-zinc-950 font-semibold py-3 text-sm transition shadow-sm cursor-pointer disabled:opacity-60"
      >
        {isUpdating ? "Updating password…" : "Update password"}
      </button>
    </form>
  );
}
