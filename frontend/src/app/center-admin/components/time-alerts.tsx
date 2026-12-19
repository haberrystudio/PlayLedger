"use client";

// Tells the counter when a booked session runs out of time: a short beep, a browser
// notification when allowed, and the tab title flashes while the tab is in the background.

import { useCallback, useEffect, useRef, useState } from "react";
import { computeLiveTimers } from "./live-timers";

const STORAGE_KEY = "playledger.alerts";

// Browsers keep sound silent until the page has been touched once, so one shared audio
// context is created and resumed on the first tap or key press.
let sharedCtx: AudioContext | null = null;
function audioCtx(): AudioContext | null {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedCtx) sharedCtx = new Ctx();
  if (sharedCtx.state === "suspended") void sharedCtx.resume().catch(() => undefined);
  return sharedCtx;
}

function beep() {
  try {
    const ctx = audioCtx();
    if (!ctx) return;
    const tones = [880, 660, 880];
    tones.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      osc.type = "sine";
      const t0 = ctx.currentTime + i * 0.28;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.25, t0 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.25);
    });
  } catch {
    /* audio blocked until the user interacts: the visual alert still shows */
  }
}

export function useTimeUpAlerts(stations: any[], nowMs: number) {
  const [enabled, setEnabled] = useState(false);
  const alerted = useRef<Set<string>>(new Set());
  const primed = useRef(false);
  const baseTitle = useRef("");

  useEffect(() => {
    // On unless the cashier turned it off: a counter should never miss a finished session.
    try {
      setEnabled(window.localStorage.getItem(STORAGE_KEY) !== "0");
    } catch {
      setEnabled(true);
    }
    baseTitle.current = document.title;
    const unlock = () => void audioCtx();
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  const toggle = useCallback(async () => {
    const next = !enabled;
    setEnabled(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
    } catch {
      /* private mode: the choice lasts until reload */
    }
    if (next) {
      beep();
      if ("Notification" in window && Notification.permission === "default") {
        await Notification.requestPermission().catch(() => undefined);
      }
    }
  }, [enabled]);

  useEffect(() => {
    const overNow: { id: string; name: string }[] = [];
    for (const st of stations) {
      const sess = st.sessions?.[0];
      if (!sess || st.status !== "occupied") continue;
      if (sess.sessionMode === "open" || !(sess.durationMinutes > 0)) continue;
      const { activeSeconds } = computeLiveTimers(sess, nowMs);
      if (activeSeconds >= sess.durationMinutes * 60) overNow.push({ id: String(sess.id), name: String(st.name) });
    }
    // Sessions already over when the page opens are not announced again, only new ones.
    if (!primed.current) {
      overNow.forEach((o) => alerted.current.add(o.id));
      primed.current = true;
      return;
    }
    const fresh = overNow.filter((o) => !alerted.current.has(o.id));
    if (fresh.length === 0) return;
    fresh.forEach((o) => alerted.current.add(o.id));
    if (!enabled) return;
    const names = fresh.map((o) => o.name).join(", ");
    beep();
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification("Time is up", { body: `${names}: booked time finished`, tag: "playledger-time-up" });
    }
    if (document.hidden) {
      document.title = `Time up: ${names}`;
      const restore = () => {
        document.title = baseTitle.current;
        document.removeEventListener("visibilitychange", restore);
      };
      document.addEventListener("visibilitychange", restore);
    }
  }, [stations, nowMs, enabled]);

  return { enabled, toggle };
}
