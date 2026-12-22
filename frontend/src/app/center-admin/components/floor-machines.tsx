// The equipment of each game type, drawn as one picture in the style of the gaming PC in floor-art.tsx.
// Every drawing has two layers: the machine itself, and parts marked "lit" that only show while a session
// runs (screens, lamps, moving balls). floor-view.css (.mx) dims a free machine and starts the movement.

import type { ReactNode } from "react";
import { findGameType } from "./game-catalog";

// Shared metal and plastic tones, taken from the PC drawing.
const DARK = "#16211d";
const BODY = "#2a3a34";
const EDGE = "#4a6158";
const OFF = "#050d0a";

const MIRROR = "matrix(-1 0 0 1 160 0)"; // the right-hand copy in a 160 wide drawing
const MIRROR_WIDE = "matrix(-1 0 0 1 200 0)"; // and in a 200 wide one

/** A display: black glass when off, `children` (drawn in a 90x54 box) when a session runs. */
function Display({ x, y, w, h, children }: { x: number; y: number; w: number; h: number; children: ReactNode }) {
  return (
    <>
      <rect x={x} y={y} width={w} height={h} rx="3" fill={OFF} stroke={EDGE} strokeWidth="1.6" />
      <svg x={x + 1.5} y={y + 1.5} width={w - 3} height={h - 3} viewBox="0 0 90 54" preserveAspectRatio="xMidYMid slice" className="lit">
        {children}
      </svg>
      <path d={`M${x + 2} ${y + 2}h${w * 0.45}l${-w * 0.2} ${h - 4}h${-w * 0.25}z`} fill="#fff" opacity=".07" />
    </>
  );
}

const Road = () => (
  <>
    <rect width="90" height="54" fill="#4b2170" />
    <rect y="14" width="90" height="13" fill="#e8697a" />
    <circle cx="62" cy="20" r="7" fill="#ffd36b" />
    <rect y="27" width="90" height="27" fill="#164a34" />
    <path d="M40 27h10l34 27H6z" fill="#30343f" />
    <path d="M45 27v27" stroke="#ffe9a8" strokeWidth="1.8" strokeDasharray="5 5" className="m-dash" />
    <g className="m-sway">
      <rect x="36" y="41" width="18" height="9" rx="3" fill="#ef4a3c" />
      <rect x="39" y="38" width="12" height="5" rx="2" fill="#a8261c" />
      <path d="M37 45h4M49 45h4" stroke="#ffe9a8" strokeWidth="1.6" />
    </g>
  </>
);

const Sky = () => (
  <g className="m-roll">
    <rect x="-20" y="-20" width="130" height="50" fill="#4aa3e0" />
    <rect x="-20" y="30" width="130" height="50" fill="#5d7a3c" />
    <path d="M-20 30h130" stroke="#fff" strokeWidth="1.2" />
    <path d="M12 14h16M56 9h20" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".8" />
    <path d="M30 27h10l5 5 5-5h10" stroke="#ffcf3d" strokeWidth="2" fill="none" />
  </g>
);

const Invaders = () => (
  <>
    <rect width="90" height="54" fill="#12093a" />
    <g className="m-step">
      <path d="M22 9h9v6h-9zM40 9h9v6h-9zM58 9h9v6h-9z" fill="#ff6ab0" />
      <path d="M22 19h9v6h-9zM40 19h9v6h-9zM58 19h9v6h-9z" fill="#ffcf3d" />
    </g>
    <path d="M45 40V30" stroke="#fff" strokeWidth="2" className="m-shot" />
    <path d="M45 40l7 9H38z" fill="#6ff0de" className="m-sway" />
  </>
);

const Stage = () => (
  <>
    <rect width="90" height="54" fill="#2a0f66" />
    <path d="M20 0 6 54h26zM70 0 58 54h26z" fill="#ff6ab0" opacity=".45" className="m-blink" />
    <path d="M18 24h54M26 34h38" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
    <path d="M18 24h54" stroke="#ffcf3d" strokeWidth="4" strokeDasharray="54" className="m-sing" />
  </>
);

/** Cockpit: big screen, wheel or yoke on a frame, bucket seat. */
function Rig({ flight }: { flight?: boolean }) {
  return (
    <>
      <path d="M12 84h138M34 84V62M84 84 98 58" stroke={EDGE} strokeWidth="3.4" strokeLinecap="round" />
      <Display x={4} y={4} w={88} h={56}>{flight ? <Sky /> : <Road />}</Display>
      <path d="m76 80 7-10" stroke="#8b9c95" strokeWidth="3.4" strokeLinecap="round" />
      <path d="m92 59 12-3" stroke="#5e756b" strokeWidth="4" strokeLinecap="round" />
      {flight ? (
        <path d="M103 60V46M98 44h11" stroke="#d7dfdb" strokeWidth="4" strokeLinecap="round" />
      ) : (
        <ellipse cx="105" cy="54" rx="4.6" ry="12.5" transform="rotate(14 105 54)" fill="none" stroke="#d7dfdb" strokeWidth="3.6" />
      )}
      <path d="M112 72h22l10-48c1-6 10-5 10 1l-5 47c-1 6-4 9-9 9h-24c-7 0-9-9-4-9z" fill="#c23a30" stroke="#7c1f18" strokeWidth="1.4" />
      <path d="M118 75h18l9-41" stroke="#f08a7c" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <path d="M124 81v4M142 81v4" stroke={EDGE} strokeWidth="4" />
      <path d="M12 84h138" stroke="#5dff8a" strokeWidth="1.4" className="lit" />
    </>
  );
}

/** Upright arcade cabinet with its stool. */
const Cabinet = () => (
  <>
    <path d="M28 3h54v16l-4 4v27l8 9v28H24V59l8-9V23l-4-4z" fill="#4a35a0" stroke="#7a63d8" strokeWidth="1.6" />
    <rect x="31" y="6" width="48" height="10" rx="2" fill="#2b1d63" />
    <path d="M36 11h38" stroke="#ffcf3d" strokeWidth="4" strokeLinecap="round" className="lit m-blink" />
    <Display x={35} y={20} w={40} h={28}><Invaders /></Display>
    <path d="M31 51h48l6 9H25z" fill="#251a55" stroke="#7a63d8" strokeWidth="1.2" />
    <path d="M40 57v-6" stroke="#d7dfdb" strokeWidth="2" />
    <circle cx="40" cy="50" r="3" fill="#ef4a3c" />
    <circle cx="58" cy="55.5" r="2.4" fill="#ffcf3d" />
    <circle cx="66" cy="55.5" r="2.4" fill="#4fd6c4" />
    <circle cx="74" cy="55.5" r="2.4" fill="#ef4a3c" />
    <rect x="43" y="65" width="24" height="17" rx="2" fill="#251a55" stroke="#7a63d8" />
    <path d="M50 70v6M60 70v6" stroke="#ffcf3d" strokeWidth="2" />
    <path d="M94 66h22M98 68l-3 19M112 68l3 19M97 78h16" stroke={EDGE} strokeWidth="2.6" strokeLinecap="round" />
    <rect x="92" y="60" width="26" height="6" rx="3" fill="#c23a30" />
  </>
);

/** Basketball shoot-out machine. */
const Hoops = () => (
  <>
    <path d="M26 6h78v18H26zM30 24 14 86M100 24l16 62M14 86h102" fill="none" stroke={EDGE} strokeWidth="3" strokeLinejoin="round" />
    <rect x="28" y="8" width="74" height="14" fill={OFF} />
    <path d="M44 15h12M74 15h12" stroke="#ef4a3c" strokeWidth="6" className="lit m-blink" />
    <rect x="45" y="25" width="40" height="22" rx="2" fill="#e8ece9" stroke="#ef4a3c" strokeWidth="2" />
    <rect x="58" y="32" width="14" height="10" fill="none" stroke="#ef4a3c" strokeWidth="1.6" />
    <path d="M55 46h20l-4 13H59zM60 46l2 13M65 46v13M70 46l-2 13" fill="none" stroke="#fff" strokeWidth="1.2" />
    <ellipse cx="65" cy="46" rx="10" ry="2.4" fill="none" stroke="#ff7a2e" strokeWidth="2.4" />
    <path d="M20 66h90l5 18H15z" fill="#c23a30" />
    <circle cx="42" cy="75" r="7" fill="#ff8a3a" />
    <circle cx="88" cy="75" r="7" fill="#ff8a3a" />
    <circle cx="65" cy="68" r="7" fill="#ff8a3a" className="lit m-throw" />
  </>
);

/** Dance stage: screen, speakers and the arrow pad. */
const Dance = () => (
  <>
    <rect x="24" y="4" width="16" height="52" rx="2" fill={BODY} stroke={EDGE} />
    <rect x="100" y="4" width="16" height="52" rx="2" fill={BODY} stroke={EDGE} />
    <path d="M32 18v.1M32 42v.1M108 18v.1M108 42v.1" stroke={OFF} strokeWidth="11" strokeLinecap="round" />
    <Display x={42} y={4} w={56} h={42}>
      <rect width="90" height="54" fill="#3a0f66" />
      <g className="m-climb" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="m18 34 7-8 7 8" stroke="#ff6ab0" />
        <path d="m39 48 7 8 7-8" stroke="#6ff0de" />
        <path d="m60 26 7-8 7 8" stroke="#ffcf3d" />
      </g>
    </Display>
    <path d="M36 60h68l14 26H22z" fill={BODY} stroke={EDGE} strokeWidth="1.6" />
    <path d="M58 62h24l2 7H56zM55 77h30l2 7H53z" fill="#ff6ab0" />
    <path d="M37 69h18l-2 8H33zM85 69h18l4 8H87z" fill="#4fd6c4" />
    <path d="M58 62h24l2 7H56zM37 69h18l-2 8H33z" fill="#fff" className="lit m-blink" />
  </>
);

/** Bowling lane from the bowler's end: score screen, pins, gutters and ball. */
const Lane = () => (
  <>
    <rect x="8" y="2" width="84" height="15" rx="2" fill={DARK} stroke={EDGE} strokeWidth="1.4" />
    <path d="M16 9.5h10M34 9.5h10M52 9.5h10M70 9.5h10" stroke="#5dff8a" strokeWidth="4" className="lit" />
    <path d="M24 19h52v14H24z" fill={OFF} />
    <path d="M33 33h34l27 55H6z" fill="#3a4c45" />
    <path d="M37 33h26l22 55H15z" fill="#d9a05c" />
    <path d="M42 33 27 88M47.5 33 42 88M52.5 33 58 88M58 33l15 55" stroke="#a86f35" strokeWidth=".9" />
    <path d="m39 66 2-5 2 5zM57 66l2-5 2 5zM48 59l2-5 2 5z" fill="#7a4517" />
    {[36, 43, 50, 57, 64].map((x) => (
      <g key={x}>
        <path d={`M${x - 1.2} 21c0-2 2.4-2 2.4 0 0 2-.5 3 .8 5s1 6-.4 7h-3.2c-1.4-1-1.7-5-.4-7s.8-3 .8-5z`} fill="#f4f6f5" />
        <path d={`M${x - 1.2} 24h2.4`} stroke="#ef4a3c" strokeWidth="1.2" />
      </g>
    ))}
    <g className="m-bowl">
      <circle cx="50" cy="78" r="8" fill="#2f62d9" />
      <path d="M47 74v.1M51 73v.1M50 77v.1" stroke="#0b1b4a" strokeWidth="2" strokeLinecap="round" />
    </g>
  </>
);

/** A playing area in perspective, with hoops, a net, football goals or stumps. */
function Court({ floor, kind }: { floor: string; kind: "hoop" | "net" | "goal" | "cricket" }) {
  const line = "rgba(255,255,255,.8)";
  const ends = (part: ReactNode) => (
    <>
      <g>{part}</g>
      <g transform={MIRROR_WIDE}>{part}</g>
    </>
  );
  return (
    <>
      <path d="M36 34h128l30 48H6z" fill={floor} stroke={DARK} strokeWidth="2" />
      <path d="M42 38h116l24 40H18zM100 38v40" fill="none" stroke={line} strokeWidth="1.6" />
      {(kind === "hoop" || kind === "goal") && <ellipse cx="100" cy="57" rx="17" ry="8" fill="none" stroke={line} strokeWidth="1.6" />}
      {kind === "hoop" &&
        ends(
          <>
            <path d="M37 46h23l-6 17H27" fill="none" stroke={line} strokeWidth="1.4" />
            <path d="M16 62V22l14-6" stroke="#8b9c95" strokeWidth="4" fill="none" strokeLinejoin="round" />
            <path d="M28 3l11 5v22l-11-5z" fill="#f4f6f5" stroke="#ef4a3c" strokeWidth="1.8" />
            <path d="M39 23h14l-3 11h-8zM44 23l1 11M49 23l-1 11" fill="none" stroke="#fff" strokeWidth="1.2" />
            <ellipse cx="46" cy="23" rx="7.5" ry="2" fill="none" stroke="#ff7a2e" strokeWidth="2.4" />
          </>,
        )}
      {kind === "net" && (
        <>
          <path d="M96 14v20l8 46V58z" fill="#fff" fillOpacity=".5" stroke="#fff" strokeWidth="1.4" />
          <path d="M96 12v26M104 56v28" stroke="#d7dfdb" strokeWidth="3" strokeLinecap="round" />
        </>
      )}
      {kind === "goal" &&
        ends(
          <>
            <path d="M34 20 22 40v28l-10-6V38l12-20z" fill="#fff" opacity=".22" />
            <path d="M34 44V20L22 40v28M34 20l-10-2-12 20v24" fill="none" stroke="#f4f6f5" strokeWidth="2.4" strokeLinejoin="round" />
          </>,
        )}
      {kind === "cricket" && (
        <>
          <path d="M52 50h96v14H52z" fill="#d8b878" />
          {ends(
            <>
              <path d="M56 58V34M61 58V34M66 58V34" stroke="#ffe2a0" strokeWidth="2.4" strokeLinecap="round" />
              <path d="M55 33h12" stroke="#ef4a3c" strokeWidth="2" />
            </>,
          )}
        </>
      )}
      <circle cx="100" cy="56" r={kind === "hoop" ? 6 : 4} fill={kind === "hoop" ? "#ff8a3a" : kind === "cricket" ? "#ef4a3c" : "#fff"} stroke={DARK} strokeWidth=".8" className="m-arc" />
    </>
  );
}

/** A hand controller standing on its grip: thumbstick, buttons, handle. No tracking ring, it reads as a propeller. */
const Controller = () => (
  <>
    <path d="M-5 -2h10l3 20c0 6-10 6-11 0z" fill="#c7d0cc" stroke="#7f8f88" strokeWidth="1.2" />
    <rect x="-10" y="-13" width="20" height="14" rx="6.5" fill="#f1f4f2" stroke="#7f8f88" strokeWidth="1.2" />
    <circle cx="-3.5" cy="-6" r="3" fill={BODY} />
    <path d="M4 -8.5v.1M5.5 -4v.1" stroke={BODY} strokeWidth="2.6" strokeLinecap="round" />
    <path d="M-1 8h3" stroke="#a87dff" strokeWidth="2.4" strokeLinecap="round" className="lit" />
  </>
);

/** A player wearing the headset, both controllers raised. A headset on its own reads as a TV or a drone at card size. */
const Headset = () => (
  <>
    <path d="M34 90c0-14 14-19 32-20h28c18 1 32 6 32 20z" fill="#e8702a" stroke="#a84a14" strokeWidth="1.4" />
    <path d="M69 58h22v12c0 9-22 9-22 0z" fill="#c98f66" />
    <g className="m-bob">
      <path d="M55 34C53 8 66 2 80 2s27 6 25 32l-3 14H58z" fill="#2b1c16" />
      <path d="M58 30c0-14 44-14 44 0v16c0 14-10 24-22 24S58 60 58 46z" fill="#e3ab80" />
      <path d="M72 60c4 4 12 4 16 0" fill="none" stroke="#8c4f2f" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M80 3v20" stroke="#c7d0cc" strokeWidth="6" />
      <path d="M52 30h56v9H52z" fill="#8b9c95" />
      <path d="M57 22h46c7 0 10 4 10 10v9c0 7-4 11-10 11H91c-5 0-6-5-11-5s-6 5-11 5H57c-6 0-10-4-10-11v-9c0-6 3-10 10-10z" fill="#f1f4f2" stroke="#7f8f88" strokeWidth="1.6" />
      <path d="M58 27h44c4 0 6 2 6 6v6c0 5-2 7-6 7h-9c-5 0-7-4-13-4s-8 4-13 4h-9c-4 0-6-2-6-7v-6c0-4 2-6 6-6z" fill="#0b1220" />
      <path d="M58 34h44" stroke="#8f6bff" strokeWidth="5" strokeLinecap="round" className="lit m-blink" />
    </g>
    <g className="m-bob">
      <path d="M30 88c-6-8-8-14-7-22" fill="none" stroke="#e8702a" strokeWidth="11" strokeLinecap="round" />
      <g transform="translate(22 50) rotate(-10)"><Controller /></g>
      <circle cx="24" cy="61" r="6.5" fill="#e3ab80" />
    </g>
    <g className="m-bob">
      <path d="M130 88c6-8 8-14 7-22" fill="none" stroke="#e8702a" strokeWidth="11" strokeLinecap="round" />
      <g transform="translate(138 50) rotate(10)"><Controller /></g>
      <circle cx="136" cy="61" r="6.5" fill="#e3ab80" />
    </g>
  </>
);

/** A table on legs seen from the front edge; `children` is what lies on its top. */
function Table({ top, rim, children }: { top: string; rim: string; children: ReactNode }) {
  return (
    <>
      <path d="M26 62v24M134 62v24" stroke={EDGE} strokeWidth="6" />
      <path d="M34 22h92l24 38H10z" fill={top} stroke={rim} strokeWidth="3" strokeLinejoin="round" />
      <path d="M9 61h142v8H9z" fill={rim} />
      {children}
    </>
  );
}

const PingPong = () => (
  <Table top="#1f6fb8" rim="#dfe6e3">
    <path d="M22 41h116" stroke="#fff" strokeWidth="1.4" />
    <path d="M80 12v14l0 34V46z" stroke="#fff" strokeWidth="3" fill="none" />
    <g transform="rotate(-28 34 44)">
      <circle cx="34" cy="42" r="8" fill="#ef4a3c" />
      <path d="M34 50v8" stroke="#d9a05c" strokeWidth="4" />
    </g>
    <g transform="rotate(28 126 44)">
      <circle cx="126" cy="42" r="8" fill={BODY} />
      <path d="M126 50v8" stroke="#d9a05c" strokeWidth="4" />
    </g>
    <circle cx="80" cy="36" r="3.4" fill="#fff" className="m-arc" />
  </Table>
);

const AirHockey = () => (
  <Table top="#dff1f7" rim="#2f62d9">
    <path d="M80 22v38" stroke="#ef4a3c" strokeWidth="2" />
    <ellipse cx="80" cy="41" rx="14" ry="8" fill="none" stroke="#2f62d9" strokeWidth="2" />
    <path d="M10 66h140" stroke="#6ff0de" strokeWidth="2" className="lit m-blink" />
    <ellipse cx="38" cy="43" rx="9" ry="5" fill="#ef4a3c" />
    <ellipse cx="38" cy="39" rx="4" ry="3" fill="#ff8a7a" />
    <ellipse cx="122" cy="43" rx="9" ry="5" fill="#ef4a3c" />
    <ellipse cx="122" cy="39" rx="4" ry="3" fill="#ff8a7a" />
    <ellipse cx="80" cy="44" rx="6" ry="3" fill={DARK} className="m-slide" />
  </Table>
);

const Foosball = () => (
  <Table top="#2e8f45" rim="#8a5a2e">
    {[46, 68, 92, 114].map((x, i) => (
      <g key={x} className={i % 2 ? "m-kick" : "m-kick late"}>
        <path d={`M${x} 14v52`} stroke="#d7dfdb" strokeWidth="2.2" />
        <path d={`M${x} 27v8M${x} 45v8`} stroke={i % 2 ? "#ef4a3c" : "#2f62d9"} strokeWidth="7" strokeLinecap="round" />
      </g>
    ))}
    <circle cx="80" cy="42" r="3.4" fill="#fff" className="m-slide" />
  </Table>
);

const Shuffle = () => (
  <Table top="#d9a05c" rim="#5c3517">
    <path d="M50 22 40 60M110 22l10 38" stroke="#7a4517" strokeWidth="1.6" />
    <ellipse cx="30" cy="48" rx="7" ry="4" fill="#ef4a3c" />
    <ellipse cx="128" cy="40" rx="7" ry="4" fill="#2f62d9" />
    <ellipse cx="80" cy="42" rx="7" ry="4" fill="#ef4a3c" className="m-slide" />
  </Table>
);

/** The dark squares of a chess board lying on the table, 6 by 4, widening towards the viewer. */
const SQUARES = Array.from({ length: 24 }, (_, i) => [Math.floor(i / 6), i % 6])
  .filter(([r, c]) => (r + c) % 2 === 0)
  .map(([r, c]) => {
    const y = 22 + r * 9.5;
    const at = (col: number, yy: number) => (80 + (col - 3) * (15.3 + ((yy - 22) / 38) * 8)).toFixed(1);
    return `M${at(c, y)} ${y}H${at(c + 1, y)}L${at(c + 1, y + 9.5)} ${y + 9.5}H${at(c, y + 9.5)}z`;
  })
  .join("");

const Chess = () => (
  <Table top="#ead9b5" rim="#6b4320">
    <path d={SQUARES} fill="#7a4c26" />
    <path d="M44 48c0-9 3-9 3-15h6c0 6 3 6 3 15z" fill={BODY} stroke="#8b9c95" />
    <circle cx="50" cy="31" r="4.6" fill={BODY} stroke="#8b9c95" />
    <g className="m-bob">
      <path d="M99 50c0-11 4-12 4-22h8c0 10 4 11 4 22z" fill="#fff" stroke="#9aa8a2" />
      <path d="M107 14v12M102 19h10" stroke="#fff" strokeWidth="3.4" />
    </g>
  </Table>
);

const Ludo = () => (
  <Table top="#f4f1e6" rim="#6b4320">
    <path d="M34 22h34l-6 16H24z" fill="#ef4a3c" />
    <path d="M92 22h34l10 16H98z" fill="#2e9e4f" />
    <path d="M21 44h39l-5 16H11z" fill="#2f62d9" />
    <path d="M100 44h39l10 16h-44z" fill="#ffcf3d" />
    <path d="m80 33 12 8-12 9-12-9z" fill={BODY} />
    <g className="m-bob">
      <rect x="71" y="8" width="18" height="18" rx="4" fill="#fff" stroke="#9aa8a2" />
      <path d="M76 13v.1M84 21v.1M80 17v.1" stroke={BODY} strokeWidth="3.4" strokeLinecap="round" />
    </g>
  </Table>
);

const Carrom = () => (
  <Table top="#e2b878" rim="#5c3517">
    <path d="M44 27h72l14 28H30z" fill="none" stroke="#7a2f1f" strokeWidth="1.6" />
    <ellipse cx="80" cy="40" rx="15" ry="8" fill="none" stroke="#7a2f1f" strokeWidth="1.6" />
    <path d="M38 26v.1M122 26v.1M19 55v.1M141 55v.1" stroke="#16110c" strokeWidth="7" strokeLinecap="round" />
    <path d="M74 38v.1M86 39v.1M80 44v.1" stroke={BODY} strokeWidth="6" strokeLinecap="round" />
    <path d="M80 36v.1M72 43v.1M89 44v.1" stroke="#fff7e6" strokeWidth="6" strokeLinecap="round" />
    <ellipse cx="80" cy="53" rx="6" ry="3.4" fill="#ef4a3c" className="m-slide" />
  </Table>
);

const Darts = () => (
  <>
    <rect x="30" y="2" width="70" height="84" rx="4" fill="#5c3517" stroke="#8a5a2e" strokeWidth="2" />
    <circle cx="65" cy="40" r="32" fill={DARK} />
    <circle cx="65" cy="40" r="26" fill="#efe3c2" />
    {[0, 36, 72, 108, 144, 180, 216, 252, 288, 324].map((a) => (
      <path key={a} d="M65 40 61 14.3h8z" fill={BODY} transform={`rotate(${a} 65 40)`} />
    ))}
    <circle cx="65" cy="40" r="26" fill="none" stroke="#ef4a3c" strokeWidth="2.6" strokeDasharray="8.17 8.17" />
    <circle cx="65" cy="40" r="15" fill="none" stroke="#2e9e4f" strokeWidth="2.6" strokeDasharray="4.71 4.71" />
    <circle cx="65" cy="40" r="4.6" fill="#2e9e4f" />
    <circle cx="65" cy="40" r="2" fill="#ef4a3c" />
    <path d="M42 80h46" stroke="#5dff8a" strokeWidth="4" className="lit m-blink" />
    <g className="lit m-dart">
      <path d="m65 40 20-11" stroke="#d7dfdb" strokeWidth="2.6" />
      <path d="m83 30 11-10 3 6z" fill="#ffcf3d" />
    </g>
  </>
);

const Speaker = () => (
  <>
    <rect x="14" y="8" width="20" height="42" rx="3" fill={BODY} stroke={EDGE} strokeWidth="1.4" />
    <circle cx="24" cy="19" r="5" fill={OFF} stroke={EDGE} />
    <circle cx="24" cy="37" r="7.5" fill={OFF} stroke={EDGE} className="m-thump" />
  </>
);

/** Private rooms: a TV, speakers and a sofa. Karaoke adds a microphone, party a mirror ball. */
function Lounge({ extra }: { extra?: "karaoke" | "party" }) {
  return (
    <>
      <Display x={42} y={3} w={76} h={44}>{extra ? <Stage /> : <Road />}</Display>
      <Speaker />
      <g transform={MIRROR}><Speaker /></g>
      <rect x="34" y="54" width="92" height="22" rx="7" fill="#8a3a5c" />
      <path d="M22 62c0-7 14-7 14 0v8h88v-8c0-7 14-7 14 0v20H22z" fill="#a8486f" stroke="#6b2846" strokeWidth="1.4" />
      <path d="M80 56v14" stroke="#6b2846" strokeWidth="1.6" />
      {extra === "karaoke" && (
        <g transform="rotate(24 112 56)">
          <path d="M112 56v24" stroke="#d7dfdb" strokeWidth="4.4" strokeLinecap="round" />
          <circle cx="112" cy="51" r="8" fill="#c7d0cc" stroke="#6f7f78" strokeWidth="1.6" />
        </g>
      )}
      {extra === "party" && (
        <>
          <circle cx="80" cy="13" r="10" fill="#c7d0cc" />
          <path d="M80 0v3M70 13h20M80 3v20M74 5c4 5 4 11 0 16M86 5c-4 5-4 11 0 16" stroke="#6f7f78" fill="none" />
        </>
      )}
    </>
  );
}

const Escape = () => (
  <>
    <rect x="38" y="2" width="64" height="86" rx="3" fill="#3b2a1c" stroke="#6b4a2c" strokeWidth="2" />
    <rect x="45" y="8" width="50" height="80" rx="2" fill="#7a5230" />
    <path d="M51 14h16v20H51zM73 14h16v20H73zM51 68h16v14H51zM73 68h16v14H73z" fill="none" stroke="#4d3219" strokeWidth="2" />
    <path d="M43 40h54v8H43z" fill="#8b9c95" />
    <path d="M63 46v-7c0-10 14-10 14 0v7" fill="none" stroke="#d7dfdb" strokeWidth="4" />
    <rect x="57" y="43" width="26" height="20" rx="3" fill="#e0aa3e" stroke="#8a6212" />
    <path d="M70 50v7" stroke="#3b2a1c" strokeWidth="4" strokeLinecap="round" />
    <path d="M108 20h26v18h-26z" fill={OFF} stroke={EDGE} />
    <path d="M113 29h16" stroke="#ef4a3c" strokeWidth="6" className="lit m-blink" />
  </>
);

const Laser = () => (
  <>
    <path d="M14 34h60l8-8h18v14l26 2v8l-26 1-8 8H68L60 84H42l5-24H30L14 66z" fill={BODY} stroke={EDGE} strokeWidth="2" strokeLinejoin="round" />
    <path d="M46 26h26v8H46z" fill="#3b4f47" />
    <path d="M36 44h50" stroke="#1ec8a0" strokeWidth="5" strokeLinecap="round" />
    <path d="M36 44h50" stroke="#b8fff2" strokeWidth="5" strokeLinecap="round" className="lit m-blink" />
    <path d="M128 46h32" stroke="#ff3b5c" strokeWidth="4" strokeDasharray="6 4" className="lit m-dash" />
  </>
);

const Trampoline = () => (
  <>
    <path d="M34 62v24M126 62v24M60 68v18M100 68v18" stroke={EDGE} strokeWidth="4" />
    <ellipse cx="80" cy="60" rx="66" ry="17" fill="#2f62d9" />
    <ellipse cx="80" cy="59" rx="52" ry="12" fill={DARK} />
    <path d="M20 58V10M140 58V10M48 46V4M112 46V4" stroke="#ffcf3d" strokeWidth="3" />
    <path d="M20 10 48 4h64l28 6M20 26l28-6h64l28 6M20 42l28-6h64l28 6" stroke="#fff" opacity=".45" fill="none" />
    <circle cx="80" cy="50" r="7" fill="#ff8a3a" className="m-hop" />
  </>
);

type Drawing = { box: string; art: ReactNode };
const wide = (art: ReactNode): Drawing => ({ box: "0 0 160 90", art });
const field = (art: ReactNode): Drawing => ({ box: "0 0 200 90", art });

/** Types with a drawing of their own; the first match wins. */
const DRAWINGS: [RegExp, Drawing][] = [
  [/flight/, wide(<Rig flight />)],
  [/basketball arcade/, { box: "0 0 130 90", art: <Hoops /> }],
  [/dance/, { box: "0 0 140 90", art: <Dance /> }],
  [/cricket/, field(<Court floor="#2e8f45" kind="cricket" />)],
  [/futsal|football|soccer|turf/, field(<Court floor="#2e8f45" kind="goal" />)],
  [/badminton|volleyball/, field(<Court floor="#1f7a5c" kind="net" />)],
  [/pickle|lawn tennis/, field(<Court floor="#2f6fb0" kind="net" />)],
  [/trampoline/, wide(<Trampoline />)],
  [/foosball/, wide(<Foosball />)],
  [/shuffle/, wide(<Shuffle />)],
  [/chess/, wide(<Chess />)],
  [/ludo/, wide(<Ludo />)],
  [/dart/, { box: "0 0 130 90", art: <Darts /> }],
  [/karaoke/, wide(<Lounge extra="karaoke" />)],
  [/party/, wide(<Lounge extra="party" />)],
  [/escape/, { box: "0 0 140 90", art: <Escape /> }],
  [/laser/, wide(<Laser />)],
];

/** Everything else is drawn from the model the catalogue gives it. */
const BY_MODEL: Record<string, Drawing> = {
  sim: wide(<Rig />),
  vr: wide(<Headset />),
  arcade: { box: "0 0 130 90", art: <Cabinet /> },
  lane: { box: "0 0 100 90", art: <Lane /> },
  court: field(<Court floor="#c98c4a" kind="hoop" />),
  tabletennis: wide(<PingPong />),
  gametable: wide(<AirHockey />),
  board: wide(<Carrom />),
  room: wide(<Lounge />),
};

function drawingOf(stationType: string): Drawing | null {
  const model = findGameType(stationType)?.model;
  if (model === "console" || model === "pc" || model === "pool") return null; // these have their own cards
  const lower = stationType.toLowerCase();
  return DRAWINGS.find(([name]) => name.test(lower))?.[1] ?? (model ? BY_MODEL[model] : undefined) ?? null;
}

/** True when the type is shown as a drawn machine rather than a console screen. */
export const hasMachine = (stationType: string) => drawingOf(stationType) !== null;

export function Machine({ stationType }: { stationType: string }) {
  const drawing = drawingOf(stationType);
  if (!drawing) return null;
  return (
    <div className="mx">
      <svg viewBox={drawing.box} aria-hidden="true" focusable="false">
        {drawing.art}
      </svg>
      <span className="mx-pause">Paused</span>
    </div>
  );
}
