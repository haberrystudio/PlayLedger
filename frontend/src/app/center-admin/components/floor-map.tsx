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
          const { state, word, time, timeLabel } = card(st);
          return (
            <button key={st.id} type="button" className="lx-pin" data-state={state} style={place(x, y, w, h)} onClick={() => onPick(st)}>
              <span className="lx-pin-art" aria-hidden="true">
                <GameArt type={st.stationType} />
              </span>
              <strong>{st.name}</strong>
              <em>{word}</em>
              {st.sessions?.[0]?.groupName && <span className="lx-pin-group">{st.sessions[0].groupName}</span>}
              {time ? (
                <span className="lx-pin-time">
                  <small>{timeLabel}</small>
                  <b>{time}</b>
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
