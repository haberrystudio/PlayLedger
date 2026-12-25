"use client";

// The floor view, drawn like the one on the getplayledger landing page (green felt tables, console and PC
// pictures, legend). Every station stands where it stands in the 3D room, inside the same
// labelled zones. The 3D layout is the source of truth, so moving things in the
// floor-plan editor moves them here. "Edit layout" lets the cashier nudge cards on this map only:
// those nudges are saved in this browser as offsets from the 3D position and never reach the 3D view.

import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import "./floor-view.css";
import { KindIcon, TileDeco, kindOf, type Tone } from "./floor-art";
import { findGameType, type GameCategory } from "./game-catalog";
import { UNIT, WORLD_D, WORLD_W, layoutStations } from "./floor-layout";
import type { FloorStation } from "./floor-plan-editor";

export interface MapCard {
  tone: Tone; // run = playing, free = ready, pay = needs attention or money
  tt: string; // big line on the tile: timer, "Free" or the amount to collect
  ta: string; // small line under it
  paused?: boolean;
  due?: boolean; // a bill for this station is waiting to be paid
  over?: boolean; // booked time is up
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

const TAB_LABEL: Partial<Record<GameCategory, string>> = {
  "Cue Sports": "Snooker & Pool",
  Consoles: "Consoles",
  "PC & Esports": "PC & Esports",
  "VR & Simulators": "VR & Sim",
  "Table & Board Games": "Board games",
  Arcade: "Arcade",
  "Courts & Turfs": "Courts",
  "Rooms & Experiences": "Rooms",
};
export const groupOf = (stationType: string) => {
  const category = findGameType(stationType)?.category;
  return (category && TAB_LABEL[category]) || "Other";
};

/** What the header of the floor view shows. */
export interface FloorPanelInfo {
  title: string;
  subtitle: string;
  collect: string; // money still to collect, formatted
  today: string; // collected today, formatted
  run: number;
  free: number;
  pay: number;
  feed?: string; // last thing that happened
  bills?: number; // bills waiting to be paid
  onOpenBills?: () => void; // makes "still to collect" a button that opens them
}

const PAD = 14; // empty floor kept around everything, in floor-plan px
const STEP = 10; // nudges snap to this, in floor-plan px
const MIN_SCALE = 0.55; // on screen px per floor-plan px: below this the cards are unreadable, so the map scrolls
const MIN_HEIGHT = 280; // the map is never squeezed below this, even on a very short screen
const MAX_SCALE = 2.4;
const MAX_SPREAD = 2.2; // how far the floor may be widened to use a wide screen
const MAX_GROW = 1.7; // how much bigger than its 3D footprint a card may get
const MIN_W = 104; // a narrow station, such as a bowling lane, still gets a card wide enough for its timer
const GROW_GAP = 8; // space kept between neighbouring cards, in floor-plan px
const ZONE_NAME = 30; // height kept free for a zone's name

type Box = { x: number; y: number; w: number; h: number };
type Offsets = Record<string, [number, number]>;

/** Returns a position mapper that shrinks any empty stretch to a small aisle. */
function squeeze(spans: number[][]) {
  const aisle = 12;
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
  card,
  onPick,
  layoutKey,
  panel,
}: {
  stations: MapStation[];
  card: (station: MapStation) => MapCard;
  onPick: (station: MapStation) => void;
  /** Where this browser remembers the 2D-only nudges, e.g. the centre id. */
  layoutKey?: string;
  panel: FloorPanelInfo;
}) {
  const storeKey = `playledger.map2d.${layoutKey ?? "default"}`;
  const [offsets, setOffsets] = useState<Offsets>({});
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState("All");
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

  // The space left on the screen below the panel's header: the whole floor is fitted into it,
  // so every station is in sight without scrolling.
  const boxRef = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    const measure = () => {
      const el = boxRef.current;
      if (!el || el.clientWidth === 0) return; // hidden on phones
      const top = el.getBoundingClientRect().top + window.scrollY;
      const pad = getComputedStyle(el);
      const w = Math.floor(el.clientWidth - parseFloat(pad.paddingLeft) - parseFloat(pad.paddingRight));
      const h = Math.max(MIN_HEIGHT, Math.floor(window.innerHeight - top - 78)); // 78 = padding under the map and the page edge
      setRoom((r) => (r && r.w === w && r.h === h ? r : { w, h }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (boxRef.current) ro.observe(boxRef.current);
    ro.observe(document.body); // a notice above the map moves it down
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [stations.length]);
  const aspect = room ? room.w / room.h : null;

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
      return st ? [{ st, ...toPx(p.x, p.z, Math.max(p.w, MIN_W / UNIT), p.d) }] : [];
    });
    const rawZones = autoZones.map((z) => ({ id: z.id, label: z.label, ...toPx(z.x, z.z, z.w, z.d) }));
    // Empty floor is squeezed down to a small aisle so the cards can be big; the order and
    // neighbours of everything stay as they are in the 3D room.
    const spans: Box[] = [...rawCards, ...rawZones];
    const across = squeeze(spans.map((b) => [b.x, b.x + b.w]));
    const down = squeeze(spans.map((b) => [b.y, b.y + b.h]));
    const fit = (b: Box): Box => ({ x: across(b.x), y: down(b.y), w: across(b.x + b.w) - across(b.x), h: down(b.y + b.h) - down(b.y) });
    let fitted = rawCards.map((c) => ({ ...c, ...fit(c) }));
    let zones = rawZones.map((z) => ({ ...z, ...fit(z) }));
    // A wide screen has room to spare at the sides: spread the floor across it. Cards keep their
    // size and order, zones stretch around them.
    if (aspect) {
      const all: Box[] = [...fitted, ...zones];
      const left = Math.min(...all.map((b) => b.x));
      const inner = Math.max(...all.map((b) => b.x + b.w)) - left;
      const tall = Math.max(...all.map((b) => b.y + b.h)) - Math.min(...all.map((b) => b.y)) + PAD * 2;
      const target = Math.min(inner * MAX_SPREAD, tall * aspect - PAD * 2);
      if (target > inner) {
        const zoneBy = target / inner;
        fitted = fitted.map((c) => ({ ...c, x: inner > c.w ? left + ((c.x - left) * (target - c.w)) / (inner - c.w) : left + (target - c.w) / 2 }));
        zones = zones.map((z) => ({ ...z, x: left + (z.x - left) * zoneBy, w: z.w * zoneBy }));
      }
    }
    // Cards grow around their centre as far as their neighbours allow, so the floor looks fuller
    // without moving anything: first all together, then each one into the free floor around it.
    const grown = (b: Box, g: number): Box => ({ x: b.x - ((g - 1) * b.w) / 2, y: b.y - ((g - 1) * b.h) / 2, w: b.w * g, h: b.h * g });
    const clash = (a: Box, b: Box) => a.x < b.x + b.w + GROW_GAP && b.x < a.x + a.w + GROW_GAP && a.y < b.y + b.h + GROW_GAP && b.y < a.y + a.h + GROW_GAP;
    let g = MAX_GROW;
    while (g > 1 && fitted.some((a, i) => fitted.some((b, j) => j > i && clash(grown(a, g), grown(b, g))))) g -= 0.025;
    const sizes = fitted.map(() => Math.max(1, g));
    for (let more = true; more; ) {
      more = false;
      for (let i = 0; i < fitted.length; i++) {
        const next = sizes[i] + 0.025;
        if (next > MAX_GROW || fitted.some((b, j) => j !== i && clash(grown(fitted[i], next), grown(b, sizes[j])))) continue;
        sizes[i] = next;
        more = true;
      }
    }
    const cards = fitted.map((c, i) => ({ ...c, ...grown(c, sizes[i]) }));
    // A zone wraps its grown cards, with room for its name above them.
    zones = zones.map((z) => {
      const own = cards.filter((c) => c.x + c.w / 2 >= z.x && c.x + c.w / 2 <= z.x + z.w && c.y + c.h / 2 >= z.y && c.y + c.h / 2 <= z.y + z.h);
      if (!own.length) return z;
      const x = Math.min(z.x, ...own.map((c) => c.x - 8));
      const y = Math.min(z.y, ...own.map((c) => c.y - ZONE_NAME));
      return { ...z, x, y, w: Math.max(z.x + z.w, ...own.map((c) => c.x + c.w + 8)) - x, h: Math.max(z.y + z.h, ...own.map((c) => c.y + c.h + 8)) - y };
    });
    const everything: Box[] = [...cards, ...zones];
    const x0 = Math.min(...everything.map((b) => b.x)) - PAD;
    const y0 = Math.min(...everything.map((b) => b.y)) - PAD;
    const x1 = Math.max(...everything.map((b) => b.x + b.w)) + PAD;
    const y1 = Math.max(...everything.map((b) => b.y + b.h)) + PAD;
    return { cards, zones, x0, y0, width: x1 - x0, height: y1 - y0 };
  }, [stations, aspect]);

  if (layout.cards.length === 0) return <p className="lx-map-hint">No stations on the floor yet. Add one with + Add Station.</p>;

  const { x0, y0, width, height } = layout;
  const scale = room ? Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.min(room.w / width, room.h / height))) : 1;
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

  const onDown = (e: PointerEvent<HTMLElement>, id: string) => {
    if (!editing) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id, sx: e.clientX, sy: e.clientY, base: offsets[id] ?? [0, 0], moved: false };
  };
  const onMove = (e: PointerEvent<HTMLElement>, b: Box) => {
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
  const onKey = (e: KeyboardEvent<HTMLElement>, id: string, b: Box) => {
    if (!editing) {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        onPick(layout.cards.find((c) => String(c.st.id) === id)!.st);
      }
      return;
    }
    const move: Record<string, [number, number]> = { ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] };
    const step = move[e.key];
    if (!step) return;
    e.preventDefault();
    const cur = offsets[id] ?? [0, 0];
    save({ ...offsets, [id]: clamp(b, cur[0] + step[0], cur[1] + step[1]) });
  };

  const nudged = Object.keys(offsets).length > 0;

  const tabs = ["All", ...Array.from(new Set(layout.cards.map((c) => groupOf(c.st.stationType))))];
  return (
    <div className="lf">
      <figure className="panel ui" aria-label="Live floor view">
        <div className="ui-top">
          <div>
            <div className="ui-title">{panel.title}</div>
            <div className="ui-sub">{panel.subtitle}</div>
          </div>
        <div className="pills">
          <span className="pill"><i style={{ background: "var(--yellow)" }} />{panel.run} playing</span>
          <span className="pill"><i style={{ background: "#8c8c8c" }} />{panel.free} free</span>
          <span className="pill"><i style={{ background: "var(--red)" }} />{panel.pay} to pay</span>
        </div>
        {panel.feed && (
          <div className="feed">
            <i />
            <span>{panel.feed}</span>
          </div>
        )}
          {panel.onOpenBills && (panel.bills ?? 0) > 0 ? (
            <button type="button" className="ui-collect" onClick={panel.onOpenBills} title="Open the bills waiting to be paid">
              <span className="num">{panel.collect}</span>
              <small>
                still to collect · {panel.bills} bill{panel.bills === 1 ? "" : "s"}
              </small>
            </button>
          ) : (
            <div className="ui-collect">
              <span className="num">{panel.collect}</span>
              <small>still to collect</small>
            </div>
          )}
        </div>
        <div className="lf-row">
        <div className="tabs" role="group" aria-label="Filter by game">
          {tabs.map((t) => (
            <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)}>
              {t}
            </button>
          ))}
        </div>
        <div className="lf-bar">
          {editing ? (
            <>
              <span>Drag a card, or use the arrow keys. This changes this map only, not the 3D view.</span>
              {nudged && (
                <button type="button" className="lf-btn" onClick={() => save({})}>
                  Reset to 3D layout
                </button>
              )}
              <button type="button" className="lf-btn" data-on="true" onClick={() => setEditing(false)}>
                Done
              </button>
            </>
          ) : (
            <button type="button" className="lf-btn" onClick={() => setEditing(true)}>
              Edit layout
            </button>
          )}
        </div>
        </div>
        <div className="lx-map-scroll" ref={boxRef}>
          <div
            ref={planRef}
            className="floor-grid plan"
            data-editing={editing}
            style={{ aspectRatio: `${width} / ${height}`, width: Math.round(width * scale), ["--s" as string]: scale.toFixed(3) }}
          >
            {layout.zones.map((z) => (
              <section key={z.id} className="lx-zone" style={pct(z)} aria-label={z.label}>
                <h3>{z.label}</h3>
              </section>
            ))}
            {layout.cards.map((c) => {
              const { st } = c;
              const id = String(st.id);
              const [dx, dy] = clamp(c, ...(offsets[id] ?? [0, 0]));
              const box = { ...c, x: c.x + dx, y: c.y + dy };
              const info = card(st);
              const { kind, scene, felt, brand } = kindOf(st.stationType, st.name);
              const hidden = tab !== "All" && groupOf(st.stationType) !== tab;
              return (
                <div
                  key={id}
                  role="button"
                  tabIndex={0}
                  className={`tile ${kind}${felt ? ` felt-${felt}` : ""}${brand ? ` b-${brand}` : ""} ${info.tone}${info.paused ? " paused" : ""}${info.over ? " over" : ""}${info.due ? " due" : ""}${hidden ? " hid" : ""}`}
                  data-nudged={dx !== 0 || dy !== 0}
                  style={pct(box)}
                  onClick={() => {
                    if (!editing) onPick(st);
                  }}
                  onPointerDown={(e) => onDown(e, id)}
                  onPointerMove={(e) => onMove(e, c)}
                  onPointerUp={onUp}
                  onPointerCancel={onUp}
                  onKeyDown={(e) => onKey(e, id, c)}
                  suppressHydrationWarning // the live timer is read from the clock, so server and browser differ by a second
                  aria-label={`${st.name}, ${info.word}${info.time ? `, ${info.timeLabel} ${info.time}` : ""}${info.amount ? `, bill ${info.amount}` : ""}${editing ? ", drag to move" : ""}`}
                >
                  <TileDeco kind={kind} scene={scene} stationType={st.stationType} />
                  <div className="bd">
                    <div className="tn">
                      <KindIcon kind={kind} />
                      <span className="min-w-0 truncate" title={st.name}>{st.name}</span>
                    </div>
                    <div className="tt num" suppressHydrationWarning>{info.tt}</div>
                    <div className="ta num" suppressHydrationWarning>{info.over && info.amount ? `${info.amount} so far` : info.ta}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </figure>
    </div>
  );
}
