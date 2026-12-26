"use client";

import { useEffect, useState } from "react";
import {
  requestForgotPasswordOtpAction,
  verifyForgotPasswordOtpAction,
} from "../actions";

export function ForgotPasswordForm() {
  const [step, setStep] = useState<"email" | "otp">("email");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);

  const isBusy = isSending || isResending || isVerifying;

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    setError("");
    setInfo("");

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      setError("Please enter your registered email address.");
      return;
    }

    setIsSending(true);
    try {
      const res = await requestForgotPasswordOtpAction({ email: cleanEmail });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setEmail(res.email);
      setOtp("");
      setStep("otp");
      setResendCooldown(60);
      setInfo("If your account is eligible, check your inbox for a reset code.");
    } catch (err: any) {
      setError(err?.message || "Could not send reset OTP.");
    } finally {
      setIsSending(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0 || isBusy) return;
    setError("");
    setInfo("");
    setIsResending(true);
    try {
      const res = await requestForgotPasswordOtpAction({ email: email.trim().toLowerCase() });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setOtp("");
      setResendCooldown(60);
      setInfo("If your account is eligible, check your inbox for a reset code.");
    } catch (err: any) {
      setError(err?.message || "Failed to resend reset OTP.");
    } finally {
      setIsResending(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    setError("");

    const cleanOtp = otp.trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      setError("Please enter the 6-digit verification code.");
      return;
    }

    setIsVerifying(true);
    try {
      const res = await verifyForgotPasswordOtpAction({
        email: email.trim().toLowerCase(),
        otp: cleanOtp,
      });
      if (res && !res.ok) {
        setError(res.error);
        if (/expired|too many|request a new/i.test(res.error)) {
          setResendCooldown(0);
        }
      }
    } catch (err: any) {
      if (err?.digest?.startsWith("NEXT_REDIRECT")) throw err;
      setError(err?.message || "Invalid or expired OTP code.");
    } finally {
      setIsVerifying(false);
    }
  };

  if (step === "otp") {
    return (
      <form onSubmit={handleVerifyOtp} className="space-y-3 w-full">
        <div className="rounded-2xl bg-[#161616] border border-[#171717] px-4 py-2.5 text-center">
          <p className="text-xs font-semibold text-zinc-100">
            Check your inbox for the reset OTP
          </p>
          <p className="text-[11px] text-zinc-500 mt-0.5 truncate">
            Sent to <strong className="text-zinc-100">{email}</strong>
          </p>
        </div>

        <input
          id="reset-otp"
          name="otp"
          type="text"
          inputMode="numeric"
          maxLength={6}
          required
          autoFocus
          value={otp}
          onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
          placeholder="Enter 6-digit OTP"
          aria-label="6-digit password reset code"
          className="w-full rounded-full border border-zinc-800 bg-zinc-900 px-5 py-2.5 text-center font-mono text-lg font-bold tracking-[0.45em] text-zinc-50 placeholder:text-zinc-400 placeholder:text-xs placeholder:font-sans placeholder:tracking-normal outline-none focus:border-[#c8f031] focus:ring-2 focus:ring-[#c8f031]/30 transition"
        />

        {info && !error && (
          <p className="text-[11px] text-[#e3f98a] text-center font-medium">
            {info}
          </p>
        )}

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
          disabled={isBusy}
          className="w-full rounded-full bg-[#c8f031] hover:bg-[#c8f031] active:scale-[0.99] text-zinc-950 font-semibold py-2.5 text-sm transition shadow-sm cursor-pointer disabled:opacity-60"
        >
          {isVerifying ? "Verifying OTP…" : "Verify OTP & Continue"}
        </button>

        <div className="flex items-center justify-between text-[11px] px-2 pt-0.5">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              setStep("email");
              setError("");
              setInfo("");
              setOtp("");
            }}
            className="text-zinc-500 hover:text-zinc-100 font-medium cursor-pointer disabled:opacity-50"
          >
            ← Change email
          </button>
          <button
            type="button"
            disabled={resendCooldown > 0 || isBusy}
            onClick={handleResendOtp}
            className="text-[#e3f98a] hover:text-[#e3f98a] font-semibold disabled:text-zinc-400 disabled:cursor-not-allowed cursor-pointer"
          >
            {isResending
              ? "Resending OTP…"
              : resendCooldown > 0
              ? `Resend in ${resendCooldown}s`
              : "Resend OTP"}
          </button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={handleSendOtp} className="space-y-3.5 w-full">
      <input
        id="forgot-email"
        name="email"
        type="email"
        autoComplete="email"
        maxLength={254}
        required
        autoFocus
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="Registered email address"
        aria-label="Registered email address"
        className="w-full rounded-full border border-zinc-800 bg-zinc-900 px-5 py-3 text-sm text-zinc-50 placeholder:text-zinc-400 outline-none focus:border-[#c8f031] focus:ring-2 focus:ring-[#c8f031]/30 transition"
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
        disabled={isBusy}
        className="w-full rounded-full bg-[#c8f031] hover:bg-[#c8f031] active:scale-[0.99] text-zinc-950 font-semibold py-3 text-sm transition shadow-sm cursor-pointer disabled:opacity-60"
      >
        {isSending ? "Checking email & sending OTP…" : "Send Reset OTP"}
      </button>
    </form>
  );
}
