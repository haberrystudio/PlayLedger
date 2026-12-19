"use client";

// Shared 3D building blocks for the Live Floor: people, screens and stools.

import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";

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

export function Player({ position, rotation = 0, color, seated = true, headset = false }: { position: [number, number, number]; rotation?: number; color: string; seated?: boolean; headset?: boolean }) {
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


export function Screen({ position, w, h, live, color }: { position: [number, number, number]; w: number; h: number; live: boolean; color: string }) {
  return (
    <group position={position}>
      <mesh castShadow>
        <boxGeometry args={[w + 0.12, h + 0.12, 0.08]} />
        <meshStandardMaterial color="#334155" roughness={0.4} />
      </mesh>
      <mesh position={[0, 0, 0.045]}>
        <planeGeometry args={[w, h]} />
        {/* an idle screen glows a soft slate-blue instead of black, so free stations stay readable on the dark floor */}
        <meshStandardMaterial
          color={live ? color : "#1e3a5f"}
          emissive={live ? color : "#1e3a8a"}
          emissiveIntensity={live ? 0.9 : 0.45}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

export function Stool({ position }: { position: [number, number, number] }) {
  return (
    <mesh position={position} castShadow>
      <cylinderGeometry args={[0.28, 0.28, 0.6, 16]} />
      <meshStandardMaterial color="#27272a" roughness={0.7} />
    </mesh>
  );
}

