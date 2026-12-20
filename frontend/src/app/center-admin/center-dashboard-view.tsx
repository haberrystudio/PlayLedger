"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { withDemoSessions } from "./demo-data";
import Link from "next/link";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { CenterSidebar } from "./components/sidebar";
import { GroupPanel, type GroupRow } from "./components/group-panel";
import { ExpensesPanel } from "./components/expenses-panel";
import { SessionLog } from "./components/session-log";
import { FinancePanel } from "./components/finance-panel";
import type { FloorStation } from "./components/floor-plan-editor";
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
  createGroupBillAction,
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
import { Card, Field, PageHead } from "./components/manage-ui";
import GameArt, { gameColour as colourFor } from "./components/game-art";
import { FloorMap, StateGlyph, type FloorPanelInfo, type MapCard } from "./components/floor-map";
import { FloorPhone } from "./components/floor-phone";
import { useTimeUpAlerts } from "./components/time-alerts";
import { GAME_CATALOG, GAME_CATEGORIES, searchGameTypes, suggestStationName, type GameCategory } from "./components/game-catalog";
import { SessionPanel } from "./components/session-panel";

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

const EMPTY_OPTIM: Record<string, any> = {};

export function CenterDashboardView({ data }: CenterDashboardProps) {
  const router = useRouter();
  const { admin, center, recentSessions, billingSlips } = data;
  // ?demo=1 shows sample live sessions for recordings and sales demos; nothing is saved.
  const demoOn = useSyncExternalStore(
    () => () => {},
    () => new URLSearchParams(window.location.search).get("demo") === "1",
    () => false,
  );
  const [demoBase] = useState(() => Date.now());
  // A tap shows its result at once. The patched station stays on screen until fresh server data replaces it.
  const [optim, setOptim] = useState<{ base: unknown; map: Record<string, any> }>({ base: null, map: {} });
  const liveOptim = optim.base === data ? optim.map : EMPTY_OPTIM;
  const patchStation = (stationId: string, patch: any) =>
    setOptim((o) => ({ base: data, map: { ...(o.base === data ? o.map : {}), [stationId]: patch } }));
  const clearOptim = () => setOptim({ base: null, map: {} });
  const baseStations = useMemo(
    () =>
      Object.keys(liveOptim).length
        ? data.stations.map((s: any) => (liveOptim[s.id] ? { ...s, ...liveOptim[s.id] } : s))
        : data.stations,
    [data.stations, liveOptim],
  );
  const { kpis, stations } = useMemo(
    () => (demoOn ? withDemoSessions(baseStations, data.kpis, demoBase) : { kpis: data.kpis, stations: baseStations }),
    [demoOn, demoBase, baseStations, data.kpis],
  );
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
  const [liveViewMode, setLiveViewMode] = useState<"grid" | "3d">("grid");
  const [nowMs, setNowMs] = useState(() => Date.now());
  // The "sessions need a check" list starts folded so it never pushes the floor off the screen.
  const [attnOpen, setAttnOpen] = useState(false);
  const timeAlerts = useTimeUpAlerts(data.stations, nowMs); // real sessions only, so a demo never beeps
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();
  const [inflight, setInflight] = useState(0);

  // Filters
  const [availabilityFilter, setAvailabilityFilter] = useState<
    "all" | "ready" | "active" | "finishing_soon" | "maintenance"
  >("all");
  const [typeFilter, setTypeFilter] = useState<string>("ALL");
  const [cardLayout, setCardLayout] = useState<"map" | "list">("map");
  // "Still playing" snoozes a long-running session out of the check list for 2 hours (this device only)
  const [snoozed, setSnoozed] = useState<Record<string, number>>({});
  useEffect(() => {
    try {
      setSnoozed(JSON.parse(window.localStorage.getItem("playledger.floor.snooze") ?? "{}"));
    } catch {
      /* unreadable storage: nothing is snoozed */
    }
  }, []);
  const snoozeSession = (sessionId: string) => {
    const next = { ...snoozed, [sessionId]: Date.now() + 2 * 3600 * 1000 };
    setSnoozed(next);
    try {
      window.localStorage.setItem("playledger.floor.snooze", JSON.stringify(next));
    } catch {
      /* private mode: the snooze lasts until reload */
    }
  };
  // on a phone the floor map is drawn as the phone app (floor-phone.tsx), so it stays the default there too
  const [floorFilter, setFloorFilter] = useState<string>("ALL");
  const [zoneFilter, setZoneFilter] = useState<string>("ALL");
  const [gameFilter, setGameFilter] = useState<string>("");

  // Modals & Station Detail Drawer actions
  const [startStation, setStartStation] = useState<FloorStation | null>(null);
  const [startForm, setStartForm] = useState({
    customerName: "",
    customerPhone: "",
    groupName: "",
    durationMinutes: 60,
    sessionMode: "open",
    playerCount: 1,
    extraControllers: 0,
  });
  const [detailSession, setDetailSession] = useState<any | null>(null);
  const [activeSlip, setActiveSlip] = useState<any | null>(null);
  // Group bill: null = closed, otherwise the row ids ticked when it opened.
  const [groupPicked, setGroupPicked] = useState<string[] | null>(null);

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

  // Price by number of players, in rupees as typed (the server keeps paise).
  const [priceTable, setPriceTable] = useState<Record<number, { half: string; hour: string }>>({});
  const priceTableToPaise = () => {
    const out: Record<string, { half: number; hour: number }> = {};
    for (const n of [1, 2, 3, 4, 5, 6]) {
      const row = priceTable[n];
      const half = Number(row?.half);
      const hour = Number(row?.hour);
      if (row && row.half !== "" && row.hour !== "" && half > 0 && hour > 0) out[String(n)] = { half: Math.round(half * 100), hour: Math.round(hour * 100) };
    }
    return out;
  };
  const tableToForm = (t?: Record<string, { half: number; hour: number }> | null) => {
    const out: Record<number, { half: string; hour: string }> = {};
    for (const [k, v] of Object.entries(t || {})) out[Number(k)] = { half: String(v.half / 100), hour: String(v.hour / 100) };
    return out;
  };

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

  // Keep several counter screens in step: reload the server data every 20s while this tab is
  // visible, and as soon as the tab comes back to the front. Client state (forms, filters) is kept.
  const busyRef = useRef(false);
  useEffect(() => {
    busyRef.current = isPending || inflight > 0;
  }, [isPending, inflight]);
  useEffect(() => {
    const refresh = () => {
      // Skip while a click is still being saved: it reloads the data itself.
      if (!document.hidden && !busyRef.current) router.refresh();
    };
    const id = setInterval(refresh, 20000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);

  const notify = (type: "ok" | "err", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4500);
  };

  // Run a tap's server work without freezing the screen. The screen already shows the result;
  // if the server refuses, undo it and say why.
  const fast = (work: () => Promise<void>, undo?: () => void) => {
    setInflight((n) => n + 1);
    void work()
      .catch((err: any) => {
        undo?.();
        clearOptim();
        notify("err", err?.message || "That did not work. Please try again.");
      })
      .finally(() => setInflight((n) => n - 1));
  };
  const isOptimistic = (id: string) => id.startsWith("optimistic-");
  const stationOfSession = (sessionId: string) => stations.find((s: any) => s.sessions?.[0]?.id === sessionId);

  const stationTypes = Array.from(new Set(stations.map((s) => s.stationType)));
  const floorOptions = Array.from(new Set(stations.map((s: any) => s.floorName || "Ground Floor")));
  const zoneOptions = Array.from(new Set(stations.map((s: any) => s.zoneName || "Main Hall")));
  const products = data.products || [];
  const gameColour = (game: string) => colourFor(game, stationTypes);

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
      const hay = `${s.name} ${s.stationType} ${liveSess?.customerName || ""} ${s.specs || ""} ${gamesText}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const handleStartSession = (e: React.FormEvent) => {
    e.preventDefault();
    if (!startStation) return;
    const st = startStation;
    const form = startForm;
    const payload = {
      stationId: st.id,
      customerName: "Walk-in Guest",
      customerPhone: form.customerPhone,
      groupName: form.groupName,
      durationMinutes: form.sessionMode === "open" ? 0 : Number(form.durationMinutes),
      sessionMode: form.sessionMode,
      playerCount: Number(form.playerCount || 1),
      extraControllers: Number(form.extraControllers || 0),
    };
    setStartStation(null);
    setStartForm({
      customerName: "",
      customerPhone: "",
      groupName: "",
      durationMinutes: 60,
      sessionMode: "open",
      playerCount: 1,
      extraControllers: 0,
    });
    patchStation(st.id, {
      status: "occupied",
      sessions: [
        {
          id: `optimistic-${Date.now()}`,
          status: "active",
          startedAt: new Date().toISOString(),
          pausedAt: null,
          totalPausedSeconds: 0,
          customerName: payload.customerName,
          customerPhone: payload.customerPhone,
          groupName: payload.groupName,
          sessionMode: payload.sessionMode,
          durationMinutes: payload.durationMinutes,
          playerCount: payload.playerCount,
          extraControllers: payload.extraControllers,
          hourlyRateInr: st.hourlyRateInr,
          halfHourRateInr: st.halfHourRateInr,
          billingSlip: null,
        },
      ],
    });
    fast(
      async () => {
        await startSessionAction(payload, { quiet: true });
        notify("ok", `Session started on ${st.name}.`);
        router.refresh();
      },
      () => {
        setStartStation(st);
        setStartForm(form);
      },
    );
  };

  const handleExtendSession = (sessionId: string, extraMinutes: number) => {
    if (isOptimistic(sessionId)) return notify("err", "This session is just starting. Try again in a moment.");
    const st = stationOfSession(sessionId);
    const sess = st?.sessions?.[0];
    if (st && sess) patchStation(st.id, { sessions: [{ ...sess, durationMinutes: (sess.durationMinutes || 0) + extraMinutes }] });
    notify("ok", `Extended session by +${extraMinutes} mins.`);
    fast(async () => {
      await extendSessionAction(sessionId, extraMinutes, { quiet: true });
      router.refresh();
    });
  };

  const handleAddController = (sessionId: string) => {
    if (isOptimistic(sessionId)) return notify("err", "This session is just starting. Try again in a moment.");
    const st = stationOfSession(sessionId);
    const sess = st?.sessions?.[0];
    if (st && sess) patchStation(st.id, { sessions: [{ ...sess, extraControllers: (sess.extraControllers || 0) + 1 }] });
    notify("ok", "Added +1 extra controller to session.");
    fast(async () => {
      await addSessionExtraAction(sessionId, { extraControllersDelta: 1 }, { quiet: true });
      router.refresh();
    });
  };

  const handleAddDrink = (sessionId: string, productId: string) => {
    if (!productId) return;
    if (isOptimistic(sessionId)) return notify("err", "This session is just starting. Try again in a moment.");
    notify("ok", "Added item to session & deducted stock.");
    fast(async () => {
      await addSessionExtraAction(sessionId, { productId, quantity: 1 }, { quiet: true });
      router.refresh();
    });
  };

  const handleTransferStation = (sessionId: string, targetStationId: string) => {
    if (!targetStationId) return;
    startTransition(async () => {
      try {
        await transferStationAction(sessionId, { targetStationId });
        setDetailSession(null);
        notify("ok", "Player moved to new station; prior segment rate retained.");
      } catch (err: any) {
        notify("err", err.message);
      }
    });
  };

  const handlePauseSession = (sessionId: string) => {
    if (isOptimistic(sessionId)) return notify("err", "This session is just starting. Try again in a moment.");
    const st = stationOfSession(sessionId);
    const sess = st?.sessions?.[0];
    if (st && sess) patchStation(st.id, { status: "paused", sessions: [{ ...sess, status: "paused", pausedAt: new Date().toISOString() }] });
    fast(async () => {
      await pauseSessionAction(sessionId, { quiet: true });
      notify("ok", "Session paused. Paused duration will be excluded from billing.");
      router.refresh();
    });
  };

  const handleResumeSession = (sessionId: string) => {
    if (isOptimistic(sessionId)) return notify("err", "This session is just starting. Try again in a moment.");
    const st = stationOfSession(sessionId);
    const sess = st?.sessions?.[0];
    if (st && sess) {
      const pausedFor = sess.pausedAt ? Math.max(0, Math.floor((Date.now() - new Date(sess.pausedAt).getTime()) / 1000)) : 0;
      patchStation(st.id, {
        status: "occupied",
        sessions: [{ ...sess, status: "active", pausedAt: null, totalPausedSeconds: (sess.totalPausedSeconds || 0) + pausedFor }],
      });
    }
    fast(async () => {
      await resumeSessionAction(sessionId, { quiet: true });
      notify("ok", "Session resumed.");
      router.refresh();
    });
  };

  // group names that are still open: playing now, or finished and not paid
  const runningGroups: string[] = [
    ...new Set<string>(
      [
        ...stations.map((s: any) => s.sessions?.[0]?.groupName),
        ...billingSlips.filter((b: any) => b.paymentStatus === "awaiting_payment" || b.paymentStatus === "unpaid").map((b: any) => b.session?.groupName),
      ].filter(Boolean) as string[],
    ),
  ];

  const groupRows = (): GroupRow[] => [
    ...stations
      .filter((s: any) => s.sessions?.[0] && (s.status === "occupied" || s.status === "paused"))
      .map((s: any): GroupRow => {
        const sess = s.sessions[0];
        const secs = computeLiveTimers(sess, nowMs).activeSeconds;
        const people = s.perPlayerPricing ? Math.max(1, sess.playerCount ?? 1) : 1;
        const controllers = (Math.max(0, sess.extraControllers ?? 0) * ((center as any).extraControllerRatePaise ?? 5000) * Math.max(1, Math.ceil(secs / 3600))) / 100;
        const items = (sess.billingSlip?.items ?? []).reduce((sum: number, it: any) => sum + it.totalPaise, 0) / 100;
        return {
          id: sess.id,
          kind: "running",
          station: s.name,
          who: sess.customerName,
          group: sess.groupName ?? "",
          amountInr: Math.round(estimateInr(secs, sess.hourlyRateInr, sess.halfHourRateInr, center.billingRule) * people + controllers + items),
        };
      }),
    ...billingSlips
      .filter((b: any) => (b.paymentStatus === "awaiting_payment" || b.paymentStatus === "unpaid") && b.billType !== "group")
      .map((b: any): GroupRow => ({ id: b.id, kind: "waiting", station: b.stationName, who: b.customerName, group: b.session?.groupName ?? "", amountInr: b.totalPaise / 100 })),
  ];

  const handleStopSession = (sessionId: string) => {
    if (isOptimistic(sessionId)) return notify("err", "This session is just starting. Try again in a moment.");
    const st = stationOfSession(sessionId);
    if (st) patchStation(st.id, { status: "ready", sessions: [] });
    setDetailSession(null);
    fast(async () => {
      const res = await stopSessionAction(sessionId, { quiet: true });
      if (res?.billingSlip) setActiveSlip(res.billingSlip);
      notify("ok", "Session stopped & Billing Slip issued.");
      router.refresh();
    });
  };

  // ---- the floor view (desktop board and phone app share these) ----
  const unpaidSlips = billingSlips.filter((b: any) => b.paymentStatus === "awaiting_payment" || b.paymentStatus === "unpaid");
  const dueByStation = new Map<string, number>();
  for (const b of unpaidSlips) dueByStation.set(b.stationName, (dueByStation.get(b.stationName) ?? 0) + b.totalPaise / 100);
  const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

  const stationCard = (st: any): MapCard => {
    const words: Record<string, string> = { over: "Time up", occupied: "Playing", paused: "Paused", ready: "Free", maintenance: "Repair" };
    const sess = st.sessions?.[0];
    if (!sess) {
      if (st.status === "maintenance") return { tone: "pay", state: st.status, word: "Repair", tt: "Repair", ta: "Not in use" };
      const due = dueByStation.get(st.name) ?? 0;
      // a bill is waiting, but the station is already free for the next players, so it stays startable
      if (st.status === "ready" && due > 0) return { tone: "free", due: true, state: st.status, word: "Free", tt: "Free", ta: `${inr(due)} to collect`, amount: inr(due) };
      return { tone: "free", state: st.status, word: words[st.status] ?? st.status, tt: "Free", ta: "Ready to play" };
    }
    const timers = computeLiveTimers(sess, nowMs);
    const limit = sess.sessionMode !== "open" && sess.durationMinutes > 0 ? sess.durationMinutes * 60 : null;
    const left = limit !== null ? limit - timers.activeSeconds : null;
    const state: string = st.status === "occupied" && left !== null && left <= 0 ? "over" : st.status;
    const amount = inr(estimateInr(timers.activeSeconds, sess.hourlyRateInr, sess.halfHourRateInr, center.billingRule));
    const time = state === "over" ? `+${formatDuration(-(left ?? 0))}` : formatDuration(left ?? timers.activeSeconds);
    return {
      tone: state === "paused" ? "pay" : "run",
      paused: state === "paused",
      over: state === "over",
      state,
      word: words[state] ?? state,
      time,
      timeLabel: state === "over" ? "Over" : left !== null ? "Left" : "Played",
      progress: limit !== null ? timers.activeSeconds / limit : undefined,
      amount,
      tt: time,
      ta: state === "paused" ? `Paused, ${amount} so far` : state === "over" ? `Time up, ${amount} so far` : `${amount} so far`,
    };
  };
  const floorCards = stations.map((st: any) => stationCard(st).tone);
  const floorPanel: FloorPanelInfo = {
    title: center.name,
    subtitle: [center.district, center.state].filter(Boolean).join(", ") || "Live floor",
    collect: inr(unpaidSlips.reduce((sum: number, b: any) => sum + b.totalPaise / 100, 0)),
    today: inr(Number(kpis.todayRevenueInr) || 0),
    run: floorCards.filter((t) => t === "run").length,
    free: floorCards.filter((t) => t === "free").length,
    pay: unpaidSlips.length,
    feed: toast?.text,
    bills: kpis.unpaidSlipsCount,
    onOpenBills: () => setActiveNav("Dues"),
  };
  const collectStation = (st: any) => {
    const slip = unpaidSlips.find((b: any) => b.stationName === st.name);
    if (slip) setActiveSlip(slip);
  };

  // End the picked running sessions, then merge every picked bill into one.
  const handleGroupBill = (rowIds: string[], payer: string) => {
    startTransition(async () => {
      const billIds: string[] = [];
      let last: any = null;
      try {
        for (const id of rowIds) {
          if (stations.some((s: any) => s.sessions?.[0]?.id === id)) {
            const res = await stopSessionAction(id);
            if (res?.billingSlip && res.billingSlip.paymentStatus !== "paid") {
              last = res.billingSlip;
              billIds.push(res.billingSlip.id);
            }
          } else {
            billIds.push(id);
          }
        }
        if (billIds.length > 1) {
          setActiveSlip(await createGroupBillAction({ billIds, groupName: payer ? `${payer} (Group)` : undefined }));
        } else if ((last ??= billingSlips.find((b: any) => b.id === billIds[0]))) {
          setActiveSlip(last);
        }
        notify("ok", "Group bill ready.");
      } catch {
        notify("err", "Could not make the group bill. Any ended sessions are waiting in Bills.");
      } finally {
        setGroupPicked(null);
        setDetailSession(null);
      }
    });
  };

  const handleSettleSlip = async (slipId: string, method: string) => {
    const before = activeSlip;
    if (before && before.id === slipId) setActiveSlip({ ...before, paymentStatus: "paid", paymentMethod: method });
    fast(
      async () => {
        const settled = await settleSlipAction(slipId, method, { quiet: true });
        setActiveSlip(settled);
        notify("ok", `Billing Slip ${settled.slipNumber} settled via ${method.toUpperCase()}.`);
        router.refresh();
      },
      () => setActiveSlip(before),
    );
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
            playerPriceTable: Object.keys(priceTableToPaise()).length ? priceTableToPaise() : null,
          });
          notify("ok", `Updated ${stationForm.name}.`);
        } else {
          await createStationAction({
            name: stationForm.name,
            stationType: stationForm.stationType,
            hourlyRateInr: Number(stationForm.hourlyRateInr),
            halfHourRateInr: Number(stationForm.halfHourRateInr),
            specs: stationForm.specs,
            ...(Object.keys(priceTableToPaise()).length ? { playerPriceTable: priceTableToPaise() } : {}),
          });
          notify("ok", `Created station ${stationForm.name} (${stationForm.stationType}).`);
        }
        setIsStationModalOpen(false);
        setEditingStation(null);
        setPriceTable({});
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

  const [typeQuery, setTypeQuery] = useState("");
  const [typeCategory, setTypeCategory] = useState<GameCategory | "All">("All");
  const visibleTypes = searchGameTypes(typeQuery).filter((g) => typeCategory === "All" || g.category === typeCategory);

  // Picking a game type fills in its usual prices and specs. A name is suggested only for new stations.
  const applyTypePreset = (presetType: string) => {
    const game = GAME_CATALOG.find((g) => g.type === presetType);
    setStationForm((prev) => ({
      ...prev,
      stationType: presetType,
      ...(game
        ? {
            hourlyRateInr: game.hourlyInr,
            halfHourRateInr: game.halfHourInr,
            specs: game.specs,
            name:
              !editingStation && (!prev.name.trim() || prev.name === suggestStationName(GAME_CATALOG.find((g) => g.type === prev.stationType), prev.stationType, stations.map((s: any) => s.name)))
                ? suggestStationName(game, presetType, stations.map((s: any) => s.name))
                : prev.name,
          }
        : {}),
    }));
  };

  return (
    <div className="dashboard-container lx">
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
            {(isPending || inflight > 0) && (
              <>
                <span className="text-[11px] text-orange-400 font-medium animate-pulse">Saving...</span>
                <div className="lx-busy" role="progressbar" aria-label="Saving" />
              </>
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
            <div className="lx-floor" data-view={liveViewMode} data-layout={cardLayout}>
              <div className="lx-head">
                <div className="min-w-0">
                  <h1>{center.name || "Live floor"}</h1>
                  <ul className="lx-stats" aria-label="Floor summary">
                    <li data-tone="free"><StateGlyph state="ready" /><b>{kpis.readyStations}</b> free</li>
                    <li data-tone="playing"><StateGlyph state="occupied" /><b>{kpis.occupiedStations}</b> playing</li>
                    {kpis.pausedStations > 0 && <li data-tone="paused"><StateGlyph state="paused" /><b>{kpis.pausedStations}</b> paused</li>}
                    <li data-tone="money"><b>₹{Number(kpis.todayRevenueInr).toLocaleString("en-IN")}</b> today</li>
                  </ul>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="period-toggle" role="group" aria-label="Floor view">
                    {(
                      [
                        ["grid", "map", "Floor map"],
                        ["grid", "list", "List"],
                        ["3d", null, "3D view"],
                      ] as const
                    ).map(([mode, layout, label]) => {
                      const on = liveViewMode === mode && (layout === null || cardLayout === layout);
                      return (
                        <button
                          key={label}
                          type="button"
                          aria-pressed={on}
                          onClick={() => {
                            setLiveViewMode(mode);
                            if (layout) setCardLayout(layout);
                          }}
                          className={`period-toggle-btn ${on ? "period-toggle-active" : ""}`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    className="lx-group-btn"
                    aria-pressed={timeAlerts.enabled}
                    title="Beep and notify when a booked session runs out of time"
                    onClick={() => void timeAlerts.toggle()}
                  >
                    {timeAlerts.enabled ? "Alerts on" : "Alerts off"}
                  </button>
                  {groupRows().length > 1 && (
                    <button type="button" className="lx-group-btn" onClick={() => setGroupPicked([])}>
                      Group bill
                    </button>
                  )}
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
                <div className="lx-due">
                  <p>
                    <strong>{kpis.unpaidSlipsCount} bill{kpis.unpaidSlipsCount > 1 ? "s" : ""} awaiting payment</strong>
                    <span>Stations are already released for the next players.</span>
                  </p>
                  <button type="button" onClick={() => setActiveNav("Dues")}>
                    Open bills
                  </button>
                </div>
              )}

              {/* CHECK THESE: booked time is up, or a session has been open so long it may be forgotten */}
              {(() => {
                const LONG_SECONDS = 8 * 3600;
                const span = (s: number) => (s >= 86400 ? `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`);
                type CheckRow = { st: any; sess: any; kind: "over" | "long"; weight: number; text: string };
                const check = stations
                  .flatMap((st: any): CheckRow[] => {
                    const sess = st.sessions?.[0];
                    if (!sess || sess.demo || (st.status !== "occupied" && st.status !== "paused")) return []; // sample sessions never raise a check
                    const timers = computeLiveTimers(sess, nowMs);
                    const booked = sess.sessionMode !== "open" && sess.durationMinutes > 0;
                    const over = booked && st.status === "occupied" ? timers.activeSeconds - sess.durationMinutes * 60 : 0;
                    if (over > 0) return [{ st, sess, kind: "over" as const, weight: over + LONG_SECONDS * 100, text: `Over booked time by ${span(over)}` }];
                    if (timers.wallSeconds >= LONG_SECONDS && !((snoozed[sess.id] ?? 0) > nowMs)) {
                      const verb = st.status === "paused" ? "Paused, open for" : "Running";
                      return [{ st, sess, kind: "long" as const, weight: timers.wallSeconds, text: `${verb} ${span(timers.wallSeconds)}, please check` }];
                    }
                    return [];
                  })
                  .sort((a: any, b: any) => b.weight - a.weight);
                if (check.length === 0) return null;
                return (
                  <section className="lx-attn" aria-label="Sessions to check">
                    <h2>
                      <button type="button" className="lx-attn-toggle" aria-expanded={attnOpen} onClick={() => setAttnOpen((v) => !v)}>
                        <StateGlyph state="over" />
                        <span>{check.length} {check.length === 1 ? "session needs" : "sessions need"} a check</span>
                        <small>
                          {check.slice(0, 4).map((c: any) => c.st.name).join(", ")}
                          {check.length > 4 ? ` +${check.length - 4}` : ""}
                        </small>
                        <i aria-hidden="true" />
                      </button>
                    </h2>
                    {attnOpen && <ul>
                      {check.map(({ st, sess, kind, text }: any) => (
                        <li key={st.id}>
                          <strong>{st.name}</strong>
                          <span>{text}</span>
                          {kind === "long" ? (
                            <button type="button" onClick={() => snoozeSession(sess.id)}>Still playing</button>
                          ) : (
                            <button type="button" onClick={() => setDetailSession({ ...sess, station: st })}>Open</button>
                          )}
                          <button type="button" data-kind="main" disabled={isPending} onClick={() => (st.status === "paused" ? setDetailSession({ ...sess, station: st }) : handleStopSession(sess.id))}>
                            {st.status === "paused" ? "Open to end" : "End & bill"}
                          </button>
                        </li>
                      ))}
                    </ul>}
                  </section>
                );
              })()}

              {/* FILTERS */}
              <div className="lx-filters flex flex-wrap items-center justify-between gap-2 mb-4">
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
                    placeholder="Search station, player or game"
                    aria-label="Search station, player or game"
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
                  onSavePlan={async (payload) => {
                    try {
                      await saveFloorPlanAction(payload);
                      notify("ok", "Station positions saved.");
                      return true;
                    } catch (err: any) {
                      notify("err", err.message);
                      return false;
                    }
                  }}
                  stations={stations}
                  floorPlan={center.floorPlan}
                  venueName={center.name || "Arena"}
                  onStationClick={(st) => {
                    if (st.status === "ready") setStartStation(st);
                    else if (st.sessions?.[0]) setDetailSession({ ...st.sessions[0], station: st });
                  }}
                />
              ) : cardLayout === "list" && filteredStations.length === 0 ? (
                <div className="panel-card text-center py-10 text-zinc-400 text-xs">
                  No stations match these filters.
                </div>
              ) : (
                <>
                {cardLayout === "list" && (
                <>
                <nav className="lx-games" aria-label="Games">
                  {["ALL", ...stationTypes].map((tp) => {
                    const own = stations.filter((x: any) => tp === "ALL" || x.stationType === tp);
                    const free = own.filter((x: any) => x.status === "ready").length;
                    return (
                      <button key={tp} type="button" aria-pressed={typeFilter === tp} onClick={() => setTypeFilter(tp)} style={{ "--game": gameColour(tp) } as import("react").CSSProperties}>
                        <strong>{tp === "ALL" ? "All" : tp}</strong>
                        <span>{free} free</span>
                      </button>
                    );
                  })}
                </nav>
                <p className="lx-key" aria-label="What the card colours mean">
                  <span data-state="ready"><StateGlyph state="ready" />Free</span>
                  <span data-state="occupied"><StateGlyph state="occupied" />Playing</span>
                  <span data-state="over"><StateGlyph state="over" />Time over</span>
                  <span data-state="paused"><StateGlyph state="paused" />Paused</span>
                </p>
                </>
                )}
                {cardLayout === "map" ? (
                  <>
                    <div className="lf-desk">
                      <FloorMap
                        stations={stations}
                        floorPlan={center.floorPlan}
                        layoutKey={center.id}
                        panel={floorPanel}
                        card={stationCard}
                        onPick={(st: any) => {
                          if (st.status === "ready") setStartStation(st);
                          else if (st.status === "maintenance") handleToggleMaintenance(st);
                          else if (st.sessions?.[0]) setDetailSession({ ...st.sessions[0], station: st });
                        }}
                      />
                    </div>
                    <FloorPhone
                      stations={stations}
                      card={stationCard}
                      panel={floorPanel}
                      products={products}
                      busy={isPending}
                      onStart={(st) => setStartStation(st)}
                      onStop={handleStopSession}
                      onResume={handleResumeSession}
                      onAddItem={handleAddDrink}
                      onCollect={collectStation}
                    />
                  </>
                ) : (
                <ul className="lx-tiles lx-simple">
                  {[...filteredStations]
                    // fixed places: a card never jumps when its state changes
                    .sort((x: any, y: any) => x.stationType.localeCompare(y.stationType) || x.name.localeCompare(y.name, undefined, { numeric: true }))
                    .map((st: any) => {
                      const sess = st.sessions?.[0];
                      const timers = sess ? computeLiveTimers(sess, nowMs) : null;
                      const limit = sess && sess.sessionMode !== "open" && sess.durationMinutes > 0 ? sess.durationMinutes * 60 : null;
                      const left = limit !== null && timers ? limit - timers.activeSeconds : null;
                      const state: string = st.status === "occupied" && left !== null && left <= 0 ? "over" : st.status;
                      const charge = sess && timers
                        ? estimateInr(timers.activeSeconds, sess.hourlyRateInr, sess.halfHourRateInr, center.billingRule)
                        : null;
                      const words: Record<string, string> = { over: "Time up", occupied: "Playing", paused: "Paused", ready: "Free", maintenance: "Repair" };
                      return (
                        <li key={st.id} data-state={state}>
                          <div className="lx-tile-top">
                            {sess ? (
                              <button type="button" onClick={() => setDetailSession({ ...sess, station: st })}>
                                {st.name}
                              </button>
                            ) : (
                              <strong>{st.name}</strong>
                            )}
                            <span><StateGlyph state={state} />{words[state] ?? state}</span>
                          </div>
                          <div className="lx-tile-time">
                            {!timers ? (
                              <b>₹{st.hourlyRateInr}<small> / hour</small></b>
                            ) : (
                              <>
                                <b>{state === "over" ? `+${formatDuration(-(left ?? 0))}` : formatDuration(left !== null ? left : timers.activeSeconds)}</b>
                                {charge !== null && <small>₹{charge.toLocaleString("en-IN")}</small>}
                              </>
                            )}
                          </div>
                          <div className="lx-tile-act">
                            {st.status === "ready" && (
                              <button type="button" data-kind="main" onClick={() => setStartStation(st)}>Start</button>
                            )}
                            {st.status === "occupied" && sess && (
                              <button type="button" data-kind="main" disabled={isPending} onClick={() => handleStopSession(sess.id)}>End & bill</button>
                            )}
                            {st.status === "paused" && sess && (
                              <button type="button" data-kind="main" disabled={isPending} onClick={() => handleResumeSession(sess.id)}>Resume</button>
                            )}
                            {st.status === "maintenance" && (
                              <button type="button" disabled={isPending} onClick={() => handleToggleMaintenance(st)}>Restore</button>
                            )}
                          </div>
                        </li>
                      );
                    })}
                </ul>
                )}
                </>
              )}
            </div>
          )}

          {/* ========================================================= */}
          {/* 2. COUNTER POS (BILLS, SPLIT TENDER, SHOP SALES) */}
          {/* ========================================================= */}
          {["Counter POS", "Counter Sales", "Dues"].includes(activeNav) && (
            <CounterPosPanel
              key={activeNav}
              startOn={activeNav === "Counter Sales" ? "shop" : activeNav === "Dues" ? "due" : undefined}
              bills={billingSlips}
              stations={stations}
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
          {activeNav === "Expenses" && <ExpensesPanel onNotify={notify} />}

          {activeNav === "Session Log" && <SessionLog sessions={recentSessions || []} />}

          {activeNav === "Finance" && (
            <FinancePanel center={center} centers={centers} maxCenters={maxCenters} onNotify={notify} />
          )}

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
            <div>
              <PageHead title="Stations & prices" hint={`${stations.length} stations. Press Edit to change a name or price.`}>
                <button
                  type="button"
                  onClick={() => {
                    setEditingStation(null);
                    setPriceTable({});
                    setStationForm({ name: "", stationType: "PS5", hourlyRateInr: 240, halfHourRateInr: 140, specs: "" });
                    setIsStationModalOpen(true);
                  }}
                  className="mg-btn is-main"
                >
                  Add station
                </button>
              </PageHead>

              {Array.from(new Set<string>(stations.map((x: any) => x.stationType))).map((type) => (
                <section key={type} className="mg-group" style={{ ["--game" as string]: gameColour(type) }}>
                  <h2>
                    <i className="mg-pic">
                      <GameArt type={type} />
                    </i>
                    {type}
                    <span>{stations.filter((x: any) => x.stationType === type).length}</span>
                  </h2>
                  <ul className="mg-tiles">
                    {stations
                      .filter((x: any) => x.stationType === type)
                      .map((st: any) => (
                        <li key={st.id} data-off={st.status === "maintenance" ? "" : undefined}>
                          <div className="mg-tile-top">
                            <div>
                              <b>{st.name}</b>
                              <span>
                                {st.status === "ready" ? "Free" : st.status === "occupied" ? "Playing" : st.status === "paused" ? "Paused" : "Not in use"}
                                {st.specs ? ` · ${st.specs}` : ""}
                              </span>
                            </div>
                            <strong>
                              ₹{st.hourlyRateInr}
                              <small>1 hour</small>
                              <small>₹{st.halfHourRateInr} for 30 min</small>
                            </strong>
                          </div>
                          <div className="mg-acts">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingStation(st);
                                setPriceTable(tableToForm((st as any).playerPriceTable));
                                setStationForm({
                                  name: st.name,
                                  stationType: st.stationType,
                                  hourlyRateInr: st.hourlyRateInr,
                                  halfHourRateInr: st.halfHourRateInr,
                                  specs: st.specs || "",
                                });
                                setIsStationModalOpen(true);
                              }}
                              className="mg-btn"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={isPending || ["occupied", "paused"].includes(st.status)}
                              onClick={() => handleToggleMaintenance(st)}
                              className="mg-btn"
                            >
                              {st.status === "maintenance" ? "Use again" : "Stop using"}
                            </button>
                            <button
                              type="button"
                              disabled={isPending || ["occupied", "paused"].includes(st.status)}
                              onClick={() => handleDeleteStation(st)}
                              className="mg-btn is-bad"
                            >
                              Delete
                            </button>
                          </div>
                        </li>
                      ))}
                  </ul>
                </section>
              ))}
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
            <div className="mg-narrow">
              <PageHead title="Center settings" hint="Your center's details, hours and tax." />
              <form onSubmit={handleSaveSettings}>
                <Card title="Your center">
                  <div className="mg-form">
                    <Field label="Center name" wide>
                      <input type="text" required value={settingsForm.name} onChange={(e) => setSettingsForm({ ...settingsForm, name: e.target.value })} />
                    </Field>
                    <Field label="Address" wide>
                      <input type="text" value={settingsForm.address} onChange={(e) => setSettingsForm({ ...settingsForm, address: e.target.value })} />
                    </Field>
                    <Field label="Phone">
                      <input type="text" value={settingsForm.phone} onChange={(e) => setSettingsForm({ ...settingsForm, phone: e.target.value })} />
                    </Field>
                    <Field label="Email">
                      <input type="email" value={settingsForm.email} onChange={(e) => setSettingsForm({ ...settingsForm, email: e.target.value })} />
                    </Field>
                  </div>
                </Card>
                <Card title="Hours and billing">
                  <div className="mg-form">
                    <Field label="Opens at">
                      <input type="time" value={settingsForm.openingTime} onChange={(e) => setSettingsForm({ ...settingsForm, openingTime: e.target.value })} />
                    </Field>
                    <Field label="Closes at">
                      <input type="time" value={settingsForm.closingTime} onChange={(e) => setSettingsForm({ ...settingsForm, closingTime: e.target.value })} />
                    </Field>
                    <Field label="GST / tax %">
                      <input type="number" min={0} max={28} value={settingsForm.taxRatePercent} onChange={(e) => setSettingsForm({ ...settingsForm, taxRatePercent: Number(e.target.value) })} />
                    </Field>
                    <Field label="Charge by (paused time is never charged)" wide>
                      <select value={settingsForm.billingRule} onChange={(e) => setSettingsForm({ ...settingsForm, billingRule: e.target.value })}>
                        <option value="slab_30m">30-minute and 1-hour prices</option>
                        <option value="pro_rata">Exact time played</option>
                      </select>
                    </Field>
                  </div>
                </Card>
                <div className="mg-save">
                  <button type="submit" disabled={isPending} className="mg-btn is-main">
                    {isPending ? "Saving..." : "Save settings"}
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
          <div className="bg-[#141312] border border-zinc-800 rounded-2xl w-full max-w-md p-6 shadow-2xl text-xs">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-zinc-800">
              <div>
                <h2 className="text-base font-bold text-white">Start Session</h2>
                <p className="text-[11px] text-orange-400">
                  {startStation.name} ({startStation.stationType}) •{" "}
                  {(() => {
                    const table = (startStation as any).playerPriceTable as Record<string, { half: number; hour: number }> | null | undefined;
                    const keys = Object.keys(table || {}).map(Number);
                    const row = table && keys.length ? table[String(Number(startForm.playerCount))] ?? table[String(Math.max(...keys))] : null;
                    return row
                      ? `${startForm.playerCount} player${Number(startForm.playerCount) > 1 ? "s" : ""}: ₹${row.half / 100}/30m • ₹${row.hour / 100}/hr`
                      : `₹${startStation.halfHourRateInr}/30m • ₹${startStation.hourlyRateInr}/hr`;
                  })()}
                </p>
              </div>
              <button type="button" onClick={() => setStartStation(null)} className="text-zinc-400 hover:text-white text-sm">✕</button>
            </div>
            <form onSubmit={handleStartSession} className="space-y-3">
              <div>
                <label className="text-zinc-300 font-medium block mb-1.5">How long?</label>
                <div className="grid grid-cols-5 gap-2">
                  {[0, 30, 60, 90, 120].map((m) => {
                    const on = m === 0 ? startForm.sessionMode === "open" : startForm.sessionMode !== "open" && Number(startForm.durationMinutes) === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() =>
                          setStartForm({ ...startForm, sessionMode: m === 0 ? "open" : "countdown", durationMinutes: m === 0 ? startForm.durationMinutes : m })
                        }
                        className={`rounded-lg border py-2.5 font-semibold transition-colors ${
                          on ? "border-orange-500 bg-orange-500 text-white" : "border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-600"
                        }`}
                      >
                        {m === 0 ? "Open" : m === 30 ? "30 min" : m === 60 ? "1 hr" : m === 90 ? "1.5 hr" : "2 hr"}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-[11px] text-zinc-500">
                  {startForm.sessionMode === "open" ? "No time limit. You end it when the players finish." : "The timer counts down and tells you when time is up."}
                </p>
              </div>
                <div>
                  <label className="text-zinc-300 font-medium block mb-1.5">How many players?</label>
                  <div className="grid grid-cols-4 gap-2">
                    {[1, 2, 3, 4].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setStartForm({ ...startForm, playerCount: n })}
                        className={`rounded-lg border py-2.5 font-semibold transition-colors ${
                          Number(startForm.playerCount) === n ? "border-orange-500 bg-orange-500 text-white" : "border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-600"
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
              <div>
                <label className="text-zinc-300 font-medium block mb-1" htmlFor="start-group">Group (optional)</label>
                <input
                  id="start-group"
                  type="text"
                  maxLength={60}
                  value={startForm.groupName}
                  onChange={(e) => setStartForm({ ...startForm, groupName: e.target.value })}
                  placeholder="e.g. Rahul and friends"
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white"
                />
                {runningGroups.length > 0 && (
                  <div className="lx-group-chips">
                    {runningGroups.map((g) => (
                      <button key={g} type="button" aria-pressed={startForm.groupName === g} onClick={() => setStartForm({ ...startForm, groupName: startForm.groupName === g ? "" : g })}>
                        {g}
                      </button>
                    ))}
                  </div>
                )}
                <p className="text-[11px] text-zinc-500 mt-1">Give stations the same group to bill them together.</p>
              </div>
              <details className="rounded-lg border border-zinc-800 bg-zinc-900/50 px-3 py-2">
                <summary className="cursor-pointer text-zinc-400 font-medium">More options</summary>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-zinc-300 font-medium block mb-1">Minutes</label>
                    <input
                      type="number"
                      min={5}
                      step={5}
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
                    <label className="text-zinc-300 font-medium block mb-1">Extra controllers</label>
                    <input
                      type="number"
                      min={0}
                      max={6}
                      value={startForm.extraControllers}
                      onChange={(e) => setStartForm({ ...startForm, extraControllers: Number(e.target.value) })}
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white"
                    />
                  </div>
                  <div>
                    <label className="text-zinc-300 font-medium block mb-1">Phone (optional)</label>
                    <input
                      type="text"
                      value={startForm.customerPhone}
                      onChange={(e) => setStartForm({ ...startForm, customerPhone: e.target.value })}
                      placeholder="98XXXXXXXX"
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white"
                    />
                  </div>
                </div>
              </details>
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
          <div className="bg-[#141312] border border-zinc-800 rounded-2xl w-full max-w-xl max-h-[92vh] overflow-y-auto p-6 shadow-2xl text-xs">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-zinc-800">
              <h2 className="text-base font-bold text-white">
                {editingStation ? `Edit ${editingStation.name}` : "Add a station"}
              </h2>
              <button type="button" onClick={() => setIsStationModalOpen(false)} className="text-zinc-400 hover:text-white text-sm">✕</button>
            </div>
            <form onSubmit={handleSaveStation} className="space-y-3">
              <div>
                <label className="text-zinc-300 font-medium block mb-1.5">What are you adding?</label>
                <input
                  type="search"
                  value={typeQuery}
                  onChange={(e) => setTypeQuery(e.target.value)}
                  placeholder="Search: carrom, darts, badminton, bowling…"
                  aria-label="Search game types"
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white mb-2"
                />
                <div className="lx-type-cats" role="tablist" aria-label="Game categories">
                  {(["All", ...GAME_CATEGORIES] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      role="tab"
                      aria-selected={typeCategory === c}
                      onClick={() => setTypeCategory(c)}
                      className="lx-type-cat"
                    >
                      {c}
                    </button>
                  ))}
                </div>
                <div className="lx-type-grid" role="listbox" aria-label="Game types">
                  {visibleTypes.map((g) => (
                    <button
                      key={g.type}
                      type="button"
                      role="option"
                      aria-selected={stationForm.stationType === g.type}
                      onClick={() => applyTypePreset(g.type)}
                      className="lx-type-card"
                    >
                      <span className="lx-type-art" aria-hidden="true"><GameArt type={g.type} /></span>
                      <span className="lx-type-name">{g.type}</span>
                    </button>
                  ))}
                  {visibleTypes.length === 0 && (
                    <p className="lx-type-empty">No match. Type your own name in “Custom Type” below.</p>
                  )}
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
              <details className="rounded-lg border border-zinc-800 bg-zinc-900/50 px-3 py-2" open={Object.keys(priceTable).length > 0}>
                <summary className="cursor-pointer text-zinc-300 font-medium">Price by number of players (optional)</summary>
                <p className="mt-2 text-[11px] text-zinc-500">
                  For stations like PS5 where 2 players cost more than 1. Leave a row empty to use the prices above. Example: 1 player ₹60 per 30 min, 2 players ₹100.
                </p>
                <div className="mt-2 grid grid-cols-[64px_1fr_1fr] gap-2 items-center text-[11px] text-zinc-400">
                  <span />
                  <span>30 min (₹)</span>
                  <span>1 hour (₹)</span>
                  {[1, 2, 3, 4].map((n) => (
                    <div key={n} className="contents">
                      <span className="text-zinc-300 font-medium">{n} player{n > 1 ? "s" : ""}</span>
                      <input
                        type="number"
                        min={0}
                        value={priceTable[n]?.half ?? ""}
                        onChange={(e) => setPriceTable({ ...priceTable, [n]: { half: e.target.value, hour: priceTable[n]?.hour ?? "" } })}
                        className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2 text-white"
                      />
                      <input
                        type="number"
                        min={0}
                        value={priceTable[n]?.hour ?? ""}
                        onChange={(e) => setPriceTable({ ...priceTable, [n]: { half: priceTable[n]?.half ?? "", hour: e.target.value } })}
                        className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2 text-white"
                      />
                    </div>
                  ))}
                </div>
              </details>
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

      {/* MODAL: GROUP BILL */}
      {groupPicked && (
        <GroupPanel
          rows={groupRows()}
          picked={groupPicked}
          isPending={isPending}
          onClose={() => setGroupPicked(null)}
          onConfirm={handleGroupBill}
        />
      )}

      {/* MODAL: SESSION DETAILS */}
      {detailSession && (() => {
        // read the live copy, so added items and extra time show at once
        const station = stations.find((s: any) => s.sessions?.[0]?.id === detailSession.id);
        if (!station || (station.sessions?.[0] as any)?.demo) return null; // sample sessions have no bill to open
        const sess: any = station.sessions?.[0];
        const timers = computeLiveTimers(sess, nowMs);
        const limit = sess.sessionMode !== "open" && sess.durationMinutes > 0 ? sess.durationMinutes * 60 : null;
        const left = limit !== null ? limit - timers.activeSeconds : null;
        const state: string = station.status === "occupied" && left !== null && left <= 0 ? "over" : station.status;
        const people = (station as any).perPlayerPricing ? Math.max(1, sess.playerCount ?? 1) : 1;
        const controllers = Math.max(0, sess.extraControllers ?? 0);
        const hours = Math.max(1, Math.ceil(timers.activeSeconds / 3600));
        const close = () => setDetailSession(null);
        return (
          <SessionPanel
            stationName={station.name}
            customerName={sess.customerName}
            groupName={sess.groupName}
            startedAt={sess.startedAt}
            state={state}
            seconds={left !== null ? Math.abs(left) : timers.activeSeconds}
            timeLabel={state === "over" ? "Over time" : left !== null ? "Time left" : "Played"}
            playInr={estimateInr(timers.activeSeconds, sess.hourlyRateInr, sess.halfHourRateInr, center.billingRule) * people}
            controllers={controllers}
            controllerInr={(controllers * ((center as any).extraControllerRatePaise ?? 5000) * hours) / 100}
            items={sess.billingSlip?.items ?? []}
            products={products}
            freeStations={stations.filter((s: any) => s.status === "ready")}
            canExtend={limit !== null}
            isPending={isPending}
            onClose={close}
            onExtend={() => handleExtendSession(sess.id, 30)}
            onAddController={() => handleAddController(sess.id)}
            onAddProduct={(id) => handleAddDrink(sess.id, id)}
            onPause={() => handlePauseSession(sess.id)}
            onResume={() => handleResumeSession(sess.id)}
            onMove={(id) => handleTransferStation(sess.id, id)}
            onEnd={() => handleStopSession(sess.id)}
            onGroup={() => {
              // same player name on other stations is very likely the same group
              const name = String(sess.customerName || "").trim().toLowerCase();
              const group = String(sess.groupName || "").toLowerCase();
              const mates = groupRows().filter((r) =>
                r.id === sess.id || (group ? r.group.toLowerCase() === group : !!name && name !== "walk-in guest" && r.who.trim().toLowerCase() === name),
              );
              setDetailSession(null);
              setGroupPicked(mates.map((r) => r.id));
            }}
          />
        );
      })()}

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
          <div className="w-full max-w-md bg-[#161514] border border-zinc-800 rounded-2xl p-5 text-white shadow-2xl">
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
