"use client";

import { groupLines } from "../use-snacks";
import { createPortal } from "react-dom";
import { useState } from "react";

interface BillingSlipModalProps {
  slip: any;
  center: any;
  isPending: boolean;
  onClose: () => void;
  onSettle: (slipId: string, method: string) => Promise<void>;
  onGiveBack?: (slip: any, amountPaise: number, method: "cash" | "upi") => void;
}

export function formatDuration(totalSeconds: number) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/** "57 min" or "1 h 5 min": easier to read at the counter than 00:57:30. */
export function playedText(totalSeconds: number) {
  const mins = Math.max(0, Math.round(totalSeconds / 60));
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

const inr = (n: unknown) => `₹${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const clock = (d: unknown) => new Date(d as string).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

function amount(slip: any, key: string) {
  return (slip[key + "Paise"] ?? Math.round((slip[key + "Inr"] ?? 0) * 100)) / 100;
}

function rates(slip: any): string[] {
  const segments = slip.session?.rateSegments;
  return Array.isArray(segments) ? segments.map(segment =>
    [segment.stationName, inr(segment.halfHourRatePaise / 100) + " / 30 min", inr(segment.hourlyRatePaise / 100) + " / hour"].filter(Boolean).join(" · ")
  ) : [];
}

function paymentRows(slip: any) {
  return [...(slip.payments ?? [])]
    .sort((a, b) => Date.parse(a.collectedAt) - Date.parse(b.collectedAt))
    .map(p => ({
      label: [p.isRefund ? "Refund" : "Payment", String(p.paymentMethod).toUpperCase(),
        p.collectedAt && new Date(p.collectedAt).toLocaleString("en-IN")].filter(Boolean).join(" · "),
      value: inr((p.isRefund ? -1 : 1) * p.amountPaise / 100),
    }));
}

/** Everything on the bill, play time first. */
function billLines(slip: any) {
  return groupLines(slip.items ?? []).sort((a: any, b: any) => Number(b.itemType === "play") - Number(a.itemType === "play"));
}

/** Plain-text bill for WhatsApp. The cashier picks the contact in WhatsApp, so no phone number is needed. */
export function buildBillText(slip: any, center: any) {
  const lines = [`*${center?.name ?? "PlayLedger"}*`, `Bill ${slip.slipNumber}`, ""];
  if (slip.billType !== "group") {
    lines.push(`${slip.stationName}, ${slip.customerName}`);
    if (slip.activeSeconds > 0) lines.push(`Played: ${playedText(slip.activeSeconds)}`);
    lines.push("");
  }
  if (slip.issuedAt) lines.push(new Date(slip.issuedAt).toLocaleString("en-IN"));
  if (center?.phone) lines.push(center.phone);
  lines.push(...rates(slip));
  if (slip.pausedSeconds > 0) lines.push("Paused: " + playedText(slip.pausedSeconds));
  if (!slip.items?.length) lines.push("Play time: " + inr(amount(slip, "subtotal")));
  for (const it of billLines(slip)) lines.push(`${it.description}${it.quantity > 1 ? ` x${it.quantity}` : ""}: ${inr(it.totalPaise / 100)}`);
  if (slip.discountPaise > 0) lines.push(`Discount: -${inr(slip.discountPaise / 100)}`);
  if (amount(slip, "tax") > 0) lines.push(`GST: ${inr(amount(slip, "tax"))}`);
  lines.push("", `*Total: ${inr(amount(slip, "total"))}*`);
  for (const row of paymentRows(slip)) lines.push(row.label + ": " + row.value);
  const net = ((slip.paidPaise ?? 0) - (slip.refundedPaise ?? 0)) / 100;
  lines.push("Net paid: " + inr(net), "Balance: " + inr(Math.max(0, amount(slip, "total") - (slip.paidPaise ?? 0) / 100)));
  lines.push(String(slip.paymentStatus).toUpperCase());
  return lines.join("\n");
}

function Row({ label, value, tone }: { label: string; value: string; tone?: "warn" }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 py-2.5 ${tone === "warn" ? "text-amber-300" : "text-zinc-300"}`}>
      <span className={tone === "warn" ? "" : "text-zinc-400"}>{label}</span>
      <span className="font-semibold tabular-nums text-white">{value}</span>
    </div>
  );
}

export function BillingSlipModal({ slip, center, isPending, onClose, onSettle, onGiveBack }: BillingSlipModalProps) {
  const [payMethod, setPayMethod] = useState<"upi" | "cash" | "card">("upi");

  if (!slip) return null;

  const isGroup = slip.billType === "group";
  const paid = slip.paymentStatus === "paid";
  const refunded = slip.paymentStatus === "refunded";
  const items: any[] = slip.items ?? [];
  const paidInr = ((slip.paidPaise || 0) - (slip.refundedPaise || 0)) / 100;
  const dueInr = Math.max(0, amount(slip, "total") - (slip.paidPaise ?? 0) / 100);
  const changePaise = paid ? Math.max(0, (slip.paidPaise || 0) - (slip.refundedPaise || 0) - (slip.totalPaise || 0)) : 0;


  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-md print:static print:bg-white print:p-0">
      {typeof document !== "undefined" && createPortal(
        <div className="selected-receipt" style={{display: "none"}}>
          <style>{`@media print {
            body:has(> .selected-receipt) > :not(.selected-receipt) { display:none !important }
            html:has(.selected-receipt), body:has(.selected-receipt), body > .selected-receipt {
              display:block !important; position:static !important; height:auto !important;
              width:auto !important; overflow:visible !important; background:white !important;
              color:black !important; margin:0 !important; padding:0 !important;
            }
            .selected-receipt { white-space:pre-wrap; overflow-wrap:anywhere; font:11pt/1.6 sans-serif; }
          }`}</style>
          {buildBillText(slip, center).replaceAll("*", "")}
        </div>, document.body)}
      <div className="max-h-[94vh] w-full max-w-md overflow-y-auto rounded-[28px] border border-white/10 bg-[#131313] p-6 text-sm shadow-[0_40px_100px_-30px_rgba(0,0,0,0.95)] print:max-h-none print:max-w-none print:rounded-none print:border-0 print:bg-white print:shadow-none print:[&_*]:!text-black">
        {/* Top: who and which bill */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="break-words text-base font-bold text-white">{center?.name}</p>
            <p className="mt-0.5 text-xs text-zinc-500">
              Bill {slip.slipNumber}
              {center?.phone ? ` · ${center.phone}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-2 -mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-zinc-400 transition-colors hover:bg-white/10 hover:text-white print:hidden"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        {/* The one number that matters */}
        <div className="mt-6 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-500">Total</p>
          <p className="mt-1 text-6xl font-extrabold leading-none tracking-tight text-white tabular-nums">{inr(amount(slip, "total"))}</p>
          <span
            className={`mt-4 inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-bold ${
              paid ? "bg-emerald-400/12 text-emerald-300" : "bg-amber-400/12 text-amber-300"
            }`}
          >
            <span className={`h-2 w-2 rounded-full ${paid ? "bg-emerald-400" : "bg-amber-400"}`} />
            {refunded ? "Refunded" : paid ? "Paid" : slip.paymentStatus === "partial" ? "Partially paid" : "Payment pending"}
          </span>
        </div>

        {/* Who played, where, when */}
        {!isGroup && (
          <div className="mt-6 flex items-center justify-between gap-4 rounded-2xl bg-white/[0.04] px-4 py-3">
            <div className="min-w-0">
              <p className="break-words font-bold text-white">
                {slip.stationName} <span className="font-medium text-zinc-500">· {slip.stationType}</span>
              </p>
              <p className="break-words text-xs text-zinc-400">{slip.customerName}</p>
            </div>
            <p className="shrink-0 text-right text-xs text-zinc-400">
              {clock(slip.startedAt)} – {clock(slip.endedAt)}
              <span className="block text-sm font-bold text-white">{playedText(slip.activeSeconds)}</span>
            </p>
          </div>
        )}

        {/* What it is made of */}
        <div className="mt-3 divide-y divide-white/[0.06]">
          {isGroup || items.length > 0 ? (
            billLines(slip).map((it) => (
              <Row
                key={it.id}
                label={`${it.description}${it.quantity > 1 ? ` × ${it.quantity}` : ""}`}
                value={inr(it.totalPaise / 100)}
              />
            ))
          ) : (
            <Row label="Play time" value={inr(amount(slip, "subtotal"))} />
          )}
          {!isGroup && Number(slip.pausedSeconds) > 0 && <Row label="Paused, not charged" value={playedText(slip.pausedSeconds)} tone="warn" />}
          {rates(slip).map((value, i) => <Row key={i} label="Rate" value={value} />)}
          {Number(slip.discountPaise) > 0 && <Row label="Discount" value={`-${inr(slip.discountPaise / 100)}`} />}
          {Number(amount(slip, "tax")) > 0 && <Row label="GST" value={inr(amount(slip, "tax"))} />}
          {paymentRows(slip).map((row, i) => <Row key={i} {...row} />)}
          <Row label="Net paid" value={inr(paidInr)} />
          <Row label="Balance" value={inr(dueInr)} />
        </div>

        {/* Take the money */}
        {!paid && !refunded && (
          <div className="mt-5 print:hidden">
            <div className="grid grid-cols-3 gap-1 rounded-full border border-white/10 bg-white/[0.04] p-1" role="group" aria-label="Payment method">
              {(["upi", "cash", "card"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={payMethod === m}
                  onClick={() => setPayMethod(m)}
                  className={`min-h-11 rounded-full text-sm font-bold uppercase tracking-wide transition ${
                    payMethod === m ? "bg-white text-black shadow-[0_6px_18px_-6px_rgba(255,255,255,0.5)]" : "text-zinc-400 hover:text-white"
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
              className="mt-3 min-h-14 w-full rounded-full bg-[#c8f031] text-base font-extrabold text-[#141a00] shadow-[0_10px_24px_-12px_rgba(200,240,49,0.45)] transition hover:bg-[#c8f031] active:scale-[0.98] disabled:opacity-60"
            >
              {isPending ? "Saving…" : `Collect ${inr(dueInr)} · ${payMethod.toUpperCase()}`}
            </button>
          </div>
        )}
        {changePaise > 0 && onGiveBack && (
          <div className="mt-5 rounded-2xl bg-white/[0.05] p-4 print:hidden">
            <p className="font-bold text-white">Give back {inr(changePaise / 100)}</p>
            <p className="mt-1 text-zinc-400">The advance was more than the bill. Press how you returned it.</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {(["cash", "upi"] as const).map((m) => (
                <button key={m} type="button" disabled={isPending} onClick={() => onGiveBack(slip, changePaise, m)} className="min-h-12 rounded-full bg-[#c8f031] font-bold text-[#141a00] disabled:opacity-60">
                  {m === "upi" ? "By UPI" : "In cash"}
                </button>
              ))}
            </div>
          </div>
        )}
        {paid && slip.paidAt && (
          <p className="mt-4 text-center text-xs text-zinc-500">Paid on {new Date(slip.paidAt).toLocaleString("en-IN")}</p>
        )}

        {/* Share */}
        <div className="mt-5 grid grid-cols-2 gap-2 print:hidden">
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-12 rounded-full border border-white/15 bg-white/5 font-semibold text-white transition-colors hover:bg-white/10"
          >
            Print or save PDF
          </button>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(buildBillText(slip, center))}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-12 items-center justify-center rounded-full border border-emerald-400/40 bg-emerald-400/10 font-semibold text-emerald-300 transition-colors hover:bg-emerald-400/20"
          >
            Send on WhatsApp
          </a>
        </div>
      </div>
    </div>
  );
}
