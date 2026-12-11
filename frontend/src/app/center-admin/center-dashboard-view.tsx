"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { CenterSidebar } from "./components/sidebar";
import { FloorPlanEditor, type FloorStation } from "./components/floor-plan-editor";
import { BillingSlipModal, formatDuration } from "./components/billing-slip-modal";
import { CounterPosPanel } from "./components/pos-panel";
import {
  BookingsQueuePanel,
  EquipmentPanel,
  InventoryPanel,
  PlayersPassesPanel,
  RatesPoliciesPanel,
  ReportsMorePanel,
  ShiftsCashPanel,
} from "./components/operations-panels";
import {
  addSessionExtraAction,
  centerSignOut,
  createBranchCenterAction,
  createStationAction,
  deleteStationAction,
  extendSessionAction,
  pauseSessionAction,
  resumeSessionAction,
  saveFloorPlanAction,
  settleSlipAction,
  startSessionAction,
  stopSessionAction,
  switchBranchCenterAction,
  transferStationAction,
  updateCenterSettingsAction,
  updateStationAction,
} from "./actions";

const Arena3D = dynamic(() => import("./components/arena-3d").then((m) => m.Arena3D), {
  ssr: false,
  loading: () => <div className="pl-arena pl-arena-loading">Loading 3D floor…</div>,
});

interface CenterDashboardProps {
  data: {
    admin: any;
    center: any;
    centers?: {
      id: string;
      name: string;
      district?: string | null;
      state?: string | null;
      stationCount: number;
      status: string;
    }[];
    maxCenters?: number;
    kpis: any;
    stations: FloorStation[];
    activeSessions: any[];
    recentSessions: any[];
    billingSlips: any[];
    openShift: any;
    products?: any[];
    rateRules?: any[];
    bookings?: any[];
    queueEntries?: any[];
    customerProfiles?: any[];
    playerPasses?: any[];
    stockMovements?: any[];
    equipmentIssues?: any[];
    shifts?: any[];
    tournaments?: any[];
    offlineSyncLogs?: any[];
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
    (session.totalPausedSeconds || 0) + livePauseExtra,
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
      rem === 0 ? 0 : rem <= 1800 ? Math.round((rem / 1800) * halfHour) : Math.round((rem / 3600) * hourly);
    return fullH * hourly + remCharge;
  }
  const fullH = Math.floor(activeSeconds / 3600);
  const rem = activeSeconds % 3600;
  if (rem === 0) return fullH * hourly;
  if (rem <= 1800) return fullH * hourly + halfHour;
  return (fullH + 1) * hourly;
}

export function CenterDashboardView({ data }: CenterDashboardProps) {
  const router = useRouter();
  const { admin, center, kpis, stations, recentSessions, billingSlips } = data;
  const centers = data.centers ?? [
    {
      id: center.id,
      name: center.name,
      district: center.district,
      state: center.state,
      stationCount: stations.length,
      status: center.status,
    },
  ];
  const maxCenters = data.maxCenters ?? 1;

  const [isAddCenterOpen, setIsAddCenterOpen] = useState(false);
  const [branchForm, setBranchForm] = useState({ name: "", district: "", state: "", phone: "" });

  const [activeNav, setActiveNav] = useState("Live Floor");
  const [liveViewMode, setLiveViewMode] = useState<"grid" | "map" | "3d">("grid");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  // Filters
  const [availabilityFilter, setAvailabilityFilter] = useState<
    "all" | "ready" | "active" | "finishing_soon" | "maintenance"
  >("all");
  const [typeFilter, setTypeFilter] = useState<string>("ALL");
  const [floorFilter, setFloorFilter] = useState<string>("ALL");
  const [zoneFilter, setZoneFilter] = useState<string>("ALL");
  const [gameFilter, setGameFilter] = useState<string>("");

  // Modals & Station Detail Drawer actions
  const [startStation, setStartStation] = useState<FloorStation | null>(null);
  const [startForm, setStartForm] = useState({
    customerName: "",
    customerPhone: "",
    durationMinutes: 60,
    sessionMode: "countdown",
    playerCount: 1,
    extraControllers: 0,
  });
  const [detailSession, setDetailSession] = useState<any | null>(null);
  const [detailProductId, setDetailProductId] = useState<string>("");
  const [detailTransferId, setDetailTransferId] = useState<string>("");
  const [activeSlip, setActiveSlip] = useState<any | null>(null);

  // Station Create / Edit
  const [isStationModalOpen, setIsStationModalOpen] = useState(false);
  const [editingStation, setEditingStation] = useState<any | null>(null);
  const [stationForm, setStationForm] = useState({
    name: "",
    stationType: "PS5",
    hourlyRateInr: 240,
    halfHourRateInr: 140,
    specs: "",
  });

  // Settings Form
  const [settingsForm, setSettingsForm] = useState({
    name: center.name || "",
    address: center.address || "",
    phone: center.phone || "",
    email: center.email || "",
    timezone: center.timezone || "Asia/Kolkata",
    openingTime: center.openingTime || "09:00",
    closingTime: center.closingTime || "23:00",
    taxRatePercent: center.taxRatePercent ?? 0,
    billingRule: center.billingRule || "slab_30m",
  });

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const notify = (type: "ok" | "err", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4500);
  };

  const stationTypes = Array.from(new Set(stations.map((s) => s.stationType)));
  const floorOptions = Array.from(new Set(stations.map((s: any) => s.floorName || "Ground Floor")));
  const zoneOptions = Array.from(new Set(stations.map((s: any) => s.zoneName || "Main Hall")));
  const products = data.products || [];

  const filteredStations = stations.filter((s: any) => {
    const liveSess = s.sessions?.[0];
    const timers = liveSess ? computeLiveTimers(liveSess, nowMs) : null;
    const isCountdown = liveSess && liveSess.sessionMode !== "open" && liveSess.durationMinutes > 0;
    const remainingSec =
      isCountdown && timers ? Math.max(0, liveSess.durationMinutes * 60 - timers.activeSeconds) : null;

    if (availabilityFilter === "ready" && s.status !== "ready") return false;
    if (availabilityFilter === "active" && !["occupied", "paused"].includes(s.status)) return false;
    if (availabilityFilter === "maintenance" && s.status !== "maintenance") return false;
    if (availabilityFilter === "finishing_soon" && (remainingSec === null || remainingSec > 900)) return false;
    if (typeFilter !== "ALL" && s.stationType !== typeFilter) return false;
    if (floorFilter !== "ALL" && (s.floorName || "Ground Floor") !== floorFilter) return false;
    if (zoneFilter !== "ALL" && (s.zoneName || "Main Hall") !== zoneFilter) return false;
    if (gameFilter.trim()) {
      const q = gameFilter.trim().toLowerCase();
      const gamesText = Array.isArray(s.assignedGames) ? s.assignedGames.join(" ").toLowerCase() : "";
      const hay = `${s.name} ${s.specs || ""} ${gamesText}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const handleStartSession = (e: React.FormEvent) => {
    e.preventDefault();
    if (!startStation) return;
    startTransition(async () => {
      try {
        await startSessionAction({
          stationId: startStation.id,
          customerName: startForm.customerName || "Walk-in Guest",
          customerPhone: startForm.customerPhone,
          durationMinutes: startForm.sessionMode === "open" ? 0 : Number(startForm.durationMinutes),
          sessionMode: startForm.sessionMode,
          playerCount: Number(startForm.playerCount || 1),
          extraControllers: Number(startForm.extraControllers || 0),
        });
        setStartStation(null);
        setStartForm({
          customerName: "",
          customerPhone: "",
          durationMinutes: 60,
          sessionMode: "countdown",
          playerCount: 1,
          extraControllers: 0,
        });
        notify("ok", `Session started on ${startStation.name}.`);
      } catch (err: any) {
        notify("err", err.message);
      }
    });
  };

  const handleExtendSession = (sessionId: string, extraMinutes: number) => {
    startTransition(async () => {
      try {
        await extendSessionAction(sessionId, extraMinutes);
        notify("ok", `Extended session by +${extraMinutes} mins.`);
      } catch (err: any) {
        notify("err", err.message);
      }
    });
  };

  const handleAddController = (sessionId: string) => {
    startTransition(async () => {
      try {
        await addSessionExtraAction(sessionId, { extraControllersDelta: 1 });
        notify("ok", "Added +1 extra controller to session.");
      } catch (err: any) {
        notify("err", err.message);
      }
    });
  };

  const handleAddDrink = (sessionId: string, productId: string) => {
    if (!productId) return;
    startTransition(async () => {
      try {
        await addSessionExtraAction(sessionId, { productId, quantity: 1 });
        notify("ok", "Added item to session & deducted stock.");
      } catch (err: any) {
        notify("err", err.message);
      }
    });
  };

  const handleTransferStation = (sessionId: string, targetStationId: string) => {
    if (!targetStationId) return;
    startTransition(async () => {
      try {
        await transferStationAction(sessionId, { targetStationId });
        setDetailSession(null);
        setDetailTransferId("");
        notify("ok", "Player moved to new station; prior segment rate retained.");
      } catch (err: any) {
        notify("err", err.message);
      }
    });
  };

  const handlePauseSession = (sessionId: string) => {
    startTransition(async () => {
      try {
        await pauseSessionAction(sessionId);
        notify("ok", "Session paused. Paused duration will be excluded from billing.");
      } catch (err: any) {
        notify("err", err.message);
      }
    });
  };

  const handleResumeSession = (sessionId: string) => {
    startTransition(async () => {
      try {
        await resumeSessionAction(sessionId);
        notify("ok", "Session resumed.");
      } catch (err: any) {
        notify("err", err.message);
      }
    });
  };

  const handleStopSession = (sessionId: string) => {
    startTransition(async () => {
      try {
        const res = await stopSessionAction(sessionId);
        setDetailSession(null);
        if (res?.billingSlip) {
          setActiveSlip(res.billingSlip);
        }
        notify("ok", "Session stopped & Billing Slip issued.");
      } catch (err: any) {
        notify("err", err.message);
      }
    });
  };

  const handleSettleSlip = async (slipId: string, method: string) => {
    startTransition(async () => {
      try {
        const settled = await settleSlipAction(slipId, method);
        setActiveSlip(settled);
        notify("ok", `Billing Slip ${settled.slipNumber} settled via ${method.toUpperCase()}.`);
      } catch (err: any) {
        notify("err", err.message);
      }
    });
  };

  const handleSaveStation = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      try {
        if (editingStation) {
          await updateStationAction(editingStation.id, {
            name: stationForm.name,
            stationType: stationForm.stationType,
            hourlyRateInr: Number(stationForm.hourlyRateInr),
            halfHourRateInr: Number(stationForm.halfHourRateInr),
            specs: stationForm.specs,
          });
          notify("ok", `Updated ${stationForm.name}.`);
        } else {
          await createStationAction({
            name: stationForm.name,
            stationType: stationForm.stationType,
            hourlyRateInr: Number(stationForm.hourlyRateInr),
            halfHourRateInr: Number(stationForm.halfHourRateInr),
            specs: stationForm.specs,
          });
          notify("ok", `Created station ${stationForm.name} (${stationForm.stationType}).`);
        }
        setIsStationModalOpen(false);
        setEditingStation(null);
        setStationForm({ name: "", stationType: "PS5", hourlyRateInr: 240, halfHourRateInr: 140, specs: "" });
      } catch (err: any) {
        notify("err", err.message);
      }
    });
  };

  const handleToggleMaintenance = (st: FloorStation) => {
    const next = st.status === "maintenance" ? "ready" : "maintenance";
    startTransition(async () => {
      try {
        await updateStationAction(st.id, { status: next });
        notify("ok", `${st.name} marked ${next}.`);
      } catch (err: any) {
        notify("err", err.message);
      }
    });
  };

  const handleDeleteStation = (st: FloorStation) => {
    startTransition(async () => {
      try {
        await deleteStationAction(st.id);
        notify("ok", `Removed station ${st.name}.`);
      } catch (err: any) {
        notify("err", err.message);
      }
    });
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      try {
        await updateCenterSettingsAction({
          ...settingsForm,
          taxRatePercent: Number(settingsForm.taxRatePercent),
        });
        notify("ok", "Center settings saved.");
      } catch (err: any) {
        notify("err", err.message);
      }
    });
  };

  const handleSaveFloorPlan = async (payload: any) => {
    startTransition(async () => {
      try {
        await saveFloorPlanAction(payload);
        notify("ok", "2D floor plan layout & station positions saved.");
      } catch (err: any) {
        notify("err", err.message);
      }
    });
  };

  const handleSwitchBranch = (venueId: string) => {
    if (!venueId || venueId === center.id) return;
    startTransition(async () => {
      try {
        const res = await switchBranchCenterAction(venueId);
        notify("ok", `Switched active center to ${res.centerName}.`);
        router.refresh();
      } catch (err: any) {
        notify("err", err.message);
      }
    });
  };

  const handleCreateBranch = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      try {
        const res = await createBranchCenterAction(branchForm);
        setIsAddCenterOpen(false);
        setBranchForm({ name: "", district: "", state: "", phone: "" });
        notify("ok", `Created and switched to ${res.venue.name}.`);
        router.refresh();
      } catch (err: any) {
        notify("err", err.message);
      }
    });
  };

  const applyTypePreset = (presetType: string) => {
    const presets: Record<string, { hr: number; half: number; specs: string }> = {
      PS5: { hr: 240, half: 140, specs: "4K 120Hz TV • 2 DualSense" },
      PS4: { hr: 160, half: 90, specs: "FHD TV • DualShock 4" },
      Billiards: { hr: 360, half: 200, specs: "8ft Championship Slate Table" },
      Carrom: { hr: 120, half: 70, specs: "Tournament Matte Board" },
      PC: { hr: 200, half: 120, specs: "240Hz Gaming Rig" },
      VR: { hr: 400, half: 220, specs: "Meta Quest / Room-scale VR" },
    };
    const p = presets[presetType];
    setStationForm((prev) => ({
      ...prev,
      stationType: presetType,
      ...(p ? { hourlyRateInr: p.hr, halfHourRateInr: p.half, specs: prev.specs || p.specs } : {}),
    }));
  };

  return (
    <div className="dashboard-container">
      {/* FIXED LEFT SIDEBAR */}
      <CenterSidebar
        activeNav={activeNav}
        onNavSelect={setActiveNav}
        centerName={center.name}
        activeSessionsCount={kpis.activeSessionsCount}
        unpaidSlipsCount={kpis.unpaidSlipsCount}
      />

      {/* RIGHT CONTENT */}
      <div className="dashboard-main">
        {/* STICKY TOPBAR */}
        <header className="dashboard-topbar">
          <div className="flex items-center gap-3">
            <div className="text-xs text-zinc-400 flex items-center gap-1.5">
              <span className="text-orange-400 font-semibold">{center.organization?.name}</span>
              <span className="text-zinc-600">&gt;</span>
              {maxCenters > 1 ? (
                <div className="flex items-center gap-1.5">
                  <select
                    aria-label="Switch game center"
                    value={center.id}
                    disabled={isPending}
                    onChange={(e) => handleSwitchBranch(e.target.value)}
                    className="bg-zinc-900 border border-zinc-700 hover:border-orange-500/60 text-white font-semibold rounded-md px-2 py-1 text-xs outline-none cursor-pointer"
                  >
                    {centers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.district || c.state || "Branch"})
                      </option>
                    ))}
                  </select>
                  <span className="text-[10px] font-mono text-zinc-500 px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800">
                    {centers.length}/{maxCenters}
                  </span>
                  {centers.length < maxCenters && (
                    <button
                      type="button"
                      onClick={() => setIsAddCenterOpen(true)}
                      className="text-[11px] font-semibold px-2 py-1 rounded-md bg-orange-500/15 hover:bg-orange-500/25 text-orange-400 border border-orange-500/30 transition cursor-pointer"
                    >
                      + Add Center
                    </button>
                  )}
                  <Link
                    href="/center-admin/owner"
                    className="text-[11px] font-semibold px-2 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 transition"
                  >
                    ← Owner Hub
                  </Link>
                </div>
              ) : (
                <span className="text-white font-semibold">{center.name}</span>
              )}
              <span className="text-zinc-600">&gt;</span>
              <span className="text-zinc-300">{activeNav}</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {toast && (
              <span
                className={`text-[11px] px-2.5 py-1 rounded-md border font-medium ${
                  toast.type === "ok"
                    ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                    : "bg-red-500/10 text-red-400 border-red-500/30"
                }`}
              >
                {toast.text}
              </span>
            )}
            {isPending && (
              <span className="text-[11px] text-orange-400 font-medium animate-pulse">Saving...</span>
            )}

            <div className="hidden sm:flex items-center gap-2 bg-zinc-900/80 border border-zinc-800 px-3 py-1.5 rounded-lg text-xs">
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              <span className="text-zinc-200 font-medium">{admin.name}</span>
              <span className="text-zinc-500 text-[10px]">({admin.email})</span>
            </div>

            <form action={centerSignOut}>
              <button
                type="submit"
                title="Sign out"
                className="topbar-circle-btn hover:text-red-400 hover:border-red-500/30 transition"
              >
                <svg className="w-4 h-4 text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                </svg>
              </button>
            </form>
          </div>
        </header>

        <main className="dashboard-content">
          {/* ========================================================= */}
          {/* 1. LIVE DESK & TIMERS */}
          {/* ========================================================= */}
          {/* 1. LIVE FLOOR (GRID + INTERACTIVE 2D MAP) */}
          {/* ========================================================= */}
          {activeNav === "Live Floor" && (
            <div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
                <div>
                  <h1 className="text-2xl font-bold text-white tracking-tight">Live Floor</h1>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Monitor free stations, active timers, finishing soon alerts, and bills awaiting payment
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="period-toggle">
                    <button
                      type="button"
                      onClick={() => setLiveViewMode("grid")}
                      className={`period-toggle-btn ${liveViewMode === "grid" ? "period-toggle-active" : ""}`}
                    >
                      Station Grid
                    </button>
                    <button
                      type="button"
                      onClick={() => setLiveViewMode("map")}
                      className={`period-toggle-btn ${liveViewMode === "map" ? "period-toggle-active" : ""}`}
                    >
                      2D Floor Map
                    </button>
                    <button
                      type="button"
                      onClick={() => setLiveViewMode("3d")}
                      className={`period-toggle-btn ${liveViewMode === "3d" ? "period-toggle-active" : ""}`}
                    >
                      3D Floor
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveNav("Floor Editor")}
                    className="dropdown-pill"
                  >
                    Floor Editor
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingStation(null);
                      setIsStationModalOpen(true);
                    }}
                    className="share-btn"
                  >
                    + Add Station
                  </button>
                </div>
              </div>

              {/* AWAITING PAYMENT QUICK BANNER */}
              {kpis.unpaidSlipsCount > 0 && (
                <div className="mb-4 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <span className="font-bold text-amber-300">
                      {kpis.unpaidSlipsCount} bill{kpis.unpaidSlipsCount > 1 ? "s" : ""} awaiting payment
                    </span>
                    <span className="text-zinc-300 ml-2">
                      Stations are already released for the next players.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveNav("Counter POS")}
                    className="px-3 py-1.5 rounded-lg bg-amber-500 text-black font-bold shrink-0"
                  >
                    Collect in Counter POS →
                  </button>
                </div>
              )}

              {/* KPI SUMMARY ROW */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-5">
                <div className="panel-card p-3 border-zinc-800/80">
                  <span className="text-[11px] text-zinc-400 font-medium">Available Now</span>
                  <div className="text-xl font-bold text-emerald-400 mt-1">{kpis.readyStations} Ready</div>
                  <span className="text-[10px] text-zinc-500">Out of {kpis.totalStations} stations</span>
                </div>
                <div className="panel-card p-3 border-zinc-800/80">
                  <span className="text-[11px] text-zinc-400 font-medium">Running Sessions</span>
                  <div className="text-xl font-bold text-orange-400 mt-1">{kpis.occupiedStations} Active</div>
                  <span className="text-[10px] text-zinc-500">Timers billing live</span>
                </div>
                <div className="panel-card p-3 border-zinc-800/80">
                  <span className="text-[11px] text-zinc-400 font-medium">Paused Timers</span>
                  <div className="text-xl font-bold text-amber-400 mt-1">{kpis.pausedStations} Paused</div>
                  <span className="text-[10px] text-zinc-500">Excluded from billing</span>
                </div>
                <div className="panel-card p-3 border-zinc-800/80">
                  <span className="text-[11px] text-zinc-400 font-medium">Collected Today</span>
                  <div className="text-xl font-bold text-white mt-1">₹{Number(kpis.todayRevenueInr).toLocaleString("en-IN")}</div>
                  <span className="text-[10px] text-emerald-400">Cash + UPI + Card</span>
                </div>
                <div className="panel-card p-3 border-zinc-800/80">
                  <span className="text-[11px] text-zinc-400 font-medium">Awaiting Payment</span>
                  <div className={`text-xl font-bold mt-1 ${kpis.unpaidSlipsCount > 0 ? "text-amber-400" : "text-zinc-300"}`}>
                    {kpis.unpaidSlipsCount} Bills
                  </div>
                  <span className="text-[10px] text-zinc-500">Counter POS queue</span>
                </div>
              </div>

              {/* FILTERS */}
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div className="period-toggle flex-wrap">
                  {(
                    [
                      ["all", `All (${stations.length})`],
                      ["ready", `Available (${kpis.readyStations})`],
                      ["active", `Running/Paused (${kpis.activeSessionsCount})`],
                      ["finishing_soon", "Finishing Soon"],
                      ["maintenance", "Maintenance"],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setAvailabilityFilter(val)}
                      className={`period-toggle-btn ${availabilityFilter === val ? "period-toggle-active" : ""}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2 flex-wrap text-xs">
                  <select
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value)}
                    className="bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-zinc-200"
                  >
                    <option value="ALL">All Types</option>
                    {stationTypes.map((tp) => (
                      <option key={tp} value={tp}>{tp}</option>
                    ))}
                  </select>
                  {floorOptions.length > 1 && (
                    <select
                      value={floorFilter}
                      onChange={(e) => setFloorFilter(e.target.value)}
                      className="bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-zinc-200"
                    >
                      <option value="ALL">All Floors</option>
                      {floorOptions.map((fl) => (
                        <option key={fl} value={fl}>{fl}</option>
                      ))}
                    </select>
                  )}
                  {zoneOptions.length > 1 && (
                    <select
                      value={zoneFilter}
                      onChange={(e) => setZoneFilter(e.target.value)}
                      className="bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-zinc-200"
                    >
                      <option value="ALL">All Zones</option>
                      {zoneOptions.map((zn) => (
                        <option key={zn} value={zn}>{zn}</option>
                      ))}
                    </select>
                  )}
                  <input
                    type="text"
                    value={gameFilter}
                    onChange={(e) => setGameFilter(e.target.value)}
                    placeholder="Filter by game or station..."
                    className="bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-white w-44"
                  />
                </div>
              </div>

              {/* EMPTY STATE OR LIVE VIEWS */}
              {stations.length === 0 ? (
                <div className="panel-card text-center py-12 space-y-3">
                  <h2 className="text-lg font-bold text-white">Add your first station</h2>
                  <p className="text-xs text-zinc-400 max-w-md mx-auto">
                    Create a PS5, PS4, Gaming PC, VR pod, Billiards table, or Carrom board with 30-minute and hourly INR rates to start taking players immediately.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingStation(null);
                      setIsStationModalOpen(true);
                    }}
                    className="px-5 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold"
                  >
                    + Add your first station
                  </button>
                </div>
              ) : liveViewMode === "3d" ? (
                <Arena3D
                  stations={filteredStations}
                  floorPlan={center.floorPlan}
                  venueName={center.name || "Arena"}
                  onStationClick={(st) => {
                    if (st.status === "ready") setStartStation(st);
                    else if (st.sessions?.[0]) setDetailSession({ ...st.sessions[0], station: st });
                  }}
                />
              ) : liveViewMode === "map" ? (
                <FloorPlanEditor
                  initialFloorPlan={center.floorPlan}
                  stations={filteredStations}
                  isPending={isPending}
                  onSave={handleSaveFloorPlan}
                  onStationClickLive={(st) => {
                    if (st.status === "ready") setStartStation(st);
                    else if (st.sessions?.[0]) setDetailSession({ ...st.sessions[0], station: st });
                  }}
                />
              ) : filteredStations.length === 0 ? (
                <div className="panel-card text-center py-10 text-zinc-400 text-xs">
                  No stations match these filters.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {filteredStations.map((st: any) => {
                    const liveSess = st.sessions?.[0];
                    const timers = liveSess ? computeLiveTimers(liveSess, nowMs) : null;
                    const estInr = liveSess && timers
                      ? estimateInr(timers.activeSeconds, liveSess.hourlyRateInr, liveSess.halfHourRateInr, center.billingRule)
                      : 0;
                    const isCountdown = liveSess && liveSess.sessionMode !== "open" && liveSess.durationMinutes > 0;
                    const remainingSec =
                      isCountdown && timers ? Math.max(0, liveSess.durationMinutes * 60 - timers.activeSeconds) : null;

                    return (
                      <div
                        key={st.id}
                        className={`panel-card flex flex-col justify-between border ${
                          st.status === "occupied"
                            ? "border-orange-500/40 bg-[#1a1412]"
                            : st.status === "paused"
                              ? "border-amber-500/40 bg-[#181611]"
                              : "border-zinc-800"
                        }`}
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="px-2 py-0.5 rounded bg-zinc-800 text-orange-400 text-[10px] font-bold uppercase tracking-wider border border-zinc-700">
                                  {st.stationType}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                    st.status === "ready"
                                      ? "bg-emerald-500/15 text-emerald-400"
                                      : st.status === "occupied"
                                        ? "bg-orange-500/20 text-orange-400"
                                        : st.status === "paused"
                                          ? "bg-amber-500/20 text-amber-400"
                                          : "bg-zinc-800 text-zinc-400"
                                  }`}
                                >
                                  ● {st.status === "ready" ? "AVAILABLE" : st.status === "occupied" ? "RUNNING" : st.status.toUpperCase()}
                                </span>
                                {remainingSec !== null && remainingSec <= 900 && (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/20 text-red-300">
                                    Finishing soon
                                  </span>
                                )}
                              </div>
                              <h3 className="text-base font-bold text-white mt-2">{st.name}</h3>
                              <p className="text-[11px] text-zinc-400 mt-0.5">
                                {st.floorName || "Ground Floor"} • {st.zoneName || "Main Hall"}
                                {st.specs ? ` • ${st.specs}` : ""}
                              </p>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="text-xs font-bold text-white">₹{st.hourlyRateInr}/hr</div>
                              <div className="text-[11px] text-zinc-400">₹{st.halfHourRateInr}/30m</div>
                            </div>
                          </div>

                          {/* LIVE SESSION BOX */}
                          {liveSess && timers && (
                            <div className="mt-4 p-3 rounded-xl bg-black/40 border border-zinc-800/80 space-y-2 text-xs">
                              <div className="flex items-center justify-between">
                                <span className="text-zinc-400">Player: <strong className="text-white">{liveSess.customerName}</strong></span>
                                <button
                                  type="button"
                                  onClick={() => setDetailSession({ ...liveSess, station: st })}
                                  className="text-[11px] text-orange-400 hover:underline font-semibold"
                                >
                                  Open Drawer →
                                </button>
                              </div>

                              <div className="grid grid-cols-3 gap-2 pt-1 border-t border-zinc-800/70">
                                <div>
                                  <span className="text-[9px] uppercase text-zinc-500 block">
                                    {remainingSec !== null ? "Remaining" : "Elapsed"}
                                  </span>
                                  <span className="font-mono font-bold text-emerald-400 text-sm">
                                    {formatDuration(remainingSec !== null ? remainingSec : timers.activeSeconds)}
                                  </span>
                                </div>
                                <div>
                                  <span className="text-[9px] uppercase text-zinc-500 block">Paused Excl.</span>
                                  <span className="font-mono font-semibold text-amber-400 text-sm">
                                    {formatDuration(timers.pausedSeconds)}
                                  </span>
                                </div>
                                <div className="text-right">
                                  <span className="text-[9px] uppercase text-zinc-500 block">Est. Charge</span>
                                  <span className="font-bold text-white text-sm">₹{estInr}</span>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* ACTION CONTROLS */}
                        <div className="mt-4 pt-3 border-t border-zinc-800/80 flex items-center gap-2">
                          {st.status === "ready" && (
                            <button
                              type="button"
                              onClick={() => setStartStation(st)}
                              className="w-full py-2 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold transition"
                            >
                              ▶ Start Play
                            </button>
                          )}

                          {st.status === "occupied" && liveSess && (
                            <>
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => handlePauseSession(liveSess.id)}
                                className="flex-1 py-2 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/30 text-amber-300 text-xs font-bold"
                              >
                                ⏸ Pause
                              </button>
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => handleStopSession(liveSess.id)}
                                className="flex-1 py-2 rounded-lg bg-red-500 hover:bg-red-600 text-white text-xs font-bold"
                              >
                                ⏹ End Play
                              </button>
                            </>
                          )}

                          {st.status === "paused" && liveSess && (
                            <>
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => handleResumeSession(liveSess.id)}
                                className="flex-1 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold"
                              >
                                ▶ Resume
                              </button>
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => handleStopSession(liveSess.id)}
                                className="flex-1 py-2 rounded-lg bg-red-500 hover:bg-red-600 text-white text-xs font-bold"
                              >
                                ⏹ End Play
                              </button>
                            </>
                          )}

                          {st.status === "maintenance" && (
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => handleToggleMaintenance(st)}
                              className="w-full py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-semibold"
                            >
                              Restore to Available
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ========================================================= */}
          {/* 2. COUNTER POS (BILLS, SPLIT TENDER, SHOP SALES) */}
          {/* ========================================================= */}
          {activeNav === "Counter POS" && (
            <CounterPosPanel
              bills={billingSlips}
              products={products}
              center={center}
              onNotify={notify}
              onPrintSlip={(slip: any) => setActiveSlip(slip)}
            />
          )}

          {/* ========================================================= */}
          {/* 3. BOOKINGS & WALK-IN QUEUE */}
          {/* ========================================================= */}
          {activeNav === "Bookings & Queue" && (
            <BookingsQueuePanel
              stations={stations}
              bookings={data.bookings || []}
              queue={data.queueEntries || []}
              onNotify={notify}
            />
          )}

          {/* ========================================================= */}
          {/* 4. 2D FLOOR PLAN EDITOR */}
          {/* ========================================================= */}
          {activeNav === "Floor Editor" && (
            <div>
              <div className="mb-4">
                <h1 className="text-2xl font-bold text-white tracking-tight">2D Center Floor Editor</h1>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Add floors &amp; rooms, draw walls, place counters &amp; entrances, drag/resize/rotate/label stations, undo &amp; save
                </p>
              </div>
              <FloorPlanEditor
                initialFloorPlan={center.floorPlan}
                stations={stations}
                isPending={isPending}
                onSave={handleSaveFloorPlan}
                onStationClickLive={(st) => {
                  if (st.status === "ready") setStartStation(st);
                  else if (st.sessions?.[0]) setDetailSession({ ...st.sessions[0], station: st });
                }}
              />
            </div>
          )}

          {/* ========================================================= */}
          {/* 5. PLAYERS & PASSES */}
          {/* ========================================================= */}
          {activeNav === "Players & Passes" && (
            <PlayersPassesPanel
              customers={data.customerProfiles || []}
              passes={data.playerPasses || []}
              onNotify={notify}
            />
          )}

          {/* ========================================================= */}
          {/* 6. INVENTORY */}
          {/* ========================================================= */}
          {activeNav === "Inventory" && (
            <InventoryPanel
              products={products}
              onNotify={notify}
            />
          )}

          {/* ========================================================= */}
          {/* 7. EQUIPMENT */}
          {/* ========================================================= */}
          {activeNav === "Equipment" && (
            <EquipmentPanel
              stations={stations}
              issues={data.equipmentIssues || []}
              onNotify={notify}
            />
          )}

          {/* ========================================================= */}
          {/* 8. SHIFTS & CASH */}
          {/* ========================================================= */}
          {activeNav === "Shifts & Cash" && (
            <ShiftsCashPanel
              openShift={data.openShift}
              onNotify={notify}
            />
          )}

          {/* ========================================================= */}
          {/* 9. REPORTS, TOURNAMENTS, DISPLAY & OFFLINE SYNC */}
          {/* ========================================================= */}
          {activeNav === "Reports & More" && (
            <ReportsMorePanel
              center={center}
              centers={centers}
              maxCenters={maxCenters}
              tournaments={data.tournaments || []}
              onNotify={notify}
            />
          )}

          {/* ========================================================= */}
          {/* 10. STATIONS & RATES */}
          {/* ========================================================= */}
          {activeNav === "Stations & Rates" && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-bold text-white tracking-tight">Custom Stations &amp; INR Pricing</h1>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Create custom stations (PS5, PS4, Billiards, Carrom, PC, VR) and configure hourly &amp; 30-minute rates
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingStation(null);
                    setStationForm({ name: "", stationType: "PS5", hourlyRateInr: 240, halfHourRateInr: 140, specs: "" });
                    setIsStationModalOpen(true);
                  }}
                  className="share-btn"
                >
                  + Create Custom Station
                </button>
              </div>

              <div className="panel-card">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-zinc-800 text-zinc-400 font-medium">
                        <th className="py-2.5 px-3">Station Name</th>
                        <th className="py-2.5 px-3">Custom Type</th>
                        <th className="py-2.5 px-3">30-Min Price</th>
                        <th className="py-2.5 px-3">Hourly Price</th>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/60">
                      {stations.map((st: any) => (
                        <tr key={st.id} className="hover:bg-zinc-800/30">
                          <td className="py-3 px-3 font-semibold text-white">
                            <div>{st.name}</div>
                            {st.specs && <div className="text-[10px] text-zinc-500">{st.specs}</div>}
                          </td>
                          <td className="py-3 px-3">
                            <span className="px-2 py-0.5 rounded bg-zinc-800 text-orange-400 font-bold text-[10px] uppercase">
                              {st.stationType}
                            </span>
                          </td>
                          <td className="py-3 px-3 font-semibold text-zinc-200">₹{st.halfHourRateInr} / 30 min</td>
                          <td className="py-3 px-3 font-semibold text-white">₹{st.hourlyRateInr} / hr</td>
                          <td className="py-3 px-3 uppercase text-[10px] font-bold text-zinc-300">{st.status}</td>
                          <td className="py-3 px-3 text-right space-x-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingStation(st);
                                setStationForm({
                                  name: st.name,
                                  stationType: st.stationType,
                                  hourlyRateInr: st.hourlyRateInr,
                                  halfHourRateInr: st.halfHourRateInr,
                                  specs: st.specs || "",
                                });
                                setIsStationModalOpen(true);
                              }}
                              className="text-orange-400 hover:underline font-semibold"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={isPending || ["occupied", "paused"].includes(st.status)}
                              onClick={() => handleToggleMaintenance(st)}
                              className="text-zinc-300 hover:underline disabled:opacity-30"
                            >
                              {st.status === "maintenance" ? "Set Ready" : "Maintenance"}
                            </button>
                            <button
                              type="button"
                              disabled={isPending || ["occupied", "paused"].includes(st.status)}
                              onClick={() => handleDeleteStation(st)}
                              className="text-red-400 hover:underline disabled:opacity-30"
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <RatesPoliciesPanel
                center={center}
                rateRules={data.rateRules || []}
                onNotify={notify}
              />
            </div>
          )}

          {/* ========================================================= */}
          {/* 5. CENTER SETTINGS */}
          {/* ========================================================= */}
          {activeNav === "Center Settings" && (
            <div className="max-w-2xl">
              <div className="mb-6">
                <h1 className="text-2xl font-bold text-white tracking-tight">Center Settings</h1>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Configure your center&apos;s contact information, operating hours, tax rate, and pause-excluding billing rule
                </p>
              </div>

              <form onSubmit={handleSaveSettings} className="panel-card space-y-4 text-xs">
                <div>
                  <label className="text-zinc-300 font-medium block mb-1">Center Name *</label>
                  <input
                    type="text"
                    required
                    value={settingsForm.name}
                    onChange={(e) => setSettingsForm({ ...settingsForm, name: e.target.value })}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white outline-none focus:border-orange-500"
                  />
                </div>
                <div>
                  <label className="text-zinc-300 font-medium block mb-1">Address</label>
                  <input
                    type="text"
                    value={settingsForm.address}
                    onChange={(e) => setSettingsForm({ ...settingsForm, address: e.target.value })}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white outline-none focus:border-orange-500"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-zinc-300 font-medium block mb-1">Contact Phone</label>
                    <input
                      type="text"
                      value={settingsForm.phone}
                      onChange={(e) => setSettingsForm({ ...settingsForm, phone: e.target.value })}
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white outline-none focus:border-orange-500"
                    />
                  </div>
                  <div>
                    <label className="text-zinc-300 font-medium block mb-1">Center Email</label>
                    <input
                      type="email"
                      value={settingsForm.email}
                      onChange={(e) => setSettingsForm({ ...settingsForm, email: e.target.value })}
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white outline-none focus:border-orange-500"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="text-zinc-300 font-medium block mb-1">Opening Time</label>
                    <input
                      type="time"
                      value={settingsForm.openingTime}
                      onChange={(e) => setSettingsForm({ ...settingsForm, openingTime: e.target.value })}
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white"
                    />
                  </div>
                  <div>
                    <label className="text-zinc-300 font-medium block mb-1">Closing Time</label>
                    <input
                      type="time"
                      value={settingsForm.closingTime}
                      onChange={(e) => setSettingsForm({ ...settingsForm, closingTime: e.target.value })}
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white"
                    />
                  </div>
                  <div>
                    <label className="text-zinc-300 font-medium block mb-1">GST / Tax %</label>
                    <input
                      type="number"
                      min={0}
                      max={28}
                      value={settingsForm.taxRatePercent}
                      onChange={(e) => setSettingsForm({ ...settingsForm, taxRatePercent: Number(e.target.value) })}
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-zinc-300 font-medium block mb-1">Session Billing Rule (Paused Time Always Excluded)</label>
                  <select
                    value={settingsForm.billingRule}
                    onChange={(e) => setSettingsForm({ ...settingsForm, billingRule: e.target.value })}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white outline-none focus:border-orange-500"
                  >
                    <option value="slab_30m">30-Minute &amp; Hourly Slabs (Uses 30-min rate up to 30m active, hourly rate above)</option>
                    <option value="pro_rata">Pro-Rata Exact Time (Charges exact active seconds excluding pause)</option>
                  </select>
                </div>
                <div className="pt-3 border-t border-zinc-800 flex justify-end">
                  <button type="submit" disabled={isPending} className="share-btn">
                    {isPending ? "Saving..." : "Save Center Settings"}
                  </button>
                </div>
              </form>
            </div>
          )}
        </main>
      </div>

      {/* MODAL: START SESSION */}
      {startStation && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#14151c] border border-zinc-800 rounded-2xl w-full max-w-md p-6 shadow-2xl text-xs">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-zinc-800">
              <div>
                <h2 className="text-base font-bold text-white">Start Session</h2>
                <p className="text-[11px] text-orange-400">
                  {startStation.name} ({startStation.stationType}) • ₹{startStation.halfHourRateInr}/30m • ₹{startStation.hourlyRateInr}/hr
                </p>
              </div>
              <button type="button" onClick={() => setStartStation(null)} className="text-zinc-400 hover:text-white text-sm">✕</button>
            </div>
            <form onSubmit={handleStartSession} className="space-y-3">
              <div>
                <label className="text-zinc-300 font-medium block mb-1">Player / Guest Name *</label>
                <input
                  type="text"
                  required
                  value={startForm.customerName}
                  onChange={(e) => setStartForm({ ...startForm, customerName: e.target.value })}
                  placeholder="e.g. Aarav Kumar or Walk-in Guest"
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white outline-none focus:border-orange-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-zinc-300 font-medium block mb-1">Mode</label>
                  <select
                    value={startForm.sessionMode}
                    onChange={(e) => setStartForm({ ...startForm, sessionMode: e.target.value })}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white"
                  >
                    <option value="countdown">Countdown</option>
                    <option value="open">Open-Ended</option>
                  </select>
                </div>
                <div>
                  <label className="text-zinc-300 font-medium block mb-1">Target Mins</label>
                  <input
                    type="number"
                    min={15}
                    step={15}
                    disabled={startForm.sessionMode === "open"}
                    value={startForm.durationMinutes}
                    onChange={(e) => setStartForm({ ...startForm, durationMinutes: Number(e.target.value) })}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white disabled:opacity-40"
                  />
                </div>
                <div>
                  <label className="text-zinc-300 font-medium block mb-1">Players</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={startForm.playerCount}
                    onChange={(e) => setStartForm({ ...startForm, playerCount: Number(e.target.value) })}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white"
                  />
                </div>
                <div>
                  <label className="text-zinc-300 font-medium block mb-1">Extra Controllers</label>
                  <input
                    type="number"
                    min={0}
                    max={6}
                    value={startForm.extraControllers}
                    onChange={(e) => setStartForm({ ...startForm, extraControllers: Number(e.target.value) })}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white"
                  />
                </div>
              </div>
              <div>
                <label className="text-zinc-300 font-medium block mb-1">Phone (Optional — guest checkout supported)</label>
                <input
                  type="text"
                  value={startForm.customerPhone}
                  onChange={(e) => setStartForm({ ...startForm, customerPhone: e.target.value })}
                  placeholder="98XXXXXXXX"
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-zinc-800">
                <button type="button" onClick={() => setStartStation(null)} className="px-3 py-1.5 rounded-lg border border-zinc-700 text-zinc-300">Cancel</button>
                <button type="submit" disabled={isPending} className="px-4 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-bold">
                  ▶ Start Timer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CREATE / EDIT CUSTOM STATION */}
      {isStationModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#14151c] border border-zinc-800 rounded-2xl w-full max-w-md p-6 shadow-2xl text-xs">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-zinc-800">
              <h2 className="text-base font-bold text-white">
                {editingStation ? `Edit ${editingStation.name}` : "Create Custom Station"}
              </h2>
              <button type="button" onClick={() => setIsStationModalOpen(false)} className="text-zinc-400 hover:text-white text-sm">✕</button>
            </div>
            <form onSubmit={handleSaveStation} className="space-y-3">
              <div>
                <label className="text-zinc-300 font-medium block mb-1.5">Quick Station Presets</label>
                <div className="flex flex-wrap gap-1.5">
                  {["PS5", "PS4", "Billiards", "Carrom", "PC", "VR"].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => applyTypePreset(preset)}
                      className={`px-2.5 py-1 rounded-md font-bold border transition ${
                        stationForm.stationType === preset
                          ? "bg-orange-500 text-white border-orange-500"
                          : "bg-zinc-900 text-zinc-300 border-zinc-700 hover:bg-zinc-800"
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-zinc-300 font-medium block mb-1">Custom Type *</label>
                  <input
                    type="text"
                    required
                    value={stationForm.stationType}
                    onChange={(e) => setStationForm({ ...stationForm, stationType: e.target.value })}
                    placeholder="e.g. PS5, Snooker, Carrom"
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white"
                  />
                </div>
                <div>
                  <label className="text-zinc-300 font-medium block mb-1">Station Name *</label>
                  <input
                    type="text"
                    required
                    value={stationForm.name}
                    onChange={(e) => setStationForm({ ...stationForm, name: e.target.value })}
                    placeholder="e.g. PS5 VIP Pod 03"
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-zinc-300 font-medium block mb-1">30-Minute Price (₹) *</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={stationForm.halfHourRateInr}
                    onChange={(e) => setStationForm({ ...stationForm, halfHourRateInr: Number(e.target.value) })}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white"
                  />
                </div>
                <div>
                  <label className="text-zinc-300 font-medium block mb-1">Hourly Price (₹) *</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={stationForm.hourlyRateInr}
                    onChange={(e) => setStationForm({ ...stationForm, hourlyRateInr: Number(e.target.value) })}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white"
                  />
                </div>
              </div>
              <div>
                <label className="text-zinc-300 font-medium block mb-1">Hardware / Table Specs</label>
                <input
                  type="text"
                  value={stationForm.specs}
                  onChange={(e) => setStationForm({ ...stationForm, specs: e.target.value })}
                  placeholder="e.g. 4K OLED • 2 Controllers"
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-zinc-800">
                <button type="button" onClick={() => setIsStationModalOpen(false)} className="px-3 py-1.5 rounded-lg border border-zinc-700 text-zinc-300">Cancel</button>
                <button type="submit" disabled={isPending} className="px-4 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-bold">
                  {editingStation ? "Save Changes" : "Create Station"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: SESSION DETAILS */}
      {detailSession && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#14151c] border border-zinc-800 rounded-2xl w-full max-w-md p-6 shadow-2xl text-xs">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-zinc-800">
              <div>
                <h2 className="text-base font-bold text-white">Session Details</h2>
                <p className="text-[11px] text-orange-400">{detailSession.station?.name} • {detailSession.customerName}</p>
              </div>
              <button type="button" onClick={() => setDetailSession(null)} className="text-zinc-400 hover:text-white text-sm">✕</button>
            </div>

            {(() => {
              const timers =
                detailSession.status === "completed"
                  ? {
                      wallSeconds: detailSession.activeSeconds + detailSession.totalPausedSeconds,
                      pausedSeconds: detailSession.totalPausedSeconds,
                      activeSeconds: detailSession.activeSeconds,
                    }
                  : computeLiveTimers(detailSession, nowMs);

              const logs = Array.isArray(detailSession.pauseLogs) ? detailSession.pauseLogs : [];

              return (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2 bg-zinc-900/70 p-3 rounded-xl border border-zinc-800">
                    <div>
                      <span className="text-[10px] text-zinc-500 block">Started At</span>
                      <span className="text-white">{new Date(detailSession.startedAt).toLocaleString("en-IN")}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-zinc-500 block">Status</span>
                      <span className="font-bold text-orange-400 uppercase">{detailSession.status}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-zinc-500 block">30-Min / Hourly Snapshot</span>
                      <span className="text-zinc-200">₹{detailSession.halfHourRateInr} / ₹{detailSession.hourlyRateInr}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-zinc-500 block">Paused Time Excluded</span>
                      <span className="font-mono text-amber-400 font-bold">{formatDuration(timers.pausedSeconds)}</span>
                    </div>
                  </div>

                  <div>
                    <h4 className="text-[11px] font-bold uppercase text-zinc-400 mb-1.5">
                      Pause / Resume Log ({logs.length})
                    </h4>
                    {logs.length === 0 ? (
                      <p className="text-zinc-500">No pauses recorded during this session.</p>
                    ) : (
                      <div className="space-y-1 max-h-32 overflow-y-auto">
                        {logs.map((l: any, i: number) => (
                          <div key={i} className="flex justify-between bg-zinc-900 px-2.5 py-1.5 rounded border border-zinc-800 font-mono text-[10px]">
                            <span>Paused: {new Date(l.pausedAt).toLocaleTimeString("en-IN")}</span>
                            <span>
                              {l.resumedAt ? `Resumed (${l.durationSeconds ?? 0}s)` : "Currently Paused"}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {detailSession.status !== "completed" && (
                    <div className="space-y-2.5 pt-3 border-t border-zinc-800">
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleExtendSession(detailSession.id, 30)}
                          className="py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-semibold"
                        >
                          +30m Extend
                        </button>
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleAddController(detailSession.id)}
                          className="py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-semibold"
                        >
                          +1 Extra Controller
                        </button>
                      </div>
                      {products.length > 0 && (
                        <div className="flex gap-2">
                          <select
                            value={detailProductId}
                            onChange={(e) => setDetailProductId(e.target.value)}
                            className="flex-1 bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1.5 text-white"
                          >
                            <option value="">Select snack / drink...</option>
                            {products.map((p: any) => (
                              <option key={p.id} value={p.id}>
                                {p.name} (₹{Math.round(p.pricePaise / 100)})
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={isPending || !detailProductId}
                            onClick={() => handleAddDrink(detailSession.id, detailProductId)}
                            className="px-3 py-1.5 rounded-lg bg-orange-500/20 text-orange-300 border border-orange-500/30 font-semibold disabled:opacity-40"
                          >
                            + Add Item
                          </button>
                        </div>
                      )}
                      {stations.filter((s) => s.status === "ready" && s.id !== detailSession.stationId).length > 0 && (
                        <div className="space-y-1">
                          <div className="flex gap-2">
                            <select
                              value={detailTransferId}
                              onChange={(e) => setDetailTransferId(e.target.value)}
                              className="flex-1 bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1.5 text-white"
                            >
                              <option value="">Move player to station...</option>
                              {stations
                                .filter((s) => s.status === "ready" && s.id !== detailSession.stationId)
                                .map((s) => (
                                  <option key={s.id} value={s.id}>
                                    {s.name} ({s.stationType}) — ₹{s.hourlyRateInr}/hr
                                  </option>
                                ))}
                            </select>
                            <button
                              type="button"
                              disabled={isPending || !detailTransferId}
                              onClick={() => handleTransferStation(detailSession.id, detailTransferId)}
                              className="px-3 py-1.5 rounded-lg bg-sky-500/20 text-sky-300 border border-sky-500/30 font-semibold disabled:opacity-40"
                            >
                              Move
                            </button>
                          </div>
                          {detailTransferId && (() => {
                            const tgt = stations.find((s) => s.id === detailTransferId);
                            return tgt ? (
                              <p className="text-[10px] text-sky-300">
                                Prior segment stays at ₹{detailSession.hourlyRateInr}/hr; new rate ₹{tgt.hourlyRateInr}/hr applies from move time.
                              </p>
                            ) : null;
                          })()}
                        </div>
                      )}

                      <div className="flex gap-2 pt-1">
                        {detailSession.status === "active" ? (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => {
                              handlePauseSession(detailSession.id);
                              setDetailSession(null);
                            }}
                            className="flex-1 py-2 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/30 font-bold"
                          >
                            ⏸ Pause
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => {
                              handleResumeSession(detailSession.id);
                              setDetailSession(null);
                            }}
                            className="flex-1 py-2 rounded-lg bg-emerald-500 text-white font-bold"
                          >
                            ▶ Resume
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleStopSession(detailSession.id)}
                          className="flex-1 py-2 rounded-lg bg-red-500 text-white font-bold"
                        >
                          ⏹ End Play &amp; Issue Bill
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* MODAL: PRINTABLE BILLING SLIP */}
      <BillingSlipModal
        slip={activeSlip}
        center={center}
        isPending={isPending}
        onClose={() => setActiveSlip(null)}
        onSettle={handleSettleSlip}
      />

      {/* MODAL: ADD BRANCH CENTER (OWNER SUITE UP TO 4 CENTERS) */}
      {isAddCenterOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#16171d] border border-zinc-800 rounded-2xl p-5 text-white shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-base font-bold text-white">Add New Game Center</h3>
                <p className="text-[11px] text-zinc-400">
                  Owner Suite capacity: {centers.length} of {maxCenters} centers used
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddCenterOpen(false)}
                className="text-zinc-400 hover:text-white text-sm px-2 py-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateBranch} className="space-y-3 text-xs">
              <div>
                <label className="block text-zinc-400 mb-1 font-medium">Branch Name</label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={branchForm.name}
                  onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })}
                  placeholder="e.g. PlayArena Koramangala"
                  className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-3 py-2 text-white outline-none focus:border-orange-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-zinc-400 mb-1 font-medium">State</label>
                  <input
                    type="text"
                    value={branchForm.state}
                    onChange={(e) => setBranchForm({ ...branchForm, state: e.target.value })}
                    placeholder={center.state || "State"}
                    className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-3 py-2 text-white outline-none focus:border-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1 font-medium">District / City</label>
                  <input
                    type="text"
                    value={branchForm.district}
                    onChange={(e) => setBranchForm({ ...branchForm, district: e.target.value })}
                    placeholder={center.district || "District"}
                    className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-3 py-2 text-white outline-none focus:border-orange-500"
                  />
                </div>
              </div>
              <div>
                <label className="block text-zinc-400 mb-1 font-medium">Contact Phone</label>
                <input
                  type="tel"
                  value={branchForm.phone}
                  onChange={(e) => setBranchForm({ ...branchForm, phone: e.target.value })}
                  placeholder={center.phone || "+91 9845011223"}
                  className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-3 py-2 text-white outline-none focus:border-orange-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddCenterOpen(false)}
                  className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-semibold disabled:opacity-60"
                >
                  {isPending ? "Creating…" : "Create & Switch"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
