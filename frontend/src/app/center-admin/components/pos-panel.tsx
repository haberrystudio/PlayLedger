"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  addBillItemAction,
  applyBillDiscountAction,
  collectBillPaymentsAction,
  createGroupBillAction,
  createShopSaleAction,
  refundBillPaymentAction,
} from "../actions";
import { playedText } from "./billing-slip-modal";
import { CountUp } from "./count-up";
import GameArt, { gameColour } from "./game-art";

interface CounterPosPanelProps {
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

/** "PC 2 + 5 more" for a joined bill, so a long group still fits on one row. */
function shortStation(name: string) {
  const parts = name.split(" + ");
  return parts.length > 2 ? `${parts[0]} + ${parts.length - 1} more` : name;
}

export function CounterPosPanel({
  bills,
  products,
  stations,
  center,
  onNotify,
  onPrintSlip,
}: CounterPosPanelProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [selectedBillId, setSelectedBillId] = useState<string | null>(null);
  const [view, setView] = useState<"due" | "paid" | "shop">("due");
  // On a phone the chosen bill opens as a sheet; on a wide screen it is always beside the list.
  const [sheetOpen, setSheetOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const [search, setSearch] = useState("");
  const [tickedIds, setGroupIds] = useState<string[]>([]);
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

  useEffect(() => {
    if (!sheetOpen) return;
    const opener = openerRef.current;
    if (closeRef.current?.offsetParent) closeRef.current.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSheetOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      opener?.focus();
    };
  }, [sheetOpen]);

  const awaitingBills = bills.filter((b) =>
    ["awaiting_payment", "unpaid", "partial"].includes(b.paymentStatus)
  );
  // Until a chosen bill has loaded, show none: falling back to another bill could collect the wrong one.
  const activeBill = (selectedBillId ? bills.find((b) => b.id === selectedBillId) : awaitingBills[0]) ?? null;
  // A ticked bill that has since been paid must not stay in the group.
  const groupIds = tickedIds.filter((id) => awaitingBills.some((b) => b.id === id));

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
        selectBill(merged.id);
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
        selectBill(bill.id);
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
    return view === "due" ? awaitingBills.includes(b) : !awaitingBills.includes(b);
  });

  // a half-typed amount must never follow you to another bill
  const selectBill = (id: string) => {
    setSelectedBillId(id);
    setTenders([{ method: "cash", amountInr: "", verificationMode: "manual_recorded", providerRef: "" }]);
    openerRef.current = document.activeElement as HTMLElement | null;
    setSheetOpen(true);
  };

  const showTab = (next: typeof view) => {
    setView(next);
    setSearch("");
    setGroupIds([]);
    const first = bills.find((b) => awaitingBills.includes(b) === (next === "due"));
    if (next === "shop") return;
    if (first) selectBill(first.id);
    else setSelectedBillId(null);
    setSheetOpen(false);
  };

  const addToCart = (productId: string, by: number) =>
    setShopCart((prev) => {
      const now = prev.find((c) => c.productId === productId)?.quantity || 0;
      const stock = products.find((p) => p.id === productId)?.stockQty ?? 0;
      const quantity = Math.min(stock, now + by);
      if (quantity <= 0) return prev.filter((c) => c.productId !== productId);
      return now ? prev.map((c) => (c.productId === productId ? { ...c, quantity } : c)) : [...prev, { productId, quantity }];
    });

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
  const cartPaise = shopCart.reduce((sum, c) => sum + c.quantity * (products.find((p) => p.id === c.productId)?.pricePaise ?? 0), 0);
  const groupPaise = bills.filter((b) => groupIds.includes(b.id)).reduce((sum, b) => sum + Math.max(0, totalOf(b) - (b.paidPaise || 0)), 0);

  return (
    <div className="pos">
      <header className="pos-head">
        <div>
          <h2 data-clear={toCollectPaise === 0}>{toCollectPaise > 0 ? <CountUp value={toCollectPaise} format={fmtRs} /> : "All paid"}</h2>
          <p>
            {awaitingBills.length > 0
              ? `to collect from ${awaitingBills.length} ${awaitingBills.length === 1 ? "bill" : "bills"}`
              : "No bills are waiting for money"}
          </p>
        </div>
        {view !== "shop" && (
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search player, station or bill number"
            aria-label="Search bills"
          />
        )}
      </header>

      <div className="pos-tabs is-top" role="group" aria-label="Billing">
        {(
          [
            ["due", "To collect"],
            ["paid", "Paid"],
            ["shop", "Sell snacks"],
          ] as const
        ).map(([key, label]) => (
          <button key={key} type="button" aria-pressed={view === key} onClick={() => showTab(key)}>
            {label}
            {key === "due" && awaitingBills.length > 0 && <em>{awaitingBills.length}</em>}
          </button>
        ))}
      </div>

      {view === "shop" ? (
        <div className="pos-split">
          <div className="pos-shelf">
            {products.filter((p) => p.active).map((p) => {
              const inCart = shopCart.find((c) => c.productId === p.id)?.quantity || 0;
              return (
                <button key={p.id} type="button" disabled={p.stockQty <= inCart} data-picked={inCart > 0} onClick={() => addToCart(p.id, 1)}>
                  {inCart > 0 && <em>{inCart}</em>}
                  <strong>{p.name}</strong>
                  <b>₹{(p.pricePaise / 100).toLocaleString("en-IN")}</b>
                  <small>{p.stockQty <= 0 ? "Sold out" : `${p.stockQty - inCart} left`}</small>
                </button>
              );
            })}
            {!products.some((p) => p.active) && <p className="pos-empty">No drinks or snacks yet. Add them in Products.</p>}
          </div>

          <div className="pos-pay">
            <h3 className="text-xl font-bold">Basket</h3>
            {shopCart.length === 0 ? (
              <p className="pos-empty">Tap a drink or snack to add it.</p>
            ) : (
              <ul className="pos-basket">
                {shopCart.map((c) => {
                  const p = products.find((x) => x.id === c.productId);
                  if (!p) return null;
                  return (
                    <li key={c.productId}>
                      <span>{p.name}</span>
                      <span className="pos-step">
                        <button type="button" aria-label={`One less ${p.name}`} onClick={() => addToCart(p.id, -1)}>−</button>
                        <span>{c.quantity}</span>
                        <button type="button" aria-label={`One more ${p.name}`} disabled={c.quantity >= p.stockQty} onClick={() => addToCart(p.id, 1)}>+</button>
                      </span>
                      <b>{fmtRs(p.pricePaise * c.quantity)}</b>
                    </li>
                  );
                })}
              </ul>
            )}
            <label className="mg-field">
              <span>Customer name</span>
              <input type="text" value={shopCustomer} onChange={(e) => setShopCustomer(e.target.value)} />
            </label>
            <div className="pos-sum">
              <span>Total</span>
              <b>{fmtRs(cartPaise)}</b>
            </div>
            <button type="button" className="pos-go" disabled={shopCart.length === 0 || isPending} onClick={handleCreateShopSale}>
              {shopCart.length === 0 ? "Basket is empty" : "Make bill and collect"}
            </button>
          </div>
        </div>
      ) : (
      <div className="pos-split">
        <div className="pos-list">
          {groupIds.length >= 2 ? (
            <div className="pos-merge">
              <span>{groupIds.length} bills, <b className="inline">{fmtRs(groupPaise)}</b></span>
              <button type="button" data-kind="main" disabled={isPending} onClick={handleCombineGroupBill}>
                Join into one bill
              </button>
            </div>
          ) : (
            view === "due" && awaitingBills.length > 1 && <p className="pos-hint">Friends paying together? Tick their bills to join them.</p>
          )}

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
                      <strong title={b.stationName}>{shortStation(b.stationName || "Counter shop")}</strong>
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
              <li className="pos-empty">{query ? "No bill matches that search." : view === "due" ? "Nothing to collect. New bills come here when a session ends." : "No paid bills yet."}</li>
            )}
          </ul>
        </div>

        <div className="pos-pay is-bill" data-open={sheetOpen}>
          <button ref={closeRef} type="button" className="pos-close" onClick={() => setSheetOpen(false)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
            All bills
          </button>
          {!activeBill ? (
            <p className="pos-empty">{view === "due" && awaitingBills.length === 0 ? "Every bill is paid." : "Choose a bill from the list."}</p>
          ) : (
            <>
              <div
                className="pos-who"
                style={{ "--game": gameColour(gameOf(activeBill), games) } as import("react").CSSProperties}
              >
                <GameArt key={activeBill.id} type={gameOf(activeBill)} />
                <div>
                  <h3 title={activeBill.stationName}>{shortStation(activeBill.stationName || "Counter shop")}</h3>
                  <p>{activeBill.customerName}</p>
                  <small>
                    {activeBill.slipNumber}
                    {activeBill.activeSeconds > 0 &&
                      ` · played ${playedText(activeBill.activeSeconds)}`}
                    {activeBill.pausedSeconds >= 60 && ` · paused ${playedText(activeBill.pausedSeconds)}`}
                  </small>
                </div>
                <button type="button" onClick={() => onPrintSlip(activeBill)}>Receipt</button>
              </div>

              <div className="pos-slip">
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
                    {enteredPaise > 0 ? isPending ? "Saving…" : `Collect ${fmtRs(enteredPaise)}` : "Choose how they pay"}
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
      )}
    </div>
  );
}
