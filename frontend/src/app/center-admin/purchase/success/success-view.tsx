"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

interface PurchaseSuccessViewProps {
  centerName: string;
  adminEmail: string;
  plan: string;
  totalAmountDisplay: string;
  paymentId?: string;
  orderId?: string;
  targetHref?: string;
}

export function PurchaseSuccessView({
  centerName,
  adminEmail,
  plan,
  totalAmountDisplay,
  paymentId,
  orderId,
  targetHref = "/center-admin",
}: PurchaseSuccessViewProps) {
  const router = useRouter();
  const [secondsLeft, setSecondsLeft] = useState(4);

  useEffect(() => {
    const countdown = setInterval(() => {
      setSecondsLeft((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);

    const redirectTimer = setTimeout(() => {
      router.replace(targetHref);
      router.refresh();
    }, 4000);

    return () => {
      clearInterval(countdown);
      clearTimeout(redirectTimer);
    };
  }, [router, targetHref]);

  const progressPercent = Math.round(((4 - secondsLeft) / 4) * 100);

  return (
    <main className="h-dvh w-full bg-[#171717] p-3 sm:p-6 flex items-center justify-center overflow-hidden">
      <section
        aria-labelledby="purchase-success-heading"
        className="w-full max-w-lg bg-zinc-900 rounded-[26px] sm:rounded-[30px] shadow-[0_22px_60px_rgba(22,22,22,0.14)] px-6 py-7 sm:px-9 sm:py-8 flex flex-col items-center text-center text-zinc-50 overflow-hidden"
      >
        {/* Brand */}
        <div className="flex items-center gap-2 mb-5">
          <span className="w-6 h-6 rounded-lg bg-[#c8f031] flex items-center justify-center text-zinc-950 font-black text-xs shadow-sm">
            P
          </span>
          <span className="font-bold text-base tracking-tight text-zinc-50">
            PlayLedger
          </span>
        </div>

        {/* Animated Success Ring */}
        <div className="w-16 h-16 rounded-full bg-[#161616] border-2 border-[#c8f031] flex items-center justify-center mb-4 shadow-sm">
          <svg
            className="w-8 h-8 text-[#e3f98a]"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2.5"
              d="M5 13l4 4L19 7"
            />
          </svg>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#161616] border border-[#171717] px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#d2f55a]">
          Membership Activated
        </span>

        <h1
          id="purchase-success-heading"
          className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-50 mt-2.5"
        >
          Payment Successful!
        </h1>
        <p className="text-xs sm:text-sm text-zinc-500 mt-1.5 max-w-sm">
          Welcome to PlayLedger. Your dashboard for{" "}
          <strong className="text-zinc-100">{centerName}</strong> is ready to use.
        </p>

        {/* Payment Summary Card */}
        <div className="w-full rounded-2xl border border-zinc-800/80 bg-zinc-800/70 px-4 py-3.5 mt-5 space-y-2 text-xs text-left">
          <div className="flex items-center justify-between gap-2">
            <span className="text-zinc-500">Plan</span>
            <span className="font-semibold text-zinc-50">{plan} (Annual)</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-zinc-500">Account</span>
            <span className="font-medium text-zinc-200 truncate">{adminEmail}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-zinc-500">Amount Paid (incl. 18% GST)</span>
            <span className="font-bold text-[#d2f55a] tabular-nums">
              ₹{totalAmountDisplay}
            </span>
          </div>
          {paymentId && (
            <div className="flex items-center justify-between gap-2 border-t border-zinc-800/70 pt-2">
              <span className="text-zinc-500">Razorpay Payment ID</span>
              <span className="font-mono text-[11px] text-zinc-200">{paymentId}</span>
            </div>
          )}
          {orderId && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-500">Order ID</span>
              <span className="font-mono text-[11px] text-zinc-200">{orderId}</span>
            </div>
          )}
        </div>

        {/* 4-Second Countdown Progress Bar */}
        <div className="w-full mt-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-300">
            <span>Redirecting to your dashboard…</span>
            <span className="font-bold text-[#e3f98a] tabular-nums">
              {secondsLeft}s
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-zinc-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-[#d2f55a] transition-all duration-700 ease-out"
              style={{ width: `${Math.max(15, progressPercent)}%` }}
            />
          </div>
        </div>

        <Link
          href={targetHref}
          className="mt-5 w-full rounded-full bg-[#c8f031] hover:bg-[#c8f031] active:scale-[0.99] text-zinc-950 font-semibold py-2.5 text-sm transition shadow-sm"
        >
          {targetHref === "/center-admin/owner"
            ? "Go to Arena Owner Hub now →"
            : "Go to Dashboard now →"}
        </Link>
      </section>
    </main>
  );
}
