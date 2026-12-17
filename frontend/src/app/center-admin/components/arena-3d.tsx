"use client";

// 3D Arena: a live, real-data isometric view of the venue floor.
// Built from the same stations and floor-plan elements as the 2D editor, so no extra setup is needed.

import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { CameraControls, Grid, Line } from "@react-three/drei";
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import * as THREE from "three";
import type { FloorElement, FloorStation } from "./floor-plan-editor";
import { formatClock, tileClock, useNowMs } from "./live-timers";
import { CANVAS_H, CANVAS_W, KIND_LABEL, UNIT, WORLD_D, WORLD_W, layoutStations, toWorldX, toWorldZ, type Kind, type Placed, type Zone } from "./floor-layout";

const COLORS = {
  ready: "#58d39b",
  occupied: "#d9d6cd",
  soon: "#ff5a1f",
  paused: "#e5b449",
  maintenance: "#5f5d58",
};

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

/** Heavier corners and a light fill, so a station is easy to find while moving it. */
function EditFrame({ w, d, color, picked }: { w: number; d: number; color: string; picked?: boolean }) {
  const len = Math.min(w, d) * 0.3;
  const t = 0.2;
  return (
    <group>
      <mesh position={[0, 0.026, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[w, d]} />
        <meshBasicMaterial color={color} transparent opacity={picked ? 0.3 : 0.14} depthWrite={false} toneMapped={false} />
      </mesh>
      {[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => (
          <group key={`${sx}${sz}`} position={[(sx * w) / 2, 0.07, (sz * d) / 2]}>
            <mesh position={[(-sx * (len - t)) / 2, 0, 0]}>
              <boxGeometry args={[len, 0.06, t]} />
              <meshBasicMaterial color={color} toneMapped={false} />
            </mesh>
            <mesh position={[0, 0, (-sz * (len - t)) / 2]}>
              <boxGeometry args={[t, 0.06, len]} />
              <meshBasicMaterial color={color} toneMapped={false} />
            </mesh>
          </group>
        )),
      )}
    </group>
  );
}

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

// People share one set of shapes and one material per colour, so ten players cost the same as one.
const PERSON = {
  torso: new THREE.CapsuleGeometry(0.24, 0.34, 4, 12),
  head: new THREE.SphereGeometry(0.2, 18, 14),
  hair: new THREE.SphereGeometry(0.215, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
  arm: new THREE.CapsuleGeometry(0.065, 0.36, 4, 8),
  thigh: new THREE.CapsuleGeometry(0.115, 0.4, 4, 8),
  leg: new THREE.CapsuleGeometry(0.105, 0.6, 4, 8),
  shoe: new THREE.BoxGeometry(0.2, 0.1, 0.34),
};
const VR_STRAP = new THREE.TorusGeometry(0.215, 0.026, 8, 24);
const VR_BODY = new THREE.BoxGeometry(0.4, 0.2, 0.17);
const VR_VISOR = new THREE.BoxGeometry(0.33, 0.12, 0.02);
const VR_GLOW = new THREE.MeshBasicMaterial({ color: "#59d2ff", toneMapped: false });
const SKINS = ["#f1c7a1", "#e0ac84", "#c68a62", "#8d5a3b", "#f6d5b8"];
const HAIRS = ["#1f1a17", "#3a2418", "#5a3a22", "#111827", "#6b4423"];
const matCache = new Map<string, THREE.MeshStandardMaterial>();
const personMat = (color: string, roughness = 0.75) => {
  const key = `${color}|${roughness}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness });
    matCache.set(key, m);
  }
  return m;
};
const hashOf = (text: string) => [...text].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);

function Player({ position, rotation = 0, color, seated = true, headset = false }: { position: [number, number, number]; rotation?: number; color: string; seated?: boolean; headset?: boolean }) {
  const h = hashOf(color);
  const skin = personMat(SKINS[h % SKINS.length], 0.8);
  const hair = personMat(HAIRS[(h >> 3) % HAIRS.length], 0.9);
  const shirt = personMat(color, 0.7);
  const trousers = personMat("#1e293b", 0.85);
  const shoe = personMat("#0f0f12", 0.6);
  const ty = seated ? 1.25 : 1.45;
  const hy = seated ? 1.84 : 2.04;
  // Small, slow movement: breathing, a glance to the side, hands busy on the controls.
  const phase = (h % 628) / 100;
  const body = useRef<THREE.Mesh>(null);
  const headRef = useRef<THREE.Group>(null);
  const arms = useRef<Array<THREE.Mesh | null>>([]);
  const sway = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime + phase;
    if (body.current) body.current.scale.y = 1 + Math.sin(t * 1.7) * 0.012;
    if (headRef.current) {
      headRef.current.rotation.y = Math.sin(t * 0.55) * 0.22;
      headRef.current.position.y = Math.sin(t * 1.7) * 0.006;
    }
    arms.current.forEach((arm, i) => {
      if (!arm) return;
      const base = seated ? -1.15 : -0.12;
      arm.rotation.x = base + (seated ? Math.sin(t * 5.2 + i * 1.7) * 0.05 : Math.sin(t * 1.1 + i * 3.1) * 0.05);
    });
    if (!seated && sway.current) sway.current.rotation.z = Math.sin(t * 0.9) * 0.015;
  });
  return (
    <group position={position} rotation={[0, rotation, 0]}>
     <group ref={sway}>
      <mesh ref={body} geometry={PERSON.torso} material={shirt} position={[0, ty, 0]} scale={[1.1, 1, 0.72]} castShadow />
      <group ref={headRef}>
        <mesh geometry={PERSON.head} material={skin} position={[0, hy, 0.01]} />
        <mesh geometry={PERSON.hair} material={hair} position={[0, hy + 0.015, -0.015]} />
        {headset && (
          <group position={[0, hy + 0.02, 0]}>
            {/* strap round the head */}
            <mesh rotation={[Math.PI / 2, 0, 0]} geometry={VR_STRAP} material={personMat("#1a1a1f", 0.6)} />
            {/* the headset: a dark box over the eyes with a lit visor */}
            <mesh position={[0, 0, 0.2]} geometry={VR_BODY} material={personMat("#15151a", 0.45)} />
            <mesh position={[0, 0, 0.275]} geometry={VR_VISOR} material={VR_GLOW} />
          </group>
        )}
      </group>
      {[-1, 1].map((side, i) => (
        <mesh
          key={side}
          ref={(el) => {
            arms.current[i] = el;
          }}
          geometry={PERSON.arm}
          material={shirt}
          position={seated ? [side * 0.34, 1.32, 0.2] : [side * 0.34, 1.27, 0.03]}
          rotation={[seated ? -1.15 : -0.12, 0, side * (seated ? 0.08 : 0.06)]}
        />
      ))}
      {seated ? (
        <>
          {[-1, 1].map((side) => (
            <group key={side}>
              <mesh geometry={PERSON.thigh} material={trousers} position={[side * 0.14, 0.9, 0.25]} rotation={[Math.PI / 2, 0, 0]} castShadow />
              <mesh geometry={PERSON.thigh} material={trousers} position={[side * 0.14, 0.5, 0.55]} />
              <mesh geometry={PERSON.shoe} material={shoe} position={[side * 0.14, 0.08, 0.63]} />
            </group>
          ))}
        </>
      ) : (
        <>
          {[-1, 1].map((side) => (
            <group key={side}>
              <mesh geometry={PERSON.leg} material={trousers} position={[side * 0.12, 0.52, 0]} castShadow />
              <mesh geometry={PERSON.shoe} material={shoe} position={[side * 0.12, 0.05, 0.06]} />
            </group>
          ))}
        </>
      )}
     </group>
    </group>
  );
}

/** Wakes the (otherwise resting) scene a few times a second so people can move. Idle, hidden or reduced-motion: it stops. */
function Pulse({ active, sceneKey }: { active: boolean; sceneKey: unknown }) {
  const invalidate = useThree((st) => st.invalidate);
  const gl = useThree((st) => st.gl);
  // Shadows are redrawn about once a second and when the layout changes, not on every frame.
  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    return () => {
      gl.shadowMap.autoUpdate = true;
    };
  }, [gl]);
  useEffect(() => {
    gl.shadowMap.needsUpdate = true;
    invalidate();
  }, [gl, invalidate, sceneKey]);
  useEffect(() => {
    if (!active) return;
    const phone = window.matchMedia("(max-width: 760px)").matches;
    let n = 0;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      if (++n % 10 === 0) gl.shadowMap.needsUpdate = true;
      invalidate();
    }, phone ? 125 : 83);
    return () => window.clearInterval(id);
  }, [active, gl, invalidate]);
  return null;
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
      {player && <Player position={[0, 0.2, 0]} color={player} seated={false} headset />}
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
  drag,
  picked,
}: {
  drag?: {
    down: (e: ThreeEvent<PointerEvent>, id: string) => void;
    move: (e: ThreeEvent<PointerEvent>) => void;
    up: (e: ThreeEvent<PointerEvent>) => void;
  };
  picked?: boolean;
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
        if (!drag) onClick?.(st);
      }}
      onPointerDown={drag ? (e) => drag.down(e, st.id) : undefined}
      onPointerMove={drag?.move}
      onPointerUp={drag?.up}
      onPointerOver={(e) => {
        e.stopPropagation();
        onHover(st.id);
        document.body.style.cursor = drag ? "grab" : "pointer";
      }}
      onPointerOut={() => {
        onHover(null);
        document.body.style.cursor = "";
      }}
    >
      {/* pad */}
      <mesh position={[0, 0.01, 0]} receiveShadow>
        <boxGeometry args={[w, 0.02, d]} />
        <meshStandardMaterial color={hovered ? "#232326" : "#161618"} roughness={0.9} />
      </mesh>
      <NeonFrame w={w} d={d} color={picked ? "#ffffff" : color} intensity={hovered || picked ? 1.6 : 0.8} />
      {drag && <EditFrame w={w} d={d} color={picked ? "#ffffff" : color} picked={picked} />}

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

/** The billing counter: a desk with a till screen, a card machine, a cash drawer and a person behind it. */
type Counter = { x: number; y: number; w: number; h: number };
type PointerFns = {
  down: (e: ThreeEvent<PointerEvent>) => void;
  move: (e: ThreeEvent<PointerEvent>) => void;
  up: (e: ThreeEvent<PointerEvent>) => void;
};

function BillingCounter({ c, label, drag, picked }: { c: Counter; label: string; drag?: PointerFns; picked: boolean }) {
  // A counter that is taller than wide is the same desk turned a quarter.
  const turned = c.h > c.w;
  const w = Math.max(3, (turned ? c.h : c.w) / UNIT);
  const d = Math.max(1.4, (turned ? c.w : c.h) / UNIT);
  return (
    <group position={[toWorldX(c.x + c.w / 2), 0, toWorldZ(c.y + c.h / 2)]} rotation={[0, turned ? -Math.PI / 2 : 0, 0]}>
      <mesh
        position={[0, 0.55, 0]}
        castShadow
        receiveShadow
        onPointerDown={drag?.down}
        onPointerMove={drag?.move}
        onPointerUp={drag?.up}
      >
        <boxGeometry args={[w, 1.1, d]} />
        <meshStandardMaterial color={picked ? "#33405f" : "#1c1f2b"} roughness={0.5} />
      </mesh>
      <mesh position={[0, 1.13, 0]} castShadow>
        <boxGeometry args={[w + 0.12, 0.07, d + 0.12]} />
        <meshStandardMaterial color="#2d3142" roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.35, d / 2 + 0.01]}>
        <boxGeometry args={[w * 0.92, 0.06, 0.02]} />
        <meshStandardMaterial color="#22d3ee" emissive="#22d3ee" emissiveIntensity={2} toneMapped={false} />
      </mesh>
      {/* till screen */}
      <group position={[-w * 0.22, 1.17, -d * 0.12]} rotation={[0, 0, 0]}>
        <mesh position={[0, 0.07, 0]}>
          <boxGeometry args={[0.16, 0.14, 0.16]} />
          <meshStandardMaterial color="#0b0b0f" />
        </mesh>
        <mesh position={[0, 0.42, 0]} rotation={[-0.18, 0, 0]} castShadow>
          <boxGeometry args={[0.8, 0.52, 0.05]} />
          <meshStandardMaterial color="#0b0b0f" roughness={0.4} />
        </mesh>
        <mesh position={[0, 0.42, 0.03]} rotation={[-0.18, 0, 0]}>
          <planeGeometry args={[0.7, 0.42]} />
          <meshBasicMaterial color="#22d3ee" toneMapped={false} />
        </mesh>
      </group>
      {/* card machine and cash drawer */}
      <mesh position={[w * 0.12, 1.2, d * 0.1]} rotation={[-0.35, 0, 0]} castShadow>
        <boxGeometry args={[0.3, 0.06, 0.42]} />
        <meshStandardMaterial color="#101015" roughness={0.5} />
      </mesh>
      <mesh position={[w * 0.3, 1.2, 0]} castShadow>
        <boxGeometry args={[0.7, 0.12, 0.5]} />
        <meshStandardMaterial color="#3b3f52" roughness={0.5} />
      </mesh>
      <Player position={[0, 0, -d / 2 - 0.6]} color="#e2e8f0" seated={false} />
      <TextPlane
        text={(label || "Billing").toUpperCase()}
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

/** One corner of the floor outline, in floor-plan pixels. */
type Pt = { x: number; y: number };
const GRID = 20;

function cleanOutline(raw: unknown): Pt[] | null {
  if (!Array.isArray(raw) || raw.length < 3) return null;
  const pts = raw.map((p) => ({ x: Number((p as Pt)?.x), y: Number((p as Pt)?.y) }));
  return pts.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)) ? pts : null;
}

/** The floor, drawn from the outline: a slab, a glowing edge and a low wall along every side. */
function FloorShape({ points, editing }: { points: Pt[]; editing?: boolean }) {
  const geo = useMemo(() => {
    const shape = new THREE.Shape(points.map((p) => new THREE.Vector2(toWorldX(p.x), -toWorldZ(p.y))));
    return new THREE.ShapeGeometry(shape);
  }, [points]);
  useEffect(() => () => geo.dispose(), [geo]);
  const loop = points.map((p) => [toWorldX(p.x), 0.05, toWorldZ(p.y)] as [number, number, number]);
  loop.push(loop[0]);
  return (
    <group>
      <mesh geometry={geo} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.004, 0]} receiveShadow>
        <meshStandardMaterial color="#262838" roughness={0.8} side={THREE.DoubleSide} />
      </mesh>
      {editing ? (
        // While editing, an orange line with a soft halo replaces the wall, which would cover it.
        <>
          {[
            [22, 0.1],
            [12, 0.25],
            [5, 1],
          ].map(([width, opacity]) => (
            <Line key={width} points={loop} color="#ff5a1f" lineWidth={width} transparent opacity={opacity} depthWrite={false} toneMapped={false} />
          ))}
        </>
      ) : (
        <Line points={loop} color="#a3a4ff" lineWidth={3} />
      )}
      {!editing && points.map((p, i) => {
        const q = points[(i + 1) % points.length];
        const ax = toWorldX(p.x);
        const az = toWorldZ(p.y);
        const bx = toWorldX(q.x);
        const bz = toWorldZ(q.y);
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 0.01) return null;
        return (
          <mesh key={i} position={[(ax + bx) / 2, 0.3, (az + bz) / 2]} rotation={[0, -Math.atan2(bz - az, bx - ax), 0]}>
            <boxGeometry args={[len, 0.6, 0.2]} />
            <meshStandardMaterial color="#34364a" roughness={0.9} />
          </mesh>
        );
      })}
    </group>
  );
}

/** Dots to drag the corners, and a small + on every side to add a corner. */
function ShapeHandles({
  points,
  picked,
  down,
  move,
  up,
  addAfter,
}: {
  points: Pt[];
  picked: number | null;
  down: (e: ThreeEvent<PointerEvent>, i: number) => void;
  move: (e: ThreeEvent<PointerEvent>) => void;
  up: (e: ThreeEvent<PointerEvent>) => void;
  addAfter: (i: number) => void;
}) {
  return (
    <group>
      {points.map((p, i) => {
        const q = points[(i + 1) % points.length];
        return (
          <group
            key={`add${i}`}
            position={[toWorldX((p.x + q.x) / 2), 0.35, toWorldZ((p.y + q.y) / 2)]}
          >
            <mesh
              renderOrder={11}
              onPointerDown={(e) => {
                e.stopPropagation();
                addAfter(i);
              }}
            >
              <sphereGeometry args={[0.42, 20, 14]} />
              <meshBasicMaterial color="#7b7cf7" transparent depthTest={false} toneMapped={false} />
            </mesh>
            {[
              [0.46, 0.1],
              [0.1, 0.46],
            ].map(([bw, bd]) => (
              <mesh key={bw} position={[0, 0.45, 0]} renderOrder={11.5} raycast={() => null}>
                <boxGeometry args={[bw, 0.02, bd]} />
                <meshBasicMaterial color="#ffffff" transparent depthTest={false} toneMapped={false} />
              </mesh>
            ))}
          </group>
        );
      })}
      {points.map((p, i) => (
        <group key={`c${i}`} position={[toWorldX(p.x), 0.4, toWorldZ(p.y)]}>
          {/* white ring behind the dot */}
          <mesh renderOrder={12} raycast={() => null}>
            <sphereGeometry args={[0.72, 24, 16]} />
            <meshBasicMaterial color={picked === i ? "#ff5a1f" : "#ffffff"} transparent depthTest={false} toneMapped={false} />
          </mesh>
          <mesh renderOrder={13} onPointerDown={(e) => down(e, i)} onPointerMove={move} onPointerUp={up}>
            <sphereGeometry args={[0.55, 20, 14]} />
            <meshBasicMaterial color={picked === i ? "#ffffff" : "#ff5a1f"} transparent depthTest={false} toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function elements0(floorPlan: { elements?: FloorElement[] } | null): FloorElement | undefined {
  return (floorPlan?.elements || []).find((e) => e.type === "desk");
}

function ArenaShell({
  venueName,
  extentX,
  extentZ,
  walls = true,
}: {
  venueName: string;
  extentX: [number, number];
  extentZ: [number, number];
  walls?: boolean;
}) {
  const [minX, maxX] = extentX;
  const [minZ, maxZ] = extentZ;
  const backZ = minZ - 2;
  const leftX = minX - 2;
  const width = maxX - minX + 4;
  const depth = maxZ - minZ + 4;
  if (!walls) {
    return (
      <group>
        <TextPlane text={venueName.toUpperCase()} color="#ece9e0" height={2.2} position={[(minX + maxX) / 2, 3.1, backZ + 0.17]} />
      </group>
    );
  }
  return (
    <group>
      {/* back wall */}
      <mesh position={[(minX + maxX) / 2, 2.6, backZ]} receiveShadow>
        <boxGeometry args={[width, 5.2, 0.3]} />
        <meshStandardMaterial color="#121214" roughness={0.9} />
      </mesh>
      <mesh position={[(minX + maxX) / 2, 5.25, backZ + 0.16]}>
        <boxGeometry args={[width, 0.08, 0.04]} />
        <meshStandardMaterial color="#ff5a1f" emissive="#ff5a1f" emissiveIntensity={1.4} toneMapped={false} />
      </mesh>
      {/* left wall */}
      <mesh position={[leftX, 2.6, (minZ + maxZ) / 2]} receiveShadow>
        <boxGeometry args={[0.3, 5.2, depth]} />
        <meshStandardMaterial color="#101012" roughness={0.9} />
      </mesh>
      <mesh position={[leftX + 0.16, 5.25, (minZ + maxZ) / 2]}>
        <boxGeometry args={[0.04, 0.08, depth]} />
        <meshStandardMaterial color="#3a3935" roughness={0.9} />
      </mesh>
      <TextPlane text={venueName.toUpperCase()} color="#ece9e0" height={2.2} position={[(minX + maxX) / 2, 3.1, backZ + 0.17]} />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Main component                                                       */
/* ------------------------------------------------------------------ */

type CameraPreset = { id: string; label: string };

/** A station position while the owner is moving things, in floor-plan pixels. */
type Spot = { floorX: number; floorY: number; floorW: number; floorH: number; floorRotation: number };

const snap = (px: number, max: number) => Math.min(Math.max(Math.round(px / 20) * 20, 0), max);
const GROUND = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

/** Starts from what is on screen now. Anything outside the plan is brought into the first free space. */
function startSpots(placed: Placed[]): Record<string, Spot> {
  const spots: Record<string, Spot> = {};
  const taken: Spot[] = [];
  const clash = (a: Spot) =>
    taken.some((b) => a.floorX < b.floorX + b.floorW && a.floorX + a.floorW > b.floorX && a.floorY < b.floorY + b.floorH && a.floorY + a.floorH > b.floorY);
  const outside: Array<[string, Spot]> = [];
  for (const p of placed) {
    const saved = p.station.isPlacedOnFloor && p.station.floorX !== null && p.station.floorY !== null;
    const floorW = saved ? p.station.floorW || 110 : Math.round(p.w * UNIT);
    const floorH = saved ? p.station.floorH || 76 : Math.round(p.d * UNIT);
    const spot: Spot = {
      floorX: saved ? (p.station.floorX as number) : Math.round((p.x + WORLD_W / 2) * UNIT - floorW / 2),
      floorY: saved ? (p.station.floorY as number) : Math.round((p.z + WORLD_D / 2) * UNIT - floorH / 2),
      floorW,
      floorH,
      floorRotation: p.station.floorRotation || 0,
    };
    if (saved || (spot.floorX >= 0 && spot.floorY >= 0 && spot.floorX + floorW <= CANVAS_W && spot.floorY + floorH <= CANVAS_H)) {
      spots[p.station.id] = spot;
      taken.push(spot);
    } else {
      outside.push([p.station.id, spot]);
    }
  }
  for (const [id, spot] of outside) {
    let found = false;
    for (let y = 20; !found && y < 4000; y += 20) {
      for (let x = 20; !found && x + spot.floorW <= CANVAS_W; x += 20) {
        const next = { ...spot, floorX: x, floorY: y };
        if (!clash(next)) {
          spots[id] = next;
          taken.push(next);
          found = true;
        }
      }
    }
    if (!found) spots[id] = spot;
  }
  return spots;
}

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
  onSavePlan,
}: {
  onSavePlan?: (payload: Record<string, unknown>) => Promise<boolean>;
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

  // Moving mode: positions are kept here until Save is pressed.
  const [spots, setSpots] = useState<Record<string, Spot> | null>(null);
  const [frozen, setFrozen] = useState<{ x: [number, number]; z: [number, number] } | null>(null);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const grabRef = useRef<{ id: string; dx: number; dz: number } | null>(null);
  const arranging = spots !== null;

  // The shape of the floor. It stays as it was saved until Save positions is pressed.
  const savedOutline = useMemo(() => cleanOutline((floorPlan as { outline?: unknown } | null)?.outline), [floorPlan]);
  const savedKey = JSON.stringify(savedOutline);
  const [outline, setOutline] = useState<Pt[] | null>(savedOutline);
  useEffect(() => {
    setOutline(savedOutline);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedKey]);
  const [draft, setDraft] = useState<Pt[] | null>(null);
  const [pickedCorner, setPickedCorner] = useState<number | null>(null);
  const cornerGrab = useRef<number | null>(null);

  // The billing counter is stored in the floor plan as a "desk" element.
  const deskEl = elements0(floorPlan);
  const savedCounter = useMemo<Counter | null>(() => (deskEl ? { x: deskEl.x, y: deskEl.y, w: deskEl.w, h: deskEl.h } : null), [deskEl]);
  const counterKey = JSON.stringify(savedCounter);
  const [counter, setCounter] = useState<Counter | null>(savedCounter);
  useEffect(() => {
    setCounter(savedCounter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [counterKey]);
  const [counterDraft, setCounterDraft] = useState<Counter | null>(null);
  const [counterPicked, setCounterPicked] = useState(false);
  const counterGrab = useRef<{ dx: number; dz: number } | null>(null);
  const shownOutline = arranging ? draft : outline;
  const shownCounter = arranging ? counterDraft : counter;
  const shown = useMemo(
    () => (spots ? stations.map((st) => (spots[st.id] ? { ...st, isPlacedOnFloor: true, ...spots[st.id] } : st)) : stations),
    [stations, spots],
  );
  const { placed, autoZones } = useMemo(() => layoutStations(shown), [shown]);
  const elements = floorPlan?.elements || [];
  const drawnZones: Zone[] = elements
    .filter((e) => e.type === "zone" || (e.type === "room" && !shownOutline))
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
  const measured = useMemo(() => {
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
    if (shownCounter) {
      xs.push(toWorldX(shownCounter.x), toWorldX(shownCounter.x + shownCounter.w));
      zs.push(toWorldZ(shownCounter.y - 40), toWorldZ(shownCounter.y + shownCounter.h));
    }
    for (const pt of shownOutline || []) {
      xs.push(toWorldX(pt.x));
      zs.push(toWorldZ(pt.y));
    }
    if (!xs.length) return { x: [-10, 10] as [number, number], z: [-6, 6] as [number, number] };
    return {
      x: [Math.min(...xs), Math.max(...xs)] as [number, number],
      z: [Math.min(...zs), Math.max(...zs)] as [number, number],
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placed, autoZones, elements.length, shownOutline, shownCounter]);
  // The walls and camera stay still while a station is being dragged.
  const extent = (arranging && frozen) || measured;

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
        // Portrait phones: try the floor both ways round and keep whichever fills the screen better.
        // The corners are projected for real, so any floor plan fits, clear of the strip and buttons.
        const probe = new THREE.PerspectiveCamera(38, aspect, 0.5, 600);
        const corner = new THREE.Vector3();
        const fits = (dir: THREE.Vector3, dist: number) => {
          probe.position.set(center.x, 0, center.z).addScaledVector(dir, dist);
          probe.lookAt(center.x, 0, center.z);
          probe.updateMatrixWorld();
          return extent.x.every((x) =>
            extent.z.every((z) =>
              [0, 2].every((y) => {
                corner.set(x, y, z).project(probe);
                return Math.abs(corner.x) <= 0.94 && Math.abs(corner.y) <= 0.74;
              }),
            ),
          );
        };
        const options = [new THREE.Vector3(0.42, 0.91, 0), new THREE.Vector3(0, 0.91, 0.42)].map((raw) => {
          const dir = raw.normalize();
          let low = 4;
          let high = 400;
          for (let i = 0; i < 24; i++) {
            const mid = (low + high) / 2;
            if (fits(dir, mid)) high = mid;
            else low = mid;
          }
          return { dir, dist: high };
        });
        const best = options[0].dist <= options[1].dist ? options[0] : options[1];
        const at = new THREE.Vector3(center.x, 0, center.z).addScaledVector(best.dir, best.dist);
        void c.setLookAt(at.x, at.y, at.z, center.x, 0, center.z, smooth);
        return;
      }
      // Fit the floor to the screen: 0.344 = tan(half of the 38 degree vertical field of view).
      const wide = extent.x[1] - extent.x[0] + 3;
      const deep = extent.z[1] - extent.z[0] + 3;
      const dist = Math.max(wide / (0.688 * aspect), (deep * 0.8) / 0.688, d * 0.4) * 1.24;
      const tx = center.x + wide * 0.025; // leaves room for the time-up list on the right
      void c.setLookAt(tx + dist * 0.07, dist * 0.66, center.z - deep * 0.09 + dist * 0.75, tx, 0, center.z - deep * 0.09, smooth);
      return;
    }
    if (id === "arrange") {
      // Straight down. On a tall screen the floor is turned a quarter, so the stations are bigger.
      const wide = extent.x[1] - extent.x[0];
      const deep = extent.z[1] - extent.z[0];
      const tan = Math.tan((19 * Math.PI) / 180);
      const need = (across: number, up: number) => Math.max((across * 1.08) / (2 * tan * aspect), (up * 1.3) / (2 * tan));
      const turned = need(deep, wide) < need(wide, deep);
      const h = turned ? need(deep, wide) : need(wide, deep);
      void c.setLookAt(center.x + (turned ? 0.01 : 0), h, center.z + (turned ? 0 : 0.01), center.x, 0, center.z, smooth);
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
  const frameKey = arranging ? "arranging" : `${span.toFixed(1)}|${center.x.toFixed(1)}|${center.z.toFixed(1)}`;

  const startArranging = () => {
    const start = startSpots(placed);
    const xs: number[] = [...measured.x, toWorldX(0), toWorldX(CANVAS_W)];
    const zs: number[] = [...measured.z, toWorldZ(0), toWorldZ(CANVAS_H)];
    setFrozen({ x: [Math.min(...xs), Math.max(...xs)], z: [Math.min(...zs), Math.max(...zs)] });
    setDraft(outline ? outline.map((pt) => ({ ...pt })) : null);
    setCounterDraft(counter ? { ...counter } : null);
    setCounterPicked(false);
    setPickedCorner(null);
    setPickedId(null);
    setSpots(start);
  };

  const stopArranging = () => {
    grabRef.current = null;
    cornerGrab.current = null;
    counterGrab.current = null;
    setCounterDraft(null);
    setCounterPicked(false);
    setPickedId(null);
    setDraft(null);
    setPickedCorner(null);
    setSpots(null);
  };

  // A plain rectangle round the stations (or round the drawn room, if there is one) to start shaping from.
  const makeRectangle = () => {
    const room = elements.find((e) => e.type === "room");
    const toPx = (w: number, half: number) => (w + half) * UNIT;
    let x0: number;
    let y0: number;
    let x1: number;
    let y1: number;
    if (room) {
      x0 = room.x;
      y0 = room.y;
      x1 = room.x + room.w;
      y1 = room.y + room.h;
    } else {
      x0 = toPx(measured.x[0] - 1.5, WORLD_W / 2);
      y0 = toPx(measured.z[0] - 1.5, WORLD_D / 2);
      x1 = toPx(measured.x[1] + 1.5, WORLD_W / 2);
      y1 = toPx(measured.z[1] + 1.5, WORLD_D / 2);
    }
    const g = (v: number) => Math.max(0, Math.round(v / GRID) * GRID);
    setDraft([
      { x: g(x0), y: g(y0) },
      { x: g(x1), y: g(y0) },
      { x: g(x1), y: g(y1) },
      { x: g(x0), y: g(y1) },
    ]);
    setPickedCorner(null);
  };

  const drag = {
    down: (e: ThreeEvent<PointerEvent>, id: string) => {
      e.stopPropagation();
      const spot = spots?.[id];
      const at = e.ray.intersectPlane(GROUND, new THREE.Vector3());
      if (!spot || !at) return;
      (e.target as unknown as Element).setPointerCapture(e.pointerId);
      grabRef.current = { id, dx: at.x - toWorldX(spot.floorX), dz: at.z - toWorldZ(spot.floorY) };
      setPickedId(id);
      setCounterPicked(false);
    },
    move: (e: ThreeEvent<PointerEvent>) => {
      const grab = grabRef.current;
      if (!grab) return;
      e.stopPropagation();
      const at = e.ray.intersectPlane(GROUND, new THREE.Vector3());
      if (!at) return;
      const floorX = snap((at.x - grab.dx + WORLD_W / 2) * UNIT, 1900);
      const floorY = snap((at.z - grab.dz + WORLD_D / 2) * UNIT, 1900);
      setSpots((old) =>
        old && (old[grab.id].floorX !== floorX || old[grab.id].floorY !== floorY)
          ? { ...old, [grab.id]: { ...old[grab.id], floorX, floorY } }
          : old,
      );
    },
    up: (e: ThreeEvent<PointerEvent>) => {
      if (!grabRef.current) return;
      (e.target as unknown as Element).releasePointerCapture(e.pointerId);
      grabRef.current = null;
    },
  };

  const cornerDrag = {
    down: (e: ThreeEvent<PointerEvent>, i: number) => {
      e.stopPropagation();
      (e.target as unknown as Element).setPointerCapture(e.pointerId);
      cornerGrab.current = i;
      setPickedCorner(i);
    },
    move: (e: ThreeEvent<PointerEvent>) => {
      const i = cornerGrab.current;
      if (i === null) return;
      e.stopPropagation();
      const at = e.ray.intersectPlane(GROUND, new THREE.Vector3());
      if (!at) return;
      const x = snap((at.x + WORLD_W / 2) * UNIT, 1900);
      const y = snap((at.z + WORLD_D / 2) * UNIT, 1900);
      setDraft((old) => (old && old[i] && (old[i].x !== x || old[i].y !== y) ? old.map((pt, k) => (k === i ? { x, y } : pt)) : old));
    },
    up: (e: ThreeEvent<PointerEvent>) => {
      if (cornerGrab.current === null) return;
      (e.target as unknown as Element).releasePointerCapture(e.pointerId);
      cornerGrab.current = null;
    },
  };

  const addCornerAfter = (i: number) => {
    setDraft((old) => {
      if (!old || old.length >= 40) return old;
      const a = old[i];
      const b = old[(i + 1) % old.length];
      const mid = { x: Math.round((a.x + b.x) / 2 / GRID) * GRID, y: Math.round((a.y + b.y) / 2 / GRID) * GRID };
      return [...old.slice(0, i + 1), mid, ...old.slice(i + 1)];
    });
    setPickedCorner(i + 1);
  };

  const removeCorner = () => {
    if (pickedCorner === null) return;
    setDraft((old) => (old && old.length > 3 ? old.filter((_, k) => k !== pickedCorner) : old));
    setPickedCorner(null);
  };

  const counterDrag: PointerFns = {
    down: (e) => {
      e.stopPropagation();
      if (!counterDraft) return;
      const at = e.ray.intersectPlane(GROUND, new THREE.Vector3());
      if (!at) return;
      (e.target as unknown as Element).setPointerCapture(e.pointerId);
      counterGrab.current = { dx: at.x - toWorldX(counterDraft.x), dz: at.z - toWorldZ(counterDraft.y) };
      setCounterPicked(true);
      setPickedId(null);
    },
    move: (e) => {
      const grab = counterGrab.current;
      if (!grab) return;
      e.stopPropagation();
      const at = e.ray.intersectPlane(GROUND, new THREE.Vector3());
      if (!at) return;
      const x = snap((at.x - grab.dx + WORLD_W / 2) * UNIT, 1900);
      const y = snap((at.z - grab.dz + WORLD_D / 2) * UNIT, 1900);
      setCounterDraft((old) => (old && (old.x !== x || old.y !== y) ? { ...old, x, y } : old));
    },
    up: (e) => {
      if (!counterGrab.current) return;
      (e.target as unknown as Element).releasePointerCapture(e.pointerId);
      counterGrab.current = null;
    },
  };

  // A new counter starts inside the floor, in the middle of the bottom edge, so it is always in view.
  const addCounter = () => {
    const w = 140;
    const h = 60;
    const pts = draft && draft.length >= 3 ? draft : null;
    const minX = pts ? Math.min(...pts.map((q) => q.x)) : 0;
    const maxX = pts ? Math.max(...pts.map((q) => q.x)) : CANVAS_W;
    const maxY = pts ? Math.max(...pts.map((q) => q.y)) : CANVAS_H;
    const cx = Math.round((((minX + maxX) / 2) - w / 2) / GRID) * GRID;
    const cy = Math.round((maxY - h - 40) / GRID) * GRID;
    setCounterDraft({ x: Math.max(0, cx), y: Math.max(0, cy), w, h });
    setCounterPicked(true);
  };

  const turnPicked = () => {
    if (counterPicked && counterDraft) {
      // Turn the counter a quarter, around its own middle.
      setCounterDraft((c) => {
        if (!c) return c;
        const mx = c.x + c.w / 2;
        const my = c.y + c.h / 2;
        const clampTo = (v: number) => Math.max(0, Math.round(v / GRID) * GRID);
        return { x: clampTo(mx - c.h / 2), y: clampTo(my - c.w / 2), w: c.h, h: c.w };
      });
      return;
    }
    turnStation();
  };

  const turnStation = () =>
    setSpots((old) =>
      old && pickedId ? { ...old, [pickedId]: { ...old[pickedId], floorRotation: (old[pickedId].floorRotation + 90) % 360 } } : old,
    );

  const savePositions = async () => {
    if (!spots || !onSavePlan) return;
    setSaving(true);
    const ok = await onSavePlan({
      floorPlan: {
        width: CANVAS_W,
        height: CANVAS_H,
        gridSize: 20,
        elements: [
          ...elements.filter((e) => e.type !== "desk"),
          ...(counterDraft
            ? [{ id: deskEl?.id || "billing-counter", type: "desk", ...counterDraft, label: deskEl?.label || "Billing", color: "#22d3ee" }]
            : []),
        ],
        outline: draft,
      },
      stationPlacements: Object.entries(spots).map(([stationId, spot]) => ({ stationId, ...spot, isPlacedOnFloor: true })),
    });
    setSaving(false);
    if (ok) {
      setOutline(draft);
      setCounter(counterDraft);
      stopArranging();
    }
  };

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
    <div className="pl-arena" ref={wrapRef} data-arrange={arranging ? "" : undefined}>
      <Canvas
        shadows="percentage"
        dpr={[1, 1.5]}
        frameloop="demand"
        camera={{ position: [0, 26, 30], fov: 38, near: 0.5, far: 300 }}
        gl={{ antialias: true, powerPreference: "high-performance" }}
        onPointerMissed={() => (document.body.style.cursor = "")}
      >
        <color attach="background" args={["#0a0a0b"]} />
        <fog attach="fog" args={["#0a0a0b", span * 4, span * 8]} />

        <hemisphereLight args={["#f6efe2", "#0b0b0b", 0.7]} />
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
        <pointLight position={[center.x - span * 0.3, 6, center.z - 4]} color="#ffd9b0" intensity={26} distance={span} />
        <pointLight position={[center.x + span * 0.3, 6, center.z + 4]} color="#fff4e2" intensity={18} distance={span} />

        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[center.x, -0.01, center.z]} receiveShadow>
          <planeGeometry args={[span * 4, span * 4]} />
          <meshStandardMaterial color="#0e0e0f" roughness={0.8} />
        </mesh>
        <Grid
          position={[center.x, 0.002, center.z]}
          args={[span * 3, span * 3]}
          cellSize={1}
          cellThickness={0.5}
          cellColor="#17171a"
          sectionSize={5}
          sectionThickness={1}
          sectionColor="#222226"
          fadeDistance={span * 2.2}
          fadeStrength={1.5}
          infiniteGrid={false}
        />

        <ArenaShell venueName={venueName} extentX={extent.x} extentZ={extent.z} walls={!shownOutline} />
        {shownOutline && <FloorShape points={shownOutline} editing={arranging} />}
        {arranging && draft && (
          <ShapeHandles points={draft} picked={pickedCorner} down={cornerDrag.down} move={cornerDrag.move} up={cornerDrag.up} addAfter={addCornerAfter} />
        )}

        {[...drawnZones, ...autoZones].map((zn) => (
          <ZoneMarker key={zn.id} zone={zn} />
        ))}
        {shownCounter && (
          <BillingCounter c={shownCounter} label={deskEl?.label || "Billing"} drag={arranging ? counterDrag : undefined} picked={arranging && counterPicked} />
        )}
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
            drag={arranging ? drag : undefined}
            picked={pickedId === item.station.id}
          />
        ))}
        <Pulse active={!reducedMotion && !arranging && shown.some((st) => st.status === "occupied")} sceneKey={placed} />
        <LabelSync anchors={anchors} refs={labelRefs} />
        <ControlsReady frameKey={frameKey} onReady={() => goToRef.current(arranging ? "arrange" : "overview", true)} />

        <CameraControls
          ref={controls}
          makeDefault
          enabled={!arranging}
          minDistance={6}
          maxDistance={span * 6}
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

      {!arranging && overdue.length > 0 && (
        <div className="pl-arena-overdue" role="region" aria-label="Stations over time">
          <strong>Time up {overdue.length}</strong>
          {overdue.map(({ st, over }) => (
            <button key={st.id} type="button" onClick={() => onStationClick?.(st)}>
              {st.name} <span>{overLabel(over)}</span>
            </button>
          ))}
        </div>
      )}

      {arranging ? (
        <>
          <p className="pl-arena-tip">
            {draft ? "Drag the orange dots to shape the floor. Tap a + to add a corner." : "Drag a station or the billing counter to where it is in your shop."}
          </p>
          <div className="pl-arena-cams is-arrange is-shape" role="toolbar" aria-label="Floor shape">
            {draft ? (
              <>
                <button type="button" onClick={removeCorner} disabled={pickedCorner === null || draft.length <= 3 || saving}>
                  Remove corner
                </button>
                <button type="button" onClick={makeRectangle} disabled={saving}>
                  Reset shape
                </button>
              </>
            ) : (
              <button type="button" onClick={makeRectangle} disabled={saving}>
                Shape the floor
              </button>
            )}
            {counterDraft ? (
              <button type="button" onClick={() => setCounterDraft(null)} disabled={saving}>
                Remove counter
              </button>
            ) : (
              <button type="button" onClick={addCounter} disabled={saving}>
                Add billing counter
              </button>
            )}
          </div>
          <div className="pl-arena-cams is-arrange" role="toolbar" aria-label="Move stations">
            <button type="button" onClick={turnPicked} disabled={(!pickedId && !(counterPicked && counterDraft)) || saving}>
              Turn
            </button>
            <button type="button" onClick={stopArranging} disabled={saving}>
              Cancel
            </button>
            <button type="button" className="is-move" onClick={savePositions} disabled={saving}>
              {saving ? "Saving..." : "Save positions"}
            </button>
          </div>
        </>
      ) : (
        <>
      {/* Overlay: camera presets */}
      <div className="pl-arena-cams" role="toolbar" aria-label="Camera views">
        {onSavePlan && (
          <button type="button" className="is-move" onClick={startArranging}>
            Move stations
          </button>
        )}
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
        </>
      )}

      <div className="pl-arena-hint">Drag to orbit · scroll to zoom · click a station to manage it</div>
    </div>
  );
}
