"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BillingSlipModal, formatDuration } from "../components/billing-slip-modal";
import type { FloorStation } from "../components/floor-plan-editor";
import {
  centerSignOut,
  pauseSessionAction,
  resumeSessionAction,
  settleSlipAction,
  startSessionAction,
  stopSessionAction,
} from "../actions";

interface StaffDashboardProps {
  data: {
    admin: {
      id: string;
      name: string;
      email: string;
      role: string;
      venueId: string;
    };
    center: any;
    kpis: {
      totalStations: number;
      readyStations: number;
      occupiedStations: number;
      pausedStations: number;
      maintenanceStations: number;
      activeSessionsCount: number;
      todayRevenueInr: number;
      unpaidSlipsCount: number;
    };
    stations: FloorStation[];
    recentSessions: any[];
    billingSlips: any[];
  };
}

function computeLiveTimers(session: any, nowMs: number) {
  const startedMs = new Date(session.startedAt).getTime();
  const wallSeconds = Math.max(0, Math.floor((nowMs - startedMs) / 1000));
  const livePauseExtra =
    session.status === "paused" && session.pausedAt
      ? Math.max(0, Math.floor((nowMs - new Date(session.pausedAt).getTime()) / 1000))
      : 0;
  const pausedSeconds = Math.min(
    wallSeconds,
    (session.totalPausedSeconds || 0) + livePauseExtra
  );
  const activeSeconds = Math.max(0, wallSeconds - pausedSeconds);
  return { wallSeconds, pausedSeconds, activeSeconds };
}

function estimateInr(activeSeconds: number, hourly: number, halfHour: number, rule: string) {
  if (activeSeconds <= 0) return 0;
  if (rule === "pro_rata") {
    if (activeSeconds <= 1800) return Math.max(1, Math.round((activeSeconds / 1800) * halfHour));
    const fullH = Math.floor(activeSeconds / 3600);
    const rem = activeSeconds % 3600;
    const remCharge =
      rem === 0
        ? 0
        : rem <= 1800
        ? Math.round((rem / 1800) * halfHour)
        : Math.round((rem / 3600) * hourly);
    return fullH * hourly + remCharge;
  }
  const fullH = Math.floor(activeSeconds / 3600);
  const rem = activeSeconds % 3600;
  if (rem === 0) return fullH * hourly;
  if (rem <= 1800) return fullH * hourly + halfHour;
  return (fullH + 1) * hourly;
}

export function StaffDashboardView({ data }: StaffDashboardProps) {
  const router = useRouter();
  const { admin, center, kpis, stations, billingSlips } = data;

  const [tab, setTab] = useState<"desk" | "slips">("desk");
  const [statusFilter, setStatusFilter] = useState<"all" | "ready" | "active">("all");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [isPending, startTransition] = useTransition();
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [startStation, setStartStation] = useState<FloorStation | null>(null);
  const [startForm, setStartForm] = useState({
    customerName: "",
    customerPhone: "",
    durationMinutes: 60,
  });
  const [activeSlip, setActiveSlip] = useState<any | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const notify = (type: "ok" | "err", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  };

  const handleStartSession = (e: React.FormEvent) => {
    e.preventDefault();
    if (!startStation) return;
    startTransition(async () => {
      try {
        await startSessionAction({
          stationId: startStation.id,
          customerName: startForm.customerName,
          customerPhone: startForm.customerPhone,
          durationMinutes: Number(startForm.durationMinutes),
        });
        notify("ok", `Session started on ${startStation.name}.`);
        setStartStation(null);
        setStartForm({ customerName: "", customerPhone: "", durationMinutes: 60 });
        router.refresh();
      } catch (err: any) {
        notify("err", err?.message || "Failed to start session.");
      }
    });
  };

  const handlePause = (sessionId: string) => {
    startTransition(async () => {
      try {
        await pauseSessionAction(sessionId);
        notify("ok", "Timer paused (paused time excluded from billing).");
        router.refresh();
      } catch (err: any) {
        notify("err", err?.message || "Failed to pause.");
      }
    });
  };

  const handleResume = (sessionId: string) => {
    startTransition(async () => {
      try {
        await resumeSessionAction(sessionId);
        notify("ok", "Timer resumed.");
        router.refresh();
      } catch (err: any) {
        notify("err", err?.message || "Failed to resume.");
      }
    });
  };

  const handleStop = (sessionId: string) => {
    startTransition(async () => {
      try {
        const res = await stopSessionAction(sessionId);
        notify("ok", `Billing slip ${res.billingSlip.slipNumber} issued.`);
        if (res.billingSlip) {
          setActiveSlip(res.billingSlip);
        }
        router.refresh();
      } catch (err: any) {
        notify("err", err?.message || "Failed to stop session.");
      }
    });
  };

  const handleSettleSlip = async (slipId: string, paymentMethod: string) => {
    startTransition(async () => {
      try {
        const updated = await settleSlipAction(
          slipId,
          paymentMethod as "cash" | "upi" | "card"
        );
        setActiveSlip(updated);
        notify("ok", `Slip ${updated.slipNumber} settled via ${paymentMethod.toUpperCase()}.`);
        router.refresh();
      } catch (err: any) {
        notify("err", err?.message || "Failed to settle slip.");
      }
    });
  };

  const filteredStations = stations.filter((s) => {
    if (statusFilter === "ready") return s.status === "ready";
    if (statusFilter === "active") return s.status === "occupied" || s.status === "paused";
    return true;
  });

  const roleLabel = admin.role === "manager" ? "Branch Manager" : "Desk Staff";

  return (
    <div className="min-h-screen bg-[#0c0c0c] text-zinc-100 flex flex-col">
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-[#141414]/95 backdrop-blur-md px-5 sm:px-8 py-3.5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#c8f031] to-[#e3f98a] flex items-center justify-center font-black text-zinc-950 shadow-lg shrink-0">
            P
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-bold text-base tracking-tight text-white">
                PlayLedger
              </span>
              <span className="inline-flex items-center rounded-full bg-sky-500/15 border border-sky-500/30 px-2.5 py-0.5 text-[10px] font-bold text-sky-400">
                {roleLabel}
              </span>
              <span className="hidden sm:inline-flex items-center rounded-full bg-zinc-800 border border-zinc-700 px-2.5 py-0.5 text-[10px] font-semibold text-zinc-200">
                {center.name}
              </span>
            </div>
            <p className="text-[11px] text-zinc-400 truncate">
              {admin.name} ({admin.email}) · {[center.district, center.state].filter(Boolean).join(", ") || center.name}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {toast && (
            <span
              className={`hidden md:inline-block text-xs px-3 py-1 rounded-full border font-medium ${
                toast.type === "ok"
                  ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                  : "bg-red-500/10 text-red-400 border-red-500/30"
              }`}
            >
              {toast.text}
            </span>
          )}
          <form action={centerSignOut}>
            <button
              type="submit"
              className="rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 hover:border-zinc-700 px-3.5 py-2 text-xs font-semibold text-zinc-300 transition cursor-pointer"
            >
              Sign out
            </button>
          </form>
        </div>
      </header>

      <main className="flex-1 w-full max-w-7xl mx-auto px-5 sm:px-8 py-6 space-y-6">
        {toast && (
          <div
            className={`md:hidden text-xs px-3.5 py-2 rounded-xl border font-medium ${
              toast.type === "ok"
                ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                : "bg-red-500/10 text-red-400 border-red-500/30"
            }`}
          >
            {toast.text}
          </div>
        )}

        {/* Staff KPIs */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="rounded-2xl bg-[#171717] border border-zinc-800 p-4">
            <div className="text-[11px] text-zinc-400 font-medium">Available Stations</div>
            <div className="text-2xl font-extrabold text-emerald-400 mt-1 tabular-nums">
              {kpis.readyStations}{" "}
              <span className="text-xs font-semibold text-zinc-500">/ {kpis.totalStations}</span>
            </div>
          </div>
          <div className="rounded-2xl bg-[#171717] border border-zinc-800 p-4">
            <div className="text-[11px] text-zinc-400 font-medium">Active Timers</div>
            <div className="text-2xl font-extrabold text-orange-400 mt-1 tabular-nums">
              {kpis.occupiedStations}
            </div>
          </div>
          <div className="rounded-2xl bg-[#171717] border border-zinc-800 p-4">
            <div className="text-[11px] text-zinc-400 font-medium">Paused</div>
            <div className="text-2xl font-extrabold text-amber-400 mt-1 tabular-nums">
              {kpis.pausedStations}
            </div>
          </div>
          <div className="rounded-2xl bg-[#171717] border border-zinc-800 p-4">
            <div className="text-[11px] text-zinc-400 font-medium">Unpaid Slips</div>
            <div className="text-2xl font-extrabold text-white mt-1 tabular-nums">
              {kpis.unpaidSlipsCount}
            </div>
          </div>
        </section>

        {/* Tab Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab("desk")}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                tab === "desk"
                  ? "bg-orange-500 text-[#141a00]"
                  : "bg-zinc-900 text-zinc-400 hover:text-white border border-zinc-800"
              }`}
            >
              Live Station Desk ({stations.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("slips")}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                tab === "slips"
                  ? "bg-orange-500 text-[#141a00]"
                  : "bg-zinc-900 text-zinc-400 hover:text-white border border-zinc-800"
              }`}
            >
              Billing Slips ({billingSlips.length})
            </button>
          </div>

          {tab === "desk" && (
            <div className="flex items-center gap-1.5 text-xs">
              {(["all", "ready", "active"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setStatusFilter(f)}
                  className={`px-3 py-1.5 rounded-lg capitalize font-medium transition cursor-pointer ${
                    statusFilter === f
                      ? "bg-zinc-800 text-white border border-zinc-700"
                      : "text-zinc-400 hover:text-white"
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* LIVE STATION DESK */}
        {tab === "desk" && (
          <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredStations.length === 0 ? (
              <div className="col-span-full rounded-2xl bg-[#171717] border border-zinc-800 p-8 text-center text-xs text-zinc-400">
                No stations match this filter in {center.name}.
              </div>
            ) : (
              filteredStations.map((st) => {
                const live = st.sessions?.[0];
                const timers = live ? computeLiveTimers(live, nowMs) : null;
                const estInr = timers
                  ? estimateInr(
                      timers.activeSeconds,
                      live.hourlyRateInr,
                      live.halfHourRateInr,
                      center.billingRule || "slab_30m"
                    )
                  : 0;

                return (
                  <div
                    key={st.id}
                    className={`rounded-2xl bg-[#171717] border p-4 flex flex-col justify-between gap-3 ${
                      st.status === "occupied"
                        ? "border-orange-500/40"
                        : st.status === "paused"
                        ? "border-amber-500/40"
                        : "border-zinc-800"
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-orange-400">
                            {st.stationType}
                          </span>
                          <h3 className="text-base font-bold text-white">{st.name}</h3>
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                            st.status === "ready"
                              ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                              : st.status === "occupied"
                              ? "bg-orange-500/15 text-orange-400 border border-orange-500/30"
                              : st.status === "paused"
                              ? "bg-amber-500/15 text-amber-400 border border-amber-500/30"
                              : "bg-zinc-800 text-zinc-400"
                          }`}
                        >
                          {st.status}
                        </span>
                      </div>

                      <p className="text-[11px] text-zinc-400 mt-1">
                        ₹{st.halfHourRateInr}/30m · ₹{st.hourlyRateInr}/hr
                      </p>

                      {live && timers && (
                        <div className="mt-3 rounded-xl bg-zinc-900/80 border border-zinc-800 p-3 space-y-1.5 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-white">{live.customerName}</span>
                            <span className="font-bold text-emerald-400 tabular-nums">
                              ~₹{estInr}
                            </span>
                          </div>
                          <div className="flex items-center justify-between font-mono text-[11px] text-zinc-300">
                            <span>Play: {formatDuration(timers.activeSeconds)}</span>
                            <span className="text-zinc-500">
                              Paused: {formatDuration(timers.pausedSeconds)}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="pt-2 border-t border-zinc-800/80 flex gap-2">
                      {!live && st.status === "ready" && (
                        <button
                          type="button"
                          onClick={() => setStartStation(st)}
                          className="w-full py-2 rounded-lg bg-[#c8f031] hover:bg-[#c8f031] text-zinc-950 font-bold text-xs cursor-pointer"
                        >
                          ▶ Start Session
                        </button>
                      )}
                      {live && (
                        <>
                          {live.status === "active" ? (
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => handlePause(live.id)}
                              className="flex-1 py-2 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 font-bold text-xs cursor-pointer"
                            >
                              ⏸ Pause
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => handleResume(live.id)}
                              className="flex-1 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-xs cursor-pointer"
                            >
                              ▶ Resume
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleStop(live.id)}
                            className="flex-1 py-2 rounded-lg bg-red-500 hover:bg-red-600 text-white font-bold text-xs cursor-pointer"
                          >
                            ⏹ Stop &amp; Slip
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </section>
        )}

        {/* BILLING SLIPS */}
        {tab === "slips" && (
          <section className="rounded-2xl bg-[#171717] border border-zinc-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-zinc-900/70 text-[10px] uppercase tracking-wider text-zinc-400 border-b border-zinc-800">
                  <tr>
                    <th className="px-4 py-3">Slip #</th>
                    <th className="px-4 py-3">Station</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Active Time</th>
                    <th className="px-4 py-3">Total (₹)</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/80">
                  {billingSlips.map((slip) => (
                    <tr key={slip.id} className="hover:bg-zinc-900/40">
                      <td className="px-4 py-3 font-mono font-semibold text-white">
                        {slip.slipNumber}
                      </td>
                      <td className="px-4 py-3 text-zinc-300">
                        {slip.stationName} ({slip.stationType})
                      </td>
                      <td className="px-4 py-3 text-zinc-200">{slip.customerName}</td>
                      <td className="px-4 py-3 font-mono text-zinc-300">
                        {formatDuration(slip.activeSeconds)}
                      </td>
                      <td className="px-4 py-3 font-bold text-emerald-400 tabular-nums">
                        ₹{slip.totalInr}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            slip.paymentStatus === "paid"
                              ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                              : "bg-amber-500/15 text-amber-400 border border-amber-500/30"
                          }`}
                        >
                          {slip.paymentStatus === "paid"
                            ? `Paid (${slip.paymentMethod})`
                            : "Unpaid"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setActiveSlip(slip)}
                          className="px-3 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-semibold cursor-pointer"
                        >
                          {slip.paymentStatus === "paid" ? "View Slip" : "Collect ₹"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>

      {/* START SESSION MODAL */}
      {startStation && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#171717] border border-zinc-800 rounded-2xl p-5 text-white shadow-2xl">
            <h3 className="text-base font-bold text-white">Start Session — {startStation.name}</h3>
            <p className="text-[11px] text-zinc-400 mt-0.5 mb-3">
              {startStation.stationType} · ₹{startStation.halfHourRateInr}/30m · ₹{startStation.hourlyRateInr}/hr
            </p>
            <form onSubmit={handleStartSession} className="space-y-3 text-xs">
              <div>
                <label className="block text-zinc-400 mb-1">Player / Customer Name *</label>
                <input
                  type="text"
                  required
                  value={startForm.customerName}
                  onChange={(e) => setStartForm({ ...startForm, customerName: e.target.value })}
                  placeholder="Customer name"
                  className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-3 py-2 text-white outline-none focus:border-orange-500"
                />
              </div>
              <div>
                <label className="block text-zinc-400 mb-1">Customer Phone (optional)</label>
                <input
                  type="tel"
                  value={startForm.customerPhone}
                  onChange={(e) => setStartForm({ ...startForm, customerPhone: e.target.value })}
                  placeholder="10-digit phone"
                  className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-3 py-2 text-white outline-none focus:border-orange-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setStartStation(null)}
                  className="px-3.5 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="px-4 py-2 rounded-lg bg-[#c8f031] hover:bg-[#c8f031] text-zinc-950 font-bold cursor-pointer"
                >
                  Start Timer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* BILLING SLIP MODAL */}
      <BillingSlipModal
        slip={activeSlip}
        center={center}
        isPending={isPending}
        onClose={() => setActiveSlip(null)}
        onSettle={handleSettleSlip}
      />
    </div>
  );
}
