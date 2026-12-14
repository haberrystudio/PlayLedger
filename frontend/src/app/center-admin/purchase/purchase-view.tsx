"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  centerSignOut,
  createPurchaseOrderAction,
  recordPurchaseFailureAction,
  verifyPurchasePaymentAction,
} from "../actions";

export interface PurchasePlanSpec {
  key: "single" | "owner";
  name: string;
  tagline: string;
  badge?: string;
  maxVenues: number;
  maxStations: number;
  baseAmountInr: number;
  gstRatePercent: number;
  baseAmountPaise: number;
  gstAmountPaise: number;
  totalAmountPaise: number;
  gstAmountDisplay: string;
  totalAmountDisplay: string;
  features: string[];
}

export interface PurchaseStatusData {
  purchased: boolean;
  subscriptionStatus: string;
  organizationStatus: string;
  plan: string;
  maxCenters?: number;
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
  plans?: PurchasePlanSpec[];
  supportEmail: string;
}

const FALLBACK_PLANS: PurchasePlanSpec[] = [
  {
    key: "single",
    name: "Single Game Center",
    tagline: "Everything needed to run 1 gaming lounge",
    maxVenues: 1,
    maxStations: 50,
    baseAmountInr: 5999,
    gstRatePercent: 18,
    baseAmountPaise: 599900,
    gstAmountPaise: 107982,
    totalAmountPaise: 707882,
    gstAmountDisplay: "1,079.82",
    totalAmountDisplay: "7,078.82",
    features: [
      "Manage 1 Game Center",
      "Custom PS5, Pool & Carrom stations",
      "2D floor plan designer",
      "Pause-excluded billing slips (INR)",
    ],
  },
  {
    key: "owner",
    name: "Arena Owner Pass",
    tagline: "Owner access for managing multiple game centers",
    badge: "Up to 4 Centers",
    maxVenues: 4,
    maxStations: 200,
    baseAmountInr: 11999,
    gstRatePercent: 18,
    baseAmountPaise: 1199900,
    gstAmountPaise: 215982,
    totalAmountPaise: 1415882,
    gstAmountDisplay: "2,159.82",
    totalAmountDisplay: "14,158.82",
    features: [
      "Manage up to 4 Game Centers",
      "Instant center switcher & creation",
      "2D floor plan & custom pricing per branch",
      "Windows Counter sync & priority support",
    ],
  },
];

interface RazorpayErrorEvent {
  error?: {
    code?: string;
    description?: string;
    source?: string;
    step?: string;
    reason?: string;
    metadata?: {
      order_id?: string;
      payment_id?: string;
    };
  };
}

interface PaymentFailureState {
  title: string;
  reason: string;
  code?: string;
  orderId?: string;
  paymentId?: string;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, cb: (res: RazorpayErrorEvent) => void) => void;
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
      existing.remove();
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
  const plans = data.plans?.length ? data.plans : FALLBACK_PLANS;
  const [selectedKey, setSelectedKey] = useState<"single" | "owner">("single");
  const [isPaying, setIsPaying] = useState(false);
  const [paymentFailure, setPaymentFailure] = useState<PaymentFailureState | null>(null);
  const [statusMessage, setStatusMessage] = useState("");

  const activePlan = plans.find((p) => p.key === selectedKey) || plans[0];

  const handleRazorpayPurchase = async () => {
    if (isPaying) return;
    setPaymentFailure(null);
    setStatusMessage("");
    setIsPaying(true);

    try {
      const [scriptLoaded, orderRes] = await Promise.all([
        loadRazorpayCheckoutScript(),
        createPurchaseOrderAction(activePlan.key),
      ]);

      if (!orderRes.ok) {
        setPaymentFailure({
          title: "Could not start payment",
          reason: orderRes.error,
        });
        setIsPaying(false);
        return;
      }
      if (!scriptLoaded || !window.Razorpay) {
        setPaymentFailure({
          title: "Gateway unavailable",
          reason: "Could not load Razorpay checkout. Please check your connection and retry.",
          orderId: orderRes.orderId,
        });
        setIsPaying(false);
        return;
      }

      let failureRecordedInSession = false;

      const razorpay = new window.Razorpay({
        key: orderRes.keyId,
        amount: orderRes.amountPaise,
        currency: orderRes.currency,
        name: "PlayLedger",
        description: `${activePlan.name} (₹${activePlan.baseAmountInr.toLocaleString("en-IN")} + 18% GST)`,
        order_id: orderRes.orderId,
        retry: { enabled: true, max_count: 3 },
        prefill: {
          name: orderRes.adminName,
          email: orderRes.adminEmail,
          contact: orderRes.adminPhone || undefined,
        },
        notes: {
          centerName: orderRes.centerName,
          plan: activePlan.name,
          maxCenters: String(activePlan.maxVenues),
        },
        theme: {
          color: "#84d42b",
        },
        modal: {
          ondismiss: () => {
            setIsPaying(false);
            if (!failureRecordedInSession) {
              setStatusMessage(
                "Checkout window closed before payment completed. Click Pay below anytime to retry."
              );
            }
          },
        },
        handler: async (paymentRes: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          setStatusMessage("Verifying payment & activating your center dashboard…");
          try {
            const verified = await verifyPurchasePaymentAction({
              razorpay_order_id: paymentRes.razorpay_order_id,
              razorpay_payment_id: paymentRes.razorpay_payment_id,
              razorpay_signature: paymentRes.razorpay_signature,
            });

            if (!verified.ok) {
              failureRecordedInSession = true;
              setStatusMessage("");
              setPaymentFailure({
                title: "Payment verification failed",
                reason: verified.error,
                orderId: paymentRes.razorpay_order_id,
                paymentId: paymentRes.razorpay_payment_id,
              });
              void recordPurchaseFailureAction({
                orderId: paymentRes.razorpay_order_id,
                paymentId: paymentRes.razorpay_payment_id,
                reason: verified.error,
                planName: activePlan.name,
              });
              setIsPaying(false);
              return;
            }

            const params = new URLSearchParams({
              paymentId: paymentRes.razorpay_payment_id,
              orderId: paymentRes.razorpay_order_id,
              plan: verified.planName || activePlan.name,
              amount: activePlan.totalAmountDisplay,
            });
            router.replace(`/center-admin/purchase/success?${params.toString()}`);
            router.refresh();
          } catch (err: any) {
            failureRecordedInSession = true;
            setStatusMessage("");
            const reason = err?.message || "Unexpected verification failure.";
            setPaymentFailure({
              title: "Verification error",
              reason,
              orderId: paymentRes.razorpay_order_id,
              paymentId: paymentRes.razorpay_payment_id,
            });
            setIsPaying(false);
          }
        },
      });

      razorpay.on("payment.failed", (failEvent) => {
        failureRecordedInSession = true;
        const err = failEvent?.error;
        const reason =
          err?.description ||
          err?.reason ||
          "Transaction failed or was declined by your bank/UPI.";
        const failOrderId = err?.metadata?.order_id || orderRes.orderId;
        const failPaymentId = err?.metadata?.payment_id;

        setStatusMessage("");
        setPaymentFailure({
          title: "Payment Failed",
          reason,
          code: err?.code,
          orderId: failOrderId,
          paymentId: failPaymentId,
        });
        setIsPaying(false);

        void recordPurchaseFailureAction({
          orderId: failOrderId,
          paymentId: failPaymentId,
          code: err?.code,
          reason,
          planName: activePlan.name,
        });
      });

      razorpay.open();
    } catch (err: any) {
      setPaymentFailure({
        title: "Checkout error",
        reason: err?.message || "Unexpected error starting Razorpay checkout.",
      });
      setIsPaying(false);
    }
  };

  const mailtoHref = `mailto:${encodeURIComponent(
    data.supportEmail
  )}?subject=${encodeURIComponent(
    paymentFailure
      ? `PlayLedger Payment Issue — ${data.centerName}`
      : `PlayLedger Onboarding Support — ${data.centerName}`
  )}&body=${encodeURIComponent(
    `Hi PlayLedger Onboarding Team,\n\nI registered "${data.centerName}" (${data.adminEmail}) and need assistance from a Customer Care Executive.\n\nSelected Plan: ${activePlan.name}\nCenter Name: ${data.centerName}\nAdmin Name: ${data.adminName}\nPhone: ${data.adminPhone || "N/A"}${
      paymentFailure
        ? `\n\nLast Payment Issue:\nReason: ${paymentFailure.reason}${
            paymentFailure.orderId ? `\nOrder ID: ${paymentFailure.orderId}` : ""
          }${paymentFailure.paymentId ? `\nPayment ID: ${paymentFailure.paymentId}` : ""}`
        : ""
    }\n`
  )}`;

  return (
    <main className="h-dvh w-full bg-[#141416] p-2.5 sm:p-4 lg:p-5 flex items-center justify-center overflow-hidden">
      <div className="w-full max-w-6xl h-full max-h-[700px] bg-zinc-900 rounded-[22px] sm:rounded-[28px] shadow-[0_22px_60px_rgba(20,50,20,0.14)] px-4 py-3.5 sm:px-7 sm:py-5 flex flex-col justify-between text-zinc-50 overflow-hidden">
        {/* Top Bar */}
        <header className="flex items-center justify-between gap-3 border-b border-zinc-800 pb-2.5 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-[#ff5a1f] flex items-center justify-center text-zinc-950 font-black text-sm shadow-sm shrink-0">
              P
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-bold text-base sm:text-lg tracking-tight text-zinc-50">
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
              className="rounded-full border border-zinc-800 hover:border-zinc-700 bg-zinc-800 hover:bg-zinc-800 px-3.5 py-1.5 text-xs font-semibold text-zinc-300 transition cursor-pointer shrink-0"
            >
              Sign out
            </button>
          </form>
        </header>

        {/* Main Split Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-5 items-stretch my-auto py-2 overflow-hidden">
          {/* LEFT: Dual Plan Selection + GST Summary + Checkout */}
          <section
            aria-labelledby="purchase-plan-heading"
            className="lg:col-span-8 rounded-2xl border border-zinc-800 bg-zinc-800/70 p-3.5 sm:p-4.5 flex flex-col justify-between gap-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h1
                  id="purchase-plan-heading"
                  className="text-base sm:text-xl font-bold tracking-tight text-zinc-50"
                >
                  Choose your PlayLedger membership
                </h1>
                <p className="text-[11px] sm:text-xs text-zinc-500">
                  Pick Single Game Center (₹5,999 + GST) or Arena Owner Pass (₹11,999 + GST)
                </p>
              </div>
            </div>

            {/* 2 Plan Selector Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {plans.map((plan) => {
                const isSelected = plan.key === activePlan.key;
                return (
                  <button
                    key={plan.key}
                    type="button"
                    onClick={() => {
                      setSelectedKey(plan.key);
                      setPaymentFailure(null);
                    }}
                    aria-pressed={isSelected}
                    className={`text-left rounded-2xl border p-3 sm:p-3.5 transition cursor-pointer flex flex-col justify-between gap-2 ${
                      isSelected
                        ? "border-[#ff5a1f] bg-zinc-900 ring-2 ring-[#ff5a1f]/40 shadow-sm"
                        : "border-zinc-800 bg-zinc-900/70 hover:bg-zinc-900 hover:border-zinc-700"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs sm:text-sm font-bold text-zinc-50">
                          {plan.name}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            plan.maxVenues > 1
                              ? "bg-[#1b110d] border border-[#b9e878] text-[#3d730a]"
                              : "bg-zinc-800 text-zinc-300"
                          }`}
                        >
                          {plan.badge || `${plan.maxVenues} Center`}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-500 mt-0.5">{plan.tagline}</p>

                      <div className="mt-2 flex items-baseline gap-1.5">
                        <span className="text-xl sm:text-2xl font-extrabold tracking-tight text-zinc-50 tabular-nums">
                          ₹{plan.baseAmountInr.toLocaleString("en-IN")}
                        </span>
                        <span className="text-[11px] font-medium text-zinc-500">
                          + {plan.gstRatePercent}% GST / yr
                        </span>
                      </div>
                    </div>

                    <ul className="space-y-1 text-[11px] text-zinc-200 pt-1 border-t border-zinc-800">
                      {plan.features.map((feat) => (
                        <li key={feat} className="flex items-center gap-1.5">
                          <span className="text-[#569e13] font-bold shrink-0">✓</span>
                          <span className="truncate">{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </button>
                );
              })}
            </div>

            {/* Selected Plan GST Summary */}
            <div className="rounded-xl bg-zinc-900 border border-zinc-800/80 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-3 text-zinc-300">
                <span>
                  Base: <strong className="text-zinc-50 tabular-nums">₹{activePlan.baseAmountInr.toLocaleString("en-IN")}</strong>
                </span>
                <span className="text-zinc-300">|</span>
                <span>
                  GST ({activePlan.gstRatePercent}%):{" "}
                  <strong className="text-zinc-50 tabular-nums">₹{activePlan.gstAmountDisplay}</strong>
                </span>
              </div>
              <div className="font-bold text-zinc-50 text-xs sm:text-sm">
                Total:{" "}
                <span className="text-[#3f750b] tabular-nums">
                  ₹{activePlan.totalAmountDisplay}
                </span>
              </div>
            </div>

            {/* Feedback + Checkout Buttons */}
            <div className="space-y-1.5">
              {statusMessage && !paymentFailure && (
                <p className="text-xs text-[#ff9a73] text-center font-medium bg-[#1b110d] border border-[#141416] rounded-full py-1 px-3">
                  {statusMessage}
                </p>
              )}

              {paymentFailure && (
                <div
                  role="alert"
                  className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-900 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-bold text-red-700">
                      <span>⚠ {paymentFailure.title}</span>
                      {paymentFailure.code && (
                        <span className="font-mono text-[10px] bg-red-100 px-1.5 py-0.5 rounded">
                          {paymentFailure.code}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-red-700 mt-0.5 leading-snug">
                      {paymentFailure.reason}{" "}
                      <span className="text-red-500">
                        (Any debited amount is auto-refunded within 5–7 business days.)
                      </span>
                    </p>
                    {(paymentFailure.orderId || paymentFailure.paymentId) && (
                      <p className="text-[10px] font-mono text-red-600 mt-0.5 truncate">
                        {paymentFailure.orderId ? `Order: ${paymentFailure.orderId}` : ""}{" "}
                        {paymentFailure.paymentId ? `· Pay: ${paymentFailure.paymentId}` : ""}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={handleRazorpayPurchase}
                      className="rounded-full bg-red-600 hover:bg-red-700 text-white font-semibold px-2.5 py-1 text-[11px] cursor-pointer transition"
                    >
                      Retry
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentFailure(null)}
                      aria-label="Dismiss payment error"
                      className="text-red-400 hover:text-red-700 px-1 py-0.5 text-xs cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <button
                  type="button"
                  disabled={isPaying}
                  onClick={handleRazorpayPurchase}
                  className="sm:col-span-7 rounded-full bg-[#ff5a1f] hover:bg-[#ff7440] active:scale-[0.99] text-zinc-950 font-bold py-2.5 text-xs sm:text-sm transition shadow-sm cursor-pointer disabled:opacity-60"
                >
                  {isPaying
                    ? "Opening Razorpay…"
                    : paymentFailure
                    ? `Retry ₹${activePlan.totalAmountDisplay} — ${activePlan.name}`
                    : `Pay ₹${activePlan.totalAmountDisplay} — ${activePlan.name}`}
                </button>

                {/* Static 7-Day Free Trial button per spec */}
                <button
                  type="button"
                  aria-disabled="true"
                  className="sm:col-span-5 rounded-full border border-zinc-800 bg-zinc-900 text-zinc-200 font-semibold py-2.5 px-3 text-xs flex items-center justify-center gap-1.5 cursor-default"
                >
                  <span>7-Day Free Trial</span>
                  <span className="rounded-full bg-zinc-800 border border-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-500">
                    Unavailable
                  </span>
                </button>
              </div>
            </div>
          </section>

          {/* RIGHT: Contact Customer Care Executive Panel */}
          <aside
            aria-labelledby="customer-care-heading"
            className="lg:col-span-4 rounded-2xl bg-[#171615] text-white p-4 sm:p-5 flex flex-col justify-between gap-3"
          >
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ff5a1f]/15 border border-[#ff5a1f]/30 px-2.5 py-0.5 text-[10px] font-semibold text-[#b8f066]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#ff5a1f]" />
                Dedicated Onboarding Desk
              </span>

              <h2
                id="customer-care-heading"
                className="text-base sm:text-lg font-bold tracking-tight text-white mt-2.5"
              >
                Contact Customer Care Executive
              </h2>
              <p className="text-[11px] sm:text-xs text-zinc-400 mt-1.5 leading-relaxed">
                Need GST invoice details, multi-branch onboarding, or floor-plan help for{" "}
                <strong className="text-zinc-200">{data.centerName}</strong>? Connect with our
                executive team.
              </p>

              <div className="mt-3.5 space-y-2 text-xs">
                <div className="rounded-xl bg-zinc-900/5 border border-white/10 px-3 py-2">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">
                    Onboarding Email
                  </div>
                  <div className="text-white font-medium truncate mt-0.5">
                    {data.supportEmail}
                  </div>
                </div>

                <div className="rounded-xl bg-zinc-900/5 border border-white/10 px-3 py-2">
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
                className="w-full rounded-full bg-zinc-900 hover:bg-zinc-800 text-zinc-50 font-semibold py-2.5 text-xs transition flex items-center justify-center gap-1.5"
              >
                <span>Contact Customer Care Executive</span>
                <span aria-hidden="true">→</span>
              </a>
              <p className="text-[10px] text-zinc-400 text-center">
                Secured payments via Razorpay · Instant dashboard activation
              </p>
            </div>
          </aside>
        </div>

        {/* Footer */}
        <footer className="border-t border-zinc-800 pt-2 flex items-center justify-between text-[11px] text-zinc-400 shrink-0">
          <span>Account status: Pending membership activation</span>
          <span>INR (₹) · GST compliant billing</span>
        </footer>
      </div>
    </main>
  );
}
