// Live-session timers used by the 3D floor.

import { useSyncExternalStore } from "react";

/** The session fields the timers need. */
export interface SessionTiming {
  startedAt: string;
  status?: string | null;
  pausedAt?: string | null;
  totalPausedSeconds?: number | null;
  durationMinutes?: number | null;
  sessionMode?: string | null;
}

// One shared 1-second clock for every component. The server snapshot is 0 so server and
// browser render identical HTML; React then switches to the live time after hydration.
let nowSnapshot = 0;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!timer) {
    nowSnapshot = Date.now();
    timer = setInterval(() => {
      nowSnapshot = Date.now();
      listeners.forEach((l) => l());
    }, 1000);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

/** Current time in ms, ticking once per second. 0 during server render. */
export function useNowMs(): number {
  return useSyncExternalStore(
    subscribe,
    () => nowSnapshot,
    () => 0,
  );
}

/**
 * Re-renders only when `select(nowMs)` returns a different string. Use it for things that change
 * rarely (a colour flips when time runs out), so a screen is not rebuilt every second.
 */
export function useClockSelector(select: (nowMs: number) => string): string {
  return useSyncExternalStore(
    subscribe,
    () => select(nowSnapshot),
    () => select(0),
  );
}

export interface LiveTimers {
  wallSeconds: number;
  pausedSeconds: number;
  activeSeconds: number;
}

export function computeLiveTimers(session: SessionTiming, nowMs: number): LiveTimers {
  const startedMs = new Date(session.startedAt).getTime();
  const wallSeconds = Math.max(0, Math.floor((nowMs - startedMs) / 1000));
  const livePauseExtra =
    session.status === "paused" && session.pausedAt
      ? Math.max(0, Math.floor((nowMs - new Date(session.pausedAt).getTime()) / 1000))
      : 0;
  const pausedSeconds = Math.min(wallSeconds, (session.totalPausedSeconds || 0) + livePauseExtra);
  const activeSeconds = Math.max(0, wallSeconds - pausedSeconds);
  return { wallSeconds, pausedSeconds, activeSeconds };
}

export interface TileClock {
  /** Seconds to show on the tile: remaining for countdown sessions, elapsed otherwise. */
  seconds: number;
  mode: "remaining" | "elapsed";
  /** 0..1 progress through a countdown session, null for open sessions. */
  progress: number | null;
  /** Countdown session with 15 minutes or less left (and some time still left). */
  finishingSoon: boolean;
  /** Countdown session that has used up its booked time. */
  timeUp: boolean;
  /** Seconds played past the booked time (0 unless timeUp). */
  overSeconds: number;
}

export function tileClock(session: SessionTiming, nowMs: number): TileClock {
  const timers = computeLiveTimers(session, nowMs);
  const total = (session.durationMinutes || 0) * 60;
  const isCountdown = session.sessionMode !== "open" && total > 0;
  if (!isCountdown) {
    return { seconds: timers.activeSeconds, mode: "elapsed", progress: null, finishingSoon: false, timeUp: false, overSeconds: 0 };
  }
  const remaining = Math.max(0, total - timers.activeSeconds);
  const overSeconds = Math.max(0, timers.activeSeconds - total);
  return {
    seconds: remaining,
    mode: "remaining",
    progress: Math.min(1, timers.activeSeconds / total),
    finishingSoon: remaining > 0 && remaining <= 900,
    timeUp: remaining === 0,
    overSeconds,
  };
}

/** 83 -> "01:23", 3725 -> "1:02:05" */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(sec).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
