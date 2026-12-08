"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  centerSignOut,
  createPurchaseOrderAction,
  verifyPurchasePaymentAction,
} from "../actions";

export interface PurchaseStatusData {
  purchased: boolean;
  subscriptionStatus: string;
  organizationStatus: string;
  plan: string;
  centerName: string;
  adminName: string;
  adminEmail: string;
  adminPhone: string | null;
  baseAmountInr: number;
  gstRatePercent: number;
  baseAmountPaise: number;
  gstAmountPaise: number;
  totalAmountPaise: number;
  gstAmountDisplay: string;
  totalAmountDisplay: string;
  supportEmail: string;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, cb: (res: { error?: { description?: string } }) => void) => void;
    };
  }
}

function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);

  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(Boolean(window.Razorpay)), {
        once: true,
      });
      existing.addEventListener("error", () => resolve(false), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function PurchaseOnboardingView({ data }: { data: PurchaseStatusData }) {
  const router = useRouter();
  const [isPaying, setIsPaying] = useState(false);
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

  const handleRazorpayPurchase = async () => {
    if (isPaying) return;
    setError("");
    setStatusMessage("");
    setIsPaying(true);

    try {
      const [scriptLoaded, orderRes] = await Promise.all([
        loadRazorpayCheckoutScript(),
        createPurchaseOrderAction(),
      ]);

      if (!orderRes.ok) {
        setError(orderRes.error);
        setIsPaying(false);
        return;
      }
      if (!scriptLoaded || !window.Razorpay) {
        setError("Could not load Razorpay checkout script. Check your internet connection.");
        setIsPaying(false);
        return;
      }

      const razorpay = new window.Razorpay({
        key: orderRes.keyId,
        amount: orderRes.amountPaise,
        currency: orderRes.currency,
        name: "PlayLedger",
        description: `${data.plan} Membership (₹6,999 + 18% GST)`,
        order_id: orderRes.orderId,
        prefill: {
          name: orderRes.adminName,
          email: orderRes.adminEmail,
          contact: orderRes.adminPhone || undefined,
        },
        notes: {
          centerName: orderRes.centerName,
          plan: data.plan,
        },
        theme: {
          color: "#84d42b",
        },
        modal: {
          ondismiss: () => {
            setIsPaying(false);
          },
        },
        handler: async (paymentRes: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          setStatusMessage("Verifying payment & activating your center dashboard…");
          const verified = await verifyPurchasePaymentAction({
            razorpay_order_id: paymentRes.razorpay_order_id,
            razorpay_payment_id: paymentRes.razorpay_payment_id,
            razorpay_signature: paymentRes.razorpay_signature,
          });

          if (!verified.ok) {
            setError(verified.error);
            setStatusMessage("");
            setIsPaying(false);
            return;
          }

          router.replace("/center-admin");
          router.refresh();
        },
      });

      razorpay.on("payment.failed", (failEvent) => {
        setError(
          failEvent?.error?.description ||
            "Payment failed or was declined. Please retry or contact Customer Care."
        );
        setIsPaying(false);
      });

      razorpay.open();
    } catch (err: any) {
      setError(err?.message || "Unexpected error starting Razorpay checkout.");
      setIsPaying(false);
    }
  };

  const mailtoHref = `mailto:${encodeURIComponent(
    data.supportEmail
  )}?subject=${encodeURIComponent(
    `PlayLedger Onboarding Support — ${data.centerName}`
  )}&body=${encodeURIComponent(
    `Hi PlayLedger Onboarding Team,\n\nI just registered "${data.centerName}" (${data.adminEmail}) and would like assistance from a Customer Care Executive for completing onboarding.\n\nCenter Name: ${data.centerName}\nAdmin Name: ${data.adminName}\nPhone: ${data.adminPhone || "N/A"}\n`
  )}`;

  return (
    <main className="h-dvh w-full bg-[#c7ef8a] p-3 sm:p-5 lg:p-6 flex items-center justify-center overflow-hidden">
      <div className="w-full max-w-5xl h-full max-h-[680px] bg-white rounded-[24px] sm:rounded-[30px] shadow-[0_22px_60px_rgba(20,50,20,0.14)] px-5 py-4 sm:px-8 sm:py-6 flex flex-col justify-between text-zinc-900 overflow-hidden">
        {/* Top Bar */}
        <header className="flex items-center justify-between gap-3 border-b border-zinc-100 pb-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-[#9ee247] flex items-center justify-center text-zinc-900 font-black text-sm shadow-sm shrink-0">
              P
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-bold text-base sm:text-lg tracking-tight text-zinc-900">
                  PlayLedger
                </span>
                <span className="inline-flex items-center rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[10px] font-semibold text-amber-700">
                  Membership Required
                </span>
              </div>
              <p className="text-[11px] text-zinc-500 truncate">
                {data.centerName} · {data.adminEmail}
              </p>
            </div>
          </div>

          <form action={centerSignOut}>
            <button
              type="submit"
              className="rounded-full border border-zinc-200 hover:border-zinc-300 bg-zinc-50 hover:bg-zinc-100 px-3.5 py-1.5 text-xs font-semibold text-zinc-600 transition cursor-pointer shrink-0"
            >
              Sign out
            </button>
          </form>
        </header>

        {/* Main 2-Column Content */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-stretch my-auto py-3 overflow-hidden">
          {/* LEFT: Membership Purchase Card */}
          <section
            aria-labelledby="purchase-plan-heading"
            className="lg:col-span-7 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4 sm:p-5 flex flex-col justify-between gap-3"
          >
            <div>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#f4fce8] border border-[#c7ef8a] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#43780b]">
                    {data.plan}
                  </span>
                  <h1
                    id="purchase-plan-heading"
                    className="text-lg sm:text-2xl font-bold tracking-tight text-zinc-900 mt-1.5 leading-snug"
                  >
                    Unlock your Gaming Center Dashboard
                  </h1>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xl sm:text-2xl font-extrabold tracking-tight text-zinc-900">
                    ₹6,999
                  </div>
                  <div className="text-[11px] font-medium text-zinc-500">+ 18% GST</div>
                </div>
              </div>

              {/* Price Breakdown */}
              <div className="mt-3 rounded-xl bg-white border border-zinc-200/80 px-3.5 py-2.5 space-y-1 text-xs">
                <div className="flex items-center justify-between text-zinc-600">
                  <span>{data.plan} Annual License</span>
                  <span className="font-medium text-zinc-800 tabular-nums">₹6,999.00</span>
                </div>
                <div className="flex items-center justify-between text-zinc-600">
                  <span>GST ({data.gstRatePercent}%)</span>
                  <span className="font-medium text-zinc-800 tabular-nums">
                    ₹{data.gstAmountDisplay}
                  </span>
                </div>
                <div className="border-t border-zinc-100 pt-1.5 mt-1 flex items-center justify-between font-bold text-zinc-900 text-sm">
                  <span>Total Payable via Razorpay</span>
                  <span className="tabular-nums text-[#3f750b]">
                    ₹{data.totalAmountDisplay}
                  </span>
                </div>
              </div>

              {/* Features */}
              <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 mt-3 text-[11px] sm:text-xs text-zinc-700">
                {[
                  "Custom PS5, Pool & Carrom stations",
                  "Interactive 2D floor plan designer",
                  "Pause-excluded billing slips (INR)",
                  "Windows Counter sync & telemetry",
                ].map((item) => (
                  <div key={item} className="flex items-center gap-1.5">
                    <span className="w-4 h-4 rounded-full bg-[#e9f9cf] text-[#4b8a10] flex items-center justify-center shrink-0 text-[10px] font-bold">
                      ✓
                    </span>
                    <span className="truncate">{item}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2 pt-1">
              {statusMessage && !error && (
                <p className="text-xs text-[#4b8a10] text-center font-medium bg-[#f4fce8] border border-[#c7ef8a] rounded-full py-1.5 px-3">
                  {statusMessage}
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
                type="button"
                disabled={isPaying}
                onClick={handleRazorpayPurchase}
                className="w-full rounded-full bg-[#a2e54b] hover:bg-[#93da38] active:scale-[0.99] text-zinc-900 font-bold py-2.5 sm:py-3 text-xs sm:text-sm transition shadow-sm cursor-pointer disabled:opacity-60"
              >
                {isPaying
                  ? "Opening Razorpay Checkout…"
                  : `Purchase Membership — ₹${data.totalAmountDisplay}`}
              </button>

              {/* Static 7-Day Free Trial button per spec */}
              <button
                type="button"
                aria-disabled="true"
                className="w-full rounded-full border border-zinc-200 bg-white text-zinc-700 font-semibold py-2 text-xs sm:text-sm flex items-center justify-center gap-2 cursor-default"
              >
                <span>Start 7-Day Free Trial</span>
                <span className="rounded-full bg-zinc-100 border border-zinc-200 px-2 py-0.5 text-[10px] font-medium text-zinc-500">
                  Unavailable
                </span>
              </button>
            </div>
          </section>

          {/* RIGHT: Contact Customer Care Executive Onboarding Panel */}
          <aside
            aria-labelledby="customer-care-heading"
            className="lg:col-span-5 rounded-2xl bg-[#131c12] text-white p-4 sm:p-5 flex flex-col justify-between gap-3"
          >
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#a2e54b]/15 border border-[#a2e54b]/30 px-2.5 py-0.5 text-[10px] font-semibold text-[#b8f066]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#a2e54b]" />
                Dedicated Onboarding Desk
              </span>

              <h2
                id="customer-care-heading"
                className="text-lg sm:text-xl font-bold tracking-tight text-white mt-2.5"
              >
                Contact Customer Care Executive
              </h2>
              <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                Need GST invoice assistance, custom floor-plan setup, or guided onboarding for{" "}
                <strong className="text-zinc-200">{data.centerName}</strong>? Our onboarding
                specialists help you go live smoothly.
              </p>

              <div className="mt-4 space-y-2 text-xs">
                <div className="rounded-xl bg-white/5 border border-white/10 px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">
                      Onboarding Email
                    </div>
                    <div className="text-white font-medium truncate">{data.supportEmail}</div>
                  </div>
                  <span className="text-[10px] text-[#a2e54b] font-semibold shrink-0">
                    Fast Reply
                  </span>
                </div>

                <div className="rounded-xl bg-white/5 border border-white/10 px-3.5 py-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">
                    Executive Hours
                  </div>
                  <div className="text-zinc-200 font-medium mt-0.5">
                    Mon – Sat · 9:00 AM to 8:00 PM IST
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <a
                href={mailtoHref}
                className="w-full rounded-full bg-white hover:bg-zinc-100 text-zinc-900 font-semibold py-2.5 text-xs sm:text-sm transition flex items-center justify-center gap-2"
              >
                <span>Contact Customer Care Executive</span>
                <span aria-hidden="true">→</span>
              </a>
              <p className="text-[10px] text-zinc-400 text-center">
                Secured payments powered by Razorpay · Instant dashboard activation upon payment
              </p>
            </div>
          </aside>
        </div>

        {/* Footer */}
        <footer className="border-t border-zinc-100 pt-2.5 flex items-center justify-between text-[11px] text-zinc-400 shrink-0">
          <span>Account status: Pending membership activation</span>
          <span>INR (₹) · GST compliant billing</span>
        </footer>
      </div>
    </main>
  );
}
