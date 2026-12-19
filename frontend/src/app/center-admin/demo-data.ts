// Demo mode: open the dashboard with ?demo=1 and some free stations show sample live sessions,
// so a screen recording or a sales demo looks busy. It only changes what this browser shows:
// nothing is written to the database, and the sample sessions cannot be opened or billed.

import type { FloorStation } from "./components/floor-plan-editor";

const MIN = 60_000;

type Plan = { status: "occupied" | "paused"; mode: "timed" | "open"; minutes?: number; startedAgo: number; pausedAgo?: number } | null;

// Applied in order to the stations that are free; null leaves a station free.
const PLAN: Plan[] = [
  { status: "occupied", mode: "timed", minutes: 60, startedAgo: 24 },
  { status: "occupied", mode: "open", startedAgo: 51 },
  { status: "occupied", mode: "timed", minutes: 30, startedAgo: 38 }, // booked time already over
  null,
  { status: "occupied", mode: "timed", minutes: 90, startedAgo: 12 },
  { status: "paused", mode: "timed", minutes: 60, startedAgo: 35, pausedAgo: 6 },
  null,
  { status: "occupied", mode: "open", startedAgo: 18 },
  { status: "occupied", mode: "timed", minutes: 45, startedAgo: 9 },
  null,
  { status: "occupied", mode: "open", startedAgo: 33 },
  { status: "occupied", mode: "timed", minutes: 120, startedAgo: 41 },
];

const DEMO_REVENUE_INR = 24860;

export function withDemoSessions(stations: FloorStation[], kpis: Record<string, unknown>, now: number) {
  let next = 0;
  const shown = stations.map((st) => {
    if (st.status !== "ready" || st.sessions?.length) return st;
    const plan = PLAN[next++ % PLAN.length];
    if (!plan) return st;
    const session = {
      id: `demo-${st.id}`,
      demo: true,
      status: plan.status,
      sessionMode: plan.mode,
      durationMinutes: plan.minutes ?? 0,
      startedAt: new Date(now - plan.startedAgo * MIN).toISOString(),
      pausedAt: plan.pausedAgo ? new Date(now - plan.pausedAgo * MIN).toISOString() : null,
      totalPausedSeconds: 0,
      hourlyRateInr: st.hourlyRateInr,
      halfHourRateInr: st.halfHourRateInr,
      playerCount: 1,
      extraControllers: 0,
      groupName: null,
      items: [],
    };
    return { ...st, status: plan.status, sessions: [session] };
  });
  const playing = shown.filter((s) => s.status === "occupied").length;
  const paused = shown.filter((s) => s.status === "paused").length;
  return {
    stations: shown,
    kpis: {
      ...kpis,
      readyStations: shown.filter((s) => s.status === "ready").length,
      occupiedStations: playing,
      pausedStations: paused,
      activeSessionsCount: playing + paused,
      todayRevenueInr: DEMO_REVENUE_INR,
    },
  };
}
