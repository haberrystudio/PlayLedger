"use client";

// 3D Arena: a live, real-data isometric view of the venue floor.
// Built from the same stations and floor-plan elements as the 2D editor, so no extra setup is needed.

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { CameraControls, Grid } from "@react-three/drei";
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import * as THREE from "three";
import type { FloorElement, FloorStation } from "./floor-plan-editor";
import { formatClock, tileClock, useNowMs } from "./live-timers";
import { findGameType, type GameModel } from "./game-catalog";

const UNIT = 20; // 20 floor-plan px = 1 world unit
const CANVAS_W = 960;
const CANVAS_H = 580;
const WORLD_W = CANVAS_W / UNIT;
const WORLD_D = CANVAS_H / UNIT;

type Kind = GameModel | "other";

const KIND_LABEL: Record<Kind, string> = {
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
  pc: "#38bdf8",
  console: "#a855f7",
  pool: "#22c55e",
  sim: "#ff6a1a",
  vr: "#e879f9",
  board: "#f59e0b",
  tabletennis: "#3b82f6",
  gametable: "#14b8a6",
  arcade: "#f43f5e",
  court: "#84cc16",
  lane: "#eab308",
  room: "#818cf8",
  other: "#94a3b8",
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

const COLORS = {
  ready: "#a2e54b",
  occupied: "#22e4ff",
  soon: "#ff3fd0",
  paused: "#facc15",
  maintenance: "#71717a",
};

interface Placed {
  station: FloorStation;
  kind: Kind;
  x: number; // world center
  z: number;
  w: number; // world footprint
  d: number;
  rot: number; // radians
}

interface Zone {
  id: string;
  label: string;
  x: number;
  z: number;
  w: number;
  d: number;
  color: string;
}

const toWorldX = (px: number) => px / UNIT - WORLD_W / 2;
const toWorldZ = (px: number) => px / UNIT - WORLD_D / 2;

/** Places stations: saved floor positions first, then an automatic zone-by-type layout for the rest. */
function layoutStations(stations: FloorStation[]): { placed: Placed[]; autoZones: Zone[] } {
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

/** 2100 -> "+35m", 4200 -> "+1h 10m": cannot be mistaken for minutes:seconds. */
function overLabel(seconds: number): string {
  const m = Math.floor(seconds / 60);
  return m < 60 ? `+${m}m` : `+${Math.floor(m / 60)}h ${m % 60}m`;
}

function stationVisual(st: FloorStation, nowMs: number) {
  const session = st.sessions?.[0];
  const clock = session ? tileClock(session, nowMs) : null;
  const finishingSoon = (st.status === "occupied" && !!clock?.finishingSoon) || !!clock?.timeUp;
  const color = finishingSoon
    ? COLORS.soon
    : st.status === "occupied"
      ? COLORS.occupied
      : st.status === "paused"
        ? COLORS.paused
        : st.status === "maintenance"
          ? COLORS.maintenance
          : COLORS.ready;
  const statusText =
    st.status === "maintenance"
      ? "Maintenance"
      : clock
        ? st.status === "paused"
          ? `Paused · ${formatClock(clock.seconds)}`
          : clock.timeUp
            ? `Time up · ${overLabel(clock.overSeconds)}`
            : clock.mode === "remaining"
            ? `${formatClock(clock.seconds)} left`
            : `${formatClock(clock.seconds)} playing`
        : "Free";
  // Phones have room for a few characters only.
  const shortText = !clock || st.status === "maintenance"
    ? ""
    : st.status === "paused"
      ? "Paused"
      : clock.timeUp
        ? overLabel(clock.overSeconds)
        : formatClock(clock.seconds);
  const overSeconds = clock?.timeUp && st.status !== "maintenance" ? clock.overSeconds : null;
  return { color, statusText, shortText, overSeconds, live: st.status === "occupied" || st.status === "paused" };
}

/** Text drawn into a texture (no web-font download, renders inside WebGL with correct depth). */
function TextPlane({
  text,
  color,
  height,
  position,
  rotation = [0, 0, 0],
  align = "center",
  opacity = 0.9,
}: {
  text: string;
  color: string;
  height: number;
  position: [number, number, number];
  rotation?: [number, number, number];
  align?: "left" | "center";
  opacity?: number;
}) {
  const { texture, aspect } = useMemo(() => {
    const fontPx = 96;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d")!;
    const font = `900 ${fontPx}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    ctx.font = font;
    const spacing = fontPx * 0.12;
    const width = Math.ceil(ctx.measureText(text).width + spacing * text.length + fontPx);
    canvas.width = width;
    canvas.height = Math.ceil(fontPx * 1.6);
    ctx.font = font;
    (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${spacing}px`;
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 28;
    ctx.textBaseline = "middle";
    ctx.fillText(text, fontPx / 2, canvas.height / 2);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return { texture: tex, aspect: canvas.width / canvas.height };
  }, [text, color]);
  useEffect(() => () => texture.dispose(), [texture]);
  const w = height * aspect;
  return (
    <mesh position={align === "left" ? [position[0] + w / 2, position[1], position[2]] : position} rotation={rotation}>
      <planeGeometry args={[w, height]} />
      <meshBasicMaterial map={texture} transparent opacity={opacity} toneMapped={false} depthWrite={false} />
    </mesh>
  );
}

/* ------------------------------------------------------------------ */
/* Low-poly models                                                      */
/* ------------------------------------------------------------------ */

function NeonFrame({ w, d, color, intensity = 1.6 }: { w: number; d: number; color: string; intensity?: number }) {
  const t = 0.09;
  const h = 0.05;
  return (
    <group position={[0, h / 2 + 0.01, 0]}>
      {[
        [0, -d / 2, w, t],
        [0, d / 2, w, t],
        [-w / 2, 0, t, d],
        [w / 2, 0, t, d],
      ].map(([x, z, sw, sd], i) => (
        <mesh key={i} position={[x, 0, z]}>
          <boxGeometry args={[sw, h, sd]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={intensity} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

function Player({ position, rotation = 0, color, seated = true }: { position: [number, number, number]; rotation?: number; color: string; seated?: boolean }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      {/* torso */}
      <mesh position={[0, seated ? 1.25 : 1.45, 0]} castShadow>
        <boxGeometry args={[0.55, 0.7, 0.32]} />
        <meshStandardMaterial color={color} roughness={0.7} />
      </mesh>
      {/* head */}
      <mesh position={[0, seated ? 1.82 : 2.02, 0]} castShadow>
        <boxGeometry args={[0.36, 0.36, 0.36]} />
        <meshStandardMaterial color="#f1c7a1" roughness={0.8} />
      </mesh>
      {/* hair */}
      <mesh position={[0, seated ? 2.02 : 2.22, -0.02]}>
        <boxGeometry args={[0.38, 0.08, 0.38]} />
        <meshStandardMaterial color="#1f1a17" />
      </mesh>
      {/* legs */}
      {seated ? (
        <mesh position={[0, 0.88, 0.25]} castShadow>
          <boxGeometry args={[0.5, 0.22, 0.6]} />
          <meshStandardMaterial color="#1e293b" />
        </mesh>
      ) : (
        <mesh position={[0, 0.55, 0]} castShadow>
          <boxGeometry args={[0.45, 0.9, 0.28]} />
          <meshStandardMaterial color="#1e293b" />
        </mesh>
      )}
    </group>
  );
}

function Screen({ position, w, h, live, color }: { position: [number, number, number]; w: number; h: number; live: boolean; color: string }) {
  return (
    <group position={position}>
      <mesh castShadow>
        <boxGeometry args={[w + 0.12, h + 0.12, 0.08]} />
        <meshStandardMaterial color="#0a0a0f" roughness={0.4} />
      </mesh>
      <mesh position={[0, 0, 0.045]}>
        <planeGeometry args={[w, h]} />
        <meshStandardMaterial
          color={live ? color : "#0f172a"}
          emissive={live ? color : "#111827"}
          emissiveIntensity={live ? 0.9 : 0.25}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

function PcModel({ live, accent, player }: { live: boolean; accent: string; player: string | null }) {
  return (
    <group>
      {/* desk */}
      <mesh position={[0, 0.95, -0.55]} castShadow receiveShadow>
        <boxGeometry args={[2.6, 0.1, 1.1]} />
        <meshStandardMaterial color="#1c1f2b" roughness={0.6} />
      </mesh>
      {[-1.2, 1.2].map((x) => (
        <mesh key={x} position={[x, 0.47, -0.55]} castShadow>
          <boxGeometry args={[0.08, 0.95, 1]} />
          <meshStandardMaterial color="#111318" />
        </mesh>
      ))}
      <Screen position={[0, 1.55, -0.95]} w={1.5} h={0.85} live={live} color={accent} />
      {/* tower with RGB strip */}
      <mesh position={[1.0, 1.3, -0.7]} castShadow>
        <boxGeometry args={[0.32, 0.6, 0.6]} />
        <meshStandardMaterial color="#0d0f16" />
      </mesh>
      <mesh position={[0.83, 1.3, -0.7]}>
        <boxGeometry args={[0.02, 0.5, 0.5]} />
        <meshStandardMaterial color="#a855f7" emissive="#a855f7" emissiveIntensity={1.4} toneMapped={false} />
      </mesh>
      {/* chair */}
      <mesh position={[0, 0.62, 0.45]} castShadow>
        <boxGeometry args={[0.75, 0.14, 0.7]} />
        <meshStandardMaterial color="#b91c1c" roughness={0.7} />
      </mesh>
      <mesh position={[0, 1.15, 0.82]} castShadow>
        <boxGeometry args={[0.75, 1.0, 0.12]} />
        <meshStandardMaterial color="#b91c1c" roughness={0.7} />
      </mesh>
      {player && <Player position={[0, 0, 0.42]} rotation={Math.PI} color={player} />}
    </group>
  );
}

function ConsoleModel({ live, accent, player }: { live: boolean; accent: string; player: string | null }) {
  return (
    <group>
      {/* TV on stand */}
      <mesh position={[0, 0.4, -1.25]} castShadow>
        <boxGeometry args={[2.2, 0.8, 0.5]} />
        <meshStandardMaterial color="#14161f" />
      </mesh>
      <Screen position={[0, 1.55, -1.3]} w={2.4} h={1.3} live={live} color={accent} />
      {/* couch */}
      <mesh position={[0, 0.45, 0.75]} castShadow receiveShadow>
        <boxGeometry args={[2.7, 0.55, 1.0]} />
        <meshStandardMaterial color="#3730a3" roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.95, 1.18]} castShadow>
        <boxGeometry args={[2.7, 0.75, 0.25]} />
        <meshStandardMaterial color="#312e81" roughness={0.85} />
      </mesh>
      {[-1.3, 1.3].map((x) => (
        <mesh key={x} position={[x, 0.75, 0.75]} castShadow>
          <boxGeometry args={[0.22, 0.45, 1.0]} />
          <meshStandardMaterial color="#312e81" roughness={0.85} />
        </mesh>
      ))}
      {player && <Player position={[-0.4, -0.15, 0.7]} rotation={Math.PI} color={player} />}
    </group>
  );
}

function PoolModel({ w, live, player }: { w: number; live: boolean; player: string | null }) {
  const tw = Math.min(3.8, w - 0.8);
  const td = tw * 0.55;
  const balls: Array<[number, number, string]> = [
    [0.5, 0, "#facc15"],
    [0.75, 0.15, "#dc2626"],
    [0.75, -0.15, "#2563eb"],
    [1.0, 0.3, "#16a34a"],
    [1.0, 0, "#111111"],
    [1.0, -0.3, "#ea580c"],
    [-0.9, 0, "#f8fafc"],
  ];
  return (
    <group>
      {/* legs */}
      {[
        [-tw / 2 + 0.25, -td / 2 + 0.25],
        [tw / 2 - 0.25, -td / 2 + 0.25],
        [-tw / 2 + 0.25, td / 2 - 0.25],
        [tw / 2 - 0.25, td / 2 - 0.25],
      ].map(([x, z], i) => (
        <mesh key={i} position={[x, 0.4, z]} castShadow>
          <boxGeometry args={[0.22, 0.8, 0.22]} />
          <meshStandardMaterial color="#3b2416" />
        </mesh>
      ))}
      {/* felt */}
      <mesh position={[0, 0.88, 0]} castShadow receiveShadow>
        <boxGeometry args={[tw, 0.14, td]} />
        <meshStandardMaterial color="#0f7a43" roughness={0.95} />
      </mesh>
      {/* rails */}
      {[
        [0, -td / 2 - 0.1, tw + 0.4, 0.2],
        [0, td / 2 + 0.1, tw + 0.4, 0.2],
        [-tw / 2 - 0.1, 0, 0.2, td],
        [tw / 2 + 0.1, 0, 0.2, td],
      ].map(([x, z, sw, sd], i) => (
        <mesh key={i} position={[x, 0.98, z]} castShadow>
          <boxGeometry args={[sw, 0.16, sd]} />
          <meshStandardMaterial color="#4a2c1a" roughness={0.6} />
        </mesh>
      ))}
      {balls.map(([x, z, c], i) => (
        <mesh key={i} position={[x * (tw / 3.8), 1.02, z * (td / 2.1)]} castShadow>
          <sphereGeometry args={[0.08, 12, 12]} />
          <meshStandardMaterial color={c} roughness={0.25} />
        </mesh>
      ))}
      {/* hanging lamp */}
      <mesh position={[0, 3.1, 0]}>
        <boxGeometry args={[tw * 0.7, 0.12, 0.4]} />
        <meshStandardMaterial
          color="#fef3c7"
          emissive="#fde68a"
          emissiveIntensity={live ? 1.4 : 0.35}
          toneMapped={false}
        />
      </mesh>
      {player && <Player position={[tw / 2 + 0.6, 0, 0.3]} rotation={-Math.PI / 2} color={player} seated={false} />}
    </group>
  );
}

function SimModel({ live, accent, player }: { live: boolean; accent: string; player: string | null }) {
  return (
    <group>
      <mesh position={[0, 0.12, 0.2]} receiveShadow castShadow>
        <boxGeometry args={[1.6, 0.24, 2.6]} />
        <meshStandardMaterial color="#1f2230" />
      </mesh>
      <mesh position={[0, 0.7, 0.7]} castShadow>
        <boxGeometry args={[0.8, 0.9, 0.9]} />
        <meshStandardMaterial color="#b91c1c" roughness={0.6} />
      </mesh>
      <mesh position={[0, 1.0, -0.35]} rotation={[Math.PI / 2.4, 0, 0]} castShadow>
        <torusGeometry args={[0.24, 0.05, 8, 20]} />
        <meshStandardMaterial color="#111" />
      </mesh>
      {[-1.25, 0, 1.25].map((x, i) => (
        <group key={x} position={[x, 0, 0]} rotation={[0, i === 0 ? 0.45 : i === 2 ? -0.45 : 0, 0]}>
          <Screen position={[0, 1.55, -1.0]} w={1.2} h={0.7} live={live} color={accent} />
        </group>
      ))}
      {player && <Player position={[0, -0.05, 0.55]} rotation={Math.PI} color={player} />}
    </group>
  );
}

function PodModel({ live, accent, player }: { live: boolean; accent: string; player: string | null }) {
  return (
    <group>
      <mesh position={[0, 0.1, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[1.3, 1.4, 0.2, 32]} />
        <meshStandardMaterial color="#1f2230" />
      </mesh>
      <mesh position={[0, 0.21, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.05, 1.2, 48]} />
        <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={live ? 1.6 : 0.5} toneMapped={false} />
      </mesh>
      {player && <Player position={[0, 0.2, 0]} color={player} seated={false} />}
    </group>
  );
}

/** Board-game tabletop texture: carrom, chess, ludo or plain wood. */
function useBoardTexture(variant: string) {
  return useMemo(() => {
    const size = 256;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d")!;
    const v = variant.toLowerCase();
    if (v.includes("chess")) {
      const cell = size / 8;
      for (let r = 0; r < 8; r += 1)
        for (let c = 0; c < 8; c += 1) {
          ctx.fillStyle = (r + c) % 2 ? "#3f2a1d" : "#e8d5b5";
          ctx.fillRect(c * cell, r * cell, cell, cell);
        }
    } else if (v.includes("ludo")) {
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(0, 0, size, size);
      const q = size * 0.4;
      [["#dc2626", 0, 0], ["#16a34a", size - q, 0], ["#2563eb", 0, size - q], ["#facc15", size - q, size - q]].forEach(
        ([c, x, y]) => {
          ctx.fillStyle = c as string;
          ctx.fillRect(x as number, y as number, q, q);
        },
      );
    } else if (v.includes("carrom")) {
      ctx.fillStyle = "#e9c98f";
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = "#7c2d12";
      ctx.lineWidth = 3;
      ctx.strokeRect(36, 36, size - 72, size - 72);
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, 30, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#111";
      [[14, 14], [size - 14, 14], [14, size - 14], [size - 14, size - 14]].forEach(([x, y]) => {
        ctx.beginPath();
        ctx.arc(x, y, 11, 0, Math.PI * 2);
        ctx.fill();
      });
    } else {
      ctx.fillStyle = "#7c4a2d";
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = "#facc15";
      ctx.fillRect(size * 0.3, size * 0.35, size * 0.18, size * 0.24);
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(size * 0.55, size * 0.42, size * 0.14, size * 0.2);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, [variant]);
}

function Stool({ position }: { position: [number, number, number] }) {
  return (
    <mesh position={position} castShadow>
      <cylinderGeometry args={[0.28, 0.28, 0.6, 16]} />
      <meshStandardMaterial color="#27272a" roughness={0.7} />
    </mesh>
  );
}

function BoardModel({ variant, player }: { variant: string; player: string | null }) {
  const tex = useBoardTexture(variant);
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <group>
      <mesh position={[0, 0.42, 0]} castShadow>
        <boxGeometry args={[0.3, 0.84, 0.3]} />
        <meshStandardMaterial color="#1f1f23" />
      </mesh>
      <mesh position={[0, 0.88, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.9, 0.1, 1.9]} />
        <meshStandardMaterial color="#3b2416" roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.94, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1.7, 1.7]} />
        <meshStandardMaterial map={tex} roughness={0.8} />
      </mesh>
      <Stool position={[0, 0.3, 1.35]} />
      <Stool position={[0, 0.3, -1.35]} />
      {player && <Player position={[0, -0.25, 1.35]} rotation={Math.PI} color={player} />}
    </group>
  );
}

function TableTennisModel({ player }: { player: string | null }) {
  return (
    <group>
      {[
        [-1.2, -0.6],
        [1.2, -0.6],
        [-1.2, 0.6],
        [1.2, 0.6],
      ].map(([x, z], i) => (
        <mesh key={i} position={[x, 0.38, z]} castShadow>
          <boxGeometry args={[0.08, 0.76, 0.08]} />
          <meshStandardMaterial color="#111" />
        </mesh>
      ))}
      <mesh position={[0, 0.8, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.74, 0.06, 1.52]} />
        <meshStandardMaterial color="#1d4ed8" roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.835, 0]}>
        <boxGeometry args={[2.74, 0.005, 0.03]} />
        <meshStandardMaterial color="#f8fafc" />
      </mesh>
      <mesh position={[0, 0.92, 0]}>
        <boxGeometry args={[0.02, 0.16, 1.7]} />
        <meshStandardMaterial color="#e5e7eb" transparent opacity={0.85} />
      </mesh>
      {player && <Player position={[1.75, 0, 0]} rotation={-Math.PI / 2} color={player} seated={false} />}
    </group>
  );
}

function GameTableModel({ variant, player }: { variant: string; player: string | null }) {
  const isFoosball = variant.toLowerCase().includes("foos");
  return (
    <group>
      <mesh position={[0, 0.45, 0]} castShadow>
        <boxGeometry args={[2.2, 0.9, 1.2]} />
        <meshStandardMaterial color={isFoosball ? "#1f2937" : "#e5e7eb"} roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.91, 0]}>
        <boxGeometry args={[2.0, 0.02, 1.0]} />
        <meshStandardMaterial
          color={isFoosball ? "#15803d" : "#0ea5e9"}
          emissive={isFoosball ? "#000000" : "#0ea5e9"}
          emissiveIntensity={isFoosball ? 0 : 0.25}
        />
      </mesh>
      {isFoosball &&
        [-0.75, -0.25, 0.25, 0.75].map((x) => (
          <mesh key={x} position={[x, 1.05, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.025, 0.025, 1.6, 8]} />
            <meshStandardMaterial color="#d4d4d8" metalness={0.8} roughness={0.3} />
          </mesh>
        ))}
      {player && <Player position={[1.5, 0, 0]} rotation={-Math.PI / 2} color={player} seated={false} />}
    </group>
  );
}

function ArcadeModel({ live, accent, player }: { live: boolean; accent: string; player: string | null }) {
  return (
    <group>
      <mesh position={[0, 1.2, -0.4]} castShadow>
        <boxGeometry args={[1.1, 2.4, 0.9]} />
        <meshStandardMaterial color="#18181b" roughness={0.5} />
      </mesh>
      <mesh position={[0, 2.3, 0.06]}>
        <boxGeometry args={[1.0, 0.24, 0.02]} />
        <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={1.8} toneMapped={false} />
      </mesh>
      <Screen position={[0, 1.6, 0.06]} w={0.8} h={0.6} live={live} color="#7c3aed" />
      <mesh position={[0, 1.05, 0.18]} rotation={[-0.4, 0, 0]}>
        <boxGeometry args={[1.0, 0.06, 0.4]} />
        <meshStandardMaterial color="#27272a" />
      </mesh>
      {player && <Player position={[0, 0, 0.75]} rotation={Math.PI} color={player} seated={false} />}
    </group>
  );
}

function CourtModel({ w, d, variant, player }: { w: number; d: number; variant: string; player: string | null }) {
  const v = variant.toLowerCase();
  const surface = v.includes("badminton") ? "#166534" : v.includes("pickle") || v.includes("basket") ? "#1e40af" : v.includes("trampoline") ? "#111827" : "#15803d";
  const cw = w - 0.6;
  const cd = d - 0.6;
  const hasNet = v.includes("badminton") || v.includes("pickle");
  return (
    <group>
      <mesh position={[0, 0.03, 0]} receiveShadow>
        <boxGeometry args={[cw, 0.04, cd]} />
        <meshStandardMaterial color={surface} roughness={0.95} />
      </mesh>
      {[
        [0, -cd / 2 + 0.2, cw - 0.4, 0.05],
        [0, cd / 2 - 0.2, cw - 0.4, 0.05],
        [-cw / 2 + 0.2, 0, 0.05, cd - 0.4],
        [cw / 2 - 0.2, 0, 0.05, cd - 0.4],
        [0, 0, 0.05, cd - 0.4],
      ].map(([x, z, sw, sd], i) => (
        <mesh key={i} position={[x, 0.06, z]}>
          <boxGeometry args={[sw, 0.005, sd]} />
          <meshStandardMaterial color="#f8fafc" />
        </mesh>
      ))}
      {hasNet && (
        <mesh position={[0, 0.6, 0]}>
          <boxGeometry args={[0.03, 0.9, cd - 0.2]} />
          <meshStandardMaterial color="#e5e7eb" transparent opacity={0.6} />
        </mesh>
      )}
      {!hasNet && (
        // netted cage posts for turfs
        [
          [-cw / 2, -cd / 2],
          [cw / 2, -cd / 2],
          [-cw / 2, cd / 2],
          [cw / 2, cd / 2],
        ].map(([x, z], i) => (
          <mesh key={i} position={[x, 1.6, z]} castShadow>
            <cylinderGeometry args={[0.06, 0.06, 3.2, 8]} />
            <meshStandardMaterial color="#a1a1aa" metalness={0.6} roughness={0.4} />
          </mesh>
        ))
      )}
      {player && (
        <>
          <Player position={[-cw / 4, 0, 0.3]} rotation={Math.PI / 2} color={player} seated={false} />
          <Player position={[cw / 4, 0, -0.3]} rotation={-Math.PI / 2} color="#f97316" seated={false} />
        </>
      )}
    </group>
  );
}

function LaneModel({ d, player }: { d: number; player: string | null }) {
  const len = d - 0.6;
  const pins: Array<[number, number]> = [
    [0, 0],
    [-0.15, 0.25],
    [0.15, 0.25],
    [-0.3, 0.5],
    [0, 0.5],
    [0.3, 0.5],
  ];
  return (
    <group>
      <mesh position={[0, 0.05, 0]} receiveShadow>
        <boxGeometry args={[1.4, 0.1, len]} />
        <meshStandardMaterial color="#c08a4a" roughness={0.35} />
      </mesh>
      {[-0.8, 0.8].map((x) => (
        <mesh key={x} position={[x, 0.06, 0]}>
          <boxGeometry args={[0.2, 0.08, len]} />
          <meshStandardMaterial color="#27272a" />
        </mesh>
      ))}
      {pins.map(([x, z], i) => (
        <mesh key={i} position={[x, 0.3, -len / 2 + 0.5 + z * -1]} castShadow>
          <cylinderGeometry args={[0.06, 0.08, 0.4, 10]} />
          <meshStandardMaterial color="#f8fafc" />
        </mesh>
      ))}
      {player && <Player position={[0, 0, len / 2 - 0.4]} rotation={Math.PI} color={player} seated={false} />}
    </group>
  );
}

function RoomModel({ w, d, live, accent, player }: { w: number; d: number; live: boolean; accent: string; player: string | null }) {
  const rw = w - 0.5;
  const rd = d - 0.5;
  return (
    <group>
      {/* three low glass-topped walls, open to the camera */}
      <mesh position={[0, 0.9, -rd / 2]} castShadow>
        <boxGeometry args={[rw, 1.8, 0.12]} />
        <meshStandardMaterial color="#1e1b4b" roughness={0.8} />
      </mesh>
      {[-rw / 2, rw / 2].map((x) => (
        <mesh key={x} position={[x, 0.9, 0]} castShadow>
          <boxGeometry args={[0.12, 1.8, rd]} />
          <meshStandardMaterial color="#1e1b4b" roughness={0.8} />
        </mesh>
      ))}
      <Screen position={[0, 1.2, -rd / 2 + 0.1]} w={Math.min(2.6, rw - 1)} h={1.2} live={live} color={accent} />
      <mesh position={[0, 0.4, rd / 4]} castShadow>
        <boxGeometry args={[Math.min(3, rw - 1), 0.5, 0.9]} />
        <meshStandardMaterial color="#4c1d95" roughness={0.85} />
      </mesh>
      {player && (
        <>
          <Player position={[-0.5, -0.2, rd / 4]} rotation={Math.PI} color={player} />
          <Player position={[0.5, -0.2, rd / 4]} rotation={Math.PI} color="#f472b6" />
        </>
      )}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Station                                                              */
/* ------------------------------------------------------------------ */

function StationNode({
  item,
  nowMs,
  hovered,
  onHover,
  onClick,
}: {
  item: Placed;
  nowMs: number;
  hovered: boolean;
  onHover: (id: string | null) => void;
  onClick?: (station: FloorStation) => void;
}) {
  const { station: st, kind, x, z, w, d, rot } = item;
  const { color, live } = stationVisual(st, nowMs);
  const playerColor = live ? (st.status === "paused" ? "#64748b" : "#38bdf8") : null;
  const screenColor = st.status === "paused" ? "#78350f" : "#2563eb";

  return (
    <group
      position={[x, 0, z]}
      rotation={[0, rot, 0]}
      onClick={(e) => {
        e.stopPropagation();
        onClick?.(st);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        onHover(st.id);
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        onHover(null);
        document.body.style.cursor = "";
      }}
    >
      {/* pad */}
      <mesh position={[0, 0.01, 0]} receiveShadow>
        <boxGeometry args={[w, 0.02, d]} />
        <meshStandardMaterial color={hovered ? "#1a1d2b" : "#12141d"} roughness={0.9} />
      </mesh>
      <NeonFrame w={w} d={d} color={color} intensity={hovered ? 2.4 : 1.5} />

      {kind === "pc" && <PcModel live={live} accent={screenColor} player={playerColor} />}
      {kind === "console" && <ConsoleModel live={live} accent={screenColor} player={playerColor} />}
      {kind === "pool" && <PoolModel w={w} live={live} player={playerColor} />}
      {kind === "sim" && <SimModel live={live} accent={screenColor} player={playerColor} />}
      {(kind === "vr" || kind === "other") && <PodModel live={live} accent={color} player={playerColor} />}
      {kind === "board" && <BoardModel variant={st.stationType} player={playerColor} />}
      {kind === "tabletennis" && <TableTennisModel player={playerColor} />}
      {kind === "gametable" && <GameTableModel variant={st.stationType} player={playerColor} />}
      {kind === "arcade" && <ArcadeModel live={live} accent={color} player={playerColor} />}
      {kind === "court" && <CourtModel w={w} d={d} variant={st.stationType} player={playerColor} />}
      {kind === "lane" && <LaneModel d={d} player={playerColor} />}
      {kind === "room" && <RoomModel w={w} d={d} live={live} accent={screenColor} player={playerColor} />}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Venue shell: floor, zones, desk, walls                               */
/* ------------------------------------------------------------------ */

function ZoneMarker({ zone }: { zone: Zone }) {
  return (
    <group position={[zone.x, 0, zone.z]}>
      <mesh position={[0, 0.005, 0]} receiveShadow>
        <boxGeometry args={[zone.w, 0.01, zone.d]} />
        <meshStandardMaterial color={zone.color} transparent opacity={0.05} />
      </mesh>
      <NeonFrame w={zone.w} d={zone.d} color={zone.color} intensity={0.9} />
      <TextPlane
        text={zone.label.toUpperCase()}
        color={zone.color}
        height={0.9}
        align="left"
        position={[-zone.w / 2 + 0.1, 0.04, zone.d / 2 + 0.65]}
        rotation={[-Math.PI / 2, 0, 0]}
        opacity={0.8}
      />
    </group>
  );
}

function ReceptionDesk({ el }: { el: FloorElement }) {
  const w = Math.max(3, el.w / UNIT);
  const d = Math.max(1, el.h / UNIT);
  return (
    <group position={[toWorldX(el.x + el.w / 2), 0, toWorldZ(el.y + el.h / 2)]}>
      <mesh position={[0, 0.55, 0]} castShadow receiveShadow>
        <boxGeometry args={[w, 1.1, d]} />
        <meshStandardMaterial color="#1c1f2b" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.35, d / 2 + 0.01]}>
        <boxGeometry args={[w * 0.92, 0.06, 0.02]} />
        <meshStandardMaterial color="#22d3ee" emissive="#22d3ee" emissiveIntensity={2} toneMapped={false} />
      </mesh>
      <Player position={[0, -0.1, -d / 2 - 0.5]} color="#f8fafc" seated={false} />
      <TextPlane
        text={(el.label || "Reception").toUpperCase()}
        color="#22d3ee"
        height={0.8}
        position={[0, 0.04, d / 2 + 1.0]}
        rotation={[-Math.PI / 2, 0, 0]}
      />
    </group>
  );
}

function Wall({ el }: { el: FloorElement }) {
  const w = Math.max(0.3, el.w / UNIT);
  const d = Math.max(0.3, el.h / UNIT);
  return (
    <mesh position={[toWorldX(el.x + el.w / 2), 1.2, toWorldZ(el.y + el.h / 2)]} castShadow receiveShadow>
      <boxGeometry args={[w, 2.4, d]} />
      <meshStandardMaterial color="#1a1c26" roughness={0.8} />
    </mesh>
  );
}

function ArenaShell({ venueName, extentX, extentZ }: { venueName: string; extentX: [number, number]; extentZ: [number, number] }) {
  const [minX, maxX] = extentX;
  const [minZ, maxZ] = extentZ;
  const backZ = minZ - 2;
  const leftX = minX - 2;
  const width = maxX - minX + 4;
  const depth = maxZ - minZ + 4;
  return (
    <group>
      {/* back wall */}
      <mesh position={[(minX + maxX) / 2, 2.6, backZ]} receiveShadow>
        <boxGeometry args={[width, 5.2, 0.3]} />
        <meshStandardMaterial color="#10121a" roughness={0.9} />
      </mesh>
      <mesh position={[(minX + maxX) / 2, 5.25, backZ + 0.16]}>
        <boxGeometry args={[width, 0.08, 0.04]} />
        <meshStandardMaterial color="#a2e54b" emissive="#a2e54b" emissiveIntensity={2} toneMapped={false} />
      </mesh>
      {/* left wall */}
      <mesh position={[leftX, 2.6, (minZ + maxZ) / 2]} receiveShadow>
        <boxGeometry args={[0.3, 5.2, depth]} />
        <meshStandardMaterial color="#0e1017" roughness={0.9} />
      </mesh>
      <mesh position={[leftX + 0.16, 5.25, (minZ + maxZ) / 2]}>
        <boxGeometry args={[0.04, 0.08, depth]} />
        <meshStandardMaterial color="#ff6a1a" emissive="#ff6a1a" emissiveIntensity={2} toneMapped={false} />
      </mesh>
      <TextPlane text={venueName.toUpperCase()} color="#a2e54b" height={2.2} position={[(minX + maxX) / 2, 3.1, backZ + 0.17]} />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Main component                                                       */
/* ------------------------------------------------------------------ */

type CameraPreset = { id: string; label: string };

/** Frames the overview once the camera controls exist, and again only when the layout size changes. */
function ControlsReady({ frameKey, onReady }: { frameKey: string; onReady: () => void }) {
  const ctl = useThree((st) => st.controls);
  const cb = useRef(onReady);
  useEffect(() => {
    cb.current = onReady;
  });
  useEffect(() => {
    if (ctl) cb.current();
  }, [ctl, frameKey]);
  return null;
}

/** Projects each station's label anchor to screen space on every rendered frame (no React re-render). */
function LabelSync({
  anchors,
  refs,
}: {
  anchors: Array<{ id: string; pos: [number, number, number] }>;
  refs: MutableRefObject<Map<string, HTMLDivElement>>;
}) {
  const { camera, size } = useThree();
  const v = useMemo(() => new THREE.Vector3(), []);
  // Reused between frames so de-collision allocates nothing per frame.
  const workRef = useRef({ items: [] as Array<{ el: HTMLDivElement; x: number; y: number; w: number; h: number; pri: number; vis: boolean }>, boxes: [] as number[], full: new WeakMap<HTMLElement, [number, number]>() });
  useFrame(() => {
    const work = workRef.current;
    const items = work.items;
    items.length = 0;
    // 1) read: project anchors and measure label sizes (no writes yet, so no forced layout)
    for (const a of anchors) {
      const el = refs.current.get(a.id);
      if (!el) continue;
      v.set(a.pos[0], a.pos[1], a.pos[2]).project(camera);
      const vis = v.z < 1 && Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.15;
      const x = (v.x * 0.5 + 0.5) * size.width;
      const y = (-v.y * 0.5 + 0.5) * size.height;
      // Use the label's full (expanded) size, so a collapsed dot doesn't flicker back open.
      let wh = work.full.get(el);
      if (!wh || el.dataset.c !== "1") {
        const inner = el.firstElementChild as HTMLElement | null;
        if (inner && el.dataset.c !== "1") {
          wh = [inner.offsetWidth, inner.offsetHeight];
          work.full.set(el, wh);
        }
      }
      const w = wh?.[0] ?? 60;
      const h = wh?.[1] ?? 22;
      // keep the whole label inside the frame on narrow screens
      const xc = Math.min(Math.max(x, w / 2 + 6), size.width - w / 2 - 6);
      // busy stations and labels nearer the camera (lower on screen) win the space
      const pri = (el.dataset.busy ? 10000 : 0) + y;
      items.push({ el, x: xc, y, w, h, pri, vis });
    }
    items.sort((p, q) => q.pri - p.pri);
    // 2) place greedily: try the natural spot, then nudge up; otherwise collapse to a dot
    const boxes = work.boxes;
    boxes.length = 0;
    const hits = (l: number, t: number, w: number, h: number) => {
      for (let i = 0; i < boxes.length; i += 4) {
        if (l < boxes[i] + boxes[i + 2] + 3 && l + w + 3 > boxes[i] && t < boxes[i + 1] + boxes[i + 3] + 2 && t + h + 2 > boxes[i + 1]) return true;
      }
      return false;
    };
    for (const it of items) {
      let dy = 0;
      let ok = false;
      if (it.vis) {
        for (const step of [0, 1, 2]) {
          const t = it.y - it.h - step * (it.h + 3);
          if (!hits(it.x - it.w / 2, t, it.w, it.h)) {
            dy = -step * (it.h + 3);
            ok = true;
            boxes.push(it.x - it.w / 2, t, it.w, it.h);
            break;
          }
        }
      }
      const collapsed = it.vis && !ok;
      if ((it.el.dataset.c === "1") !== collapsed) it.el.dataset.c = collapsed ? "1" : "";
      // 3) write
      it.el.style.transform = `translate3d(${it.x.toFixed(1)}px, ${(it.y + dy).toFixed(1)}px, 0) translate(-50%, -100%)`;
      it.el.style.opacity = it.vis ? "1" : "0";
    }
  });
  return null;
}

export function Arena3D({
  stations,
  floorPlan,
  venueName,
  onStationClick,
}: {
  stations: FloorStation[];
  floorPlan: { elements?: FloorElement[] } | null;
  venueName: string;
  onStationClick?: (station: FloorStation) => void;
}) {
  const controls = useRef<CameraControls | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const nowMs = useNowMs();
  const [activePreset, setActivePreset] = useState("overview");
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const labelRefs = useRef(new Map<string, HTMLDivElement>());
  const reducedMotion = useMemo(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    [],
  );

  const { placed, autoZones } = useMemo(() => layoutStations(stations), [stations]);
  const elements = floorPlan?.elements || [];
  const drawnZones: Zone[] = elements
    .filter((e) => e.type === "zone" || e.type === "room")
    .map((e) => ({
      id: e.id,
      label: e.label,
      x: toWorldX(e.x + e.w / 2),
      z: toWorldZ(e.y + e.h / 2),
      w: e.w / UNIT,
      d: e.h / UNIT,
      color: e.type === "room" ? "#6366f1" : e.color || "#ff6a1a",
    }));

  // Scene bounds for walls and camera framing.
  const extent = useMemo(() => {
    const xs: number[] = [];
    const zs: number[] = [];
    for (const p of placed) {
      xs.push(p.x - p.w / 2, p.x + p.w / 2);
      zs.push(p.z - p.d / 2, p.z + p.d / 2);
    }
    for (const zn of [...drawnZones, ...autoZones]) {
      xs.push(zn.x - zn.w / 2, zn.x + zn.w / 2);
      zs.push(zn.z - zn.d / 2, zn.z + zn.d / 2);
    }
    if (!xs.length) return { x: [-10, 10] as [number, number], z: [-6, 6] as [number, number] };
    return {
      x: [Math.min(...xs), Math.max(...xs)] as [number, number],
      z: [Math.min(...zs), Math.max(...zs)] as [number, number],
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placed, autoZones, elements.length]);

  const center = {
    x: (extent.x[0] + extent.x[1]) / 2,
    z: (extent.z[0] + extent.z[1]) / 2,
  };
  const span = Math.max(extent.x[1] - extent.x[0], (extent.z[1] - extent.z[0]) * 1.4, 16);

  const anchors = useMemo(
    () =>
      placed.map((p) => ({
        id: p.station.id,
        pos: [p.x, p.kind === "pool" ? 3.7 : p.kind === "arcade" || p.kind === "room" ? 3.6 : 3.1, p.z] as [number, number, number],
      })),
    [placed],
  );

  const kindsPresent = Array.from(new Set(placed.map((p) => p.kind)));
  const presets: CameraPreset[] = [
    { id: "overview", label: "Overview" },
    ...kindsPresent.map((k) => ({ id: k, label: KIND_LABEL[k] })),
    { id: "top", label: "Top" },
  ];

  const goTo = (id: string, instant = false) => {
    const c = controls.current;
    if (!c) return;
    setActivePreset(id);
    // The first framing jumps straight there, so a phone never opens half way through a camera move.
    const smooth = !reducedMotion && !instant;
    // Narrow (phone) screens see less width, so pull the camera back to keep the whole floor in view.
    const el = wrapRef.current;
    const aspect = el && el.clientHeight ? el.clientWidth / el.clientHeight : 1.6;
    const pull = aspect >= 1.6 ? 1 : Math.min(3, 2.1 / aspect);
    if (id === "overview") {
      const d = span * pull;
      if (aspect < 1) {
        // Portrait phones: turn the floor so its long side runs down the screen, and look down steeply.
        // 0.344 = tan(half of the 38 degree vertical field of view).
        const wide = extent.x[1] - extent.x[0];
        const deep = extent.z[1] - extent.z[0];
        const dist = Math.max(deep / 2 / (0.344 * aspect), ((wide * 0.9) / 2 / 0.344) * 1.12) * 1.04;
        // Aim a little past the middle so the near end clears the buttons at the bottom.
        const tx = center.x + wide * 0.06;
        void c.setLookAt(tx + dist * 0.42, dist * 0.91, center.z, tx, 0, center.z, smooth);
        return;
      }
      // A full-width screen still needs some distance, or the end rooms fall off the sides.
      const far = Math.max(d, span * 1.45);
      void c.setLookAt(center.x + far * 0.08, far * 0.5, center.z + far * 0.6, center.x, 0, center.z + span * 0.04, smooth);
      return;
    }
    if (id === "top") {
      void c.setLookAt(center.x, span * 1.15 * pull, center.z + 0.01, center.x, 0, center.z, smooth);
      return;
    }
    const group = placed.filter((p) => p.kind === id);
    if (!group.length) return;
    const gx = group.reduce((s, p) => s + p.x, 0) / group.length;
    const gz = group.reduce((s, p) => s + p.z, 0) / group.length;
    const gs = Math.max(10, Math.max(...group.map((p) => Math.abs(p.x - gx))) * 2 + 8);
    const g = gs * pull;
    void c.setLookAt(gx + g * 0.2, g * 0.55, gz + g * 0.62, gx, 0.6, gz, smooth);
  };

  const goToRef = useRef(goTo);
  useEffect(() => {
    goToRef.current = goTo;
  });
  const frameKey = `${span.toFixed(1)}|${center.x.toFixed(1)}|${center.z.toFixed(1)}`;

  const counts = {
    free: stations.filter((s) => s.status === "ready").length,
    live: stations.filter((s) => s.status === "occupied").length,
    paused: stations.filter((s) => s.status === "paused").length,
  };

  // Longest over time first, so the most urgent one is always in sight.
  const overdue = stations
    .map((st) => ({ st, over: stationVisual(st, nowMs).overSeconds }))
    .filter((o): o is { st: FloorStation; over: number } => o.over !== null)
    .sort((a, b) => b.over - a.over);

  return (
    <div className="pl-arena" ref={wrapRef}>
      <Canvas
        shadows="percentage"
        dpr={[1, 1.75]}
        frameloop="demand"
        camera={{ position: [0, 26, 30], fov: 38, near: 0.5, far: 300 }}
        gl={{ antialias: true, powerPreference: "high-performance" }}
        onPointerMissed={() => (document.body.style.cursor = "")}
      >
        <color attach="background" args={["#07080d"]} />
        <fog attach="fog" args={["#07080d", span * 1.4, span * 3.2]} />

        <hemisphereLight args={["#c7d2fe", "#0b0c12", 0.55]} />
        <ambientLight intensity={0.25} />
        <directionalLight
          position={[center.x + 14, 26, center.z + 12]}
          intensity={1.35}
          castShadow
          shadow-mapSize={[1024, 1024]}
          shadow-camera-left={-span}
          shadow-camera-right={span}
          shadow-camera-top={span}
          shadow-camera-bottom={-span}
        />
        <pointLight position={[center.x - span * 0.3, 6, center.z - 4]} color="#a855f7" intensity={30} distance={span} />
        <pointLight position={[center.x + span * 0.3, 6, center.z + 4]} color="#ff6a1a" intensity={22} distance={span} />

        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[center.x, -0.01, center.z]} receiveShadow>
          <planeGeometry args={[span * 4, span * 4]} />
          <meshStandardMaterial color="#0a0b11" roughness={0.95} />
        </mesh>
        <Grid
          position={[center.x, 0.002, center.z]}
          args={[span * 3, span * 3]}
          cellSize={1}
          cellThickness={0.5}
          cellColor="#161927"
          sectionSize={5}
          sectionThickness={1}
          sectionColor="#23273a"
          fadeDistance={span * 2.2}
          fadeStrength={1.5}
          infiniteGrid={false}
        />

        <ArenaShell venueName={venueName} extentX={extent.x} extentZ={extent.z} />

        {[...drawnZones, ...autoZones].map((zn) => (
          <ZoneMarker key={zn.id} zone={zn} />
        ))}
        {elements
          .filter((e) => e.type === "desk")
          .map((e) => (
            <ReceptionDesk key={e.id} el={e} />
          ))}
        {elements
          .filter((e) => e.type === "wall")
          .map((e) => (
            <Wall key={e.id} el={e} />
          ))}

        {placed.map((item) => (
          <StationNode
            key={item.station.id}
            item={item}
            nowMs={nowMs}
            hovered={hoveredId === item.station.id}
            onHover={setHoveredId}
            onClick={onStationClick}
          />
        ))}
        <LabelSync anchors={anchors} refs={labelRefs} />
        <ControlsReady frameKey={frameKey} onReady={() => goToRef.current("overview", true)} />

        <CameraControls
          ref={controls}
          makeDefault
          minDistance={6}
          maxDistance={span * 2.4}
          maxPolarAngle={Math.PI / 2.25}
          smoothTime={0.55}
        />
      </Canvas>

      {/* Overlay: floating station labels, positioned by LabelSync */}
      <div className="pl-arena-labels" aria-hidden="true">
        {placed.map(({ station: st }) => {
          const { color, statusText, shortText } = stationVisual(st, nowMs);
          return (
            <div
              key={st.id}
              ref={(el) => {
                if (el) labelRefs.current.set(st.id, el);
                else labelRefs.current.delete(st.id);
              }}
              className="pl-arena-label-anchor"
              data-busy={st.status === "occupied" || st.status === "paused" ? "1" : undefined}
            >
              <div
                className={`pl-arena-label ${hoveredId === st.id ? "pl-arena-label-hover" : ""}`}
                style={{ ["--pl-c" as string]: color }}
                data-free={st.status === "ready" ? "1" : undefined}
              >
                <span className="pl-arena-dot" />
                <span className="pl-arena-name">{st.name}</span>
                <span className="pl-arena-status">{statusText}</span>
                {shortText && <span className="pl-arena-short">{shortText}</span>}
              </div>
            </div>
          );
        })}
      </div>

      {/* Overlay: status legend */}
      <div className="pl-arena-legend">
        <span><i style={{ background: COLORS.ready }} />Free {counts.free}</span>
        <span><i style={{ background: COLORS.occupied }} />Playing {counts.live}</span>
        <span><i style={{ background: COLORS.paused }} />Paused {counts.paused}</span>
        <span><i style={{ background: COLORS.soon }} />Ending soon</span>
      </div>

      {overdue.length > 0 && (
        <div className="pl-arena-overdue" role="region" aria-label="Stations over time">
          <strong>Time up {overdue.length}</strong>
          {overdue.map(({ st, over }) => (
            <button key={st.id} type="button" onClick={() => onStationClick?.(st)}>
              {st.name} <span>{overLabel(over)}</span>
            </button>
          ))}
        </div>
      )}

      {/* Overlay: camera presets */}
      <div className="pl-arena-cams" role="toolbar" aria-label="Camera views">
        {presets.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => goTo(p.id)}
            className={activePreset === p.id ? "is-active" : ""}
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="pl-arena-hint">Drag to orbit · scroll to zoom · click a station to manage it</div>
    </div>
  );
}
