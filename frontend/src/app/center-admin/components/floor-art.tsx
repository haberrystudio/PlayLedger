// The pictures of the floor view: green-felt tables, console screens and gaming PCs. The markup is the
// one used on the getplayledger landing page, so the product and the website look the same; the look
// itself lives in floor-view.css. Used by floor-map.tsx (desktop board) and floor-phone.tsx (phone app).

import type { ReactNode } from "react";
import { findGameType } from "./game-catalog";
import GameArt from "./game-art";
import { Machine, hasMachine } from "./floor-machines";

export type Tone = "run" | "free" | "pay";
export type TileKind = "k-snk" | "k-pc" | "k-pod";

const SCENES = ["race", "field", "space", "neon"] as const;

const hash = (text: string) => [...text].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7);

/** Which picture a station gets: a table, a PC with tower, a drawn machine, or a console screen. */
export function kindOf(stationType: string, name: string): { kind: TileKind; scene: string; felt?: "pool" | "snooker"; brand?: "ps" | "xbox" } {
  const model = findGameType(stationType)?.model;
  const lower = stationType.toLowerCase();
  // snooker tables are green and pool tables blue, like in the 3D view
  if (model === "pool" || /snooker|pool|billiard/.test(lower)) return { kind: "k-snk", scene: "", felt: /snooker/.test(lower) ? "snooker" : "pool" };
  if (model === "pc" || /\bpc\b|computer/.test(lower)) return { kind: "k-pc", scene: "neon" };
  if (/xbox/.test(lower)) return { kind: "k-pod", scene: "space", brand: "xbox" };
  if (/ps\d|playstation/.test(lower)) return { kind: "k-pod", scene: "race", brand: "ps" };
  return { kind: "k-pod", scene: SCENES[hash(name) % SCENES.length] };
}

const svg = (children: ReactNode, width = 2) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

/** The small icon in front of a station name. */
export function KindIcon({ kind }: { kind: TileKind }) {
  if (kind === "k-snk")
    return svg(
      <>
        <circle cx="12" cy="12" r="8.5" />
        <circle cx="12" cy="12" r="3" fill="currentColor" />
      </>,
    );
  if (kind === "k-pc")
    return svg(
      <>
        <rect x="3" y="4" width="18" height="12" rx="2" />
        <path d="M9 20h6M12 16v4" />
      </>,
    );
  return svg(
    <>
      <path d="M7 8h10a4 4 0 0 1 4 4v1.5a3 3 0 0 1-5.2 2L14.5 14h-5l-1.3 1.5A3 3 0 0 1 3 13.5V12a4 4 0 0 1 4-4Z" />
      <path d="M8 10.5v2M7 11.5h2" />
    </>,
  );
}

/** The animated game screen, its "off" icon and its "Paused" label. */
function Screen({ scene }: { scene: string }) {
  return (
    <>
      <div className={`sc ${scene}`}>
        <i />
        <b />
      </div>
      <span className="gs-off">{svg(<><path d="M12 3v8" /><path d="M6.3 6.8a8 8 0 1 0 11.4 0" /></>, 2.4)}</span>
      <span className="gs-pause">Paused</span>
    </>
  );
}

/** A screen on its own (consoles, VR, simulators) or a whole gaming PC (monitor, keyboard, tower). */
export function Gs({ scene, pc }: { scene: string; pc: boolean }) {
  if (!pc)
    return (
      <div className="gs">
        <Screen scene={scene} />
      </div>
    );
  return (
    <div className="gs pcx">
      <div className="pcx-in">
        <div className="pcx-mon">
          <div className="pcx-scr">
            <Screen scene={scene} />
          </div>
        </div>
        <div className="pcx-neck" />
        <div className="pcx-base" />
        <div className="pcx-kb" />
        <div className="pcx-ms" />
        <div className="pcx-tw">
          <i />
          <b />
        </div>
      </div>
    </div>
  );
}

/** What stands on a tile or phone card: the PC, a drawn machine, or a console screen with its gamepad. */
function Picture({ kind, scene, stationType }: { kind: TileKind; scene: string; stationType: string }) {
  if (kind === "k-pod" && hasMachine(stationType)) return <Machine stationType={stationType} />;
  return (
    <>
      <Gs scene={scene} pc={kind === "k-pc"} />
      {kind === "k-pod" && (
        <div className="gs-type">
          <GameArt type={stationType} />
        </div>
      )}
    </>
  );
}

/** Everything drawn on a board tile behind its label: felt, frame, balls and pockets, or the picture. */
export function TileDeco(props: { kind: TileKind; scene: string; stationType: string }) {
  return (
    <div className="deco">
      {props.kind !== "k-snk" && <Picture {...props} />}
      <i className="ball c" />
      <i className="ball r1" />
      <i className="ball r2" />
      <i className="ball r3" />
      <i className="ball r4" />
      <i className="pp a" />
      <i className="pp b" />
    </div>
  );
}

/** The thumbnail on a phone card and in the phone sheet. */
export function PhoneArt(props: { kind: TileKind; scene: string; stationType: string }) {
  if (props.kind === "k-snk")
    return (
      <div className={`mt${/pool|billiard/i.test(props.stationType) ? " blue" : ""}`}>
        <i className="b1" />
        <i className="b2" />
        <i className="b3" />
        <i className="cb" />
      </div>
    );
  return <Picture {...props} />;
}
