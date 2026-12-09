"use client";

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
  openShiftAction,
  recordCashMovementAction,
  redeemPassUnitAction,
  registerTournamentEntryAction,
  reportEquipmentIssueAction,
  resolveEquipmentIssueAction,
  saveRateConfigAction,
  seatQueueEntryAction,
  syncOfflineActionsAction,
  updateBookingStatusAction,
} from "../actions";

function rs(paise: number) {
  return `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

// ------------------------------------------------------------------
// 1. BOOKINGS & WALK-IN QUEUE
// ------------------------------------------------------------------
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
    startTime: new Date(Date.now() + 3600 * 1000).toISOString().slice(0, 16),
    endTime: new Date(Date.now() + 7200 * 1000).toISOString().slice(0, 16),
    depositInr: 100,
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

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Bookings */}
      <div className="lg:col-span-7 rounded-2xl bg-[#16171d] border border-zinc-800 p-5 space-y-4">
        <h2 className="text-sm font-bold text-white">Station Bookings Calendar</h2>
        <form onSubmit={handleCreateBooking} className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <select
            value={bForm.stationId}
            onChange={(e) => setBForm({ ...bForm, stationId: e.target.value })}
            className="rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
          >
            {stations.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.stationType})
              </option>
            ))}
          </select>
          <input
            required
            placeholder="Player Name"
            value={bForm.customerName}
            onChange={(e) => setBForm({ ...bForm, customerName: e.target.value })}
            className="rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
          />
          <input
            placeholder="Phone"
            value={bForm.customerPhone}
            onChange={(e) => setBForm({ ...bForm, customerPhone: e.target.value })}
            className="rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
          />
          <input
            type="number"
            min={0}
            placeholder="Deposit ₹"
            value={bForm.depositInr}
            onChange={(e) => setBForm({ ...bForm, depositInr: Number(e.target.value) || 0 })}
            className="rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
          />
          <input
            type="datetime-local"
            value={bForm.startTime}
            onChange={(e) => setBForm({ ...bForm, startTime: e.target.value })}
            className="col-span-2 rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
          />
          <input
            type="datetime-local"
            value={bForm.endTime}
            onChange={(e) => setBForm({ ...bForm, endTime: e.target.value })}
            className="col-span-1 rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
          />
          <button
            type="submit"
            disabled={isPending || stations.length === 0}
            className="rounded-lg bg-[#a2e54b] hover:bg-[#93da38] text-zinc-950 font-bold py-2 cursor-pointer"
          >
            + Book Slot
          </button>
        </form>

        <div className="space-y-2 max-h-[380px] overflow-y-auto">
          {bookings.map((b) => (
            <div
              key={b.id}
              className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div>
                <div className="font-bold text-white">
                  {b.customerName} · <span className="text-orange-400">{b.station?.name}</span>
                </div>
                <div className="text-[11px] text-zinc-400">
                  {new Date(b.startTime).toLocaleString("en-IN")} →{" "}
                  {new Date(b.endTime).toLocaleTimeString("en-IN")} · Party {b.partySize} · Deposit{" "}
                  <strong className="text-emerald-400">{rs(b.depositPaise)}</strong>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="px-2 py-0.5 rounded-full bg-zinc-800 text-[10px] uppercase font-bold text-zinc-300">
                  {b.status}
                </span>
                {b.status === "confirmed" && (
                  <>
                    <button
                      type="button"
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
                      className="px-2.5 py-1 rounded bg-emerald-500 hover:bg-emerald-600 text-white font-bold cursor-pointer"
                    >
                      Check-in → Play
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          await updateBookingStatusAction(b.id, "no_show");
                          router.refresh();
                        })
                      }
                      className="px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
                    >
                      No-show
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          await updateBookingStatusAction(b.id, "cancelled");
                          router.refresh();
                        })
                      }
                      className="px-2 py-1 rounded bg-red-500/20 text-red-400"
                    >
                      Cancel
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Walk-in Queue */}
      <div className="lg:col-span-5 rounded-2xl bg-[#16171d] border border-zinc-800 p-5 space-y-4">
        <h2 className="text-sm font-bold text-white">Walk-in Queue ({queue.length} waiting)</h2>
        <form onSubmit={handleAddQueue} className="grid grid-cols-2 gap-2 text-xs">
          <input
            required
            placeholder="Group Name"
            value={qForm.customerName}
            onChange={(e) => setQForm({ ...qForm, customerName: e.target.value })}
            className="rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
          />
          <input
            type="number"
            min={1}
            max={12}
            placeholder="Party Size"
            value={qForm.partySize}
            onChange={(e) => setQForm({ ...qForm, partySize: Number(e.target.value) || 1 })}
            className="rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
          />
          <input
            placeholder="Preferred Type (PS5, PC)"
            value={qForm.preferredType}
            onChange={(e) => setQForm({ ...qForm, preferredType: e.target.value })}
            className="rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
          />
          <input
            placeholder="Requested Game (FIFO, FIFA)"
            value={qForm.preferredGame}
            onChange={(e) => setQForm({ ...qForm, preferredGame: e.target.value })}
            className="rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
          />
          <button
            type="submit"
            disabled={isPending}
            className="col-span-2 rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-bold py-2 cursor-pointer"
          >
            + Add to Walk-in Queue
          </button>
        </form>

        <div className="space-y-2 max-h-[380px] overflow-y-auto">
          {queue.map((q) => (
            <div key={q.id} className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-3 space-y-2 text-xs">
              <div className="flex justify-between">
                <strong className="text-white">{q.customerName} (Party of {q.partySize})</strong>
                <span className="text-[11px] text-zinc-400">
                  Arrived {new Date(q.arrivedAt).toLocaleTimeString("en-IN")}
                </span>
              </div>
              <div className="text-[11px] text-zinc-400">
                Prefers: {q.preferredType || "Any"} {q.preferredGame ? `· Game: ${q.preferredGame}` : ""}
              </div>
              <div className="flex gap-2">
                <select
                  value={seatTarget[q.id] || readyStations[0]?.id || ""}
                  onChange={(e) => setSeatTarget({ ...seatTarget, [q.id]: e.target.value })}
                  className="flex-1 rounded-lg bg-zinc-950 border border-zinc-700 px-2 py-1 text-white"
                >
                  {readyStations.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.stationType})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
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
                  className="px-3 py-1 rounded bg-[#a2e54b] text-zinc-950 font-bold cursor-pointer disabled:opacity-40"
                >
                  Seat Now →
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------
// 2. RATES & POLICIES + 65-MIN SAMPLE PREVIEW
// ------------------------------------------------------------------
export function RatesPoliciesPanel({
  center,
  rateRules,
  onNotify,
}: {
  center: any;
  rateRules: any[];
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

  const [ruleForm, setRuleForm] = useState({
    stationType: "PS5",
    halfHourInr: 140,
    hourlyInr: 240,
    extraControllerInr: 50,
    perPlayerPricing: false,
  });

  // Live 65-minute sample preview calculation (matches computeDurationChargePaise!)
  const computeSample65 = () => {
    const hr = ruleForm.hourlyInr * 100;
    const half = ruleForm.halfHourInr * 100;
    const graceSec = policy.graceMinutes * 60;
    const sec = 65 * 60;
    if (policy.billingRule === "pro_rata") {
      const adj = Math.max(60, sec - Math.min(graceSec, 300));
      const rem = adj % 3600;
      return hr + (rem <= 1800 ? Math.round((rem / 1800) * half) : Math.round((rem / 3600) * hr));
    }
    const rem = sec % 3600;
    if (rem <= graceSec) return hr;
    if (rem <= 1800 + graceSec) return hr + half;
    return hr * 2;
  };

  const sample65Paise = computeSample65();

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-7 rounded-2xl bg-[#16171d] border border-zinc-800 p-5 space-y-4">
        <h2 className="text-sm font-bold text-white">Center Billing, Peak, Weekend &amp; Pause Policies</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block text-zinc-400 mb-1">Billing Rule</label>
            <select
              value={policy.billingRule}
              onChange={(e) => setPolicy({ ...policy, billingRule: e.target.value })}
              className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
            >
              <option value="slab_30m">30-Min / Hourly Slab</option>
              <option value="slab_15m">15-Min Blocks</option>
              <option value="pro_rata">Exact Pro-Rata</option>
            </select>
          </div>
          <div>
            <label className="block text-zinc-400 mb-1">Grace Period (mins)</label>
            <input
              type="number"
              min={0}
              max={20}
              value={policy.graceMinutes}
              onChange={(e) => setPolicy({ ...policy, graceMinutes: Number(e.target.value) || 0 })}
              className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
            />
          </div>
          <div>
            <label className="block text-zinc-400 mb-1">Pause Billing Policy</label>
            <select
              value={policy.pauseBillingMode}
              onChange={(e) => setPolicy({ ...policy, pauseBillingMode: e.target.value })}
              className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
            >
              <option value="exclude">Exclude All Paused Time</option>
              <option value="charge_after_15m">Charge After 15m Pause</option>
              <option value="include">Include Paused Time</option>
            </select>
          </div>
          <div>
            <label className="block text-zinc-400 mb-1">Peak Multiplier (%)</label>
            <input
              type="number"
              min={100}
              max={250}
              value={policy.peakMultiplierPct}
              onChange={(e) =>
                setPolicy({ ...policy, peakMultiplierPct: Number(e.target.value) || 100 })
              }
              className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
            />
          </div>
          <div>
            <label className="block text-zinc-400 mb-1">Weekend Multiplier (%)</label>
            <input
              type="number"
              min={100}
              max={250}
              value={policy.weekendMultiplierPct}
              onChange={(e) =>
                setPolicy({ ...policy, weekendMultiplierPct: Number(e.target.value) || 100 })
              }
              className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
            />
          </div>
          <div>
            <label className="block text-zinc-400 mb-1">Manager Override PIN</label>
            <input
              type="password"
              placeholder="Set 4+ digit PIN"
              value={policy.managerPin}
              onChange={(e) => setPolicy({ ...policy, managerPin: e.target.value })}
              className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
            />
          </div>
        </div>

        <button
          type="button"
          disabled={isPending}
          onClick={() =>
            startTransition(async () => {
              try {
                await saveRateConfigAction({
                  venuePolicy: {
                    ...policy,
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
          className="px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold cursor-pointer"
        >
          Save Center Policies
        </button>

        {/* Station Type Default Rates */}
        <div className="pt-4 border-t border-zinc-800 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
            Station Type Rates
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs items-end">
            <div>
              <label className="block text-zinc-400 mb-1">Type</label>
              <input
                value={ruleForm.stationType}
                onChange={(e) => setRuleForm({ ...ruleForm, stationType: e.target.value })}
                className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
              />
            </div>
            <div>
              <label className="block text-zinc-400 mb-1">30-min ₹</label>
              <input
                type="number"
                value={ruleForm.halfHourInr}
                onChange={(e) => setRuleForm({ ...ruleForm, halfHourInr: Number(e.target.value) || 0 })}
                className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
              />
            </div>
            <div>
              <label className="block text-zinc-400 mb-1">1-Hour ₹</label>
              <input
                type="number"
                value={ruleForm.hourlyInr}
                onChange={(e) => setRuleForm({ ...ruleForm, hourlyInr: Number(e.target.value) || 0 })}
                className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
              />
            </div>
            <div>
              <label className="block text-zinc-400 mb-1">Extra Pad ₹</label>
              <input
                type="number"
                value={ruleForm.extraControllerInr}
                onChange={(e) =>
                  setRuleForm({ ...ruleForm, extraControllerInr: Number(e.target.value) || 0 })
                }
                className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
              />
            </div>
            <button
              type="button"
              disabled={isPending}
              onClick={() =>
                startTransition(async () => {
                  try {
                    await saveRateConfigAction({
                      stationType: ruleForm.stationType,
                      halfHourRatePaise: Math.round(ruleForm.halfHourInr * 100),
                      hourlyRatePaise: Math.round(ruleForm.hourlyInr * 100),
                      extraControllerPaise: Math.round(ruleForm.extraControllerInr * 100),
                      perPlayerPricing: ruleForm.perPlayerPricing,
                      graceMinutes: policy.graceMinutes,
                      roundingMode: policy.billingRule,
                    });
                    onNotify("ok", `Saved ${ruleForm.stationType} rate rule.`);
                    router.refresh();
                  } catch (err: any) {
                    onNotify("err", err?.message || "Failed to save rule.");
                  }
                })
              }
              className="rounded-lg bg-[#a2e54b] text-zinc-950 font-bold py-2 cursor-pointer"
            >
              Save Type Rate
            </button>
          </div>
          {rateRules.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {rateRules.map((r) => (
                <span key={r.id} className="px-3 py-1 rounded-lg bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-300">
                  <strong className="text-white">{r.stationType}</strong>: {rs(r.halfHourRatePaise)}/30m ·{" "}
                  {rs(r.hourlyRatePaise)}/hr
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Live 65-Minute Rate Preview Card */}
      <div className="lg:col-span-5 rounded-2xl bg-[#16171d] border border-orange-500/30 p-5 flex flex-col justify-between gap-4">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-wider text-orange-400">
            Live Rate Simulator
          </span>
          <h3 className="text-lg font-bold text-white mt-1">Sample 65-Minute Session Preview</h3>
          <p className="text-xs text-zinc-400 mt-1">
            Tests how your current {policy.billingRule} rule and {policy.graceMinutes}-minute grace period price a 1 hr 05 min session.
          </p>

          <div className="mt-5 rounded-xl bg-zinc-900 border border-zinc-800 p-4 space-y-2 text-xs">
            <div className="flex justify-between text-zinc-400">
              <span>Station Type / Rates</span>
              <span className="text-white font-semibold">
                {ruleForm.stationType} (₹{ruleForm.halfHourInr}/30m · ₹{ruleForm.hourlyInr}/hr)
              </span>
            </div>
            <div className="flex justify-between text-zinc-400">
              <span>Grace Period</span>
              <span className="text-zinc-200">{policy.graceMinutes} minutes</span>
            </div>
            <div className="border-t border-zinc-800 pt-2 flex justify-between items-baseline">
              <span className="font-bold text-white">Estimated 65-Min Charge</span>
              <span className="text-2xl font-extrabold text-[#a2e54b] tabular-nums">
                {rs(sample65Paise)}
              </span>
            </div>
          </div>
        </div>
      </div>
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

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-6 rounded-2xl bg-[#16171d] border border-zinc-800 p-5 space-y-4">
        <h2 className="text-sm font-bold text-white">Player Profiles &amp; Loyalty ({customers.length})</h2>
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
          className="grid grid-cols-2 gap-2 text-xs"
        >
          <input
            required
            placeholder="Player Name"
            value={cForm.name}
            onChange={(e) => setCForm({ ...cForm, name: e.target.value })}
            className="rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
          />
          <input
            placeholder="Phone"
            value={cForm.phone}
            onChange={(e) => setCForm({ ...cForm, phone: e.target.value })}
            className="rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
          />
          <input
            placeholder="Favorite Station (PS5, Pool)"
            value={cForm.favoriteStation}
            onChange={(e) => setCForm({ ...cForm, favoriteStation: e.target.value })}
            className="rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
          />
          <button
            type="submit"
            disabled={isPending}
            className="rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-bold py-2 cursor-pointer"
          >
            + Add Player
          </button>
        </form>

        <div className="space-y-2 max-h-[360px] overflow-y-auto text-xs">
          {customers.map((c) => (
            <div key={c.id} className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-3 flex justify-between">
              <div>
                <div className="font-bold text-white">{c.name}</div>
                <div className="text-[11px] text-zinc-400">
                  {c.phone || "No phone"} · Fav: {c.favoriteStation || "Any"}
                </div>
              </div>
              <div className="text-right">
                <div className="font-bold text-emerald-400">{c.loyaltyPoints} pts</div>
                <div className="text-[10px] text-zinc-500">{c.visitCount} visits</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="lg:col-span-6 rounded-2xl bg-[#16171d] border border-zinc-800 p-5 space-y-4">
        <h2 className="text-sm font-bold text-white">Player Passes (Prepaid Hours &amp; Visit Packs)</h2>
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
          className="grid grid-cols-2 gap-2 text-xs"
        >
          <select
            value={pForm.customerId || customers[0]?.id || ""}
            onChange={(e) => setPForm({ ...pForm, customerId: e.target.value })}
            className="rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
          >
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <input
            required
            placeholder="Pass Name"
            value={pForm.name}
            onChange={(e) => setPForm({ ...pForm, name: e.target.value })}
            className="rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
          />
          <input
            type="number"
            min={1}
            placeholder="Units (Hours/Visits)"
            value={pForm.totalUnits}
            onChange={(e) => setPForm({ ...pForm, totalUnits: Number(e.target.value) || 1 })}
            className="rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
          />
          <button
            type="submit"
            disabled={isPending || customers.length === 0}
            className="rounded-lg bg-[#a2e54b] text-zinc-950 font-bold py-2 cursor-pointer"
          >
            + Issue Player Pass
          </button>
        </form>

        <div className="space-y-2 max-h-[360px] overflow-y-auto text-xs">
          {passes.map((p) => (
            <div key={p.id} className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-3 flex items-center justify-between gap-2">
              <div>
                <div className="font-bold text-white">
                  {p.name} · <span className="text-orange-400">{p.customer?.name}</span>
                </div>
                <div className="text-[11px] text-zinc-400">
                  {p.remainingUnits} / {p.totalUnits} {p.passType} remaining · Exp{" "}
                  {p.expiresAt ? new Date(p.expiresAt).toLocaleDateString("en-IN") : "Never"}
                </div>
              </div>
              {p.status === "active" && p.remainingUnits > 0 && (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() =>
                    startTransition(async () => {
                      await redeemPassUnitAction(p.id, 1);
                      onNotify("ok", `Redeemed 1 unit from ${p.name}.`);
                      router.refresh();
                    })
                  }
                  className="px-3 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-white font-semibold cursor-pointer"
                >
                  Redeem 1
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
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

  return (
    <div className="space-y-4">
      {lowStock.length > 0 && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-4 py-2.5 text-xs text-amber-300">
          ⚠ Low Stock Alert: {lowStock.map((p) => `${p.name} (${p.stockQty})`).join(", ")}
        </div>
      )}

      <div className="rounded-2xl bg-[#16171d] border border-zinc-800 p-5 space-y-4">
        <h2 className="text-sm font-bold text-white">Drinks, Snacks &amp; Accessories Inventory</h2>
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
          className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs"
        >
          <input
            required
            placeholder="Item Name (e.g. Red Bull)"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
          />
          <select
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
            className="rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
          >
            <option value="drink">Drink</option>
            <option value="snack">Snack</option>
            <option value="accessory">Accessory</option>
          </select>
          <input
            type="number"
            min={1}
            placeholder="Price ₹"
            value={form.priceInr}
            onChange={(e) => setForm({ ...form, priceInr: Number(e.target.value) || 0 })}
            className="rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
          />
          <input
            type="number"
            min={0}
            placeholder="Opening Stock"
            value={form.stockQty}
            onChange={(e) => setForm({ ...form, stockQty: Number(e.target.value) || 0 })}
            className="rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
          />
          <button
            type="submit"
            disabled={isPending}
            className="rounded-lg bg-[#a2e54b] text-zinc-950 font-bold py-2 cursor-pointer"
          >
            + Add Product
          </button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-zinc-900/70 text-[10px] uppercase text-zinc-400 border-b border-zinc-800">
              <tr>
                <th className="px-4 py-2.5">Product</th>
                <th className="px-4 py-2.5">Category</th>
                <th className="px-4 py-2.5">Price</th>
                <th className="px-4 py-2.5">Stock Qty</th>
                <th className="px-4 py-2.5 text-right">Stock Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {products.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-2.5 font-semibold text-white">{p.name}</td>
                  <td className="px-4 py-2.5 capitalize text-zinc-400">{p.category}</td>
                  <td className="px-4 py-2.5 font-bold text-emerald-400">{rs(p.pricePaise)}</td>
                  <td className="px-4 py-2.5 font-mono">
                    <span className={p.stockQty <= p.lowStockThreshold ? "text-amber-400 font-bold" : "text-white"}>
                      {p.stockQty}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right space-x-1.5">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          await adjustProductStockAction(p.id, {
                            movementType: "receipt",
                            qty: 10,
                            reason: "Stock receipt +10",
                          });
                          router.refresh();
                        })
                      }
                      className="px-2.5 py-1 rounded bg-emerald-500/20 text-emerald-300 font-semibold cursor-pointer"
                    >
                      +10 Receipt
                    </button>
                    <button
                      type="button"
                      disabled={isPending || p.stockQty <= 0}
                      onClick={() =>
                        startTransition(async () => {
                          await adjustProductStockAction(p.id, {
                            movementType: "damaged",
                            qty: 1,
                            reason: "Damaged write-off",
                          });
                          router.refresh();
                        })
                      }
                      className="px-2.5 py-1 rounded bg-red-500/20 text-red-300 font-semibold cursor-pointer"
                    >
                      -1 Damaged
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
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

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-[#16171d] border border-zinc-800 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-white">Find Free Station by Game &amp; Working Controllers</h2>
            <p className="text-[11px] text-zinc-400">
              Instant filter across available stations with required game title &amp; controller count
            </p>
          </div>
          <div className="flex gap-2 text-xs">
            <input
              placeholder="Requested Game (e.g. FIFA, Tekken)"
              value={gameQuery}
              onChange={(e) => setGameQuery(e.target.value)}
              className="rounded-lg bg-zinc-900 border border-zinc-700 px-3 py-1.5 text-white"
            />
            <input
              type="number"
              min={1}
              max={8}
              value={minControllers}
              onChange={(e) => setMinControllers(Number(e.target.value) || 1)}
              className="w-20 rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-1.5 text-white"
              title="Min working controllers"
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          {matchingFreeStations.map((s) => (
            <span key={s.id} className="px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300">
              <strong>{s.name}</strong> ({s.stationType}) · {s.workingControllers ?? 2} controllers ok
            </span>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 rounded-2xl bg-[#16171d] border border-zinc-800 p-5 space-y-3">
          <h3 className="text-sm font-bold text-white">Log Equipment / Controller Fault</h3>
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
            className="space-y-2.5 text-xs"
          >
            <select
              value={faultForm.stationId}
              onChange={(e) => setFaultForm({ ...faultForm, stationId: e.target.value })}
              className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-3 py-2 text-white"
            >
              {stations.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.workingControllers ?? 2}/{s.totalControllers ?? 2} controllers)
                </option>
              ))}
            </select>
            <input
              required
              placeholder="Fault description (e.g. Left stick drift on DualSense #2)"
              value={faultForm.title}
              onChange={(e) => setFaultForm({ ...faultForm, title: e.target.value })}
              className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-3 py-2 text-white"
            />
            <label className="flex items-center gap-2 text-zinc-300">
              <input
                type="checkbox"
                checked={faultForm.putStationInMaintenance}
                onChange={(e) =>
                  setFaultForm({ ...faultForm, putStationInMaintenance: e.target.checked })
                }
              />
              Move station to Maintenance
            </label>
            <button
              type="submit"
              disabled={isPending || stations.length === 0}
              className="w-full py-2 rounded-lg bg-orange-500 text-white font-bold cursor-pointer"
            >
              Report Fault
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 rounded-2xl bg-[#16171d] border border-zinc-800 p-5 space-y-3">
          <h3 className="text-sm font-bold text-white">Repair &amp; Fault Log ({issues.length})</h3>
          <div className="space-y-2 max-h-[340px] overflow-y-auto text-xs">
            {issues.map((iss) => (
              <div key={iss.id} className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-3 flex items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-white">
                    {iss.station?.name}: {iss.title}
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    Status: <strong className="uppercase">{iss.status}</strong> · Reported by {iss.reportedBy}
                    {iss.repairNotes ? ` · Repair: ${iss.repairNotes}` : ""}
                  </div>
                </div>
                {iss.status !== "resolved" && (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      startTransition(async () => {
                        await resolveEquipmentIssueAction(iss.id, {
                          repairNotes: "Repaired & verified at counter",
                          restoreStationToReady: true,
                        });
                        onNotify("ok", "Station returned to service.");
                        router.refresh();
                      })
                    }
                    className="px-3 py-1.5 rounded bg-emerald-500 text-white font-bold cursor-pointer"
                  >
                    Mark Repaired → Ready
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------
// 6. SHIFTS & CASH DRAWER
// ------------------------------------------------------------------
export function ShiftsCashPanel({
  openShift,
  onNotify,
}: {
  openShift: any;
  onNotify: (t: "ok" | "err", m: string) => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [floatInr, setFloatInr] = useState(5000);
  const [movForm, setMovForm] = useState({ type: "cash_out" as "cash_in" | "cash_out" | "drop", amountInr: 500, reason: "" });
  const [countedInr, setCountedInr] = useState("");
  const [handoverNotes, setHandoverNotes] = useState("");

  if (!openShift) {
    return (
      <div className="rounded-2xl bg-[#16171d] border border-zinc-800 p-6 max-w-md space-y-4 text-xs">
        <h2 className="text-base font-bold text-white">Open New Counter Shift</h2>
        <div>
          <label className="block text-zinc-400 mb-1">Opening Cash Float (₹)</label>
          <input
            type="number"
            min={0}
            value={floatInr}
            onChange={(e) => setFloatInr(Number(e.target.value) || 0)}
            className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-3 py-2 text-white"
          />
        </div>
        <button
          type="button"
          disabled={isPending}
          onClick={() =>
            startTransition(async () => {
              await openShiftAction({ startingCashPaise: Math.round(floatInr * 100) });
              onNotify("ok", "Shift opened.");
              router.refresh();
            })
          }
          className="w-full py-2.5 rounded-lg bg-[#a2e54b] text-zinc-950 font-bold cursor-pointer"
        >
          Open Shift Drawer
        </button>
      </div>
    );
  }

  const expectedPaise = openShift.expectedCashPaise || openShift.currentCash * 100;
  const upiPaise = openShift.totalUpiPaise || openShift.totalUpi * 100;
  const cardPaise = openShift.totalCardPaise || openShift.totalCard * 100;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-6 rounded-2xl bg-[#16171d] border border-zinc-800 p-5 space-y-4 text-xs">
        <div className="flex justify-between items-center">
          <h2 className="text-sm font-bold text-white">Open Shift Cash Drawer</h2>
          <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 font-bold">
            OPEN · {openShift.cashierName}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-xl bg-zinc-900 border border-zinc-800 p-3">
            <div className="text-zinc-400">Expected Cash</div>
            <div className="text-lg font-extrabold text-emerald-400 mt-0.5">{rs(expectedPaise)}</div>
          </div>
          <div className="rounded-xl bg-zinc-900 border border-zinc-800 p-3">
            <div className="text-zinc-400">UPI Collected</div>
            <div className="text-lg font-extrabold text-white mt-0.5">{rs(upiPaise)}</div>
          </div>
          <div className="rounded-xl bg-zinc-900 border border-zinc-800 p-3">
            <div className="text-zinc-400">Card Collected</div>
            <div className="text-lg font-extrabold text-white mt-0.5">{rs(cardPaise)}</div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <select
            value={movForm.type}
            onChange={(e) => setMovForm({ ...movForm, type: e.target.value as any })}
            className="rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
          >
            <option value="cash_in">Cash In</option>
            <option value="cash_out">Cash Out</option>
            <option value="drop">Safe Drop</option>
          </select>
          <input
            type="number"
            min={1}
            value={movForm.amountInr}
            onChange={(e) => setMovForm({ ...movForm, amountInr: Number(e.target.value) || 0 })}
            className="rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
          />
          <button
            type="button"
            disabled={isPending}
            onClick={() =>
              startTransition(async () => {
                await recordCashMovementAction(openShift.id, {
                  type: movForm.type,
                  amountPaise: Math.round(movForm.amountInr * 100),
                  reason: movForm.reason || "Counter drawer adjustment",
                });
                onNotify("ok", "Cash movement recorded.");
                router.refresh();
              })
            }
            className="rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white font-bold cursor-pointer"
          >
            Record Movement
          </button>
        </div>

        {(openShift.cashMovements || []).length > 0 && (
          <div className="space-y-1 max-h-40 overflow-y-auto">
            {openShift.cashMovements.map((m: any) => (
              <div key={m.id} className="flex justify-between rounded bg-zinc-900/60 px-3 py-1.5">
                <span className="uppercase font-semibold text-zinc-300">
                  {m.type.replace("_", " ")} · {m.reason}
                </span>
                <span className="font-mono text-white">{rs(m.amountPaise)}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="lg:col-span-6 rounded-2xl bg-[#16171d] border border-zinc-800 p-5 space-y-3 text-xs">
        <h3 className="text-sm font-bold text-white">Close Shift &amp; Session Handover</h3>
        <input
          type="number"
          placeholder={`Counted Cash Drawer ₹ (Expected ${(expectedPaise / 100).toFixed(2)})`}
          value={countedInr}
          onChange={(e) => setCountedInr(e.target.value)}
          className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-3 py-2 text-white"
        />
        <textarea
          rows={3}
          placeholder="Running session handover notes for next cashier…"
          value={handoverNotes}
          onChange={(e) => setHandoverNotes(e.target.value)}
          className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-3 py-2 text-white"
        />
        <button
          type="button"
          disabled={isPending || !countedInr}
          onClick={() =>
            startTransition(async () => {
              const res = await closeShiftWithCountAction(openShift.id, {
                countedCashPaise: Math.round((Number(countedInr) || 0) * 100),
                handoverNotes,
              });
              onNotify(
                "ok",
                `Shift closed. Variance: ${rs(res.closed.cashDiffPaise || 0)}. Handed over ${res.runningSessionsHandedOver} live sessions.`
              );
              router.refresh();
            })
          }
          className="w-full py-2.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-bold cursor-pointer disabled:opacity-45"
        >
          Close Shift &amp; Reconcile Drawer
        </button>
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
    <div className="space-y-5">
      {/* Reports Section */}
      <div className="rounded-2xl bg-[#16171d] border border-zinc-800 p-5 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-white">Sales vs Collections &amp; Center Reconciliation Report</h2>
            <p className="text-[11px] text-zinc-400">
              Attributes sales to session/sale date and collections to payment collection date
            </p>
          </div>
          <div className="flex items-center gap-2">
            {maxCenters > 1 && (
              <select
                value={venueFilter}
                onChange={(e) => setVenueFilter(e.target.value)}
                className="rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-1.5 text-white"
              >
                <option value="all">All Centers ({centers.length})</option>
                {centers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              disabled={isPending}
              onClick={handleLoadReport}
              className="px-4 py-1.5 rounded-lg bg-orange-500 text-white font-bold cursor-pointer"
            >
              Run Report
            </button>
            {report && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white font-semibold cursor-pointer"
              >
                Export CSV
              </button>
            )}
          </div>
        </div>

        {report && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="rounded-xl bg-zinc-900 border border-zinc-800 p-3">
              <div className="text-zinc-400">Sales (Sale Date)</div>
              <div className="text-lg font-extrabold text-white mt-0.5">{rs(report.totalSalesPaise)}</div>
            </div>
            <div className="rounded-xl bg-zinc-900 border border-zinc-800 p-3">
              <div className="text-zinc-400">Collections (Pay Date)</div>
              <div className="text-lg font-extrabold text-emerald-400 mt-0.5">
                {rs(report.grossCollectionsPaise)}
              </div>
            </div>
            <div className="rounded-xl bg-zinc-900 border border-zinc-800 p-3">
              <div className="text-zinc-400">Unpaid Balances</div>
              <div className="text-lg font-extrabold text-amber-400 mt-0.5">{rs(report.unpaidBalancePaise)}</div>
            </div>
            <div className="rounded-xl bg-zinc-900 border border-zinc-800 p-3">
              <div className="text-zinc-400">Refunds</div>
              <div className="text-lg font-extrabold text-red-400 mt-0.5">{rs(report.refundsPaise)}</div>
            </div>
            <div className="rounded-xl bg-zinc-900 border border-zinc-800 p-3">
              <div className="text-zinc-400">Cash Variance</div>
              <div className="text-lg font-extrabold text-white mt-0.5">{rs(report.cashDifferencePaise)}</div>
            </div>
            <div className="rounded-xl bg-zinc-900 border border-zinc-800 p-3">
              <div className="text-zinc-400">Repeat Players</div>
              <div className="text-lg font-extrabold text-sky-400 mt-0.5">{report.repeatVisitorsCount}</div>
            </div>
          </div>
        )}
      </div>

      {/* Tournaments + Customer Display + Windows Offline Recovery */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
        <div className="lg:col-span-7 rounded-2xl bg-[#16171d] border border-zinc-800 p-5 space-y-3">
          <h3 className="text-sm font-bold text-white">Tournaments &amp; Registrations</h3>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              startTransition(async () => {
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
            className="grid grid-cols-2 sm:grid-cols-4 gap-2"
          >
            <input
              required
              placeholder="Tournament Name"
              value={tForm.name}
              onChange={(e) => setTForm({ ...tForm, name: e.target.value })}
              className="rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
            />
            <input
              placeholder="Game Title"
              value={tForm.gameTitle}
              onChange={(e) => setTForm({ ...tForm, gameTitle: e.target.value })}
              className="rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
            />
            <input
              type="number"
              placeholder="Entry ₹"
              value={tForm.entryFeeInr}
              onChange={(e) => setTForm({ ...tForm, entryFeeInr: Number(e.target.value) || 0 })}
              className="rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white"
            />
            <button type="submit" className="rounded-lg bg-[#a2e54b] text-zinc-950 font-bold py-2 cursor-pointer">
              + Tournament
            </button>
          </form>

          <div className="space-y-2">
            {tournaments.map((t) => (
              <div key={t.id} className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-3 space-y-2">
                <div className="flex justify-between font-bold text-white">
                  <span>{t.name} ({t.gameTitle})</span>
                  <span className="text-emerald-400">
                    Entry {rs(t.entryFeePaise)} · Prize {rs(t.prizePoolPaise)} ({t.entries?.length || 0} players)
                  </span>
                </div>
                <div className="flex gap-2">
                  <input
                    placeholder="Register player name"
                    value={regForm[t.id] || ""}
                    onChange={(e) => setRegForm({ ...regForm, [t.id]: e.target.value })}
                    className="flex-1 rounded bg-zinc-950 border border-zinc-700 px-2.5 py-1 text-white"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      startTransition(async () => {
                        await registerTournamentEntryAction(t.id, {
                          playerName: regForm[t.id] || "Player",
                          paid: true,
                        });
                        setRegForm({ ...regForm, [t.id]: "" });
                        onNotify("ok", "Player registered.");
                        router.refresh();
                      })
                    }
                    className="px-3 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-white font-semibold"
                  >
                    + Register
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl bg-[#16171d] border border-zinc-800 p-5 space-y-2">
            <h3 className="text-sm font-bold text-white">Customer Lobby Timer &amp; Queue Display</h3>
            <p className="text-[11px] text-zinc-400">
              Open on a lobby TV/monitor. Player phone numbers are automatically masked.
            </p>
            <a
              href={`/center-admin/display/${center.id}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-bold"
            >
              Open Public Display Screen ↗
            </a>
          </div>

          <div className="rounded-2xl bg-[#16171d] border border-zinc-800 p-5 space-y-2.5">
            <h3 className="text-sm font-bold text-white">Windows Counter PC Offline Recovery</h3>
            <p className="text-[11px] text-zinc-400">
              Designated PC ID reconciles queued offline actions idempotently without duplicating sessions, stock, or receipts.
            </p>
            <div className="flex gap-2">
              <input
                value={pcId}
                onChange={(e) => setPcId(e.target.value)}
                className="flex-1 rounded-lg bg-zinc-900 border border-zinc-700 px-3 py-1.5 text-white font-mono"
              />
              <button
                type="button"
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
                className="px-3.5 py-1.5 rounded-lg bg-[#a2e54b] text-zinc-950 font-bold cursor-pointer"
              >
                Reconcile Now
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
