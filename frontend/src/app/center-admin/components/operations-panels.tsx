"use client";

import { quotePaise } from "./session-quote";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  addToQueueAction,
  adjustProductStockAction,
  closeShiftWithCountAction,
  convertBookingToSessionAction,
  createBookingAction,
  createCustomerProfileAction,
  createOrUpdateProductAction,
  createTournamentAction,
  getReportsSummaryAction,
  issuePlayerPassAction,
  openShiftAction, readDrawerAction,
  recordCashMovementAction,
  redeemPassUnitAction,
  registerTournamentEntryAction,
  reportEquipmentIssueAction,
  resolveEquipmentIssueAction,
  saveRateConfigAction,
  seatQueueEntryAction,
  syncOfflineActionsAction,
  updateBookingStatusAction,
} from "../client-actions";
import { Card, Empty, Field, PageHead, Stat } from "./manage-ui";
import GameArt, { gameColour } from "./game-art";

function rs(paise: number) {
  const digits = paise % 100 ? 2 : 0; // ₹80, but ₹225.67
  return `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

// ------------------------------------------------------------------
// 1. BOOKINGS & WALK-IN QUEUE
// ------------------------------------------------------------------
// "YYYY-MM-DDTHH:mm" in this computer's own time, as a datetime box expects
function localInput(hoursAhead: number) {
  const d = new Date(Date.now() + hoursAhead * 3600 * 1000);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

/** Runs a button's work and shows the reason if it fails, so a refused or offline action never breaks the page. */
function attempt(
  start: (work: () => Promise<void>) => void,
  onNotify: (type: "ok" | "err", text: string) => void,
  work: () => Promise<unknown>,
) {
  start(async () => {
    try {
      await work();
    } catch (err) {
      onNotify("err", err instanceof Error && err.message ? err.message : "That did not work. Please try again.");
    }
  });
}

export function BookingsQueuePanel({
  bookings,
  queue,
  stations,
  onNotify,
}: {
  bookings: any[];
  queue: any[];
  stations: any[];
  onNotify: (t: "ok" | "err", m: string) => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [bForm, setBForm] = useState({
    stationId: stations[0]?.id || "",
    customerName: "",
    customerPhone: "",
    partySize: 2,
    startTime: localInput(1),
    endTime: localInput(2),
    depositInr: 0,
  });
  const [qForm, setQForm] = useState({
    customerName: "",
    customerPhone: "",
    partySize: 2,
    preferredType: "PS5",
    preferredGame: "",
  });
  const [seatTarget, setSeatTarget] = useState<Record<string, string>>({});

  const readyStations = stations.filter((s) => s.status === "ready");

  const handleCreateBooking = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      try {
        await createBookingAction({
          ...bForm,
          // the boxes hold local time; send an exact moment so the server's clock zone does not matter
          startTime: new Date(bForm.startTime).toISOString(),
          endTime: new Date(bForm.endTime).toISOString(),
          depositPaise: Math.round(Number(bForm.depositInr || 0) * 100),
        });
        setBForm((p) => ({ ...p, customerName: "", customerPhone: "" }));
        onNotify("ok", "Booking confirmed.");
        router.refresh();
      } catch (err: any) {
        onNotify("err", err?.message || "Booking failed.");
      }
    });
  };

  const handleAddQueue = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      try {
        await addToQueueAction(qForm);
        setQForm({ customerName: "", customerPhone: "", partySize: 2, preferredType: "PS5", preferredGame: "" });
        onNotify("ok", "Group added to walk-in queue.");
        router.refresh();
      } catch (err: any) {
        onNotify("err", err?.message || "Queue error.");
      }
    });
  };

  const types: string[] = Array.from(new Set<string>(stations.map((x) => x.stationType)));
  const art = (type: string) => (
    <i className="mg-pic" style={{ ["--game" as string]: gameColour(type || "", types) }}>
      <GameArt type={type || ""} />
    </i>
  );

  return (
    <div>
      <PageHead title="Bookings & queue" hint="Save a time for later, or put a waiting group in line." />
      <div className="mg-grid">
        <Card title="Book a time" hint="Press Check in when the player arrives." className="mg-7">
          <form onSubmit={handleCreateBooking} className="mg-form">
            <Field label="Station" wide>
              <select value={bForm.stationId} onChange={(e) => setBForm({ ...bForm, stationId: e.target.value })}>
                {stations.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name} ({x.stationType})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Player name">
              <input required value={bForm.customerName} onChange={(e) => setBForm({ ...bForm, customerName: e.target.value })} />
            </Field>
            <Field label="Phone">
              <input value={bForm.customerPhone} onChange={(e) => setBForm({ ...bForm, customerPhone: e.target.value })} />
            </Field>
            <Field label="From">
              <input type="datetime-local" value={bForm.startTime} onChange={(e) => setBForm({ ...bForm, startTime: e.target.value })} />
            </Field>
            <Field label="To">
              <input type="datetime-local" value={bForm.endTime} onChange={(e) => setBForm({ ...bForm, endTime: e.target.value })} />
            </Field>
            <Field label="Advance paid ₹">
              <input type="number" min={0} value={bForm.depositInr} onChange={(e) => setBForm({ ...bForm, depositInr: Number(e.target.value) || 0 })} />
            </Field>
            <button type="submit" className="mg-btn is-main" disabled={isPending || stations.length === 0}>
              Book this time
            </button>
          </form>

          <ul className="mg-list">
            {bookings.map((b) => (
              <li key={b.id}>
                {art(b.station?.stationType)}
                <div className="mg-grow">
                  <b>
                    {b.customerName} · {b.station?.name}
                  </b>
                  <span>
                    {new Date(b.startTime).toLocaleString("en-IN")} to {new Date(b.endTime).toLocaleTimeString("en-IN")} · {b.partySize} people · Advance {rs(b.depositPaise)}
                  </span>
                </div>
                <em className="mg-chip">{b.status}</em>
                {b.status === "confirmed" && (
                  <div className="mg-acts">
                    <button
                      type="button"
                      className="mg-btn is-good"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          try {
                            await convertBookingToSessionAction(b.id);
                            onNotify("ok", "Checked in & session started!");
                            router.refresh();
                          } catch (err: any) {
                            onNotify("err", err?.message || "Check-in failed.");
                          }
                        })
                      }
                    >
                      Check in
                    </button>
                    <button
                      type="button"
                      className="mg-btn"
                      disabled={isPending}
                      onClick={() =>
                        attempt(startTransition, onNotify, async () => {
                          await updateBookingStatusAction(b.id, "no_show");
                          router.refresh();
                        })
                      }
                    >
                      Did not come
                    </button>
                    <button
                      type="button"
                      className="mg-btn is-bad"
                      disabled={isPending}
                      onClick={() =>
                        attempt(startTransition, onNotify, async () => {
                          await updateBookingStatusAction(b.id, "cancelled");
                          router.refresh();
                        })
                      }
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          {bookings.length === 0 && <Empty>No bookings yet. Fill in the form above to add one.</Empty>}
        </Card>

        <Card title={`Waiting now: ${queue.length}`} hint="Pick a free station and seat them." className="mg-5">
          <form onSubmit={handleAddQueue} className="mg-form">
            <Field label="Group name">
              <input required value={qForm.customerName} onChange={(e) => setQForm({ ...qForm, customerName: e.target.value })} />
            </Field>
            <Field label="How many people">
              <input type="number" min={1} max={12} value={qForm.partySize} onChange={(e) => setQForm({ ...qForm, partySize: Number(e.target.value) || 1 })} />
            </Field>
            <Field label="Wants (PS5, PC...)">
              <input value={qForm.preferredType} onChange={(e) => setQForm({ ...qForm, preferredType: e.target.value })} />
            </Field>
            <Field label="Game title">
              <input value={qForm.preferredGame} onChange={(e) => setQForm({ ...qForm, preferredGame: e.target.value })} />
            </Field>
            <button type="submit" className="mg-btn is-main" disabled={isPending}>
              Add to queue
            </button>
          </form>

          <ul className="mg-list">
            {queue.map((q) => (
              <li key={q.id}>
                {art(q.preferredType)}
                <div className="mg-grow">
                  <b>
                    {q.customerName} · {q.partySize} people
                  </b>
                  <span>
                    Came {new Date(q.arrivedAt).toLocaleTimeString("en-IN")} · Wants {q.preferredType || "anything"}
                    {q.preferredGame ? ` · ${q.preferredGame}` : ""}
                  </span>
                </div>
                <div className="mg-acts is-full">
                  <select aria-label="Free station" value={seatTarget[q.id] || readyStations[0]?.id || ""} onChange={(e) => setSeatTarget({ ...seatTarget, [q.id]: e.target.value })}>
                    {readyStations.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name} ({x.stationType})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="mg-btn is-good"
                    disabled={readyStations.length === 0 || isPending}
                    onClick={() =>
                      startTransition(async () => {
                        try {
                          await seatQueueEntryAction(q.id, {
                            stationId: seatTarget[q.id] || readyStations[0]?.id,
                          });
                          onNotify("ok", `Seated ${q.customerName}!`);
                          router.refresh();
                        } catch (err: any) {
                          onNotify("err", err?.message || "Could not seat group.");
                        }
                      })
                    }
                  >
                    Seat now
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {queue.length === 0 && <Empty>Nobody is waiting.</Empty>}
        </Card>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------
// 2. RATES & POLICIES + 65-MIN SAMPLE PREVIEW
// ------------------------------------------------------------------
export function RatesPoliciesPanel({
  center,
  stations,
  onNotify,
}: {
  center: any;
  stations: any[];
  onNotify: (t: "ok" | "err", m: string) => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [policy, setPolicy] = useState({
    billingRule: center.billingRule || "slab_30m",
    graceMinutes: center.graceMinutes ?? 5,
    peakStartHour: center.peakStartHour ?? 17,
    peakEndHour: center.peakEndHour ?? 22,
    peakMultiplierPct: center.peakMultiplierPct ?? 120,
    weekendMultiplierPct: center.weekendMultiplierPct ?? 115,
    pauseBillingMode: center.pauseBillingMode || "exclude",
    extraControllerRateInr: (center.extraControllerRatePaise ?? 5000) / 100,
    managerPin: "",
  });

  // Busy hours and weekends either cost the list price, or a percentage more.
  const [costsMore, setCostsMore] = useState(policy.peakMultiplierPct > 100 || policy.weekendMultiplierPct > 100);
  const example = stations[0];

  return (
    <div className="mg-grid">
      <Card title="How you charge" hint="These apply to every station." className="mg-7">
        <div className="mg-form">
          <Field label="Charge by">
            <select value={policy.billingRule} onChange={(e) => setPolicy({ ...policy, billingRule: e.target.value })}>
              <option value="slab_30m">30 minutes / 1 hour</option>
              <option value="slab_15m">15-minute blocks</option>
              <option value="pro_rata">Exact minutes</option>
            </select>
          </Field>
          <Field label="When paused">
            <select value={policy.pauseBillingMode} onChange={(e) => setPolicy({ ...policy, pauseBillingMode: e.target.value })}>
              <option value="exclude">Do not charge</option>
              <option value="charge_after_15m">Charge after 15 minutes</option>
              <option value="include">Charge as playing</option>
            </select>
          </Field>
          <Field label="Free extra minutes">
            <input type="number" min={0} max={20} value={policy.graceMinutes} onChange={(e) => setPolicy({ ...policy, graceMinutes: Number(e.target.value) || 0 })} />
          </Field>
          <Field label="Busy hours and weekends" wide>
            <select value={costsMore ? "more" : "same"} onChange={(e) => setCostsMore(e.target.value === "more")}>
              <option value="same">Same as the price list</option>
              <option value="more">Charge more</option>
            </select>
          </Field>
          {costsMore && (
          <>
          <Field label="Busy hours price %">
            <input type="number" min={100} max={250} value={policy.peakMultiplierPct} onChange={(e) => setPolicy({ ...policy, peakMultiplierPct: Number(e.target.value) || 100 })} />
          </Field>
          <Field label="Weekend price %">
            <input type="number" min={100} max={250} value={policy.weekendMultiplierPct} onChange={(e) => setPolicy({ ...policy, weekendMultiplierPct: Number(e.target.value) || 100 })} />
          </Field>
          </>
          )}
          <Field label="Manager PIN">
            <input type="password" placeholder="4 or more digits" value={policy.managerPin} onChange={(e) => setPolicy({ ...policy, managerPin: e.target.value })} />
          </Field>
          <button
            type="button"
            className="mg-btn is-main"
            disabled={isPending}
            onClick={() =>
            startTransition(async () => {
              try {
                await saveRateConfigAction({
                  venuePolicy: {
                    ...policy,
                    ...(costsMore ? {} : { peakMultiplierPct: 100, weekendMultiplierPct: 100 }),
                    extraControllerRatePaise: Math.round(policy.extraControllerRateInr * 100),
                  },
                });
                onNotify("ok", "Center billing policies saved.");
                router.refresh();
              } catch (err: any) {
                onNotify("err", err?.message || "Failed to save policies.");
              }
            })
          }
          >
            Save charging rules
          </button>
        </div>
      </Card>

      {example && (
        <section className="mg-card mg-5 mg-example">
          <p>1 hour 5 minutes on {example.name} costs</p>
          <b>{rs(quotePaise({ ...example, playerPriceTable: null }, { ...center, ...policy, peakMultiplierPct: 100, weekendMultiplierPct: 100, taxRatePercent: 0 }, { minutes: 65, players: 1, extraControllers: 0, at: 0 }))}</b>
          <span>
            ₹{example.halfHourRateInr} for 30 min · ₹{example.hourlyRateInr} for 1 hour · {policy.graceMinutes} free minutes
          </span>
        </section>
      )}
    </div>
  );
}

// ------------------------------------------------------------------
// 3. PLAYERS & PLAYER PASSES
// ------------------------------------------------------------------
export function PlayersPassesPanel({
  customers,
  passes,
  onNotify,
}: {
  customers: any[];
  passes: any[];
  onNotify: (t: "ok" | "err", m: string) => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [cForm, setCForm] = useState({ name: "", phone: "", email: "", favoriteStation: "PS5" });
  const [pForm, setPForm] = useState({
    customerId: customers[0]?.id || "",
    name: "10-Hour PS5 Pack",
    passType: "hours",
    totalUnits: 10,
    priceInr: 1800,
    validDays: 60,
  });

  const [find, setFind] = useState("");
  const shown = customers.filter((c) => `${c.name} ${c.phone || ""}`.toLowerCase().includes(find.trim().toLowerCase()));

  return (
    <div>
      <PageHead title="Players" hint="Your regulars, their points, and the packs they paid for in advance.">
        <div className="mg-stats">
          <Stat label="Players" value={customers.length} />
          <Stat label="Packs" value={passes.length} />
        </div>
      </PageHead>

      <div className="mg-grid">
        <Card title="Add a player" className="mg-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              startTransition(async () => {
                try {
                  await createCustomerProfileAction(cForm);
                  setCForm({ name: "", phone: "", email: "", favoriteStation: "PS5" });
                  onNotify("ok", "Player profile added.");
                  router.refresh();
                } catch (err: any) {
                  onNotify("err", err?.message || "Failed to add player.");
                }
              });
            }}
            className="mg-form"
          >
            <Field label="Name" wide>
              <input required value={cForm.name} onChange={(e) => setCForm({ ...cForm, name: e.target.value })} />
            </Field>
            <Field label="Phone">
              <input value={cForm.phone} onChange={(e) => setCForm({ ...cForm, phone: e.target.value })} />
            </Field>
            <Field label="Likes to play">
              <input value={cForm.favoriteStation} onChange={(e) => setCForm({ ...cForm, favoriteStation: e.target.value })} />
            </Field>
            <button type="submit" className="mg-btn is-main" disabled={isPending}>
              Add player
            </button>
          </form>
        </Card>

        <Card title="All players" className="mg-7">
          <Field label="Find by name or phone">
            <input type="search" value={find} onChange={(e) => setFind(e.target.value)} />
          </Field>
          <ul className="mg-list">
            {shown.map((c) => (
              <li key={c.id}>
                <i className="mg-face" aria-hidden="true">
                  {c.name.slice(0, 1).toUpperCase()}
                </i>
                <div className="mg-grow">
                  <b>{c.name}</b>
                  <span>
                    {c.phone || "No phone"} · Likes {c.favoriteStation || "anything"} · {c.visitCount} visits
                  </span>
                </div>
                <strong>{c.loyaltyPoints} pts</strong>
              </li>
            ))}
          </ul>
          {shown.length === 0 && <Empty>{customers.length === 0 ? "No players yet. Add your first one." : "No player matches."}</Empty>}
        </Card>

        <Card title="Sell a pack" hint="Hours a player pays for now and uses later." className="mg-12">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              startTransition(async () => {
                try {
                  await issuePlayerPassAction({
                    ...pForm,
                    customerId: pForm.customerId || customers[0]?.id,
                    pricePaise: Math.round(pForm.priceInr * 100),
                  });
                  onNotify("ok", "Player pass issued.");
                  router.refresh();
                } catch (err: any) {
                  onNotify("err", err?.message || "Failed to issue pass.");
                }
              });
            }}
            className="mg-form is-row"
          >
            <Field label="Player">
              <select value={pForm.customerId || customers[0]?.id || ""} onChange={(e) => setPForm({ ...pForm, customerId: e.target.value })}>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Pack name">
              <input required value={pForm.name} onChange={(e) => setPForm({ ...pForm, name: e.target.value })} />
            </Field>
            <Field label="Hours">
              <input type="number" min={1} value={pForm.totalUnits} onChange={(e) => setPForm({ ...pForm, totalUnits: Number(e.target.value) || 1 })} />
            </Field>
            <Field label="Price ₹">
              <input type="number" min={0} value={pForm.priceInr} onChange={(e) => setPForm({ ...pForm, priceInr: Number(e.target.value) || 0 })} />
            </Field>
            <Field label="Valid for days">
              <input type="number" min={1} value={pForm.validDays} onChange={(e) => setPForm({ ...pForm, validDays: Number(e.target.value) || 1 })} />
            </Field>
            <button type="submit" className="mg-btn is-main" disabled={isPending || customers.length === 0}>
              Sell pack
            </button>
          </form>
        </Card>
      </div>

      <ul className="mg-tiles">
        {passes.map((p) => (
          <li key={p.id}>
            <div className="mg-tile-top">
              <div>
                <b>{p.customer?.name}</b>
                <span>{p.name}</span>
                <span>Ends {p.expiresAt ? new Date(p.expiresAt).toLocaleDateString("en-IN") : "never"}</span>
              </div>
              <strong>
                {p.remainingUnits}
                <small>
                  of {p.totalUnits} {p.passType} left
                </small>
              </strong>
            </div>
            <div className="mg-bar">
              <i style={{ width: `${p.totalUnits ? Math.min(100, (p.remainingUnits / p.totalUnits) * 100) : 0}%` }} />
            </div>
            {p.status === "active" && p.remainingUnits > 0 && (
              <div className="mg-acts">
                <button
                  type="button"
                  className="mg-btn"
                  disabled={isPending}
                  onClick={() =>
                    attempt(startTransition, onNotify, async () => {
                      await redeemPassUnitAction(p.id, 1);
                      onNotify("ok", `Redeemed 1 unit from ${p.name}.`);
                      router.refresh();
                    })
                  }
                >
                  Use 1
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {passes.length === 0 && <Empty>No packs sold yet.</Empty>}
    </div>
  );
}

// ------------------------------------------------------------------
// 4. INVENTORY & STOCK MOVEMENTS
// ------------------------------------------------------------------
export function InventoryPanel({
  products,
  onNotify,
}: {
  products: any[];
  onNotify: (t: "ok" | "err", m: string) => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [form, setForm] = useState({
    name: "",
    category: "drink",
    priceInr: 80,
    stockQty: 24,
    lowStockThreshold: 5,
  });

  const lowStock = products.filter((p) => p.stockQty <= p.lowStockThreshold);

  // The item being edited, as typed. `was` is the stock on screen when editing began.
  const [edit, setEdit] = useState<{ id: string; sku: string | null; name: string; category: string; price: string; stock: string; low: string; was: number } | null>(null);
  const startEdit = (p: any) =>
    setEdit({ id: p.id, sku: p.sku ?? null, name: p.name, category: p.category, price: String(p.pricePaise / 100), stock: String(p.stockQty), low: String(p.lowStockThreshold), was: p.stockQty });
  const saveEdit = () => {
    if (!edit) return;
    startTransition(async () => {
      try {
        await createOrUpdateProductAction({
          id: edit.id,
          sku: edit.sku,
          name: edit.name.trim(),
          category: edit.category,
          pricePaise: Math.round(Number(edit.price) * 100),
          lowStockThreshold: Number(edit.low),
        });
        // Only the difference is sent, so a sale made meanwhile is not lost.
        const change = Number(edit.stock) - edit.was;
        if (change !== 0) await adjustProductStockAction(edit.id, { movementType: "adjustment", qty: change, reason: "Count corrected" });
        setEdit(null);
        onNotify("ok", `${edit.name.trim()} updated.`);
        router.refresh();
      } catch (err: any) {
        onNotify("err", err?.message || "The item was not saved. Please try again.");
      }
    });
  };

  return (
    <div>
      <PageHead title="Drinks & snacks" hint="What you sell at the counter, and how many are left.">
        <div className="mg-stats">
          <Stat label="Items" value={products.length} />
          <Stat label="Running low" value={lowStock.length} tone={lowStock.length ? "warn" : undefined} />
        </div>
      </PageHead>

      <Card title="Add an item" className="mg-gap">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            startTransition(async () => {
              try {
                await createOrUpdateProductAction({
                  name: form.name,
                  category: form.category,
                  pricePaise: Math.round(form.priceInr * 100),
                  stockQty: form.stockQty,
                  lowStockThreshold: form.lowStockThreshold,
                });
                setForm({ name: "", category: "drink", priceInr: 80, stockQty: 24, lowStockThreshold: 5 });
                onNotify("ok", "Product saved.");
                router.refresh();
              } catch (err: any) {
                onNotify("err", err?.message || "Failed to add product.");
              }
            });
          }}
          className="mg-form is-row"
        >
          <Field label="Name">
            <input required placeholder="Red Bull" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label="Kind">
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              <option value="drink">Drink</option>
              <option value="snack">Snack</option>
              <option value="accessory">Accessory</option>
            </select>
          </Field>
          <Field label="Price ₹">
            <input type="number" min={1} value={form.priceInr} onChange={(e) => setForm({ ...form, priceInr: Number(e.target.value) || 0 })} />
          </Field>
          <Field label="How many now">
            <input type="number" min={0} value={form.stockQty} onChange={(e) => setForm({ ...form, stockQty: Number(e.target.value) || 0 })} />
          </Field>
          <button type="submit" className="mg-btn is-main" disabled={isPending}>
            Add item
          </button>
        </form>
      </Card>

      <ul className="mg-tiles">
        {products.map((p) => edit && edit.id === p.id ? (
          <li key={p.id} className="mg-editing">
            <form
              className="mg-form"
              aria-label={`Edit ${p.name}`}
              onSubmit={(e) => {
                e.preventDefault();
                saveEdit();
              }}
              onKeyDown={(e) => e.key === "Escape" && setEdit(null)}
            >
              <Field label="Name" wide>
                <input required autoFocus value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
              </Field>
              <Field label="Kind">
                <select value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value })}>
                  <option value="drink">Drink</option>
                  <option value="snack">Snack</option>
                  <option value="accessory">Accessory</option>
                  {edit.category === "pass" && <option value="pass">Pass</option>}
                </select>
              </Field>
              <Field label="Price ₹">
                <input type="number" required min={1} step="0.01" value={edit.price} onChange={(e) => setEdit({ ...edit, price: e.target.value })} />
              </Field>
              <Field label="How many left">
                <input type="number" required min={0} step={1} value={edit.stock} onChange={(e) => setEdit({ ...edit, stock: e.target.value })} />
              </Field>
              <Field label="Warn me at">
                <input type="number" required min={1} step={1} value={edit.low} onChange={(e) => setEdit({ ...edit, low: e.target.value })} />
              </Field>
              <div className="mg-acts">
                <button type="submit" className="mg-btn is-main" disabled={isPending}>{isPending ? "Saving" : "Save"}</button>
                <button type="button" className="mg-btn" disabled={isPending} onClick={() => setEdit(null)}>Cancel</button>
              </div>
            </form>
          </li>
        ) : (
          <li key={p.id} data-low={p.stockQty <= p.lowStockThreshold ? "" : undefined}>
            <div className="mg-tile-top">
              <div>
                <b>{p.name}</b>
                <span>
                  {p.category} · {rs(p.pricePaise)}
                </span>
              </div>
              <strong>
                {p.stockQty}
                <small>left</small>
              </strong>
            </div>
            <div className="mg-acts">
              <button
                type="button"
                className="mg-btn is-good"
                disabled={isPending}
                onClick={() =>
                  attempt(startTransition, onNotify, async () => {
                    await adjustProductStockAction(p.id, {
                      movementType: "receipt",
                      qty: 10,
                      reason: "Stock receipt +10",
                    });
                    onNotify("ok", `10 ${p.name} added.`);
                    router.refresh();
                  })
                }
              >
                Add 10
              </button>
              <button
                type="button"
                className="mg-btn"
                disabled={isPending || p.stockQty <= 0}
                onClick={() =>
                  attempt(startTransition, onNotify, async () => {
                    await adjustProductStockAction(p.id, {
                      movementType: "damaged",
                      qty: 1,
                      reason: "Damaged write-off",
                    });
                    onNotify("ok", `1 damaged ${p.name} taken off.`);
                    router.refresh();
                  })
                }
              >
                1 damaged
              </button>
              <button type="button" className="mg-btn" disabled={isPending} aria-label={`Edit ${p.name}`} onClick={() => startEdit(p)}>
                Edit
              </button>
            </div>
          </li>
        ))}
      </ul>
      {products.length === 0 && <Empty>No items yet. Add your first drink or snack above.</Empty>}
    </div>
  );
}

// ------------------------------------------------------------------
// 5. EQUIPMENT, GAME/CONTROLLER SEARCH & REPAIR LOGS
// ------------------------------------------------------------------
export function EquipmentPanel({
  stations,
  issues,
  onNotify,
}: {
  stations: any[];
  issues: any[];
  onNotify: (t: "ok" | "err", m: string) => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [gameQuery, setGameQuery] = useState("");
  const [minControllers, setMinControllers] = useState(1);
  const [faultForm, setFaultForm] = useState({
    stationId: stations[0]?.id || "",
    title: "",
    severity: "medium",
    putStationInMaintenance: false,
    faultyControllersCount: 1,
  });

  const matchingFreeStations = stations.filter((s) => {
    if (s.status !== "ready") return false;
    if ((s.workingControllers ?? 2) < minControllers) return false;
    if (gameQuery.trim()) {
      const q = gameQuery.trim().toLowerCase();
      const hay = `${(s.gamesInstalled || []).join(" ")} ${s.specs || ""} ${s.stationType}`.toLowerCase();
      return hay.includes(q);
    }
    return true;
  });

  const types: string[] = Array.from(new Set<string>(stations.map((x) => x.stationType)));
  const art = (type: string) => (
    <i className="mg-pic" style={{ ["--game" as string]: gameColour(type || "", types) }}>
      <GameArt type={type || ""} />
    </i>
  );

  return (
    <div>
      <PageHead title="Repairs & equipment" hint="Report something broken, and find a free station with enough controllers." />
      <div className="mg-grid">
        <Card title="Report a problem" className="mg-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              startTransition(async () => {
                try {
                  await reportEquipmentIssueAction(faultForm);
                  setFaultForm((p) => ({ ...p, title: "" }));
                  onNotify("ok", "Equipment issue logged.");
                  router.refresh();
                } catch (err: any) {
                  onNotify("err", err?.message || "Failed to log fault.");
                }
              });
            }}
            className="mg-form"
          >
            <Field label="Station" wide>
              <select value={faultForm.stationId} onChange={(e) => setFaultForm({ ...faultForm, stationId: e.target.value })}>
                {stations.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name} ({x.workingControllers ?? 2}/{x.totalControllers ?? 2} controllers)
                  </option>
                ))}
              </select>
            </Field>
            <Field label="What is wrong" wide>
              <input required placeholder="Left stick moves on its own" value={faultForm.title} onChange={(e) => setFaultForm({ ...faultForm, title: e.target.value })} />
            </Field>
            <label className="mg-check">
              <input type="checkbox" checked={faultForm.putStationInMaintenance} onChange={(e) => setFaultForm({ ...faultForm, putStationInMaintenance: e.target.checked })} />
              Stop using this station until fixed
            </label>
            <button type="submit" className="mg-btn is-main" disabled={isPending || stations.length === 0}>
              Report problem
            </button>
          </form>
        </Card>

        <Card title={`Repair list (${issues.length})`} className="mg-7">
          <ul className="mg-list">
            {issues.map((iss) => (
              <li key={iss.id}>
                {art(iss.station?.stationType)}
                <div className="mg-grow">
                  <b>
                    {iss.station?.name}: {iss.title}
                  </b>
                  <span>
                    {iss.status} · Reported by {iss.reportedBy}
                    {iss.repairNotes ? ` · ${iss.repairNotes}` : ""}
                  </span>
                </div>
                {iss.status !== "resolved" && (
                  <button
                    type="button"
                    className="mg-btn is-good"
                    disabled={isPending}
                    onClick={() =>
                      attempt(startTransition, onNotify, async () => {
                        await resolveEquipmentIssueAction(iss.id, {
                          repairNotes: "Repaired & verified at counter",
                          restoreStationToReady: true,
                        });
                        onNotify("ok", "Station returned to service.");
                        router.refresh();
                      })
                    }
                  >
                    Fixed
                  </button>
                )}
              </li>
            ))}
          </ul>
          {issues.length === 0 && <Empty>Nothing is broken.</Empty>}
        </Card>

        <Card title="Find a free station" hint={`${matchingFreeStations.length} match`} className="mg-12">
          <div className="mg-form is-row">
            <Field label="Game title">
              <input placeholder="FIFA, Tekken" value={gameQuery} onChange={(e) => setGameQuery(e.target.value)} />
            </Field>
            <Field label="Controllers needed">
              <input type="number" min={1} max={8} value={minControllers} onChange={(e) => setMinControllers(Number(e.target.value) || 1)} />
            </Field>
          </div>
          <ul className="mg-minis">
            {matchingFreeStations.map((x) => (
              <li key={x.id}>
                {art(x.stationType)}
                <div>
                  <b>{x.name}</b>
                  <span>{x.workingControllers ?? 2} controllers work</span>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------
// 6. SHIFTS & CASH DRAWER
// ------------------------------------------------------------------
function DailyDrawer() {
  const [data,setData] = useState<any>(null);
  const [busy,run] = useTransition();
  return <Card title="Today’s cash check" hint="Compares today’s cash with the drawer." className="mg-gap">
    <button className="mg-btn" disabled={busy} onClick={()=>run(async()=>{
      try {setData(await readDrawerAction());} catch {setData({error:true});}
    })}>{busy ? "Loading…" : "Show today’s totals"}</button>
    {data?.error && <p role="alert">Reconnect to check cash totals.</p>}
    {data?.daily && <div className="space-y-2 py-3 text-sm">
      <p>Cash less refunds ₹{(data.daily.netCash/100).toFixed(2)} · Drawer movements ₹{(data.daily.movements/100).toFixed(2)} · Closed shift difference ₹{(data.daily.variance/100).toFixed(2)}</p>
      <p>Record expenses taken from the drawer as cash out. Check offline activity before closing.</p>
      {data.alerts.map((x:any)=><details key={x.id} className="text-amber-400"><summary>{x.action} · {new Date(x.createdAt).toLocaleTimeString()}</summary><p className="break-all">{x.entityId} · {x.details}</p></details>)}
      {data.recentShifts.map((x:any)=><p key={x.id}>{new Date(x.closedAt).toLocaleString()} · {x.cashierName} · Expected ₹{(x.expectedCashPaise/100).toFixed(2)} · Counted ₹{(x.countedCashPaise/100).toFixed(2)}</p>)}
    </div>}
  </Card>;
}

export function ShiftsCashPanel({
  openShift,
  onNotify,
}: {
  openShift: any;
  onNotify: (t: "ok" | "err", m: string) => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [floatInr, setFloatInr] = useState("");
  const [movForm, setMovForm] = useState({ type: "cash_out" as "cash_in" | "cash_out" | "drop", amountInr: 0, reason: "" });
  const [countedInr, setCountedInr] = useState("");
  const [handoverNotes, setHandoverNotes] = useState("");

  if (!openShift) {
    return (
      <div className="mg-narrow">
        <PageHead title="Cash drawer" hint="Open the drawer before you take money." />
        <DailyDrawer />
        <Card title="Start a shift">
          <div className="mg-form">
            <Field label="Cash in the drawer now ₹" wide>
              <input type="number" min={0} value={floatInr} onChange={(e) => setFloatInr(e.target.value)} />
            </Field>
            <button
              type="button"
              className="mg-btn is-main"
              disabled={isPending}
              onClick={() =>
                attempt(startTransition, onNotify, async () => {
                  if (!floatInr || Number(floatInr)<0 || !window.confirm("Open drawer with ₹" + floatInr + "?")) return;
                  await openShiftAction({ startingCashPaise: Math.round(Number(floatInr) * 100) });
                  onNotify("ok", "Shift opened.");
                  router.refresh();
                })
              }
            >
              Open shift
            </button>
          </div>
        </Card>
      </div>
    );
  }

  const expectedPaise = openShift.expectedCashPaise ?? openShift.currentCash * 100;
  const upiPaise = openShift.totalUpiPaise || openShift.totalUpi * 100;
  const cardPaise = openShift.totalCardPaise || openShift.totalCard * 100;

  return (
    <div>
      <PageHead title="Cash drawer" hint={`Shift open, started by ${openShift.cashierName}`} />
      <DailyDrawer />
      <div className="mg-stats is-big">
        <Stat label="Cash that should be in the drawer" value={rs(expectedPaise)} tone="good" />
        <Stat label="Paid by UPI" value={rs(upiPaise)} />
        <Stat label="Paid by card" value={rs(cardPaise)} />
      </div>
      <div className="mg-grid">
        <Card title="Put in or take out cash" className="mg-7">
          <div className="mg-form is-row">
            <Field label="What">
              <select value={movForm.type} onChange={(e) => setMovForm({ ...movForm, type: e.target.value as any })}>
                <option value="cash_in">Put cash in</option>
                <option value="cash_out">Take cash out</option>
                <option value="drop">Move to safe</option>
              </select>
            </Field>
            <Field label="Amount ₹">
              <input type="number" min={1} value={movForm.amountInr} onChange={(e) => setMovForm({ ...movForm, amountInr: Number(e.target.value) || 0 })} />
            </Field>
            <button
              type="button"
              className="mg-btn is-main"
              disabled={isPending || !(movForm.amountInr > 0)}
              onClick={() =>
                attempt(startTransition, onNotify, async () => {
                  await recordCashMovementAction(openShift.id, {
                    type: movForm.type,
                    amountPaise: Math.round(movForm.amountInr * 100),
                    reason: movForm.reason || "Counter drawer adjustment",
                  });
                  onNotify("ok", "Cash movement recorded.");
                  setMovForm((f) => ({ ...f, amountInr: 0, reason: "" }));
                  router.refresh();
                })
              }
            >
              Record
            </button>
          </div>
          <ul className="mg-list">
            {(openShift.cashMovements || []).map((m: any) => (
              <li key={m.id}>
                <div className="mg-grow">
                  <b className="mg-cap">{m.type.replace("_", " ")}</b>
                  <span>{m.reason}</span>
                </div>
                <strong>{rs(m.amountPaise)}</strong>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="End the shift" hint="Count the cash and type the total." className="mg-5">
          <div className="mg-form">
            <Field label="Cash you counted ₹" wide>
              <input type="number" placeholder={(expectedPaise / 100).toFixed(2)} value={countedInr} onChange={(e) => setCountedInr(e.target.value)} />
            </Field>
            <Field label="Note for the next person" wide>
              <textarea rows={3} value={handoverNotes} onChange={(e) => setHandoverNotes(e.target.value)} />
            </Field>
            <button
              type="button"
              className="mg-btn is-main"
              disabled={isPending || !countedInr}
              onClick={() =>
                attempt(startTransition, onNotify, async () => {
                  const diff = Math.round(Number(countedInr)*100) - expectedPaise;
                  if (diff && !handoverNotes.trim()) return onNotify("err","The cash does not match. Write the reason in the note first.");
                  if (!window.confirm(diff ? `The drawer is ${rs(Math.abs(diff))} ${diff < 0 ? "short" : "over"}. End the shift?` : "The cash matches. End the shift?")) return;
                  const res = await closeShiftWithCountAction(openShift.id, {
                    countedCashPaise: Math.round((Number(countedInr) || 0) * 100),
                    handoverNotes,
                  });
                  onNotify(
                    "ok",
                    `Shift ended.${res.runningSessionsHandedOver ? ` ${res.runningSessionsHandedOver} still playing.` : ""}`
                  );
                  router.refresh();
                })
              }
            >
              End shift
            </button>
          </div>
        </Card>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------
// 7. REPORTS, TOURNAMENTS, PUBLIC DISPLAY & OFFLINE SYNC
// ------------------------------------------------------------------
export function ReportsMorePanel({
  center,
  centers,
  maxCenters,
  tournaments,
  onNotify,
}: {
  center: any;
  centers: any[];
  maxCenters: number;
  tournaments: any[];
  onNotify: (t: "ok" | "err", m: string) => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [report, setReport] = useState<any>(null);
  const [venueFilter, setVenueFilter] = useState<string>(maxCenters > 1 ? "all" : center.id);
  const [tForm, setTForm] = useState({ name: "", gameTitle: "EA FC 25", entryFeeInr: 200, prizePoolInr: 2000 });
  const [regForm, setRegForm] = useState<Record<string, string>>({});
  const [pcId, setPcId] = useState(center.pcCounterId || "WIN-COUNTER-01");

  const handleLoadReport = () => {
    startTransition(async () => {
      try {
        const res = await getReportsSummaryAction({ venueId: venueFilter });
        setReport(res);
      } catch (err: any) {
        onNotify("err", err?.message || "Failed to load report.");
      }
    });
  };

  const handleExportCsv = () => {
    if (!report) return;
    const rows = [
      ["Metric", "Value (INR)"],
      ["Total Sales (Sale Date)", (report.totalSalesPaise / 100).toFixed(2)],
      ["Gross Collections (Payment Date)", (report.grossCollectionsPaise / 100).toFixed(2)],
      ["Refunds", (report.refundsPaise / 100).toFixed(2)],
      ["Unpaid Balances", (report.unpaidBalancePaise / 100).toFixed(2)],
      ["Cash Differences", (report.cashDifferencePaise / 100).toFixed(2)],
      ["Cash Collected", (report.methodBreakdown.cash / 100).toFixed(2)],
      ["UPI Collected", (report.methodBreakdown.upi / 100).toFixed(2)],
      ["Card Collected", (report.methodBreakdown.card / 100).toFixed(2)],
    ];
    const csv = rows.map((r) => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `playledger-report-${center.name}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <PageHead title="Reports & more" hint="Money report, tournaments, TV screen and counter PC sync." />
      <div className="mg-grid">
        <Card
          title="Money report"
          hint="Sales are counted on the day played, money on the day paid."
          className="mg-12"
          action={
            <div className="mg-acts">
              {maxCenters > 1 && (
                <select aria-label="Center" value={venueFilter} onChange={(e) => setVenueFilter(e.target.value)}>
                  <option value="all">All centers ({centers.length})</option>
                  {centers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
              <button type="button" className="mg-btn is-main" disabled={isPending} onClick={handleLoadReport}>
                Show report
              </button>
              {report && (
                <button type="button" className="mg-btn" onClick={handleExportCsv}>
                  Download
                </button>
              )}
            </div>
          }
        >
          {report ? (
            <div className="mg-stats is-big">
              <Stat label="Sales" value={rs(report.totalSalesPaise)} />
              <Stat label="Money received" value={rs(report.grossCollectionsPaise)} tone="good" />
              <Stat label="Still unpaid" value={rs(report.unpaidBalancePaise)} tone="warn" />
              <Stat label="Refunds" value={rs(report.refundsPaise)} tone="bad" />
              <Stat label="Cash difference" value={rs(report.cashDifferencePaise)} />
              <Stat label="Players who came back" value={report.repeatVisitorsCount} />
            </div>
          ) : (
            <Empty>Press Show report to see your numbers.</Empty>
          )}
        </Card>

        <Card title="Tournaments" className="mg-7">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              attempt(startTransition, onNotify, async () => {
                await createTournamentAction({
                  name: tForm.name,
                  gameTitle: tForm.gameTitle,
                  entryFeePaise: Math.round(tForm.entryFeeInr * 100),
                  prizePoolPaise: Math.round(tForm.prizePoolInr * 100),
                });
                setTForm((p) => ({ ...p, name: "" }));
                onNotify("ok", "Tournament created.");
                router.refresh();
              });
            }}
            className="mg-form"
          >
            <Field label="Tournament name">
              <input required value={tForm.name} onChange={(e) => setTForm({ ...tForm, name: e.target.value })} />
            </Field>
            <Field label="Game">
              <input value={tForm.gameTitle} onChange={(e) => setTForm({ ...tForm, gameTitle: e.target.value })} />
            </Field>
            <Field label="Entry fee ₹">
              <input type="number" value={tForm.entryFeeInr} onChange={(e) => setTForm({ ...tForm, entryFeeInr: Number(e.target.value) || 0 })} />
            </Field>
            <Field label="Prize money ₹">
              <input type="number" value={tForm.prizePoolInr} onChange={(e) => setTForm({ ...tForm, prizePoolInr: Number(e.target.value) || 0 })} />
            </Field>
            <button type="submit" className="mg-btn is-main">
              Create tournament
            </button>
          </form>
          <ul className="mg-list">
            {tournaments.map((t) => (
              <li key={t.id}>
                <div className="mg-grow">
                  <b>
                    {t.name} · {t.gameTitle}
                  </b>
                  <span>
                    Entry {rs(t.entryFeePaise)} · Prize {rs(t.prizePoolPaise)} · {t.entries?.length || 0} players
                  </span>
                </div>
                <div className="mg-acts is-full">
                  <input aria-label="Player name" placeholder="Player name" value={regForm[t.id] || ""} onChange={(e) => setRegForm({ ...regForm, [t.id]: e.target.value })} />
                  <button
                    type="button"
                    className="mg-btn"
                    onClick={() =>
                      attempt(startTransition, onNotify, async () => {
                        await registerTournamentEntryAction(t.id, {
                          playerName: regForm[t.id] || "Player",
                          paid: true,
                        });
                        setRegForm({ ...regForm, [t.id]: "" });
                        onNotify("ok", "Player registered.");
                        router.refresh();
                      })
                    }
                  >
                    Add player
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </Card>

        <div className="mg-5 mg-stack">
          <Card title="TV screen for players" hint="Shows timers and the queue. Phone numbers stay hidden.">
            <a className="mg-btn is-main" href={`/center-admin/display/${center.id}`} target="_blank" rel="noreferrer">
              Open TV screen
            </a>
          </Card>
          <Card title="Counter PC sync" hint="Use after the internet was down.">
            <div className="mg-form">
              <Field label="PC ID" wide>
                <input value={pcId} onChange={(e) => setPcId(e.target.value)} />
              </Field>
              <button
                type="button"
                className="mg-btn"
                disabled={isPending}
                onClick={() =>
                  startTransition(async () => {
                    try {
                      const res = await syncOfflineActionsAction({
                        pcId,
                        actions: [
                          {
                            idempotencyKey: `heartbeat-${pcId}-${new Date().toISOString().slice(0, 16)}`,
                            actionType: "counter_heartbeat",
                            payload: { centerId: center.id },
                          },
                        ],
                      });
                      onNotify("ok", `Counter PC ${res.pcId} synced (${res.syncedCount} actions reconciled).`);
                      router.refresh();
                    } catch (err: any) {
                      onNotify("err", err?.message || "Sync blocked.");
                    }
                  })
                }
              >
                Sync now
              </button>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
