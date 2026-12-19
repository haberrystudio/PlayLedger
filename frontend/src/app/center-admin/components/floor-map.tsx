"use client";

// The floor seen from above: one tile per station, each where it stands in the 3D room,
// and the billing counter.

import GameArt from "./game-art";
import { UNIT, WORLD_D, WORLD_W, layoutStations } from "./floor-layout";

export interface MapCard {
  state: string;
  word: string; // Free, Playing, Time up...
  time?: string;
  timeLabel?: string; // Left, Played, Over
  progress?: number; // 0-1 share of a timed session already used
  amount?: string; // bill so far, already formatted
}

/** Small shape per state, so status never depends on colour alone. */
export function StateGlyph({ state }: { state: string }) {
  const common = { width: 12, height: 12, viewBox: "0 0 12 12", "aria-hidden": true, focusable: false } as const;
  if (state === "occupied") return <svg {...common}><path d="M3 1.8v8.4L10 6z" fill="currentColor" /></svg>;
  if (state === "paused") return <svg {...common}><path d="M3 2h2v8H3zM7 2h2v8H7z" fill="currentColor" /></svg>;
  if (state === "over") return <svg {...common}><path d="M6 1 11.2 10.5H.8z" fill="currentColor" /><path d="M5.5 4.6h1v3h-1zM5.5 8.2h1v1h-1z" fill="#0a0a0b" /></svg>;
  if (state === "maintenance") return <svg {...common}><path d="M2 2l8 8M10 2 2 10" stroke="currentColor" strokeWidth="1.8" fill="none" /></svg>;
  return <svg {...common}><circle cx="6" cy="6" r="3.6" stroke="currentColor" strokeWidth="1.8" fill="none" /></svg>;
}

/** Returns a position mapper that shrinks any empty stretch to a small aisle. */
function squeeze(spans: number[][]) {
  const aisle = 22;
  const stops: { from: number; cut: number }[] = [];
  let end = -Infinity;
  let cut = 0;
  for (const [a, b] of [...spans].sort((x, y) => x[0] - y[0])) {
    if (a > end) {
      cut += end === -Infinity ? a : Math.max(0, a - end - aisle);
      stops.push({ from: a, cut });
    }
    end = Math.max(end, b);
  }
  return (value: number) => {
    let removed = stops[0]?.cut ?? 0;
    for (const stop of stops) if (value >= stop.from) removed = stop.cut;
    return value - removed;
  };
}

export function FloorMap({
  stations,
  floorPlan,
  card,
  onPick,
}: {
  stations: any[];
  floorPlan: any;
  card: (station: any) => MapCard;
  onPick: (station: any) => void;
}) {
  // world units back to floor-plan pixels
  const boxes = layoutStations(stations).placed.map((p) => ({
    st: p.station as any,
    x: (p.x - p.w / 2 + WORLD_W / 2) * UNIT,
    y: (p.z - p.d / 2 + WORLD_D / 2) * UNIT,
    w: p.w * UNIT,
    h: p.d * UNIT,
  }));
  const desk = floorPlan?.elements?.find((e: any) => e.type === "desk");
  const all = [...boxes, ...(desk ? [desk] : [])];
  // Empty floor is squeezed out so the stations can be big; left/right and back/front stay.
  const across = squeeze(all.map((r: any) => [r.x, r.x + r.w]));
  const down = squeeze(all.map((r: any) => [r.y, r.y + r.h]));
  const fit = (r: { x: number; y: number; w: number; h: number }) => ({
    x: across(r.x),
    y: down(r.y),
    w: across(r.x + r.w) - across(r.x),
    h: down(r.y + r.h) - down(r.y),
  });
  const tiles = boxes.map((b) => ({ st: b.st, ...fit(b) }));
  const counter = desk ? fit(desk) : null;

  const left = 0;
  const top = 0;
  const width = Math.max(...all.map((r: any) => across(r.x + r.w)));
  const height = Math.max(...all.map((r: any) => down(r.y + r.h)));
  const place = (x: number, y: number, w: number, h: number) => ({
    left: `${((x - left) / width) * 100}%`,
    top: `${((y - top) / height) * 100}%`,
    width: `${(w / width) * 100}%`,
    height: `${(h / height) * 100}%`,
  });

  return (
    <div className="lx-plan-scroll">
      <div className="lx-plan" style={{ height: `clamp(${Math.round(height)}px, calc(100vh - 215px), ${Math.round(height * 1.9)}px)`, minWidth: Math.round(width), maxWidth: Math.round(width * 2.2) }}>
        {counter && (
          <div className="lx-plan-counter" style={place(counter.x, counter.y, counter.w, counter.h)}>
            Counter
          </div>
        )}
        {tiles.map(({ st, x, y, w, h }) => {
          const { state, word, time, timeLabel, progress, amount } = card(st);
          return (
            <button
              key={st.id}
              type="button"
              className="lx-pin"
              data-state={state}
              style={place(x, y, w, h)}
              onClick={() => onPick(st)}
              suppressHydrationWarning // the live timer is read from the clock, so server and browser differ by a second
              aria-label={`${st.name}, ${word}${time ? `, ${timeLabel} ${time}` : ""}${amount ? `, bill ${amount}` : ""}`}
            >
              <span className="lx-pin-art" aria-hidden="true">
                <GameArt type={st.stationType} />
              </span>
              <strong>{st.name}</strong>
              <em><StateGlyph state={state} />{word}</em>
              {amount && <span className="lx-pin-amt" suppressHydrationWarning>{amount}</span>}
              {progress !== undefined && (
                <span className="lx-pin-bar" aria-hidden="true" suppressHydrationWarning style={{ "--p": Math.min(1, Math.max(0, progress)) } as import("react").CSSProperties} />
              )}
              {st.sessions?.[0]?.groupName && <span className="lx-pin-group">{st.sessions[0].groupName}</span>}
              {time ? (
                <span className="lx-pin-time">
                  <small>{timeLabel}</small>
                  <b suppressHydrationWarning>{time}</b>
                </span>
              ) : (
                state === "ready" && <span className="lx-pin-start">Tap to start →</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
