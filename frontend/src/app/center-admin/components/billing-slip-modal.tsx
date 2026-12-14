"use client";

import { useState } from "react";

interface BillingSlipModalProps {
  slip: any;
  center: any;
  isPending: boolean;
  onClose: () => void;
  onSettle: (slipId: string, method: string) => Promise<void>;
}

export function formatDuration(totalSeconds: number) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function BillingSlipModal({
  slip,
  center,
  isPending,
  onClose,
  onSettle,
}: BillingSlipModalProps) {
  const [payMethod, setPayMethod] = useState<"upi" | "cash" | "card">("upi");

  if (!slip) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#141312] border border-zinc-700 rounded-2xl w-full max-w-md p-6 shadow-2xl text-xs print:bg-white print:text-black">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-zinc-800 pb-4 mb-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-orange-500 text-white font-bold text-[10px]">
                BILLING SLIP
              </span>
              <span className="font-mono text-zinc-400">{slip.slipNumber}</span>
            </div>
            <h2 className="text-lg font-extrabold text-white mt-1.5">{center?.name}</h2>
            {center?.address && <p className="text-[11px] text-zinc-400">{center.address}</p>}
            {center?.phone && <p className="text-[11px] text-zinc-500">Tel: {center.phone}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-white text-sm print:hidden"
          >
            ✕
          </button>
        </div>

        {/* Session Info */}
        <div className="grid grid-cols-2 gap-y-2 gap-x-4 bg-zinc-900/70 p-3.5 rounded-xl border border-zinc-800 mb-4">
          <div>
            <span className="text-[10px] text-zinc-500 block">Station</span>
            <strong className="text-white">{slip.stationName}</strong>
            <span className="text-orange-400 ml-1">({slip.stationType})</span>
          </div>
          <div>
            <span className="text-[10px] text-zinc-500 block">Player / Customer</span>
            <strong className="text-white">{slip.customerName}</strong>
          </div>
          {slip.billType !== "group" && (<>
          <div>
            <span className="text-[10px] text-zinc-500 block">Started At</span>
            <span className="text-zinc-300">{new Date(slip.startedAt).toLocaleTimeString("en-IN")}</span>
          </div>
          <div>
            <span className="text-[10px] text-zinc-500 block">Stopped At</span>
            <span className="text-zinc-300">{new Date(slip.endedAt).toLocaleTimeString("en-IN")}</span>
          </div>
          </>)}
        </div>

        {slip.billType !== "group" && (<>
        {/* Time & Pause Exclusion Breakdown */}
        <div className="space-y-2 border-b border-zinc-800 pb-4 mb-4">
          <div className="flex justify-between text-zinc-400">
            <span>Total Elapsed Wall Time</span>
            <span className="font-mono text-zinc-200">{formatDuration(slip.wallSeconds)}</span>
          </div>
          <div className="flex justify-between text-amber-400 font-semibold">
            <span>Paused Time (Excluded from Billing)</span>
            <span className="font-mono">-{formatDuration(slip.pausedSeconds)}</span>
          </div>
          <div className="flex justify-between text-emerald-400 font-bold text-sm pt-1 border-t border-zinc-800/80">
            <span>Billable Active Play Time</span>
            <span className="font-mono">{formatDuration(slip.activeSeconds)}</span>
          </div>
        </div>
        </>)}

        {/* Rate Snapshot & Price Calculation */}
        <div className="space-y-2 border-b border-zinc-800 pb-4 mb-4">
          {slip.billType === "group" ? (
            (slip.items ?? []).map((it: any) => (
              <div key={it.id} className="flex justify-between gap-3 text-zinc-400">
                <span>{it.description}{it.quantity > 1 ? ` × ${it.quantity}` : ""}</span>
                <span>₹{Math.round(it.totalPaise / 100).toLocaleString("en-IN")}</span>
              </div>
            ))
          ) : (
  <div className="flex justify-between text-zinc-400">
              <span>Rate Snapshot ({slip.billingRule === "pro_rata" ? "Pro-Rata" : "30-Min / Hourly Slab"})</span>
              <span className="text-zinc-200">
                ₹{slip.halfHourRateInr}/30m • ₹{slip.hourlyRateInr}/hr
              </span>
            </div>
          )}
          <div className="flex justify-between text-zinc-300">
            <span>Subtotal</span>
            <span className="font-semibold">₹{Number(slip.subtotalInr).toLocaleString("en-IN")}</span>
          </div>
          {slip.taxInr > 0 && (
            <div className="flex justify-between text-zinc-400">
              <span>Tax / GST</span>
              <span>₹{Number(slip.taxInr).toLocaleString("en-IN")}</span>
            </div>
          )}
          <div className="flex justify-between items-baseline pt-2 border-t border-zinc-800">
            <span className="text-sm font-bold text-white">Total Payable</span>
            <span className="text-2xl font-extrabold text-orange-400">
              ₹{Number(slip.totalInr).toLocaleString("en-IN")}
            </span>
          </div>
        </div>

        {/* Payment Settlement Controls */}
        {slip.paymentStatus === "paid" ? (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between mb-4">
            <div>
              <span className="text-emerald-400 font-bold block">✓ PAID ({slip.paymentMethod.toUpperCase()})</span>
              {slip.paidAt && (
                <span className="text-[10px] text-zinc-400">
                  Settled at {new Date(slip.paidAt).toLocaleString("en-IN")}
                </span>
              )}
            </div>
            <span className="text-emerald-400 font-extrabold text-sm">₹{slip.totalInr}</span>
          </div>
        ) : (
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 mb-4 print:hidden">
            <span className="text-amber-400 font-bold block mb-2">Collect Payment &amp; Settle Slip</span>
            <div className="grid grid-cols-3 gap-2 mb-2.5">
              {(["upi", "cash", "card"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPayMethod(m)}
                  className={`py-1.5 rounded-lg font-bold uppercase border transition ${
                    payMethod === m
                      ? "bg-orange-500 text-white border-orange-500"
                      : "bg-zinc-900 text-zinc-300 border-zinc-700"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={isPending}
              onClick={() => onSettle(slip.id, payMethod)}
              className="w-full py-2 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white font-bold transition"
            >
              {isPending ? "Settling..." : `Confirm Payment ₹${slip.totalInr} via ${payMethod.toUpperCase()}`}
            </button>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 print:hidden">
          <button
            type="button"
            onClick={() => window.print()}
            className="flex-1 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white font-semibold"
          >
            🖨 Print / Save PDF
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-zinc-700 text-zinc-300 hover:bg-zinc-800"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
