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
import GameArt, { gameColour } from "./game-art";

interface CounterPosPanelProps {
  startOn?: "shop" | "due";
  bills: any[];
  products: any[];
  stations: any[];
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
  stations,
  center,
  onNotify,
  onPrintSlip,
  startOn,
}: CounterPosPanelProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [selectedBillId, setSelectedBillId] = useState<string>(
    () => (bills.find((b) => b.paymentStatus !== "paid") || bills[0])?.id || ""
  );
  const [view, setView] = useState<"due" | "paid" | "all">(() =>
    startOn === "due" || bills.some((b) => ["awaiting_payment", "unpaid", "partial"].includes(b.paymentStatus)) ? "due" : "all"
  );
  const [search, setSearch] = useState("");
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
        setView("due");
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
          reason: discountReason.trim(),
          managerPin: managerPin || undefined,
        });
        setDiscountInr("");
        setDiscountReason(""); setManagerPin("");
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
          reason: refundReason.trim(),
          managerPin: managerPin || undefined,
        });
        setRefundInr("");
        setRefundReason(""); setManagerPin("");
        onNotify("ok", "Refund recorded.");
        router.refresh();
      } catch (err: any) {
        onNotify("err", err?.message || "Refund failed.");
      }
    });
  };

  const games = Array.from(new Set(stations.map((x: any) => x.stationType as string)));
  const gameOf = (bill: any): string =>
    stations.find((x: any) => x.name === bill.stationName)?.stationType || bill.stationName || "Counter shop";
  const totalOf = (b: any) => b.totalPaise || (b.totalInr || 0) * 100;
  const toCollectPaise = awaitingBills.reduce((sum, b) => sum + Math.max(0, totalOf(b) - (b.paidPaise || 0)), 0);
  const query = search.trim().toLowerCase();
  const visibleBills = bills.filter((b) => {
    // a search looks everywhere, whichever tab is open
    if (query) return `${b.slipNumber} ${b.stationName} ${b.customerName} ${gameOf(b)}`.toLowerCase().includes(query);
    if (view === "due") return awaitingBills.includes(b);
    if (view === "paid") return b.paymentStatus === "paid";
    return true;
  });

  // a half-typed amount must never follow you to another bill
  const selectBill = (id: string) => {
    setSelectedBillId(id);
    setTenders([{ method: "cash", amountInr: "", verificationMode: "manual_recorded", providerRef: "" }]);
    if (window.innerWidth < 1024) {
      requestAnimationFrame(() => document.getElementById("pos-pay")?.scrollIntoView({ behavior: "smooth" }));
    }
  };

  const setTender = (idx: number, patch: Partial<(typeof tenders)[number]>) =>
    setTenders((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));

  // choosing how they pay fills in what is still owed (less any other split rows)
  const chooseMethod = (idx: number, method: (typeof tenders)[number]["method"]) => {
    const others = tenders.reduce((sum, t, i) => (i === idx ? sum : sum + Math.round((Number(t.amountInr) || 0) * 100)), 0);
    setTender(idx, {
      method,
      amountInr: tenders[idx].amountInr || (Math.max(0, remainingPaise - others) / 100).toFixed(2),
      ...(method === "cash" ? { verificationMode: "manual_recorded" as const, providerRef: "" } : {}),
    });
  };
  const enteredPaise = tenders.reduce((sum, t) => sum + Math.round((Number(t.amountInr) || 0) * 100), 0);
  const cartCount = shopCart.reduce((sum, c) => sum + c.quantity, 0);

  return (
    <div className="pos">
      <header className="pos-head">
        <div>
          <h2>{toCollectPaise > 0 ? fmtRs(toCollectPaise) : "All paid"}</h2>
          <p>
            {awaitingBills.length > 0
              ? `to collect from ${awaitingBills.length} ${awaitingBills.length === 1 ? "bill" : "bills"}`
              : "No bills are waiting for money"}
          </p>
        </div>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search player, station or bill number"
          aria-label="Search bills"
        />
      </header>

      <details className="pos-shop" open={startOn === "shop" || undefined}>
        <summary>
          <GameArt type="Counter shop" />
          <span>
            <strong>Sell drinks and snacks</strong>
            <small>Without a gaming session</small>
          </span>
        </summary>
        <div className="pos-products">
          {products.filter((p) => p.active).map((p) => {
            const inCart = shopCart.find((c) => c.productId === p.id)?.quantity || 0;
            return (
              <button
                key={p.id}
                type="button"
                disabled={p.stockQty <= 0}
                data-picked={inCart > 0}
                onClick={() =>
                  setShopCart((prev) => {
                    const hit = prev.find((c) => c.productId === p.id);
                    return hit
                      ? prev.map((c) => (c.productId === p.id ? { ...c, quantity: c.quantity + 1 } : c))
                      : [...prev, { productId: p.id, quantity: 1 }];
                  })
                }
              >
                <strong>{p.name}</strong>
                <b>₹{(p.pricePaise / 100).toFixed(0)}</b>
                <small>{inCart > 0 ? `${inCart} picked` : `${p.stockQty} left`}</small>
              </button>
            );
          })}
        </div>
        <div className="pos-row">
          <input
            type="text"
            value={shopCustomer}
            onChange={(e) => setShopCustomer(e.target.value)}
            placeholder="Customer name"
            aria-label="Customer name"
          />
          {shopCart.length > 0 && (
            <button type="button" onClick={() => setShopCart([])}>Clear</button>
          )}
          <button type="button" data-kind="main" disabled={cartCount === 0 || isPending} onClick={handleCreateShopSale}>
            Make bill ({cartCount})
          </button>
        </div>
      </details>

      <div className="pos-split">
        <div className="pos-list">
          <div className="pos-tabs">
            {(
              [
                ["due", `To collect (${awaitingBills.length})`],
                ["paid", "Paid"],
                ["all", "All"],
              ] as const
            ).map(([key, label]) => (
              <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}>
                {label}
              </button>
            ))}
            {groupIds.length >= 2 && (
              <button type="button" data-kind="main" disabled={isPending} onClick={handleCombineGroupBill}>
                Merge {groupIds.length} bills
              </button>
            )}
          </div>

          <ul>
            {visibleBills.map((b) => {
              const totalP = totalOf(b);
              const remP = Math.max(0, totalP - (b.paidPaise || 0));
              const game = gameOf(b);
              const due = awaitingBills.includes(b);
              return (
                <li
                  key={b.id}
                  data-due={due}
                  data-on={activeBill?.id === b.id}
                  style={{ "--game": gameColour(game, games) } as import("react").CSSProperties}
                >
                  {["awaiting_payment", "unpaid"].includes(b.paymentStatus) && (
                    <input
                      type="checkbox"
                      checked={groupIds.includes(b.id)}
                      onChange={() => handleToggleGroup(b.id)}
                      aria-label={`Select ${b.slipNumber} for group bill`}
                    />
                  )}
                  <button type="button" onClick={() => selectBill(b.id)}>
                    <GameArt type={game} />
                    <span>
                      <strong>{b.stationName || "Counter shop"}</strong>
                      <small>{b.customerName}</small>
                    </span>
                    <span>
                      <b>{fmtRs(due ? remP : totalP)}</b>
                      <small>{b.paymentStatus === "paid" ? "Paid" : b.paymentStatus === "partial" ? "Part paid" : due ? "To collect" : b.paymentStatus.replace("_", " ")}</small>
                    </span>
                  </button>
                </li>
              );
            })}
            {visibleBills.length === 0 && (
              <li className="pos-empty">{query ? "No bill matches that search." : "Nothing here."}</li>
            )}
          </ul>
        </div>

        <div className="pos-pay" id="pos-pay">
          {!activeBill ? (
            <p className="pos-empty">Choose a bill, or sell drinks and snacks above.</p>
          ) : (
            <>
              <div
                className="pos-who"
                style={{ "--game": gameColour(gameOf(activeBill), games) } as import("react").CSSProperties}
              >
                <GameArt key={activeBill.id} type={gameOf(activeBill)} />
                <div>
                  <h3>{activeBill.stationName || "Counter shop"}</h3>
                  <p>{activeBill.customerName}</p>
                  <small>
                    {activeBill.slipNumber}
                    {activeBill.activeSeconds > 0 &&
                      `, played ${formatDuration(activeBill.activeSeconds)}, paused ${formatDuration(activeBill.pausedSeconds)}`}
                  </small>
                </div>
                <button type="button" onClick={() => onPrintSlip(activeBill)}>Receipt</button>
              </div>

              <div className="pos-lines">
                {(activeBill.items || []).length === 0 ? (
                  <div>
                    <span>Play charge ({activeBill.stationName})</span>
                    <span>{fmtRs(duePaise)}</span>
                  </div>
                ) : (
                  activeBill.items.map((it: any) => (
                    <div key={it.id}>
                      <span>{it.description} × {it.quantity}</span>
                      <span>{fmtRs(it.totalPaise)}</span>
                    </div>
                  ))
                )}
                {activeBill.discountPaise > 0 && (
                  <div>
                    <span>Discount ({activeBill.discountReason})</span>
                    <span>-{fmtRs(activeBill.discountPaise)}</span>
                  </div>
                )}
                {activeBill.depositAppliedPaise > 0 && (
                  <div>
                    <span>Booking deposit used</span>
                    <span>-{fmtRs(activeBill.depositAppliedPaise)}</span>
                  </div>
                )}
                {paidPaise > 0 && (
                  <div>
                    <span>Already collected</span>
                    <span>{fmtRs(paidPaise)}</span>
                  </div>
                )}
              </div>

              <div className="pos-total" data-due={remainingPaise > 0}>
                <span>{remainingPaise > 0 ? "To collect" : "Paid in full"}</span>
                <b>{fmtRs(remainingPaise > 0 ? remainingPaise : duePaise)}</b>
              </div>

              {remainingPaise > 0 && products.length > 0 && (
                <div className="pos-row">
                  <select value={addProdId} onChange={(e) => setAddProdId(e.target.value)} aria-label="Item to add">
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}, ₹{(p.pricePaise / 100).toFixed(0)} ({p.stockQty} left)
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={addProdQty}
                    onChange={(e) => setAddProdQty(Number(e.target.value) || 1)}
                    aria-label="Quantity"
                    className="pos-qty"
                  />
                  <button type="button" disabled={isPending} onClick={handleAddProductToBill}>Add item</button>
                </div>
              )}

              {remainingPaise > 0 && (
                <div className="pos-collect">
                  {tenders.map((t, idx) => (
                    <div key={idx} className="pos-tender">
                      <div className="pos-methods" role="group" aria-label="How they pay">
                        {(
                          [
                            ["cash", "Cash"],
                            ["upi", "UPI"],
                            ["card", "Card"],
                            ["pass_credit", "Pass"],
                          ] as const
                        ).map(([method, label]) => (
                          <button
                            key={method}
                            type="button"
                            aria-pressed={t.method === method && t.amountInr !== ""}
                            onClick={() => chooseMethod(idx, method)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <div className="pos-row">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={t.amountInr}
                          onChange={(e) => setTender(idx, { amountInr: e.target.value })}
                          placeholder="Amount ₹"
                          aria-label="Amount in rupees"
                        />
                        {t.method !== "cash" && (
                          <>
                            <input
                              type="text"
                              value={t.providerRef}
                              onChange={(e) => setTender(idx, { providerRef: e.target.value })}
                              placeholder="Reference number"
                              aria-label="Reference number"
                            />
                            <select
                              value={t.verificationMode}
                              onChange={(e) => setTender(idx, { verificationMode: e.target.value as any })}
                              aria-label="How it was checked"
                            >
                              <option value="manual_recorded">Checked at counter</option>
                              <option value="provider_confirmed">Confirmed by provider</option>
                            </select>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                  <button type="button" className="pos-go" disabled={isPending || enteredPaise <= 0} onClick={handleCollectPayments}>
                    {enteredPaise > 0 ? `Record ${fmtRs(enteredPaise)}` : "Choose how they pay"}
                  </button>
                  <button
                    type="button"
                    className="pos-link"
                    onClick={() =>
                      setTenders((prev) => [...prev, { method: "upi", amountInr: "", verificationMode: "manual_recorded", providerRef: "" }])
                    }
                  >
                    Split between two ways of paying
                  </button>
                </div>
              )}

              {(activeBill.payments || []).length > 0 && (
                <div className="pos-lines">
                  {activeBill.payments.map((p: any) => (
                    <div key={p.id}>
                      <span>
                        {p.isRefund ? "Refund" : p.paymentMethod.toUpperCase()},{" "}
                        {p.verificationMode === "provider_confirmed" ? "confirmed by provider" : "counter"}
                        {p.providerRef ? ` (${p.providerRef})` : ""}
                      </span>
                      <span>{p.isRefund ? "-" : ""}{fmtRs(p.amountPaise)}</span>
                    </div>
                  ))}
                </div>
              )}

              <details className="pos-manager">
                <summary>Discount or refund (manager)</summary>
                <div className="pos-row">
                  <input type="password" placeholder="Manager PIN (if staff)" value={managerPin} onChange={(e) => setManagerPin(e.target.value)} />
                </div>
                <div className="pos-row">
                  <input type="number" placeholder="₹ off" value={discountInr} onChange={(e) => setDiscountInr(e.target.value)} />
                  <input type="text" placeholder="Reason" value={discountReason} onChange={(e) => setDiscountReason(e.target.value)} />
                  <button type="button" disabled={isPending} onClick={handleApplyDiscount}>Give discount</button>
                </div>
                <div className="pos-row">
                  <input type="number" placeholder="Refund ₹" value={refundInr} onChange={(e) => setRefundInr(e.target.value)} />
                  <select value={refundMethod} onChange={(e) => setRefundMethod(e.target.value as any)} aria-label="Refund by">
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="card">Card</option>
                  </select>
                  <input type="text" placeholder="Reason" value={refundReason} onChange={(e) => setRefundReason(e.target.value)} />
                  <button type="button" disabled={isPending} onClick={handleRefund} data-kind="danger">Issue refund</button>
                </div>
              </details>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
