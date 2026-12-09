"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  addBillItemAction,
  applyBillDiscountAction,
  collectBillPaymentsAction,
  createGroupBillAction,
  createShopSaleAction,
  refundBillPaymentAction,
} from "../actions";
import { formatDuration } from "./billing-slip-modal";

interface CounterPosPanelProps {
  bills: any[];
  products: any[];
  center: any;
  onNotify: (type: "ok" | "err", text: string) => void;
  onPrintSlip: (slip: any) => void;
}

function fmtRs(paise: number) {
  return `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function CounterPosPanel({
  bills,
  products,
  center,
  onNotify,
  onPrintSlip,
}: CounterPosPanelProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [selectedBillId, setSelectedBillId] = useState<string>(bills[0]?.id || "");
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [shopCart, setShopCart] = useState<Array<{ productId: string; quantity: number }>>([]);
  const [shopCustomer, setShopCustomer] = useState("Walk-in Shop");
  const [addProdId, setAddProdId] = useState(products[0]?.id || "");
  const [addProdQty, setAddProdQty] = useState(1);

  // Split payment builder
  const [tenders, setTenders] = useState<
    Array<{
      method: "cash" | "upi" | "card" | "pass_credit";
      amountInr: string;
      verificationMode: "manual_recorded" | "provider_confirmed";
      providerRef: string;
    }>
  >([
    { method: "cash", amountInr: "", verificationMode: "manual_recorded", providerRef: "" },
  ]);

  // Discount & Refund controls
  const [discountInr, setDiscountInr] = useState("");
  const [discountReason, setDiscountReason] = useState("");
  const [managerPin, setManagerPin] = useState("");
  const [refundInr, setRefundInr] = useState("");
  const [refundMethod, setRefundMethod] = useState<"cash" | "upi" | "card">("cash");
  const [refundReason, setRefundReason] = useState("");

  const activeBill = bills.find((b) => b.id === selectedBillId) || bills[0] || null;
  const awaitingBills = bills.filter((b) =>
    ["awaiting_payment", "unpaid", "partial"].includes(b.paymentStatus)
  );

  const duePaise = activeBill
    ? activeBill.totalPaise || (activeBill.totalInr || 0) * 100
    : 0;
  const paidPaise = activeBill ? activeBill.paidPaise || 0 : 0;
  const remainingPaise = Math.max(0, duePaise - paidPaise);

  const handleToggleGroup = (id: string) => {
    setGroupIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleCombineGroupBill = () => {
    if (groupIds.length < 2) return;
    startTransition(async () => {
      try {
        const merged = await createGroupBillAction({ billIds: groupIds });
        setGroupIds([]);
        setSelectedBillId(merged.id);
        onNotify("ok", `Combined into Group Bill ${merged.slipNumber}.`);
        router.refresh();
      } catch (err: any) {
        onNotify("err", err?.message || "Failed to combine bills.");
      }
    });
  };

  const handleCreateShopSale = () => {
    if (shopCart.length === 0) return;
    startTransition(async () => {
      try {
        const bill = await createShopSaleAction({
          customerName: shopCustomer,
          items: shopCart,
        });
        setShopCart([]);
        setSelectedBillId(bill.id);
        onNotify("ok", `Created POS bill ${bill.slipNumber}.`);
        router.refresh();
      } catch (err: any) {
        onNotify("err", err?.message || "Failed to create shop sale.");
      }
    });
  };

  const handleAddProductToBill = () => {
    if (!activeBill || !addProdId) return;
    startTransition(async () => {
      try {
        await addBillItemAction(activeBill.id, { productId: addProdId, quantity: addProdQty });
        onNotify("ok", "Item added to bill (stock deducted).");
        router.refresh();
      } catch (err: any) {
        onNotify("err", err?.message || "Failed to add item.");
      }
    });
  };

  const handleApplyDiscount = () => {
    if (!activeBill || !discountInr) return;
    startTransition(async () => {
      try {
        await applyBillDiscountAction(activeBill.id, {
          discountPaise: Math.round(Number(discountInr) * 100),
          reason: discountReason || "Manager approved discount",
          managerPin: managerPin || undefined,
        });
        setDiscountInr("");
        setDiscountReason("");
        onNotify("ok", "Discount applied.");
        router.refresh();
      } catch (err: any) {
        onNotify("err", err?.message || "Discount rejected.");
      }
    });
  };

  const handleCollectPayments = () => {
    if (!activeBill) return;
    const validPayments = tenders
      .map((t) => ({
        method: t.method,
        amountPaise: Math.round((Number(t.amountInr) || 0) * 100),
        verificationMode: t.verificationMode,
        providerRef: t.providerRef || undefined,
      }))
      .filter((t) => t.amountPaise > 0);

    if (validPayments.length === 0) {
      onNotify("err", "Enter at least one payment amount in ₹.");
      return;
    }

    startTransition(async () => {
      try {
        const updated = await collectBillPaymentsAction(activeBill.id, {
          payments: validPayments,
        });
        setTenders([
          { method: "cash", amountInr: "", verificationMode: "manual_recorded", providerRef: "" },
        ]);
        onNotify(
          "ok",
          `Collected payment on ${updated.slipNumber} (${updated.paymentStatus.toUpperCase()}).`
        );
        router.refresh();
      } catch (err: any) {
        onNotify("err", err?.message || "Payment collection failed.");
      }
    });
  };

  const handleRefund = () => {
    if (!activeBill || !refundInr) return;
    startTransition(async () => {
      try {
        await refundBillPaymentAction(activeBill.id, {
          amountPaise: Math.round((Number(refundInr) || 0) * 100),
          method: refundMethod,
          reason: refundReason || "Counter refund",
          managerPin: managerPin || undefined,
        });
        setRefundInr("");
        setRefundReason("");
        onNotify("ok", "Refund recorded.");
        router.refresh();
      } catch (err: any) {
        onNotify("err", err?.message || "Refund failed.");
      }
    });
  };

  return (
    <div className="space-y-5">
      {/* Standalone Shop Sale Strip */}
      <div className="rounded-2xl bg-[#16171d] border border-zinc-800 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-white">Quick Counter Shop Sale (Drinks, Snacks &amp; Accessories)</h2>
            <p className="text-[11px] text-zinc-400">
              Add items without an active gaming session and collect payment immediately
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <input
              type="text"
              value={shopCustomer}
              onChange={(e) => setShopCustomer(e.target.value)}
              placeholder="Customer name"
              className="rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-1.5 text-white outline-none w-40"
            />
            <button
              type="button"
              disabled={shopCart.length === 0 || isPending}
              onClick={handleCreateShopSale}
              className="px-3.5 py-1.5 rounded-lg bg-[#a2e54b] hover:bg-[#93da38] text-zinc-950 font-bold disabled:opacity-45 cursor-pointer"
            >
              Create POS Bill ({shopCart.reduce((s, c) => s + c.quantity, 0)})
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {products.filter((p) => p.active).map((p) => {
            const inCart = shopCart.find((c) => c.productId === p.id)?.quantity || 0;
            return (
              <button
                key={p.id}
                type="button"
                disabled={p.stockQty <= 0}
                onClick={() =>
                  setShopCart((prev) => {
                    const hit = prev.find((c) => c.productId === p.id);
                    return hit
                      ? prev.map((c) =>
                          c.productId === p.id ? { ...c, quantity: c.quantity + 1 } : c
                        )
                      : [...prev, { productId: p.id, quantity: 1 }];
                  })
                }
                className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs text-left disabled:opacity-40 cursor-pointer"
              >
                <span className="font-semibold text-white">{p.name}</span>{" "}
                <span className="text-emerald-400 font-bold">₹{(p.pricePaise / 100).toFixed(0)}</span>{" "}
                <span className="text-[10px] text-zinc-500">({p.stockQty} left)</span>
                {inCart > 0 && (
                  <span className="ml-1.5 px-1.5 py-0.5 rounded bg-orange-500 text-white text-[10px] font-bold">
                    ×{inCart}
                  </span>
                )}
              </button>
            );
          })}
          {shopCart.length > 0 && (
            <button
              type="button"
              onClick={() => setShopCart([])}
              className="px-2.5 py-1 text-[11px] text-zinc-400 hover:text-white"
            >
              Clear Cart
            </button>
          )}
        </div>
      </div>

      {/* Main Split: Left Awaiting/All Bills List | Right Active Bill Checkout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 rounded-2xl bg-[#16171d] border border-zinc-800 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-white">
                Bills Queue ({awaitingBills.length} awaiting)
              </h3>
              <p className="text-[11px] text-zinc-400">
                Select checkboxes to merge group bills across stations
              </p>
            </div>
            {groupIds.length >= 2 && (
              <button
                type="button"
                disabled={isPending}
                onClick={handleCombineGroupBill}
                className="px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold cursor-pointer"
              >
                Merge Group ({groupIds.length})
              </button>
            )}
          </div>

          <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
            {bills.map((b) => {
              const totalP = b.totalPaise || (b.totalInr || 0) * 100;
              const paidP = b.paidPaise || 0;
              const remP = Math.max(0, totalP - paidP);
              const isSelected = activeBill?.id === b.id;
              const canGroup = ["awaiting_payment", "unpaid"].includes(b.paymentStatus);

              return (
                <div
                  key={b.id}
                  onClick={() => setSelectedBillId(b.id)}
                  className={`rounded-xl border p-3 cursor-pointer transition ${
                    isSelected
                      ? "bg-zinc-900 border-orange-500/60"
                      : "bg-zinc-900/50 border-zinc-800 hover:border-zinc-700"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      {canGroup && (
                        <input
                          type="checkbox"
                          checked={groupIds.includes(b.id)}
                          onClick={(e) => e.stopPropagation()}
                          onChange={() => handleToggleGroup(b.id)}
                          aria-label={`Select ${b.slipNumber} for group bill`}
                        />
                      )}
                      <span className="font-mono font-bold text-white truncate">
                        {b.slipNumber}
                      </span>
                      <span className="text-zinc-400 truncate">{b.stationName}</span>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        b.paymentStatus === "paid"
                          ? "bg-emerald-500/15 text-emerald-400"
                          : b.paymentStatus === "partial"
                          ? "bg-sky-500/15 text-sky-400"
                          : "bg-amber-500/15 text-amber-400"
                      }`}
                    >
                      {b.paymentStatus.replace("_", " ")}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] mt-1.5 text-zinc-400">
                    <span>{b.customerName}</span>
                    <span className="font-bold text-white tabular-nums">
                      {fmtRs(totalP)}
                      {remP > 0 && remP < totalP ? ` (Bal: ${fmtRs(remP)})` : ""}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Active Bill Detail, Split Tender, Discounts & Refunds */}
        <div className="lg:col-span-7 rounded-2xl bg-[#16171d] border border-zinc-800 p-5 space-y-4">
          {!activeBill ? (
            <div className="py-16 text-center text-xs text-zinc-500">
              Select a bill on the left or create a standalone shop sale above.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-800 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-bold text-orange-400">
                      {activeBill.slipNumber}
                    </span>
                    <span className="text-xs text-zinc-400">· {activeBill.stationName}</span>
                  </div>
                  <h3 className="text-base font-bold text-white mt-0.5">
                    {activeBill.customerName}
                  </h3>
                  {activeBill.activeSeconds > 0 && (
                    <p className="text-[11px] text-zinc-400">
                      Active: {formatDuration(activeBill.activeSeconds)} · Paused (excl.):{" "}
                      {formatDuration(activeBill.pausedSeconds)}
                    </p>
                  )}
                </div>

                <div className="text-right text-xs space-y-0.5">
                  <div className="text-zinc-400">
                    Due: <strong className="text-white tabular-nums">{fmtRs(duePaise)}</strong>
                  </div>
                  <div className="text-emerald-400">
                    Collected: <strong className="tabular-nums">{fmtRs(paidPaise)}</strong>
                  </div>
                  <div className="text-amber-400 font-bold">
                    Remaining: <span className="tabular-nums">{fmtRs(remainingPaise)}</span>
                  </div>
                </div>
              </div>

              {/* Line Items */}
              <div className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-3 space-y-1.5 text-xs">
                {(activeBill.items || []).length === 0 ? (
                  <div className="flex justify-between text-zinc-300">
                    <span>Play Charge ({activeBill.stationName})</span>
                    <span className="font-semibold">{fmtRs(duePaise)}</span>
                  </div>
                ) : (
                  activeBill.items.map((it: any) => (
                    <div key={it.id} className="flex justify-between text-zinc-300">
                      <span>
                        {it.description} × {it.quantity}
                      </span>
                      <span className="font-semibold tabular-nums">{fmtRs(it.totalPaise)}</span>
                    </div>
                  ))
                )}
                {activeBill.discountPaise > 0 && (
                  <div className="flex justify-between text-emerald-400">
                    <span>Discount ({activeBill.discountReason})</span>
                    <span>-{fmtRs(activeBill.discountPaise)}</span>
                  </div>
                )}
                {activeBill.depositAppliedPaise > 0 && (
                  <div className="flex justify-between text-sky-400">
                    <span>Booking Deposit Applied</span>
                    <span>-{fmtRs(activeBill.depositAppliedPaise)}</span>
                  </div>
                )}
              </div>

              {/* Add Item to Open Bill */}
              {remainingPaise > 0 && products.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <select
                    value={addProdId}
                    onChange={(e) => setAddProdId(e.target.value)}
                    className="rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-1.5 text-white"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — ₹{(p.pricePaise / 100).toFixed(0)} ({p.stockQty} left)
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={addProdQty}
                    onChange={(e) => setAddProdQty(Number(e.target.value) || 1)}
                    className="w-16 rounded-lg bg-zinc-900 border border-zinc-700 px-2 py-1.5 text-white"
                  />
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={handleAddProductToBill}
                    className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white font-semibold cursor-pointer"
                  >
                    + Add Item to Bill
                  </button>
                </div>
              )}

              {/* Split / Partial Payment Collection */}
              {remainingPaise > 0 && (
                <div className="rounded-xl bg-zinc-900/80 border border-zinc-800 p-3.5 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white">Collect Payment (Split / Partial Supported)</span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setTenders([
                            {
                              method: "cash",
                              amountInr: (remainingPaise / 100).toFixed(2),
                              verificationMode: "manual_recorded",
                              providerRef: "",
                            },
                          ])
                        }
                        className="text-[11px] text-orange-400 hover:underline cursor-pointer"
                      >
                        Fill Remaining
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setTenders((prev) => [
                            ...prev,
                            {
                              method: "upi",
                              amountInr: "",
                              verificationMode: "manual_recorded",
                              providerRef: "",
                            },
                          ])
                        }
                        className="text-[11px] text-[#a2e54b] hover:underline cursor-pointer"
                      >
                        + Split Tender
                      </button>
                    </div>
                  </div>

                  {tenders.map((t, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                      <select
                        value={t.method}
                        onChange={(e) =>
                          setTenders((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, method: e.target.value as any } : row
                            )
                          )
                        }
                        className="col-span-3 rounded-lg bg-zinc-950 border border-zinc-700 px-2 py-1.5 text-white uppercase font-semibold"
                      >
                        <option value="cash">Cash</option>
                        <option value="upi">UPI</option>
                        <option value="card">Card</option>
                        <option value="pass_credit">Pass</option>
                      </select>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={t.amountInr}
                        onChange={(e) =>
                          setTenders((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, amountInr: e.target.value } : row
                            )
                          )
                        }
                        placeholder="Amount ₹"
                        className="col-span-3 rounded-lg bg-zinc-950 border border-zinc-700 px-2.5 py-1.5 text-white"
                      />
                      <select
                        value={t.verificationMode}
                        onChange={(e) =>
                          setTenders((prev) =>
                            prev.map((row, i) =>
                              i === idx
                                ? { ...row, verificationMode: e.target.value as any }
                                : row
                            )
                          )
                        }
                        className="col-span-3 rounded-lg bg-zinc-950 border border-zinc-700 px-2 py-1.5 text-zinc-300"
                      >
                        <option value="manual_recorded">Manual Recorded</option>
                        <option value="provider_confirmed">Provider Confirmed</option>
                      </select>
                      <input
                        type="text"
                        value={t.providerRef}
                        onChange={(e) =>
                          setTenders((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, providerRef: e.target.value } : row
                            )
                          )
                        }
                        placeholder="UPI/Ref #"
                        className="col-span-3 rounded-lg bg-zinc-950 border border-zinc-700 px-2 py-1.5 text-zinc-300"
                      />
                    </div>
                  ))}

                  <button
                    type="button"
                    disabled={isPending}
                    onClick={handleCollectPayments}
                    className="w-full py-2 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white font-bold cursor-pointer"
                  >
                    Record Payment(s)
                  </button>
                </div>
              )}

              {/* Payment History */}
              {(activeBill.payments || []).length > 0 && (
                <div className="space-y-1 text-[11px]">
                  <div className="text-zinc-400 font-semibold">Payment Transactions</div>
                  {activeBill.payments.map((p: any) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between rounded-lg bg-zinc-900/60 px-3 py-1.5 border border-zinc-800/80"
                    >
                      <span>
                        <strong className={p.isRefund ? "text-red-400" : "text-emerald-400"}>
                          {p.isRefund ? "REFUND" : p.paymentMethod.toUpperCase()}
                        </strong>{" "}
                        · {p.verificationMode === "provider_confirmed" ? "Provider Verified" : "Manual Counter"}{" "}
                        {p.providerRef ? `(${p.providerRef})` : ""}
                      </span>
                      <span className="font-mono font-bold text-white">
                        {p.isRefund ? "-" : ""}
                        {fmtRs(p.amountPaise)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Manager Controls: Discount & Refund + Print Receipt */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-zinc-800 text-xs">
                <div className="rounded-xl bg-zinc-900/50 border border-zinc-800 p-3 space-y-2">
                  <div className="font-semibold text-zinc-300">Approved Discount (Manager)</div>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      placeholder="₹ Off"
                      value={discountInr}
                      onChange={(e) => setDiscountInr(e.target.value)}
                      className="w-20 rounded bg-zinc-950 border border-zinc-700 px-2 py-1 text-white"
                    />
                    <input
                      type="text"
                      placeholder="Reason"
                      value={discountReason}
                      onChange={(e) => setDiscountReason(e.target.value)}
                      className="flex-1 rounded bg-zinc-950 border border-zinc-700 px-2 py-1 text-white"
                    />
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="password"
                      placeholder="Manager PIN (if staff)"
                      value={managerPin}
                      onChange={(e) => setManagerPin(e.target.value)}
                      className="flex-1 rounded bg-zinc-950 border border-zinc-700 px-2 py-1 text-white"
                    />
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={handleApplyDiscount}
                      className="px-3 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-white font-semibold"
                    >
                      Apply
                    </button>
                  </div>
                </div>

                <div className="rounded-xl bg-zinc-900/50 border border-zinc-800 p-3 space-y-2">
                  <div className="font-semibold text-zinc-300">Manager Refund</div>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      placeholder="Refund ₹"
                      value={refundInr}
                      onChange={(e) => setRefundInr(e.target.value)}
                      className="w-20 rounded bg-zinc-950 border border-zinc-700 px-2 py-1 text-white"
                    />
                    <select
                      value={refundMethod}
                      onChange={(e) => setRefundMethod(e.target.value as any)}
                      className="rounded bg-zinc-950 border border-zinc-700 px-2 py-1 text-white uppercase"
                    >
                      <option value="cash">Cash</option>
                      <option value="upi">UPI</option>
                      <option value="card">Card</option>
                    </select>
                    <input
                      type="text"
                      placeholder="Reason"
                      value={refundReason}
                      onChange={(e) => setRefundReason(e.target.value)}
                      className="flex-1 rounded bg-zinc-950 border border-zinc-700 px-2 py-1 text-white"
                    />
                  </div>
                  <div className="flex justify-between gap-2">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={handleRefund}
                      className="px-3 py-1 rounded bg-red-500/20 hover:bg-red-500/30 text-red-300 border border-red-500/30 font-semibold"
                    >
                      Issue Refund
                    </button>
                    <button
                      type="button"
                      onClick={() => onPrintSlip(activeBill)}
                      className="px-3 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-white font-semibold"
                    >
                      🖨 Receipt ({center.name})
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
