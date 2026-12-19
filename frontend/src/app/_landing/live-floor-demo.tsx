"use client";

// A decorative, self-playing preview of the live floor. Timers tick and stations change state
// on a fixed script, so nothing here reads the clock and server and browser render the same first frame.

import { useEffect, useState } from "react";

type State = "free" | "playing" | "paused";
type Station = { name: string; rate: number; state: State; t: number };

const START: Station[] = [
  { name: "PS5 1", rate: 150, state: "playing", t: 3 * 3600 + 12 * 60 + 40 },
  { name: "Pool 1", rate: 200, state: "playing", t: 48 * 60 + 9 },
  { name: "Snooker 1", rate: 300, state: "paused", t: 3600 + 5 * 60 + 31 },
  { name: "PC 1", rate: 80, state: "free", t: 0 },
  { name: "PC 2", rate: 80, state: "playing", t: 22 * 60 + 3 },
  { name: "VR 1", rate: 250, state: "free", t: 0 },
];

// [station index, state it moves to]; one step every five seconds, then it loops
const SCRIPT: [number, State][] = [
  [3, "playing"], [1, "paused"], [5, "playing"], [2, "playing"], [4, "free"],
  [1, "playing"], [0, "paused"], [3, "free"], [0, "playing"], [5, "free"],
];

const WORD: Record<State, string> = { free: "Free", playing: "Playing", paused: "Paused" };

const two = (n: number) => String(n).padStart(2, "0");
const clock = (s: number) => `${two(Math.floor(s / 3600))}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}`;
const bill = (st: Station) => Math.round((st.rate * st.t) / 3600);

function Glyph({ state }: { state: State }) {
  const p = { width: 12, height: 12, viewBox: "0 0 12 12", "aria-hidden": true, focusable: false } as const;
  if (state === "playing") return <svg {...p}><path d="M3 1.8v8.4L10 6z" fill="currentColor" /></svg>;
  if (state === "paused") return <svg {...p}><path d="M3 2h2v8H3zM7 2h2v8H7z" fill="currentColor" /></svg>;
  return <svg {...p}><circle cx="6" cy="6" r="3.6" stroke="currentColor" strokeWidth="1.8" fill="none" /></svg>;
}

export function LiveFloorDemo() {
  const [stations, setStations] = useState<Station[]>(START);
  const [earned, setEarned] = useState(18640);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setTick((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (tick === 0) return;
    const step = tick % 5 === 0 ? SCRIPT[(tick / 5 - 1) % SCRIPT.length] : null;
    let cashed = 0;
    setStations((prev) =>
      prev.map((st, i) => {
        const ticked = st.state === "playing" ? { ...st, t: st.t + 1 } : st;
        if (!step || step[0] !== i) return ticked;
        if (step[1] === "free") {
          cashed = bill(ticked);
          return { ...ticked, state: "free", t: 0 };
        }
        return { ...ticked, state: step[1] };
      }),
    );
    if (cashed) setEarned((e) => e + cashed);
  }, [tick]);

  const count = (s: State) => stations.filter((x) => x.state === s).length;
  const running = stations.reduce((sum, st) => sum + (st.state === "free" ? 0 : bill(st)), 0);

  return (
    <div className="pl-demo" role="img" aria-label="Preview of the PlayLedger live floor, with station timers counting up and bills growing">
      <div className="pl-demo-bar" aria-hidden="true">
        <i /><i /><i />
        <span>GAMEOVER-2.0 · Live floor</span>
        <b><u />LIVE</b>
      </div>
      <div className="pl-demo-body" aria-hidden="true">
        <ul className="pl-demo-stats">
          <li data-s="free"><Glyph state="free" /><b>{count("free")}</b> free</li>
          <li data-s="playing"><Glyph state="playing" /><b>{count("playing")}</b> playing</li>
          <li data-s="paused"><Glyph state="paused" /><b>{count("paused")}</b> paused</li>
          <li data-s="money"><b>₹{(earned + running).toLocaleString("en-IN")}</b> today</li>
        </ul>
        <div className="pl-demo-check">
          <svg width="12" height="12" viewBox="0 0 12 12"><path d="M6 1 11.2 10.5H.8z" fill="currentColor" /><path d="M5.5 4.6h1v3h-1zM5.5 8.2h1v1h-1z" fill="#0a0a0b" /></svg>
          <span><b>VR 2</b> running 9h 41m, please check</span>
          <em>Still playing</em><em data-main>End &amp; bill</em>
        </div>
        <ul className="pl-demo-grid">
          {stations.map((st) => (
            <li key={st.name} data-s={st.state}>
              <strong>{st.name}</strong>
              <span className="pl-demo-badge"><Glyph state={st.state} />{WORD[st.state]}</span>
              {st.state === "free" ? (
                <small className="pl-demo-start">Tap to start →</small>
              ) : (
                <>
                  <small>Played</small>
                  <b className="pl-demo-time">{clock(st.t)}</b>
                  <em className="pl-demo-bill">₹{bill(st).toLocaleString("en-IN")}</em>
                </>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
