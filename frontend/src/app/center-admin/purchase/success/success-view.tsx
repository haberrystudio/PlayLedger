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
    <main className="h-dvh w-full bg-[#c7ef8a] p-3 sm:p-6 flex items-center justify-center overflow-hidden">
      <section
        aria-labelledby="purchase-success-heading"
        className="w-full max-w-lg bg-white rounded-[26px] sm:rounded-[30px] shadow-[0_22px_60px_rgba(20,50,20,0.14)] px-6 py-7 sm:px-9 sm:py-8 flex flex-col items-center text-center text-zinc-900 overflow-hidden"
      >
        {/* Brand */}
        <div className="flex items-center gap-2 mb-5">
          <span className="w-6 h-6 rounded-lg bg-[#9ee247] flex items-center justify-center text-zinc-900 font-black text-xs shadow-sm">
            P
          </span>
          <span className="font-bold text-base tracking-tight text-zinc-900">
            PlayLedger
          </span>
        </div>

        {/* Animated Success Ring */}
        <div className="w-16 h-16 rounded-full bg-[#f4fce8] border-2 border-[#a2e54b] flex items-center justify-center mb-4 shadow-sm">
          <svg
            className="w-8 h-8 text-[#4b8a10]"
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

        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f4fce8] border border-[#c7ef8a] px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#43780b]">
          Membership Activated
        </span>

        <h1
          id="purchase-success-heading"
          className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 mt-2.5"
        >
          Payment Successful!
        </h1>
        <p className="text-xs sm:text-sm text-zinc-500 mt-1.5 max-w-sm">
          Welcome to PlayLedger. Your dashboard for{" "}
          <strong className="text-zinc-800">{centerName}</strong> is ready to use.
        </p>

        {/* Payment Summary Card */}
        <div className="w-full rounded-2xl border border-zinc-200/80 bg-zinc-50/70 px-4 py-3.5 mt-5 space-y-2 text-xs text-left">
          <div className="flex items-center justify-between gap-2">
            <span className="text-zinc-500">Plan</span>
            <span className="font-semibold text-zinc-900">{plan} (Annual)</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-zinc-500">Account</span>
            <span className="font-medium text-zinc-700 truncate">{adminEmail}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-zinc-500">Amount Paid (incl. 18% GST)</span>
            <span className="font-bold text-[#3f750b] tabular-nums">
              ₹{totalAmountDisplay}
            </span>
          </div>
          {paymentId && (
            <div className="flex items-center justify-between gap-2 border-t border-zinc-200/70 pt-2">
              <span className="text-zinc-500">Razorpay Payment ID</span>
              <span className="font-mono text-[11px] text-zinc-700">{paymentId}</span>
            </div>
          )}
          {orderId && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-500">Order ID</span>
              <span className="font-mono text-[11px] text-zinc-700">{orderId}</span>
            </div>
          )}
        </div>

        {/* 4-Second Countdown Progress Bar */}
        <div className="w-full mt-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-600">
            <span>Redirecting to your dashboard…</span>
            <span className="font-bold text-[#4b8a10] tabular-nums">
              {secondsLeft}s
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-zinc-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-[#84d42b] transition-all duration-700 ease-out"
              style={{ width: `${Math.max(15, progressPercent)}%` }}
            />
          </div>
        </div>

        <Link
          href={targetHref}
          className="mt-5 w-full rounded-full bg-[#a2e54b] hover:bg-[#93da38] active:scale-[0.99] text-zinc-900 font-semibold py-2.5 text-sm transition shadow-sm"
        >
          {targetHref === "/center-admin/owner"
            ? "Go to Arena Owner Hub now →"
            : "Go to Dashboard now →"}
        </Link>
      </section>
    </main>
  );
}
