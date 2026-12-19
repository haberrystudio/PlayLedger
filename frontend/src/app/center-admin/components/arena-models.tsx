"use client";

// One 3D model per game type for the Live Floor. Sizes are in metres, the group origin is the
// centre of the station's floor pad, and every model keeps the camera side (+z) open.
// A type without a model here falls back to the shared model of its kind in arena-3d.tsx.

import type { ReactNode } from "react";
import { findGameType } from "./game-catalog";
import { Player, Screen, Stool } from "./arena-parts";

type V3 = [number, number, number];

type PartProps = {
  p: V3;
  c: string;
  rot?: V3;
  rough?: number;
  metal?: number;
  glow?: number;
  alpha?: number;
  shadow?: boolean;
};

function Mat({ c, rough = 0.7, metal = 0, glow = 0, alpha = 1 }: Pick<PartProps, "c" | "rough" | "metal" | "glow" | "alpha">) {
  return (
    <meshStandardMaterial
      color={c}
      roughness={rough}
      metalness={metal}
      emissive={glow > 0 ? c : "#000000"}
      emissiveIntensity={glow}
      toneMapped={glow === 0}
      transparent={alpha < 1}
      opacity={alpha}
      side={alpha < 1 ? 2 : 0}
    />
  );
}

/** Box: s is [width, height, depth]. */
function B({ p, s, c, rot, shadow = true, ...m }: PartProps & { s: V3 }) {
  return (
    <mesh position={p} rotation={rot} castShadow={shadow && !m.alpha} receiveShadow>
      <boxGeometry args={s} />
      <Mat c={c} {...m} />
    </mesh>
  );
}

/** Cylinder (or cone when the two radii differ). */
function Cy({ p, r, r2, h, c, rot, seg = 18, shadow = true, ...m }: PartProps & { r: number; r2?: number; h: number; seg?: number }) {
  return (
    <mesh position={p} rotation={rot} castShadow={shadow && !m.alpha}>
      <cylinderGeometry args={[r2 ?? r, r, h, seg]} />
      <Mat c={c} {...m} />
    </mesh>
  );
}

function Sp({ p, r, c, sy = 1, shadow = true, ...m }: PartProps & { r: number; sy?: number }) {
  return (
    <mesh position={p} scale={[1, sy, 1]} castShadow={shadow}>
      <sphereGeometry args={[r, 16, 12]} />
      <Mat c={c} {...m} />
    </mesh>
  );
}

const FLAT: V3 = [-Math.PI / 2, 0, 0];
const FACE: V3 = [Math.PI / 2, 0, 0];

/* ------------------------------------------------------------------ */
/* Consoles                                                             */
/* ------------------------------------------------------------------ */

type ConsoleLook = {
  tv: "flat" | "crt";
  /** platform colour, shown as a glowing plate under the console so it reads on a dark floor */
  brand: string;
  pad: string;
  box: ReactNode;
  extra?: ReactNode;
};

function ConsoleScene({ look, live, accent, player }: { look: ConsoleLook; live: boolean; accent: string; player: string | null }) {
  const crt = look.tv === "crt";
  return (
    <group>
      {/* TV cabinet */}
      <B p={[0, 0.3, -1.25]} s={[2.2, 0.6, 0.5]} c={crt ? "#8a5a36" : "#64748b"} rough={0.6} />
      {crt ? (
        <group position={[0, 1.15, -1.25]}>
          <B p={[0, 0, 0]} s={[1.3, 1.0, 0.9]} c="#2a2724" />
          <B p={[0, 0, 0.46]} s={[1.0, 0.76, 0.03]} c="#0b0b0b" />
          <mesh position={[0, 0, 0.48]}>
            <planeGeometry args={[0.92, 0.68]} />
            <meshStandardMaterial color={live ? accent : "#0f172a"} emissive={live ? accent : "#111827"} emissiveIntensity={live ? 0.9 : 0.2} toneMapped={false} />
          </mesh>
        </group>
      ) : (
        <Screen position={[0, 1.4, -1.3]} w={2.4} h={1.3} live={live} color={accent} />
      )}
      {/* console and extras sit on a low table in front of the TV */}
      <B p={[0, 0.22, -0.2]} s={[1.2, 0.05, 0.55]} c="#94a3b8" />
      {[-0.5, 0.5].map((x) => (
        <B key={x} p={[x, 0.1, -0.2]} s={[0.06, 0.2, 0.45]} c="#cbd5e1" />
      ))}
      <B p={[0, 0.252, -0.2]} s={[0.85, 0.012, 0.5]} c={look.brand} glow={live ? 1 : 0.55} shadow={false} />
      {/* drawn a little larger than life so each console is recognisable from the floor camera */}
      <group position={[0, 0.25, -0.2]} scale={1.4}>
        {look.box}
      </group>
      {look.extra}
      {/* couch */}
      <B p={[0, 0.45, 0.85]} s={[2.4, 0.5, 0.9]} c="#3730a3" rough={0.85} />
      <B p={[0, 0.95, 1.25]} s={[2.4, 0.7, 0.22]} c="#312e81" rough={0.85} />
      {[-1.2, 1.2].map((x) => (
        <B key={x} p={[x, 0.7, 0.85]} s={[0.2, 0.42, 0.9]} c="#312e81" rough={0.85} />
      ))}
      {/* controllers on the couch */}
      <B p={[0.55, 0.74, 0.7]} s={[0.2, 0.05, 0.12]} c={look.pad} rough={0.4} />
      {player && <Player position={[-0.4, -0.12, 0.8]} rotation={Math.PI} color={player} />}
    </group>
  );
}

function ConsoleExact({ type, live, accent, player }: { type: string; live: boolean; accent: string; player: string | null }) {
  const looks: Record<string, ConsoleLook> = {
    ps5: {
      tv: "flat",
      brand: "#2563eb",
      pad: "#f8fafc",
      box: (
        <group>
          <B p={[0, 0.28, 0]} s={[0.13, 0.52, 0.3]} c="#f8fafc" rough={0.35} />
          <B p={[-0.075, 0.28, 0]} s={[0.025, 0.5, 0.28]} c="#475569" rough={0.3} />
          <B p={[0.075, 0.28, 0]} s={[0.025, 0.5, 0.28]} c="#475569" rough={0.3} />
          <B p={[0, 0.02, 0]} s={[0.32, 0.03, 0.34]} c="#e5e7eb" />
          <B p={[0, 0.5, 0.15]} s={[0.04, 0.02, 0.01]} c="#38bdf8" glow={live ? 1.6 : 0.5} />
        </group>
      ),
    },
    ps4: {
      tv: "flat",
      brand: "#1d4ed8",
      pad: "#64748b",
      box: (
        <group>
          <B p={[0, 0.06, 0]} s={[0.5, 0.09, 0.3]} c="#3b4252" rough={0.35} />
          <B p={[0, 0.115, 0]} s={[0.46, 0.012, 0.26]} c="#64748b" rough={0.2} />
          <B p={[0.15, 0.115, 0.14]} s={[0.1, 0.01, 0.01]} c="#38bdf8" glow={live ? 1.4 : 0.4} />
        </group>
      ),
    },
    "xbox series x": {
      tv: "flat",
      brand: "#16a34a",
      pad: "#e5e7eb",
      box: (
        <group>
          <B p={[0, 0.3, 0]} s={[0.2, 0.6, 0.2]} c="#52525b" rough={0.35} />
          <Cy p={[0, 0.605, 0]} r={0.075} h={0.012} c="#22c55e" glow={live ? 1.5 : 0.4} />
        </group>
      ),
    },
    "xbox one": {
      tv: "flat",
      brand: "#15803d",
      pad: "#e5e7eb",
      box: (
        <group>
          <B p={[0, 0.07, 0]} s={[0.46, 0.14, 0.3]} c="#52525b" rough={0.4} />
          <B p={[0, 0.115, 0.155]} s={[0.4, 0.02, 0.005]} c="#27272a" />
          <B p={[-0.2, 0.09, 0.155]} s={[0.02, 0.02, 0.005]} c="#22c55e" glow={live ? 1.4 : 0.4} />
        </group>
      ),
    },
    "nintendo switch": {
      tv: "flat",
      brand: "#ef4444",
      pad: "#ef4444",
      box: (
        <group>
          <B p={[0, 0.1, 0]} s={[0.3, 0.2, 0.05]} c="#f8fafc" rough={0.35} />
          <B p={[0, 0.1, 0.03]} s={[0.26, 0.15, 0.02]} c="#475569" rough={0.3} />
        </group>
      ),
      extra: (
        <group position={[-0.7, 0.28, -0.2]}>
          <B p={[0, 0, 0]} s={[0.3, 0.17, 0.02]} c="#111827" rot={[-0.3, 0, 0]} />
          <B p={[-0.17, 0, 0]} s={[0.05, 0.17, 0.03]} c="#38bdf8" rot={[-0.3, 0, 0]} glow={0.4} />
          <B p={[0.17, 0, 0]} s={[0.05, 0.17, 0.03]} c="#ef4444" rot={[-0.3, 0, 0]} glow={0.4} />
        </group>
      ),
    },
    "retro console": {
      tv: "crt",
      brand: "#f59e0b",
      pad: "#9ca3af",
      box: (
        <group>
          <B p={[0, 0.07, 0]} s={[0.42, 0.14, 0.34]} c="#9ca3af" rough={0.55} />
          <B p={[0, 0.16, -0.02]} s={[0.22, 0.05, 0.16]} c="#52525b" />
          <B p={[0.14, 0.075, 0.175]} s={[0.05, 0.03, 0.01]} c="#ef4444" />
        </group>
      ),
    },
  };
  const key = type.toLowerCase();
  return <ConsoleScene look={looks[key] ?? looks.ps5} live={live} accent={accent} player={player} />;
}

/* ------------------------------------------------------------------ */
/* PC and streaming                                                     */
/* ------------------------------------------------------------------ */

function EsportsPc({ live, accent, player }: { live: boolean; accent: string; player: string | null }) {
  return (
    <group>
      <B p={[0, 0.95, -0.55]} s={[3.0, 0.1, 1.1]} c="#64748b" rough={0.5} />
      {[-1.4, 1.4].map((x) => (
        <B key={x} p={[x, 0.47, -0.55]} s={[0.08, 0.95, 1]} c="#94a3b8" />
      ))}
      {[-0.82, 0.82].map((x, i) => (
        <group key={x} position={[x, 0, 0]} rotation={[0, i === 0 ? 0.28 : -0.28, 0]}>
          <Screen position={[0, 1.5, -0.85]} w={1.15} h={0.66} live={live} color={accent} />
          <B p={[0, 1.12, -0.85]} s={[0.1, 0.2, 0.1]} c="#18181b" />
        </group>
      ))}
      {/* keyboard with RGB edge, mouse and mat */}
      <B p={[0, 1.02, -0.2]} s={[0.9, 0.04, 0.3]} c="#cbd5e1" />
      <B p={[0, 1.045, -0.06]} s={[0.9, 0.012, 0.015]} c="#a855f7" glow={1.6} />
      <B p={[0.75, 1.0, -0.2]} s={[0.5, 0.01, 0.4]} c="#18181b" />
      <B p={[0.75, 1.03, -0.2]} s={[0.07, 0.035, 0.11]} c="#27272a" />
      {/* tower with glass side */}
      <B p={[1.1, 1.3, -0.75]} s={[0.32, 0.6, 0.55]} c="#475569" />
      <B p={[0.94, 1.3, -0.75]} s={[0.012, 0.5, 0.46]} c="#7c3aed" glow={1.6} />
      {/* headset on the desk */}
      <Cy p={[-1.1, 1.1, -0.3]} r={0.1} h={0.02} c="#18181b" rot={[0, 0, Math.PI / 2]} />
      <mesh position={[-1.1, 1.14, -0.3]}>
        <torusGeometry args={[0.12, 0.012, 8, 20, Math.PI]} />
        <meshStandardMaterial color="#27272a" />
      </mesh>
      {/* racing-style chair */}
      <B p={[0, 0.62, 0.45]} s={[0.78, 0.14, 0.7]} c="#475569" rough={0.5} />
      <B p={[0, 1.2, 0.82]} s={[0.78, 1.15, 0.12]} c="#475569" rough={0.5} />
      <B p={[-0.37, 1.2, 0.82]} s={[0.05, 1.1, 0.13]} c="#dc2626" />
      <B p={[0.37, 1.2, 0.82]} s={[0.05, 1.1, 0.13]} c="#dc2626" />
      <Cy p={[0, 0.3, 0.45]} r={0.06} h={0.6} c="#27272a" />
      {player && <Player position={[0, 0, 0.42]} rotation={Math.PI} color={player} />}
    </group>
  );
}

function MobilePod({ live, accent, player }: { live: boolean; accent: string; player: string | null }) {
  return (
    <group>
      {/* bench seat for two */}
      <B p={[0, 0.3, 0.6]} s={[2.2, 0.28, 0.7]} c="#3b82f6" rough={0.85} />
      <B p={[0, 0.78, 0.98]} s={[2.2, 0.7, 0.14]} c="#2563eb" rough={0.85} />
      {/* low table with two phone stands and a charging strip */}
      <B p={[0, 0.7, -0.3]} s={[2.0, 0.07, 0.7]} c="#94a3b8" rough={0.5} />
      {[-0.55, 0.55].map((x) => (
        <group key={x} position={[x, 0.74, -0.2]}>
          <B p={[0, 0.17, 0]} s={[0.22, 0.38, 0.03]} c="#0a0a0f" rot={[-0.35, 0, 0]} />
          <mesh position={[0, 0.17, 0.014]} rotation={[-0.35, 0, 0]}>
            <planeGeometry args={[0.2, 0.34]} />
            <meshStandardMaterial color={live ? accent : "#0f172a"} emissive={live ? accent : "#111827"} emissiveIntensity={live ? 1 : 0.2} toneMapped={false} />
          </mesh>
          <B p={[0, 0.02, 0.03]} s={[0.16, 0.03, 0.12]} c="#27272a" />
        </group>
      ))}
      <B p={[0, 0.745, -0.5]} s={[1.6, 0.012, 0.03]} c="#22d3ee" glow={1.4} />
      {/* wall panel behind */}
      <B p={[0, 1.2, -0.75]} s={[2.4, 1.5, 0.08]} c="#1d4ed8" />
      {player && <Player position={[-0.55, -0.05, 0.6]} rotation={Math.PI} color={player} />}
    </group>
  );
}

function StreamBooth({ live, accent, player }: { live: boolean; accent: string; player: string | null }) {
  return (
    <group>
      {/* backdrop and acoustic panels */}
      <B p={[0, 1.2, -1.0]} s={[2.6, 2.4, 0.1]} c="#15803d" />
      {[-0.8, 0, 0.8].map((x) => (
        <B key={x} p={[x, 1.6, -0.94]} s={[0.7, 0.9, 0.04]} c="#64748b" rough={1} />
      ))}
      <B p={[0, 2.25, -0.93]} s={[2.0, 0.05, 0.03]} c="#ec4899" glow={1.8} />
      {/* desk */}
      <B p={[0, 0.9, -0.35]} s={[2.2, 0.08, 0.9]} c="#94a3b8" rough={0.5} />
      {[-1.0, 1.0].map((x) => (
        <B key={x} p={[x, 0.45, -0.35]} s={[0.07, 0.9, 0.8]} c="#cbd5e1" />
      ))}
      <Screen position={[0, 1.45, -0.62]} w={1.2} h={0.68} live={live} color={accent} />
      {/* boom mic with pop filter */}
      <Cy p={[-0.75, 1.35, -0.45]} r={0.015} h={0.9} c="#52525b" metal={0.8} />
      <B p={[-0.5, 1.78, -0.1]} s={[0.55, 0.02, 0.02]} c="#52525b" rot={[0, -0.6, 0.15]} />
      <Cy p={[-0.3, 1.74, 0.05]} r={0.045} h={0.16} c="#18181b" metal={0.6} rot={FACE} />
      <mesh position={[-0.3, 1.74, 0.16]}>
        <torusGeometry args={[0.075, 0.006, 6, 18]} />
        <meshStandardMaterial color="#e5e7eb" />
      </mesh>
      {/* ring light and camera on a tripod */}
      <group position={[0.95, 1.75, 0.35]}>
        <mesh>
          <torusGeometry args={[0.22, 0.03, 10, 28]} />
          <meshStandardMaterial color="#fff7ed" emissive="#fff7ed" emissiveIntensity={live ? 2.2 : 0.8} toneMapped={false} />
        </mesh>
        <B p={[0, 0, -0.01]} s={[0.12, 0.08, 0.1]} c="#111113" />
        <Cy p={[0, -0.85, 0]} r={0.02} h={1.7} c="#27272a" />
      </group>
      <B p={[0.95, 0.05, 0.35]} s={[0.5, 0.03, 0.5]} c="#27272a" />
      <Stool position={[0, 0.3, 0.45]} />
      {player && <Player position={[0, -0.28, 0.4]} rotation={Math.PI} color={player} />}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* VR motion and flight simulators                                      */
/* ------------------------------------------------------------------ */

function MotionVr({ live, accent, player }: { live: boolean; accent: string; player: string | null }) {
  return (
    <group>
      <Cy p={[0, 0.06, 0]} r={1.3} h={0.12} c="#18181b" seg={36} />
      <mesh position={[0, 0.13, 0]} rotation={FLAT}>
        <ringGeometry args={[1.05, 1.2, 48]} />
        <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={live ? 1.6 : 0.5} toneMapped={false} />
      </mesh>
      {/* three actuators under a tilting platform */}
      {[0, 1, 2].map((i) => {
        const a = (i / 3) * Math.PI * 2;
        return <Cy key={i} p={[Math.cos(a) * 0.6, 0.35, Math.sin(a) * 0.6]} r={0.07} h={0.45} c="#a1a1aa" metal={0.8} rough={0.3} />;
      })}
      <group rotation={[0.08, 0, 0.05]}>
        <Cy p={[0, 0.62, 0]} r={0.95} h={0.08} c="#27272a" seg={32} />
        {/* bucket seat with harness */}
        <B p={[0, 0.85, 0.15]} s={[0.55, 0.12, 0.55]} c="#dc2626" rough={0.6} />
        <B p={[0, 1.3, 0.45]} s={[0.55, 0.85, 0.12]} c="#dc2626" rough={0.6} />
        <B p={[0, 1.0, -0.3]} s={[0.18, 0.5, 0.18]} c="#111113" />
        <B p={[0, 1.28, -0.3]} s={[0.4, 0.04, 0.12]} c="#111113" />
        {player && <Player position={[0, 0.5, 0.15]} rotation={Math.PI} color={player} headset />}
      </group>
    </group>
  );
}

function FlightSim({ live, accent, player }: { live: boolean; accent: string; player: string | null }) {
  return (
    <group>
      <B p={[0, 0.12, 0.1]} s={[1.9, 0.24, 2.8]} c="#1f2230" />
      {/* three wrap-around screens */}
      {[-1.3, 0, 1.3].map((x, i) => (
        <group key={x} position={[x, 0, 0]} rotation={[0, i === 0 ? 0.5 : i === 2 ? -0.5 : 0, 0]}>
          <Screen position={[0, 1.6, -1.15]} w={1.3} h={0.85} live={live} color={accent} />
        </group>
      ))}
      {/* instrument panel */}
      <B p={[0, 0.9, -0.5]} s={[1.3, 0.55, 0.5]} c="#18181b" rot={[-0.25, 0, 0]} />
      {[-0.35, 0, 0.35].map((x) => (
        <Cy key={x} p={[x, 1.1, -0.35]} r={0.09} h={0.02} c={live ? "#38bdf8" : "#27272a"} glow={live ? 1.2 : 0} rot={[Math.PI / 2 - 0.25, 0, 0]} />
      ))}
      {/* yoke and throttle */}
      <Cy p={[0, 0.85, -0.05]} r={0.03} h={0.5} c="#52525b" metal={0.7} rot={[Math.PI / 2.4, 0, 0]} />
      <B p={[0, 1.0, 0.15]} s={[0.5, 0.05, 0.07]} c="#111113" />
      {[-0.12, 0.12].map((x) => (
        <B key={x} p={[x, 1.05, 0.15]} s={[0.07, 0.18, 0.07]} c="#111113" />
      ))}
      <B p={[0.75, 0.55, 0.15]} s={[0.22, 0.3, 0.5]} c="#27272a" />
      <B p={[0.75, 0.72, 0.1]} s={[0.05, 0.2, 0.05]} c="#ef4444" rot={[0.4, 0, 0]} />
      {/* pilot seat */}
      <B p={[0, 0.5, 0.6]} s={[0.7, 0.14, 0.7]} c="#3f3f46" rough={0.7} />
      <B p={[0, 1.0, 0.95]} s={[0.7, 0.95, 0.14]} c="#3f3f46" rough={0.7} />
      {player && <Player position={[0, -0.1, 0.6]} rotation={Math.PI} color={player} />}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Cue sports                                                           */
/* ------------------------------------------------------------------ */

type CueKind = "snooker" | "pool" | "carom";

function CueTable({ kind, w, live, player, mini = false }: { kind: CueKind; w: number; live: boolean; player: string | null; mini?: boolean }) {
  const maxW = kind === "snooker" ? 4.2 : kind === "carom" ? 3.6 : 3.4;
  const tw = Math.min(mini ? maxW * 0.75 : maxW, w - 0.8);
  const td = kind === "snooker" ? tw / 2 : tw * 0.52;
  const cloth = kind === "carom" ? "#1b6b8a" : kind === "snooker" ? "#146c3d" : "#0f7a43";
  const pockets = kind !== "carom";
  const px = (f: number) => f * (tw / 2);
  const pz = (f: number) => f * (td / 2);
  const ball = (x: number, z: number, c: string, key: string | number) => <Sp key={key} p={[x, 1.0, z]} r={0.045} c={c} rough={0.2} />;
  const balls: ReactNode[] = [];
  if (kind === "snooker") {
    // fifteen reds in a triangle, then the six colours on their spots
    let n = 0;
    for (let row = 0; row < 5; row++) {
      for (let k = 0; k <= row; k++) {
        balls.push(ball(px(0.35) + row * 0.085, (k - row / 2) * 0.09, "#dc2626", n++));
      }
    }
    balls.push(ball(px(-0.5), pz(-0.35), "#facc15", "y"), ball(px(-0.5), 0, "#78350f", "br"), ball(px(-0.5), pz(0.35), "#16a34a", "g"));
    balls.push(ball(0, 0, "#2563eb", "bl"), ball(px(0.25), 0, "#f472b6", "pk"), ball(px(0.85), 0, "#111111", "bk"), ball(px(-0.62), pz(0.1), "#f8fafc", "w"));
  } else if (kind === "pool") {
    // a full rack: solids and stripes with the 8 ball in the middle
    const cols = ["#facc15", "#2563eb", "#dc2626", "#7c3aed", "#ea580c", "#16a34a", "#7f1d1d", "#111111", "#facc15", "#2563eb", "#dc2626", "#7c3aed", "#ea580c", "#16a34a", "#7f1d1d"];
    let n = 0;
    for (let row = 0; row < 5; row++) {
      for (let k = 0; k <= row; k++) {
        balls.push(ball(px(0.35) + row * 0.085, (k - row / 2) * 0.09, cols[n % cols.length], n));
        n++;
      }
    }
    balls.push(ball(px(-0.5), 0, "#f8fafc", "w"));
  } else {
    balls.push(ball(px(-0.4), pz(0.15), "#f8fafc", "w"), ball(px(-0.4), pz(-0.2), "#facc15", "y"), ball(px(0.5), 0, "#dc2626", "r"));
  }
  const holes: Array<[number, number]> = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
    [0, -1],
    [0, 1],
  ];
  return (
    <group>
      {[
        [-tw / 2 + 0.25, -td / 2 + 0.25],
        [tw / 2 - 0.25, -td / 2 + 0.25],
        [-tw / 2 + 0.25, td / 2 - 0.25],
        [tw / 2 - 0.25, td / 2 - 0.25],
      ].map(([x, z], i) => (
        <B key={i} p={[x, 0.4, z]} s={[0.24, 0.8, 0.24]} c="#3b2416" />
      ))}
      <B p={[0, 0.88, 0]} s={[tw, 0.14, td]} c={cloth} rough={0.95} />
      {[
        [0, -td / 2 - 0.1, tw + 0.4, 0.2],
        [0, td / 2 + 0.1, tw + 0.4, 0.2],
        [-tw / 2 - 0.1, 0, 0.2, td],
        [tw / 2 + 0.1, 0, 0.2, td],
      ].map(([x, z, sw, sd], i) => (
        <B key={i} p={[x, 0.98, z]} s={[sw, 0.16, sd]} c={kind === "carom" ? "#1f1f23" : "#4a2c1a"} rough={0.6} />
      ))}
      {pockets &&
        holes.map(([fx, fz], i) => <Cy key={i} p={[px(fx) * 0.98, 0.96, pz(fz) * 1.04]} r={0.085} h={0.02} c="#050505" />)}
      {kind === "snooker" && <B p={[px(-0.5), 0.955, 0]} s={[0.006, 0.006, td]} c="#f8fafc" shadow={false} />}
      {balls}
      <B p={[0, 3.1, 0]} s={[tw * 0.7, 0.12, 0.4]} c="#fef3c7" glow={live ? 1.4 : 0.35} />
      {/* cue leaning on the rail */}
      <Cy p={[-tw / 2 - 0.1, 1.5, td / 2 + 0.3]} r={0.014} r2={0.008} h={1.45} c="#c08a4a" rot={[0.08, 0, 0.05]} />
      {player && <Player position={[tw / 2 + 0.6, 0, 0.3]} rotation={-Math.PI / 2} color={player} seated={false} />}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Board game pieces, drawn on top of the board texture in arena-3d     */
/* ------------------------------------------------------------------ */

export function BoardPieces({ variant }: { variant: string }) {
  const v = variant.toLowerCase();
  const top = 0.95;
  if (v.includes("carrom")) {
    const coins: ReactNode[] = [];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      coins.push(<Cy key={`w${i}`} p={[Math.cos(a) * 0.16, top + 0.012, Math.sin(a) * 0.16]} r={0.04} h={0.02} c="#f5ecd9" rough={0.4} />);
      const b = ((i + 0.5) / 9) * Math.PI * 2;
      coins.push(<Cy key={`b${i}`} p={[Math.cos(b) * 0.28, top + 0.012, Math.sin(b) * 0.28]} r={0.04} h={0.02} c="#1f1f23" rough={0.4} />);
    }
    return (
      <group>
        {coins}
        <Cy p={[0, top + 0.012, 0]} r={0.04} h={0.02} c="#dc2626" rough={0.4} />
        <Cy p={[0.1, top + 0.016, 0.62]} r={0.05} h={0.026} c="#38bdf8" rough={0.3} />
        {[
          [-0.78, -0.78],
          [0.78, -0.78],
          [-0.78, 0.78],
          [0.78, 0.78],
        ].map(([x, z], i) => (
          <Cy key={i} p={[x, top + 0.003, z]} r={0.07} h={0.01} c="#050505" shadow={false} />
        ))}
      </group>
    );
  }
  if (v.includes("chess")) {
    const sq = 1.7 / 8;
    const at = (col: number, row: number): V3 => [(col - 3.5) * sq, top, (row - 3.5) * sq];
    const pieces: ReactNode[] = [];
    const back = ["rook", "knight", "bishop", "queen", "king", "bishop", "knight", "rook"];
    const piece = (col: number, row: number, kind: string, c: string, key: string) => {
      const [x, y, z] = at(col, row);
      const tall = kind === "king" ? 0.17 : kind === "queen" ? 0.15 : kind === "pawn" ? 0.09 : 0.12;
      pieces.push(
        <group key={key} position={[x, y, z]}>
          <Cy p={[0, tall / 2, 0]} r={0.035} r2={kind === "pawn" ? 0.02 : 0.026} h={tall} c={c} rough={0.35} />
          <Sp p={[0, tall + 0.012, 0]} r={kind === "pawn" ? 0.02 : 0.026} c={c} rough={0.35} />
          {kind === "king" && <B p={[0, tall + 0.05, 0]} s={[0.012, 0.045, 0.012]} c={c} />}
        </group>,
      );
    };
    for (let col = 0; col < 8; col++) {
      piece(col, 0, back[col], "#1f1f23", `bb${col}`);
      piece(col, 1, "pawn", "#1f1f23", `bp${col}`);
      piece(col, 6, "pawn", "#f5ecd9", `wp${col}`);
      piece(col, 7, back[col], "#f5ecd9", `wb${col}`);
    }
    return <group>{pieces}</group>;
  }
  if (v.includes("ludo")) {
    const homes: Array<[number, number, string]> = [
      [-0.5, -0.5, "#dc2626"],
      [0.5, -0.5, "#16a34a"],
      [-0.5, 0.5, "#2563eb"],
      [0.5, 0.5, "#facc15"],
    ];
    return (
      <group>
        {homes.map(([hx, hz, c]) =>
          [
            [-0.12, -0.12],
            [0.12, -0.12],
            [-0.12, 0.12],
            [0.12, 0.12],
          ].map(([dx, dz], i) => (
            <group key={`${c}${i}`} position={[hx + dx, top, hz + dz]}>
              <Cy p={[0, 0.03, 0]} r={0.045} r2={0.02} h={0.06} c={c} rough={0.35} />
              <Sp p={[0, 0.07, 0]} r={0.025} c={c} rough={0.35} />
            </group>
          )),
        )}
        <B p={[0.05, top + 0.025, 0.02]} s={[0.07, 0.05, 0.07]} c="#f8fafc" rough={0.3} rot={[0, 0.5, 0]} />
      </group>
    );
  }
  // generic board game table: dice, cards and a few meeples
  return (
    <group>
      <B p={[-0.3, top + 0.03, 0.1]} s={[0.06, 0.06, 0.06]} c="#f8fafc" rough={0.3} rot={[0, 0.6, 0]} />
      <B p={[-0.2, top + 0.03, 0.22]} s={[0.06, 0.06, 0.06]} c="#dc2626" rough={0.3} rot={[0, 0.2, 0]} />
      {[0, 1, 2].map((i) => (
        <B key={i} p={[0.35 + i * 0.01, top + 0.01 + i * 0.006, -0.3]} s={[0.22, 0.004, 0.32]} c="#f8fafc" rot={[0, 0.2 + i * 0.1, 0]} />
      ))}
      {[
        ["#dc2626", -0.5],
        ["#2563eb", -0.35],
        ["#16a34a", -0.2],
        ["#facc15", -0.05],
      ].map(([c, x]) => (
        <group key={String(c)} position={[Number(x), top, -0.4]}>
          <Cy p={[0, 0.035, 0]} r={0.035} r2={0.02} h={0.07} c={String(c)} />
          <Sp p={[0, 0.085, 0]} r={0.025} c={String(c)} />
        </group>
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Table games, arcade                                                  */
/* ------------------------------------------------------------------ */

function AirHockey({ live, player }: { live: boolean; player: string | null }) {
  return (
    <group>
      <B p={[0, 0.45, 0]} s={[2.2, 0.9, 1.2]} c="#e5e7eb" rough={0.5} />
      <B p={[0, 0.91, 0]} s={[2.0, 0.02, 1.0]} c="#0ea5e9" glow={live ? 0.5 : 0.2} />
      {[
        [0, -0.52, 2.1, 0.06],
        [0, 0.52, 2.1, 0.06],
        [-1.03, 0, 0.06, 1.1],
        [1.03, 0, 0.06, 1.1],
      ].map(([x, z, sw, sd], i) => (
        <B key={i} p={[x, 0.96, z]} s={[sw, 0.1, sd]} c="#dc2626" rough={0.4} />
      ))}
      {[-1, 1].map((s) => (
        <B key={s} p={[s * 1.04, 0.92, 0]} s={[0.04, 0.03, 0.34]} c="#050505" />
      ))}
      <B p={[0, 0.925, 0]} s={[0.012, 0.004, 1.0]} c="#f8fafc" shadow={false} />
      <Cy p={[0, 0.925, 0]} r={0.14} h={0.004} c="#f8fafc" shadow={false} />
      <Cy p={[0.15, 0.94, 0.05]} r={0.045} h={0.025} c="#facc15" />
      {[-0.6, 0.65].map((x, i) => (
        <group key={x} position={[x, 0.93, i === 0 ? 0.15 : -0.1]}>
          <Cy p={[0, 0.012, 0]} r={0.075} h={0.025} c={i === 0 ? "#2563eb" : "#dc2626"} />
          <Cy p={[0, 0.045, 0]} r={0.025} h={0.05} c="#111113" />
        </group>
      ))}
      {player && <Player position={[1.5, 0, 0]} rotation={-Math.PI / 2} color={player} seated={false} />}
    </group>
  );
}

function Foosball({ player }: { player: string | null }) {
  const rods = [-0.85, -0.5, -0.15, 0.2, 0.55, 0.9];
  return (
    <group>
      <B p={[0, 0.45, 0]} s={[2.2, 0.9, 1.2]} c="#1f2937" rough={0.55} />
      <B p={[0, 0.91, 0]} s={[2.0, 0.02, 1.0]} c="#15803d" rough={0.9} />
      <B p={[0, 0.925, 0]} s={[0.012, 0.004, 1.0]} c="#f8fafc" shadow={false} />
      {rods.map((x, i) => {
        const red = i % 2 === 0;
        const count = i === 0 || i === 5 ? 1 : i === 1 || i === 4 ? 2 : 3;
        const zs = count === 1 ? [0] : count === 2 ? [-0.22, 0.22] : [-0.34, 0, 0.34];
        return (
          <group key={x}>
            <Cy p={[x, 1.08, 0]} r={0.013} h={1.65} c="#d4d4d8" metal={0.8} rough={0.3} rot={FACE} />
            <Cy p={[x, 1.08, 0.88]} r={0.03} h={0.12} c="#111113" rot={FACE} />
            {zs.map((z) => (
              <B key={z} p={[x, 0.97, z]} s={[0.07, 0.16, 0.09]} c={red ? "#dc2626" : "#2563eb"} rough={0.4} />
            ))}
          </group>
        );
      })}
      <Sp p={[0.1, 0.945, 0.1]} r={0.025} c="#f8fafc" />
      {player && <Player position={[1.5, 0, 0]} rotation={-Math.PI / 2} color={player} seated={false} />}
    </group>
  );
}

function Shuffleboard({ player }: { player: string | null }) {
  return (
    <group>
      <B p={[0, 0.8, 0]} s={[3.6, 0.16, 0.8]} c="#7c4a24" rough={0.4} />
      <B p={[0, 0.89, 0]} s={[3.4, 0.03, 0.62]} c="#d9a566" rough={0.2} />
      {[-0.55, 0.55].map((s) => (
        <B key={s} p={[0, 0.88, s * 0.5]} s={[3.4, 0.05, 0.03]} c="#3b2416" />
      ))}
      {[-1.35, -1.0, 1.0, 1.35].map((x) => (
        <B key={x} p={[x, 0.912, 0]} s={[0.012, 0.004, 0.6]} c="#f8fafc" shadow={false} />
      ))}
      {[-1, 1].map((s) => (
        <B key={s} p={[s * 1.55, 0.912, 0]} s={[0.2, 0.004, 0.4]} c="#1d4ed8" shadow={false} />
      ))}
      {[
        [-1.4, -0.1, "#dc2626"],
        [-1.2, 0.12, "#dc2626"],
        [1.15, -0.12, "#2563eb"],
        [1.3, 0.1, "#2563eb"],
      ].map(([x, z, c], i) => (
        <Cy key={i} p={[Number(x), 0.93, Number(z)]} r={0.05} h={0.03} c={String(c)} />
      ))}
      {[-1.55, 1.55].map((x) => (
        <B key={x} p={[x, 0.35, 0]} s={[0.1, 0.7, 0.7]} c="#3b2416" />
      ))}
      {player && <Player position={[2.1, 0, 0]} rotation={-Math.PI / 2} color={player} seated={false} />}
    </group>
  );
}

function BasketballArcade({ live, accent, player }: { live: boolean; accent: string; player: string | null }) {
  return (
    <group>
      <B p={[0, 0.5, -0.1]} s={[1.5, 1.0, 1.9]} c="#1e3a8a" rough={0.5} />
      <B p={[0, 1.02, -0.1]} s={[1.5, 0.04, 1.9]} c="#0b1b4d" />
      {/* backboard, hoop and net */}
      <B p={[0, 2.0, -1.0]} s={[1.3, 1.5, 0.08]} c="#e5e7eb" alpha={0.55} />
      <B p={[0, 2.0, -0.96]} s={[0.5, 0.35, 0.02]} c="#dc2626" />
      <mesh position={[0, 1.78, -0.78]} rotation={FLAT}>
        <torusGeometry args={[0.2, 0.015, 8, 24]} />
        <meshStandardMaterial color="#f97316" emissive="#f97316" emissiveIntensity={0.5} />
      </mesh>
      <Cy p={[0, 1.62, -0.78]} r={0.2} r2={0.12} h={0.32} c="#f8fafc" alpha={0.5} seg={12} />
      <B p={[0, 2.85, -0.98]} s={[1.3, 0.16, 0.06]} c={accent} glow={live ? 1.8 : 0.5} />
      {/* ball rack and balls */}
      <B p={[0.6, 1.07, 0.5]} s={[0.1, 0.06, 0.6]} c="#27272a" />
      {[0.3, 0.5, 0.7].map((z) => (
        <Sp key={z} p={[0.6, 1.14, z]} r={0.07} c="#ea580c" rough={0.6} />
      ))}
      <B p={[0, 1.07, 0.85]} s={[1.4, 0.06, 0.08]} c="#fbbf24" />
      {player && <Player position={[0, 0, 1.1]} rotation={Math.PI} color={player} seated={false} />}
    </group>
  );
}

function DanceMachine({ live, accent, player }: { live: boolean; accent: string; player: string | null }) {
  const arrows: Array<[number, number, string]> = [
    [-0.45, 0, "#ef4444"],
    [0.45, 0, "#2563eb"],
    [0, -0.45, "#22c55e"],
    [0, 0.45, "#facc15"],
  ];
  return (
    <group>
      <B p={[0, 0.1, 0.35]} s={[1.9, 0.2, 1.9]} c="#18181b" />
      {arrows.map(([x, z, c]) => (
        <B key={c} p={[x, 0.215, z + 0.35]} s={[0.55, 0.03, 0.55]} c={c} glow={live ? 1.3 : 0.4} />
      ))}
      <B p={[0, 0.215, 0.35]} s={[0.3, 0.03, 0.3]} c="#27272a" />
      {/* cabinet with screen and light bar */}
      <B p={[0, 1.2, -0.75]} s={[1.9, 2.4, 0.3]} c="#111113" />
      <Screen position={[0, 1.55, -0.58]} w={1.5} h={0.9} live={live} color="#a855f7" />
      <B p={[0, 2.3, -0.58]} s={[1.7, 0.12, 0.03]} c={accent} glow={live ? 2 : 0.6} />
      {/* hand rail */}
      {[-0.95, 0.95].map((x) => (
        <Cy key={x} p={[x, 0.7, 0.9]} r={0.03} h={1.0} c="#d4d4d8" metal={0.8} />
      ))}
      <B p={[0, 1.2, 0.9]} s={[1.9, 0.05, 0.05]} c="#d4d4d8" metal={0.8} />
      {player && <Player position={[0, 0.2, 0.4]} rotation={Math.PI} color={player} seated={false} />}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Lanes                                                                */
/* ------------------------------------------------------------------ */

function Bowling({ d, player, mini = false }: { d: number; player: string | null; mini?: boolean }) {
  const len = d - 0.6;
  const laneW = mini ? 1.0 : 1.3;
  const s = mini ? 0.7 : 1;
  const pins: ReactNode[] = [];
  const z0 = -len / 2 + 1.35;
  let n = 0;
  for (let row = 0; row < 4; row++) {
    for (let k = 0; k <= row; k++) {
      const x = (k - row / 2) * 0.25 * s;
      const z = z0 - row * 0.22 * s;
      pins.push(
        <group key={n++} position={[x, 0.1, z]} scale={s}>
          <Cy p={[0, 0.2, 0]} r={0.045} r2={0.07} h={0.4} c="#f8fafc" rough={0.3} seg={12} />
          <Sp p={[0, 0.43, 0]} r={0.04} c="#f8fafc" rough={0.3} />
          <Cy p={[0, 0.33, 0]} r={0.048} h={0.025} c="#dc2626" seg={12} />
        </group>,
      );
    }
  }
  return (
    <group>
      <B p={[0, 0.05, 0]} s={[laneW, 0.1, len]} c="#c9954f" rough={0.3} />
      {[-1, 1].map((sd) => (
        <B key={sd} p={[sd * (laneW / 2 + 0.12), 0.04, 0]} s={[0.2, 0.08, len]} c="#27272a" />
      ))}
      {[-0.3, 0, 0.3].map((x) => (
        <B key={x} p={[x * (laneW / 1.3), 0.103, len / 2 - 2.0]} s={[0.04, 0.004, 0.12]} c="#7c4a24" shadow={false} />
      ))}
      <B p={[0, 0.103, len / 2 - 0.7]} s={[laneW, 0.004, 0.03]} c="#7c4a24" shadow={false} />
      {pins}
      {/* pin deck backstop */}
      <B p={[0, 0.5, -len / 2 + 0.1]} s={[laneW + 0.4, 1.0, 0.12]} c="#1f2937" />
      {/* ball return with balls */}
      <B p={[laneW / 2 + 0.55, 0.3, len / 2 - 0.6]} s={[0.5, 0.6, 0.7]} c="#52525b" />
      {[
        ["#2563eb", -0.1],
        ["#dc2626", 0.12],
      ].map(([c, z]) => (
        <Sp key={String(c)} p={[laneW / 2 + 0.55, 0.68, len / 2 - 0.6 + Number(z)]} r={0.11 * s} c={String(c)} rough={0.2} />
      ))}
      {player && <Player position={[0, 0.02, len / 2 - 0.2]} rotation={Math.PI} color={player} seated={false} />}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Courts and turfs                                                     */
/* ------------------------------------------------------------------ */

function Court({ type, w, d, player }: { type: string; w: number; d: number; player: string | null }) {
  const cw = w - 0.6;
  const cd = d - 0.6;
  const line = (x: number, z: number, sw: number, sd: number, key: string, c = "#f8fafc") => (
    <B key={key} p={[x, 0.06, z]} s={[sw, 0.006, sd]} c={c} shadow={false} />
  );
  const base = (c: string) => <B p={[0, 0.03, 0]} s={[cw, 0.04, cd]} c={c} rough={0.95} />;
  const outline = (inset = 0.2) => [
    line(0, -cd / 2 + inset, cw - inset * 2, 0.05, "n"),
    line(0, cd / 2 - inset, cw - inset * 2, 0.05, "s"),
    line(-cw / 2 + inset, 0, 0.05, cd - inset * 2, "w"),
    line(cw / 2 - inset, 0, 0.05, cd - inset * 2, "e"),
  ];
  const posts = (h: number) => [-1, 1].map((s) => <Cy key={s} p={[0, h / 2, s * (cd / 2 - 0.1)]} r={0.035} h={h} c="#a1a1aa" metal={0.6} />);
  const sides = [-1, 1];
  let body: ReactNode = null;

  if (type === "badminton court") {
    body = (
      <>
        {base("#166534")}
        {outline()}
        {line(0, 0, 0.05, cd - 0.4, "c")}
        {sides.map((s) => line(s * 0.9, 0, 0.04, cd - 0.4, `sv${s}`))}
        {line(0, 0, cw - 0.4, 0.03, "mid")}
        {posts(1.55)}
        <B p={[0, 1.25, 0]} s={[0.02, 0.6, cd - 0.3]} c="#e5e7eb" alpha={0.45} />
        <B p={[0, 1.55, 0]} s={[0.04, 0.05, cd - 0.3]} c="#f8fafc" />
      </>
    );
  } else if (type === "pickleball court") {
    body = (
      <>
        {base("#1e40af")}
        {outline()}
        {sides.map((s) => line(s * 0.7, 0, 0.04, cd - 0.4, `k${s}`))}
        {line(0, 0, 0.05, cd - 0.4, "c")}
        {sides.map((s) => line(s * 1.1, 0, cw / 3, 0.03, `cs${s}`))}
        {posts(0.95)}
        <B p={[0, 0.7, 0]} s={[0.02, 0.4, cd - 0.3]} c="#e5e7eb" alpha={0.5} />
        <B p={[0, 0.9, 0]} s={[0.04, 0.04, cd - 0.3]} c="#f8fafc" />
      </>
    );
  } else if (type === "basketball court") {
    body = (
      <>
        {base("#c9955a")}
        {outline(0.15)}
        {line(0, 0, 0.05, cd - 0.3, "mid")}
        <mesh position={[0, 0.064, 0]} rotation={FLAT}>
          <ringGeometry args={[0.55, 0.6, 32]} />
          <meshStandardMaterial color="#f8fafc" />
        </mesh>
        {sides.map((s) => (
          <group key={s}>
            {line(s * (cw / 2 - 0.65), 0, 1.0, 0.9, `key${s}`, "#9a3412")}
            <Cy p={[s * (cw / 2 - 0.12), 1.4, 0]} r={0.04} h={2.8} c="#52525b" metal={0.5} />
            <B p={[s * (cw / 2 - 0.2), 2.6, 0]} s={[0.05, 0.7, 1.0]} c="#e5e7eb" alpha={0.6} />
            <mesh position={[s * (cw / 2 - 0.42), 2.4, 0]} rotation={FLAT}>
              <torusGeometry args={[0.2, 0.014, 8, 20]} />
              <meshStandardMaterial color="#f97316" emissive="#f97316" emissiveIntensity={0.4} />
            </mesh>
          </group>
        ))}
      </>
    );
  } else if (type === "futsal turf") {
    body = (
      <>
        {base("#15803d")}
        {outline(0.15)}
        {line(0, 0, 0.05, cd - 0.3, "mid")}
        <mesh position={[0, 0.064, 0]} rotation={FLAT}>
          <ringGeometry args={[0.5, 0.55, 32]} />
          <meshStandardMaterial color="#f8fafc" />
        </mesh>
        {sides.map((s) => (
          <group key={s} position={[s * (cw / 2 - 0.18), 0, 0]}>
            {[-0.6, 0.6].map((z) => (
              <Cy key={z} p={[0, 0.55, z]} r={0.04} h={1.1} c="#f8fafc" />
            ))}
            <B p={[0, 1.1, 0]} s={[0.05, 0.05, 1.28]} c="#f8fafc" />
            <B p={[s * -0.2, 0.55, 0]} s={[0.4, 1.0, 1.2]} c="#e5e7eb" alpha={0.18} />
          </group>
        ))}
        <Sp p={[0, 0.2, 0.3]} r={0.11} c="#f8fafc" rough={0.4} />
      </>
    );
  } else if (type === "box cricket turf") {
    body = (
      <>
        {base("#15803d")}
        <B p={[0, 0.06, 0]} s={[cw - 0.5, 0.012, 0.7]} c="#c8a96a" rough={1} shadow={false} />
        {sides.map((s) => (
          <group key={s} position={[s * (cw / 2 - 0.65), 0, 0]}>
            {[-0.07, 0, 0.07].map((z) => (
              <Cy key={z} p={[0, 0.38, z]} r={0.012} h={0.7} c="#f5ecd9" />
            ))}
          </group>
        ))}
        {/* caged netting round the whole turf */}
        {sides.map((s) => (
          <B key={`nz${s}`} p={[0, 1.2, s * (cd / 2)]} s={[cw, 2.4, 0.02]} c="#86efac" alpha={0.16} />
        ))}
        {sides.map((s) => (
          <B key={`nx${s}`} p={[s * (cw / 2), 1.2, 0]} s={[0.02, 2.4, cd]} c="#86efac" alpha={0.16} />
        ))}
        {[
          [-1, -1],
          [1, -1],
          [-1, 1],
          [1, 1],
        ].map(([sx, sz], i) => (
          <Cy key={i} p={[sx * (cw / 2), 1.2, sz * (cd / 2)]} r={0.05} h={2.4} c="#a1a1aa" metal={0.6} />
        ))}
        <B p={[0, 2.4, 0]} s={[cw, 0.03, cd]} c="#86efac" alpha={0.1} />
      </>
    );
  } else if (type === "cricket simulator") {
    body = (
      <>
        {base("#14532d")}
        <B p={[-0.2, 0.06, 0]} s={[cw - 0.8, 0.012, 0.8]} c="#c8a96a" rough={1} shadow={false} />
        {/* net tunnel */}
        {sides.map((s) => (
          <B key={s} p={[0, 1.3, s * (cd / 2 - 0.15)]} s={[cw - 0.6, 2.6, 0.02]} c="#a3e635" alpha={0.15} />
        ))}
        <B p={[0, 2.6, 0]} s={[cw - 0.6, 0.02, cd - 0.3]} c="#a3e635" alpha={0.1} />
        {/* impact screen at the far end with a live projection */}
        <B p={[cw / 2 - 0.2, 1.3, 0]} s={[0.08, 2.0, cd - 0.5]} c="#0f172a" />
        <mesh position={[cw / 2 - 0.15, 1.3, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[cd - 0.7, 1.7]} />
          <meshStandardMaterial color="#2563eb" emissive="#2563eb" emissiveIntensity={0.8} toneMapped={false} />
        </mesh>
        {[-0.07, 0, 0.07].map((z) => (
          <Cy key={z} p={[-cw / 2 + 1.0, 0.38, z]} r={0.012} h={0.7} c="#f5ecd9" />
        ))}
      </>
    );
  } else if (type === "trampoline park") {
    const cells: ReactNode[] = [];
    const cols = Math.max(2, Math.floor((cw - 0.6) / 1.3));
    const rows = Math.max(2, Math.floor((cd - 0.6) / 1.3));
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const x = (i - (cols - 1) / 2) * 1.3;
        const z = (j - (rows - 1) / 2) * 1.3;
        cells.push(
          <group key={`${i}-${j}`} position={[x, 0.1, z]}>
            <B p={[0, 0, 0]} s={[1.2, 0.08, 1.2]} c="#1d4ed8" rough={0.6} />
            <B p={[0, 0.045, 0]} s={[0.95, 0.01, 0.95]} c="#0a0a0f" rough={0.95} shadow={false} />
          </group>,
        );
      }
    }
    body = (
      <>
        {base("#111827")}
        {cells}
        {/* safety net wall on the back and sides */}
        <B p={[0, 1.0, -cd / 2]} s={[cw, 2.0, 0.03]} c="#93c5fd" alpha={0.18} />
        {sides.map((s) => (
          <B key={s} p={[s * (cw / 2), 1.0, 0]} s={[0.03, 2.0, cd]} c="#93c5fd" alpha={0.18} />
        ))}
      </>
    );
  }

  return (
    <group>
      {body}
      {player && (
        <>
          <Player position={[-cw / 4, 0, 0.3]} rotation={Math.PI / 2} color={player} seated={false} />
          <Player position={[cw / 4, 0, -0.3]} rotation={-Math.PI / 2} color="#f97316" seated={false} />
        </>
      )}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Rooms and experiences                                                */
/* ------------------------------------------------------------------ */

function Shell({ rw, rd, c = "#1e1b4b", h = 1.8 }: { rw: number; rd: number; c?: string; h?: number }) {
  return (
    <>
      <B p={[0, h / 2, -rd / 2]} s={[rw, h, 0.12]} c={c} rough={0.8} />
      {[-1, 1].map((s) => (
        <B key={s} p={[s * (rw / 2), h / 2, 0]} s={[0.12, h, rd]} c={c} rough={0.8} />
      ))}
    </>
  );
}

function Room({ type, w, d, live, accent, player }: { type: string; w: number; d: number; live: boolean; accent: string; player: string | null }) {
  const rw = w - 0.5;
  const rd = d - 0.5;
  const sofaW = Math.min(3, rw - 1);

  if (type === "darts") {
    const rings: Array<[number, string]> = [
      [0.23, "#111113"],
      [0.2, "#dc2626"],
      [0.185, "#f5ecd9"],
      [0.125, "#16a34a"],
      [0.11, "#111113"],
      [0.04, "#16a34a"],
      [0.018, "#dc2626"],
    ];
    return (
      <group>
        <Shell rw={rw} rd={rd} c="#27272a" />
        <B p={[0, 1.7, -rd / 2 + 0.2]} s={[0.7, 0.7, 0.06]} c="#3b2416" />
        {rings.map(([r, c], i) => (
          <Cy key={i} p={[0, 1.7, -rd / 2 + 0.24 + i * 0.002]} r={r} h={0.02} c={c} rot={FACE} seg={32} shadow={false} />
        ))}
        {[-0.05, 0.08, 0.0].map((x, i) => (
          <Cy key={i} p={[x, 1.7 + (i - 1) * 0.06, -rd / 2 + 0.34]} r={0.008} h={0.16} c="#a1a1aa" metal={0.8} rot={FACE} />
        ))}
        <B p={[0, 0.062, rd / 2 - 0.9]} s={[1.1, 0.006, 0.05]} c="#f8fafc" shadow={false} />
        <B p={[rw / 2 - 0.5, 0.55, 0.3]} s={[0.5, 0.05, 0.5]} c="#3b2416" />
        <Cy p={[rw / 2 - 0.5, 0.28, 0.3]} r={0.03} h={0.55} c="#27272a" />
        <B p={[0, 2.3, -rd / 2 + 0.2]} s={[1.3, 0.1, 0.1]} c="#fef3c7" glow={live ? 1.6 : 0.5} />
        {player && <Player position={[0, 0, rd / 2 - 1.0]} rotation={Math.PI} color={player} seated={false} />}
      </group>
    );
  }

  if (type === "escape room") {
    return (
      <group>
        <Shell rw={rw} rd={rd} c="#2a1f14" />
        {/* heavy door with a big padlock */}
        <B p={[0, 0.95, -rd / 2 + 0.08]} s={[0.95, 1.9, 0.08]} c="#4a2c1a" rough={0.5} />
        <B p={[0.3, 0.95, -rd / 2 + 0.14]} s={[0.06, 0.06, 0.05]} c="#facc15" metal={0.8} />
        <B p={[0, 1.2, -rd / 2 + 0.15]} s={[0.22, 0.2, 0.06]} c="#facc15" metal={0.9} rough={0.3} />
        <mesh position={[0, 1.34, -rd / 2 + 0.15]}>
          <torusGeometry args={[0.07, 0.015, 8, 16, Math.PI]} />
          <meshStandardMaterial color="#d4d4d8" metalness={0.9} roughness={0.3} />
        </mesh>
        {/* wall safe, chest and a clock */}
        <B p={[-rw / 2 + 0.55, 0.45, -rd / 2 + 0.5]} s={[0.7, 0.9, 0.6]} c="#3f3f46" metal={0.6} />
        <B p={[-rw / 2 + 0.55, 0.62, -rd / 2 + 0.82]} s={[0.18, 0.1, 0.02]} c="#22c55e" glow={live ? 1.4 : 0.4} />
        <B p={[rw / 2 - 0.6, 0.25, -rd / 2 + 0.6]} s={[0.8, 0.5, 0.5]} c="#7c4a24" rough={0.6} />
        <B p={[rw / 2 - 0.6, 0.52, -rd / 2 + 0.6]} s={[0.84, 0.08, 0.54]} c="#52341a" />
        <Cy p={[rw / 2 - 0.1, 1.5, -0.2]} r={0.22} h={0.05} c="#f5ecd9" rot={[0, 0, Math.PI / 2]} />
        {/* warm lamp and a clue table */}
        <Cy p={[0, 2.1, 0]} r={0.12} r2={0.2} h={0.22} c="#fbbf24" glow={live ? 1.4 : 0.5} />
        <B p={[0, 0.4, 0.4]} s={[0.9, 0.06, 0.6]} c="#3b2416" />
        {player && (
          <>
            <Player position={[-0.4, 0, rd / 4]} rotation={Math.PI} color={player} seated={false} />
            <Player position={[0.4, 0, rd / 4]} rotation={Math.PI} color="#f472b6" seated={false} />
          </>
        )}
      </group>
    );
  }

  if (type === "karaoke room") {
    return (
      <group>
        <Shell rw={rw} rd={rd} c="#3b0764" />
        <Screen position={[0, 1.25, -rd / 2 + 0.1]} w={Math.min(2.4, rw - 1.4)} h={1.1} live={live} color="#c026d3" />
        {[-1, 1].map((s) => (
          <group key={s}>
            <B p={[s * (rw / 2 - 0.35), 0.7, -rd / 2 + 0.4]} s={[0.4, 1.4, 0.4]} c="#0a0a0f" />
            <Cy p={[s * (rw / 2 - 0.35), 0.5, -rd / 2 + 0.61]} r={0.13} h={0.03} c="#27272a" rot={FACE} />
            <Cy p={[s * (rw / 2 - 0.35), 1.0, -rd / 2 + 0.61]} r={0.08} h={0.03} c="#27272a" rot={FACE} />
          </group>
        ))}
        {/* mic stands */}
        {[-0.5, 0.5].map((x) => (
          <group key={x} position={[x, 0, 0.0]}>
            <Cy p={[0, 0.7, 0]} r={0.012} h={1.4} c="#52525b" metal={0.7} />
            <Cy p={[0, 1.45, 0]} r={0.035} h={0.16} c="#18181b" />
            <Cy p={[0, 0.02, 0]} r={0.18} h={0.03} c="#27272a" />
          </group>
        ))}
        {/* disco ball */}
        <Cy p={[0, 2.5, 0]} r={0.008} h={0.6} c="#a1a1aa" />
        <Sp p={[0, 2.2, 0]} r={0.2} c="#e5e7eb" metal={1} rough={0.1} glow={live ? 0.5 : 0.15} />
        <B p={[0, 0.4, rd / 4]} s={[sofaW, 0.5, 0.9]} c="#6d28d9" rough={0.85} />
        <B p={[0, 0.85, rd / 4 + 0.4]} s={[sofaW, 0.7, 0.2]} c="#5b21b6" rough={0.85} />
        <B p={[0, 0.5, 0.0]} s={[1.0, 0.04, 0.5]} c="#18181b" />
        {player && (
          <>
            <Player position={[-0.5, 0, 0.35]} rotation={Math.PI} color={player} seated={false} />
            <Player position={[0.6, -0.2, rd / 4]} rotation={Math.PI} color="#f472b6" />
          </>
        )}
      </group>
    );
  }

  if (type === "laser tag arena") {
    const bars: Array<[number, number, number, number, number, string]> = [
      [-0.9, -0.4, 0.15, 1.3, 0.9, "#22d3ee"],
      [0.9, 0.3, 0.15, 1.3, -0.6, "#f43f5e"],
      [0, 0.0, 0.9, 1.0, 0.0, "#a855f7"],
    ];
    return (
      <group>
        <Shell rw={rw} rd={rd} c="#0a0a14" h={1.5} />
        {bars.map(([x, z, bw, bh, ry, c], i) => (
          <group key={i} position={[x, 0, z]} rotation={[0, ry, 0]}>
            <B p={[0, bh / 2, 0]} s={[bw === 0.15 ? 0.6 : bw, bh, 0.15]} c="#111827" />
            <B p={[0, bh, 0.08]} s={[bw === 0.15 ? 0.6 : bw, 0.03, 0.01]} c={c} glow={live ? 2 : 0.7} />
            <B p={[0, 0.05, 0.08]} s={[bw === 0.15 ? 0.6 : bw, 0.03, 0.01]} c={c} glow={live ? 2 : 0.7} />
          </group>
        ))}
        {/* team bases */}
        <Cy p={[-rw / 2 + 0.6, 0.06, rd / 2 - 0.6]} r={0.4} h={0.05} c="#22d3ee" glow={live ? 1.6 : 0.5} />
        <Cy p={[rw / 2 - 0.6, 0.06, -rd / 2 + 0.6]} r={0.4} h={0.05} c="#f43f5e" glow={live ? 1.6 : 0.5} />
        <B p={[0, 1.45, -rd / 2 + 0.07]} s={[rw - 0.3, 0.04, 0.02]} c="#a855f7" glow={1.8} />
        {player && (
          <>
            <Player position={[-0.7, 0, 0.7]} rotation={Math.PI} color={player} seated={false} />
            <Player position={[0.7, 0, -0.8]} rotation={0} color="#f43f5e" seated={false} />
          </>
        )}
      </group>
    );
  }

  if (type === "party room") {
    const tableW = Math.min(2.4, rw - 1);
    const balloons: Array<[number, number, string]> = [
      [-0.9, 2.0, "#ef4444"],
      [-0.7, 2.2, "#facc15"],
      [0.8, 2.1, "#22c55e"],
      [1.0, 1.9, "#3b82f6"],
      [0, 2.3, "#ec4899"],
    ];
    return (
      <group>
        <Shell rw={rw} rd={rd} c="#7c2d12" />
        <B p={[0, 1.7, -rd / 2 + 0.08]} s={[tableW, 0.35, 0.03]} c="#facc15" />
        {[-0.8, -0.4, 0, 0.4, 0.8].map((x, i) => (
          <B key={x} p={[x * (tableW / 2.2), 1.5, -rd / 2 + 0.09]} s={[0.12, 0.2, 0.02]} c={["#ef4444", "#22c55e", "#3b82f6", "#ec4899", "#fb923c"][i]} rot={[0, 0, 0.8]} />
        ))}
        {/* long table with a cake */}
        <B p={[0, 0.75, 0.0]} s={[tableW, 0.06, 0.9]} c="#f8fafc" rough={0.5} />
        {[-1, 1].map((s) => (
          <B key={s} p={[s * (tableW / 2 - 0.1), 0.37, 0]} s={[0.07, 0.74, 0.8]} c="#7c4a24" />
        ))}
        <Cy p={[0, 0.85, 0]} r={0.22} h={0.15} c="#fbcfe8" />
        <Cy p={[0, 1.0, 0]} r={0.15} h={0.14} c="#f472b6" />
        <Cy p={[0, 1.13, 0]} r={0.01} h={0.1} c="#fef08a" glow={1.5} />
        {balloons.map(([x, y, c]) => (
          <group key={c}>
            <Sp p={[x, y, -0.2]} r={0.17} c={c} sy={1.2} rough={0.3} />
            <Cy p={[x, y - 0.6, -0.2]} r={0.003} h={1.0} c="#e5e7eb" />
          </group>
        ))}
        {[-0.6, 0.6].map((x) => (
          <Stool key={x} position={[x, 0.3, 0.7]} />
        ))}
        {player && <Player position={[0, 0, 0.7]} rotation={Math.PI} color={player} />}
      </group>
    );
  }

  // private gaming room: sofa, wall TV with a console, bean bags, LED strip
  return (
    <group>
      <Shell rw={rw} rd={rd} c="#1e1b4b" />
      <Screen position={[0, 1.2, -rd / 2 + 0.1]} w={Math.min(2.6, rw - 1)} h={1.2} live={live} color={accent} />
      <B p={[0, 0.3, -rd / 2 + 0.4]} s={[Math.min(2.6, rw - 1), 0.4, 0.4]} c="#14161f" />
      <B p={[-0.4, 0.55, -rd / 2 + 0.4]} s={[0.35, 0.06, 0.25]} c="#f8fafc" />
      <B p={[0, 1.8, -rd / 2 + 0.07]} s={[rw - 0.2, 0.03, 0.02]} c="#a855f7" glow={1.8} />
      <B p={[0, 0.4, rd / 4]} s={[sofaW, 0.5, 0.9]} c="#4c1d95" rough={0.85} />
      <B p={[0, 0.85, rd / 4 + 0.4]} s={[sofaW, 0.7, 0.2]} c="#3b0f78" rough={0.85} />
      {[-1, 1].map((s) => (
        <Sp key={s} p={[s * (rw / 2 - 0.5), 0.25, 0.1]} r={0.32} c={s < 0 ? "#dc2626" : "#2563eb"} sy={0.8} rough={0.9} />
      ))}
      <B p={[rw / 2 - 0.35, 0.4, -rd / 2 + 0.35]} s={[0.4, 0.8, 0.4]} c="#e5e7eb" />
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
/* Lookup                                                               */
/* ------------------------------------------------------------------ */

export type ExactProps = {
  type: string;
  w: number;
  d: number;
  live: boolean;
  /** Screen colour, used for monitors and TVs. */
  accent: string;
  /** Status colour of the station, used for glow rings and light bars. */
  accentColor: string;
  player: string | null;
};

const ROOM_TYPES = new Set(["darts", "escape room", "karaoke room", "laser tag arena", "party room", "private gaming room"]);
const COURT_TYPES = new Set(["badminton court", "pickleball court", "basketball court", "futsal turf", "box cricket turf", "cricket simulator", "trampoline park"]);
const CONSOLE_TYPES = new Set(["ps5", "ps4", "xbox series x", "xbox one", "nintendo switch", "retro console"]);
const OTHER_TYPES = new Set([
  "pro esports pc",
  "mobile gaming pod",
  "streaming booth",
  "vr motion simulator",
  "flight simulator",
  "snooker",
  "mini snooker",
  "pool table",
  "billiards",
  "air hockey",
  "foosball",
  "shuffleboard",
  "basketball arcade",
  "dance machine",
  "bowling lane",
  "mini bowling",
]);

/** Canonical lower-case catalogue name for a station type, or "" when it is not a known game. */
function canonical(stationType: string): string {
  return (findGameType(stationType)?.type ?? "").toLowerCase();
}

/** True when this game type has its own dedicated model. */
export function hasExactModel(stationType: string): boolean {
  const t = canonical(stationType);
  return CONSOLE_TYPES.has(t) || ROOM_TYPES.has(t) || COURT_TYPES.has(t) || OTHER_TYPES.has(t);
}

export function ExactModel({ type, w, d, live, accent, accentColor, player }: ExactProps) {
  const t = canonical(type);
  if (CONSOLE_TYPES.has(t)) return <ConsoleExact type={t} live={live} accent={accent} player={player} />;
  if (ROOM_TYPES.has(t)) return <Room type={t} w={w} d={d} live={live} accent={accent} player={player} />;
  if (COURT_TYPES.has(t)) return <Court type={t} w={w} d={d} player={player} />;
  switch (t) {
    case "pro esports pc":
      return <EsportsPc live={live} accent={accent} player={player} />;
    case "mobile gaming pod":
      return <MobilePod live={live} accent={accent} player={player} />;
    case "streaming booth":
      return <StreamBooth live={live} accent={accent} player={player} />;
    case "vr motion simulator":
      return <MotionVr live={live} accent={accentColor} player={player} />;
    case "flight simulator":
      return <FlightSim live={live} accent={accent} player={player} />;
    case "snooker":
      return <CueTable kind="snooker" w={w} live={live} player={player} />;
    case "mini snooker":
      return <CueTable kind="snooker" w={w} live={live} player={player} mini />;
    case "pool table":
      return <CueTable kind="pool" w={w} live={live} player={player} />;
    case "billiards":
      return <CueTable kind="carom" w={w} live={live} player={player} />;
    case "air hockey":
      return <AirHockey live={live} player={player} />;
    case "foosball":
      return <Foosball player={player} />;
    case "shuffleboard":
      return <Shuffleboard player={player} />;
    case "basketball arcade":
      return <BasketballArcade live={live} accent={accentColor} player={player} />;
    case "dance machine":
      return <DanceMachine live={live} accent={accentColor} player={player} />;
    case "bowling lane":
      return <Bowling d={d} player={player} />;
    case "mini bowling":
      return <Bowling d={d} player={player} mini />;
    default:
      return null;
  }
}
