// Where each station stands on the floor. Shared by the 3D room and the card view,
// so both show the same arrangement.

import type { FloorStation } from "./floor-plan-editor";
import { findGameType, type GameModel } from "./game-catalog";

export const UNIT = 20; // 20 floor-plan px = 1 world unit
export const CANVAS_W = 960;
export const CANVAS_H = 580;
export const WORLD_W = CANVAS_W / UNIT;
export const WORLD_D = CANVAS_H / UNIT;

export type Kind = GameModel | "other";

export const KIND_LABEL: Record<Kind, string> = {
  pc: "PC Gaming",
  console: "Console Lounge",
  pool: "Cue Sports",
  sim: "Simulators",
  vr: "VR Zone",
  board: "Board Games",
  tabletennis: "Table Tennis",
  gametable: "Table Games",
  arcade: "Arcade",
  court: "Courts & Turfs",
  lane: "Bowling",
  room: "Rooms",
  other: "Stations",
};

const KIND_COLOR: Record<Kind, string> = {
  pc: "#4a4843",
  console: "#4a4843",
  pool: "#4a4843",
  sim: "#4a4843",
  vr: "#4a4843",
  board: "#4a4843",
  tabletennis: "#4a4843",
  gametable: "#4a4843",
  arcade: "#4a4843",
  court: "#4a4843",
  lane: "#4a4843",
  room: "#4a4843",
  other: "#4a4843",
};

/** Courts, lanes and rooms need a bigger footprint in the automatic layout. */
const KIND_SIZE: Partial<Record<Kind, [number, number]>> = {
  court: [9, 6.4],
  lane: [3.6, 9],
  room: [6.6, 5.4],
};

function kindOf(stationType: string): Kind {
  const fromCatalog = findGameType(stationType);
  if (fromCatalog) return fromCatalog.model;
  const t = stationType.toLowerCase();
  if (/(billiard|pool|snooker)/.test(t)) return "pool";
  if (/(carrom|chess|ludo|board)/.test(t)) return "board";
  if (/(ps\d|xbox|console|switch|playstation|nintendo)/.test(t)) return "console";
  if (/(sim|racing|rig|wheel)/.test(t)) return "sim";
  if (/vr/.test(t)) return "vr";
  if (/(pc|computer|desktop)/.test(t)) return "pc";
  if (/(turf|court|cricket|futsal)/.test(t)) return "court";
  if (/bowl/.test(t)) return "lane";
  if (/arcade/.test(t)) return "arcade";
  return "other";
}

export interface Placed {
  station: FloorStation;
  kind: Kind;
  x: number; // world center
  z: number;
  w: number; // world footprint
  d: number;
  rot: number; // radians
}

export interface Zone {
  id: string;
  label: string;
  x: number;
  z: number;
  w: number;
  d: number;
  color: string;
}

export const toWorldX = (px: number) => px / UNIT - WORLD_W / 2;
export const toWorldZ = (px: number) => px / UNIT - WORLD_D / 2;

/** Places stations: saved floor positions first, then an automatic zone-by-type layout for the rest. */
export function layoutStations(stations: FloorStation[]): { placed: Placed[]; autoZones: Zone[] } {
  const placed: Placed[] = [];
  const autoZones: Zone[] = [];
  const unplaced: FloorStation[] = [];

  for (const st of stations) {
    if (st.isPlacedOnFloor && st.floorX !== null && st.floorY !== null) {
      const fw = st.floorW || 110;
      const fh = st.floorH || 76;
      placed.push({
        station: st,
        kind: kindOf(st.stationType),
        x: toWorldX(st.floorX + fw / 2),
        z: toWorldZ(st.floorY + fh / 2),
        w: Math.max(4, fw / UNIT),
        d: Math.max(3.4, fh / UNIT),
        rot: -((st.floorRotation || 0) * Math.PI) / 180,
      });
    } else {
      unplaced.push(st);
    }
  }

  if (unplaced.length === 0) return { placed, autoZones };

  // Group unplaced stations by kind into labelled zones, laid out left-to-right, wrapping rows.
  const groups = new Map<Kind, FloorStation[]>();
  for (const st of unplaced) {
    const k = kindOf(st.stationType);
    groups.set(k, [...(groups.get(k) || []), st]);
  }
  const perRow = 4;
  // Start below anything already placed.
  let cursorZ = placed.length ? Math.max(...placed.map((p) => p.z + p.d / 2)) + 3 : -WORLD_D / 2 + 3;
  let cursorX = -WORLD_W / 2 + 2;
  let rowDepth = 0;

  for (const [kind, list] of groups) {
    const [cellW, cellD] = KIND_SIZE[kind] || [6.2, 5.4];
    const cols = Math.min(perRow, list.length);
    const rows = Math.ceil(list.length / perRow);
    const zoneW = cols * cellW + 1;
    const zoneD = rows * cellD + 1.6;
    if (cursorX + zoneW > WORLD_W / 2 + 6) {
      cursorX = -WORLD_W / 2 + 2;
      cursorZ += rowDepth + 3.2;
      rowDepth = 0;
    }
    autoZones.push({
      id: `auto-${kind}`,
      label: KIND_LABEL[kind],
      x: cursorX + zoneW / 2,
      z: cursorZ + zoneD / 2,
      w: zoneW,
      d: zoneD,
      color: KIND_COLOR[kind],
    });
    list.forEach((st, i) => {
      const c = i % perRow;
      const r = Math.floor(i / perRow);
      placed.push({
        station: st,
        kind,
        x: cursorX + 0.5 + c * cellW + cellW / 2,
        z: cursorZ + 1.1 + r * cellD + cellD / 2,
        w: cellW - 1.2,
        d: cellD - 1.4,
        rot: 0,
      });
    });
    cursorX += zoneW + 2;
    rowDepth = Math.max(rowDepth, zoneD);
  }

  return { placed, autoZones };
}
