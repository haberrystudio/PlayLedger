"use client";

// The floor map: every station stands where it stands in the 3D room, inside the same labelled
// zones, plus the billing counter. The 3D layout is the source of truth, so moving things in the
// floor-plan editor moves them here. "Edit layout" lets the cashier nudge cards on this map only:
// those nudges are saved in this browser as offsets from the 3D position and never reach the 3D view.

import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import GameArt from "./game-art";
import { findGameType, type GameCategory } from "./game-catalog";
import { UNIT, WORLD_D, WORLD_W, layoutStations } from "./floor-layout";
import type { FloorStation } from "./floor-plan-editor";

export interface MapCard {
  state: string;
  word: string; // Free, Playing, Time up...
  time?: string;
  timeLabel?: string; // Left, Played, Over
  progress?: number; // 0-1 share of a timed session already used
  amount?: string; // bill so far, already formatted
}

export type MapStation = FloorStation;

/** Small shape per state, so status never depends on colour alone. */
export function StateGlyph({ state }: { state: string }) {
  const common = { width: 12, height: 12, viewBox: "0 0 12 12", "aria-hidden": true, focusable: false } as const;
  if (state === "occupied") return <svg {...common}><path d="M3 1.8v8.4L10 6z" fill="currentColor" /></svg>;
  if (state === "paused") return <svg {...common}><path d="M3 2h2v8H3zM7 2h2v8H7z" fill="currentColor" /></svg>;
  if (state === "over") return <svg {...common}><path d="M6 1 11.2 10.5H.8z" fill="currentColor" /><path d="M5.5 4.6h1v3h-1zM5.5 8.2h1v1h-1z" fill="#0a0a0b" /></svg>;
  if (state === "maintenance") return <svg {...common}><path d="M2 2l8 8M10 2 2 10" stroke="currentColor" strokeWidth="1.8" fill="none" /></svg>;
  return <svg {...common}><circle cx="6" cy="6" r="3.6" stroke="currentColor" strokeWidth="1.8" fill="none" /></svg>;
}

// Picture chip colour per kind of game.
const CHIP: Record<GameCategory, string> = {
  Consoles: "#4c8dff",
  "PC & Esports": "#22c3e6",
  "VR & Simulators": "#a26bff",
  "Cue Sports": "#35b36a",
  "Table & Board Games": "#e0a24a",
  Arcade: "#ff5fa2",
  "Courts & Turfs": "#d08a4a",
  "Rooms & Experiences": "#8f9bff",
};
const OTHER_CHIP = "#c3c8d4";
const chipOf = (stationType: string) => {
  const category = findGameType(stationType)?.category;
  return (category && CHIP[category]) || OTHER_CHIP;
};

const PAD = 24; // empty floor kept around everything, in floor-plan px
const STEP = 10; // nudges snap to this, in floor-plan px
const MIN_SCALE = 1.2; // on screen px per floor-plan px: below this the map scrolls sideways
const MAX_SCALE = 2.4;
const MAX_GROW = 1.4; // how much bigger than its 3D footprint a card may get
const GROW_GAP = 8; // space kept between neighbouring cards, in floor-plan px

type Box = { x: number; y: number; w: number; h: number };
type Offsets = Record<string, [number, number]>;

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
  layoutKey,
}: {
  stations: MapStation[];
  floorPlan: { elements?: { type?: string; x: number; y: number; w: number; h: number }[] } | null | undefined;
  card: (station: MapStation) => MapCard;
  onPick: (station: MapStation) => void;
  /** Where this browser remembers the 2D-only nudges, e.g. the centre id. */
  layoutKey?: string;
}) {
  const storeKey = `playledger.map2d.${layoutKey ?? "default"}`;
  const [offsets, setOffsets] = useState<Offsets>({});
  const [editing, setEditing] = useState(false);
  const planRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; sx: number; sy: number; base: [number, number]; moved: boolean } | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storeKey);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the browser after mount, so the server render matches
      if (raw) setOffsets(JSON.parse(raw) as Offsets);
    } catch {
      /* a broken saved value is simply ignored */
    }
  }, [storeKey]);

  const save = (next: Offsets) => {
    setOffsets(next);
    try {
      if (Object.keys(next).length) window.localStorage.setItem(storeKey, JSON.stringify(next));
      else window.localStorage.removeItem(storeKey);
    } catch {
      /* private mode: the nudges last until the page closes */
    }
  };

  const layout = useMemo(() => {
    const { placed, autoZones } = layoutStations(stations);
    const byId = new Map(stations.map((s) => [String(s.id), s]));
    const toPx = (wx: number, wz: number, w: number, d: number): Box => ({
      x: (wx - w / 2 + WORLD_W / 2) * UNIT,
      y: (wz - d / 2 + WORLD_D / 2) * UNIT,
      w: w * UNIT,
      h: d * UNIT,
    });
    const rawCards = placed.flatMap((p) => {
      const st = byId.get(String(p.station.id));
      return st ? [{ st, ...toPx(p.x, p.z, p.w, p.d) }] : [];
    });
    const rawZones = autoZones.map((z) => ({ id: z.id, label: z.label, ...toPx(z.x, z.z, z.w, z.d) }));
    const rawDesk = floorPlan?.elements?.find((e) => e.type === "desk");
    // Empty floor is squeezed down to a small aisle so the cards can be big; the order and
    // neighbours of everything stay as they are in the 3D room.
    const spans: Box[] = [...rawCards, ...rawZones, ...(rawDesk ? [rawDesk] : [])];
    const across = squeeze(spans.map((b) => [b.x, b.x + b.w]));
    const down = squeeze(spans.map((b) => [b.y, b.y + b.h]));
    const fit = (b: Box): Box => ({ x: across(b.x), y: down(b.y), w: across(b.x + b.w) - across(b.x), h: down(b.y + b.h) - down(b.y) });
    const fitted = rawCards.map((c) => ({ ...c, ...fit(c) }));
    // Cards grow around their centre, all by the same amount, as far as the closest neighbours
    // allow, so the floor looks fuller without moving anything.
    const grown = (b: Box, g: number): Box => ({ x: b.x - ((g - 1) * b.w) / 2, y: b.y - ((g - 1) * b.h) / 2, w: b.w * g, h: b.h * g });
    const clash = (a: Box, b: Box) => a.x < b.x + b.w + GROW_GAP && b.x < a.x + a.w + GROW_GAP && a.y < b.y + b.h + GROW_GAP && b.y < a.y + a.h + GROW_GAP;
    let g = MAX_GROW;
    while (g > 1 && fitted.some((a, i) => fitted.some((b, j) => j > i && clash(grown(a, g), grown(b, g))))) g -= 0.025;
    const cards = fitted.map((c) => ({ ...c, ...grown(c, Math.max(1, g)) }));
    const zones = rawZones.map((z) => ({ ...z, ...fit(z) }));
    const desk = rawDesk ? fit(rawDesk) : undefined;
    const everything: Box[] = [...cards, ...zones, ...(desk ? [desk] : [])];
    const x0 = Math.min(...everything.map((b) => b.x)) - PAD;
    const y0 = Math.min(...everything.map((b) => b.y)) - PAD;
    const x1 = Math.max(...everything.map((b) => b.x + b.w)) + PAD;
    const y1 = Math.max(...everything.map((b) => b.y + b.h)) + PAD;
    return { cards, zones, desk, x0, y0, width: x1 - x0, height: y1 - y0 };
  }, [stations, floorPlan]);

  if (layout.cards.length === 0) return <p className="lx-map-hint">No stations on the floor yet. Add one with + Add Station.</p>;

  const { x0, y0, width, height } = layout;
  const pct = (b: Box): CSSProperties => ({
    left: `${((b.x - x0) / width) * 100}%`,
    top: `${((b.y - y0) / height) * 100}%`,
    width: `${(b.w / width) * 100}%`,
    height: `${(b.h / height) * 100}%`,
  });

  // A nudged card stays inside the floor.
  const clamp = (b: Box, dx: number, dy: number): [number, number] => [
    Math.min(Math.max(dx, x0 - b.x), x0 + width - b.x - b.w),
    Math.min(Math.max(dy, y0 - b.y), y0 + height - b.y - b.h),
  ];
  const snap = (v: number) => Math.round(v / STEP) * STEP;

  const onDown = (e: PointerEvent<HTMLButtonElement>, id: string) => {
    if (!editing) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id, sx: e.clientX, sy: e.clientY, base: offsets[id] ?? [0, 0], moved: false };
  };
  const onMove = (e: PointerEvent<HTMLButtonElement>, b: Box) => {
    const d = drag.current;
    const plan = planRef.current;
    if (!editing || !d || !plan) return;
    const perPx = width / plan.clientWidth; // floor-plan px per screen px
    const [dx, dy] = clamp(b, snap(d.base[0] + (e.clientX - d.sx) * perPx), snap(d.base[1] + (e.clientY - d.sy) * perPx));
    d.moved = true;
    setOffsets((prev) => ({ ...prev, [d.id]: [dx, dy] }));
  };
  const onUp = () => {
    if (!drag.current) return;
    drag.current = null;
    save(offsets);
  };
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, id: string, b: Box) => {
    if (!editing) return;
    const move: Record<string, [number, number]> = { ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] };
    const step = move[e.key];
    if (!step) return;
    e.preventDefault();
    const cur = offsets[id] ?? [0, 0];
    save({ ...offsets, [id]: clamp(b, cur[0] + step[0], cur[1] + step[1]) });
  };

  const nudged = Object.keys(offsets).length > 0;

  return (
    <div className="lx-map">
      <div className="lx-map-bar">
        {editing ? (
          <>
            <span className="lx-map-hint">Drag a card, or use the arrow keys. This changes this map only, not the 3D view.</span>
            {nudged && (
              <button type="button" className="lx-map-btn" onClick={() => save({})}>
                Reset to 3D layout
              </button>
            )}
            <button type="button" className="lx-map-btn" data-on="true" onClick={() => setEditing(false)}>
              Done
            </button>
          </>
        ) : (
          <button type="button" className="lx-map-btn" onClick={() => setEditing(true)}>
            Edit layout
          </button>
        )}
      </div>
      <div className="lx-map-scroll">
        <div
          ref={planRef}
          className="lx-map-plan"
          data-editing={editing}
          style={{ aspectRatio: `${width} / ${height}`, width: `max(100%, ${Math.round(width * MIN_SCALE)}px)`, maxWidth: `${Math.round(width * MAX_SCALE)}px` }}
        >
          {layout.zones.map((z) => (
            <section key={z.id} className="lx-zone" style={pct(z)} aria-label={z.label}>
              <h3>{z.label}</h3>
            </section>
          ))}
          {layout.desk && (
            <div className="lx-zone-counter" style={pct(layout.desk)} aria-label="Billing counter">
              Counter
            </div>
          )}
          {layout.cards.map((c) => {
            const { st } = c;
            const id = String(st.id);
            const [dx, dy] = clamp(c, ...(offsets[id] ?? [0, 0]));
            const box = { ...c, x: c.x + dx, y: c.y + dy };
            const { state, word, time, timeLabel, progress, amount } = card(st);
            const group = st.sessions?.[0]?.groupName;
            return (
              <button
                key={id}
                type="button"
                className="lx-card"
                data-state={state}
                data-nudged={dx !== 0 || dy !== 0}
                style={{ ...pct(box), "--chip": chipOf(st.stationType) } as CSSProperties}
                onClick={() => {
                  if (!editing) onPick(st);
                }}
                onPointerDown={(e) => onDown(e, id)}
                onPointerMove={(e) => onMove(e, c)}
                onPointerUp={onUp}
                onPointerCancel={onUp}
                onKeyDown={(e) => onKey(e, id, c)}
                suppressHydrationWarning // the live timer is read from the clock, so server and browser differ by a second
                aria-label={`${st.name}, ${word}${time ? `, ${timeLabel} ${time}` : ""}${amount ? `, bill ${amount}` : ""}${editing ? ", drag to move" : ""}`}
              >
                <span className="lx-card-top">
                  <span className="lx-card-ico" aria-hidden="true">
                    <GameArt type={st.stationType} />
                  </span>
                  <span className="lx-card-name">
                    <strong>{st.name}</strong>
                    <small>{group ?? findGameType(st.stationType)?.type ?? st.stationType}</small>
                    {state === "ready" && st.hourlyRateInr > 0 && <small className="lx-card-rate">₹{st.hourlyRateInr}/hr</small>}
                  </span>
                </span>
                <span className="lx-card-bottom">
                  {time ? (
                    <span className="lx-card-time" suppressHydrationWarning>
                      <b>{time}</b>
                      {timeLabel && <small>{timeLabel}</small>}
                    </span>
                  ) : (
                    <span className="lx-card-pill"><StateGlyph state={state} />{word}</span>
                  )}
                  {time ? (
                    state === "over" || state === "paused" ? (
                      <span className="lx-card-pill lx-card-pill-beside"><StateGlyph state={state} /><span className="lx-card-word">{word}</span></span>
                    ) : (
                      amount &&<span className="lx-card-amt" suppressHydrationWarning>{amount}</span>
                    )
                  ) : (
                    state === "ready" && <span className="lx-card-hint">Tap to start</span>
                  )}
                </span>
                {progress !== undefined && (
                  <span className="lx-card-bar" aria-hidden="true" suppressHydrationWarning style={{ "--p": Math.min(1, Math.max(0, progress)) } as CSSProperties} />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
