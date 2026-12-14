"use client";

import { useState, type ReactNode } from "react";

// One flat colour picture per kind of game, so a station is recognised before it is read.
const ART: [RegExp, ReactNode][] = [
  [/counter shop/, (
    <>
      <path d="M16 22h32l-4 36H20Z" fill="#f4f5f7" />
      <path d="M18 34h28l-1.5 14h-25Z" fill="#ff5a1f" />
      <rect x="13" y="16" width="38" height="7" rx="2" fill="#aab1bf" />
      <path d="m34 16 6-13h9" fill="none" stroke="#4fd6c4" strokeWidth="4" strokeLinecap="round" />
    </>
  )],
  [/vr/, (
    <>
      <path d="M6 30c0-12 52-12 52 0" fill="none" stroke="#8b93a3" strokeWidth="5" />
      <rect x="7" y="22" width="50" height="26" rx="12" fill="#eef1f6" />
      <rect x="12" y="27" width="40" height="15" rx="7.5" fill="#1d2430" />
      <circle cx="23" cy="34.5" r="4" fill="#4fd6c4" />
      <circle cx="41" cy="34.5" r="4" fill="#6fb1ff" />
    </>
  )],
  [/ps|xbox|console|nintendo/, (
    <>
      <path d="M19 16h26c10 0 16 14 16 26 0 11-10 11-16-1H19c-6 12-16 12-16 1 0-12 6-26 16-26Z" fill="#f4f5f7" />
      <rect x="23" y="18" width="18" height="11" rx="3" fill="#262b36" />
      <path d="M17 24v10M12 29h10" stroke="#262b36" strokeWidth="3.5" strokeLinecap="round" />
      <circle cx="47" cy="24" r="2.6" fill="#4fd6c4" />
      <circle cx="52" cy="29" r="2.6" fill="#ff6b6b" />
      <circle cx="47" cy="34" r="2.6" fill="#6fb1ff" />
      <circle cx="42" cy="29" r="2.6" fill="#ff8fd0" />
      <circle cx="25" cy="38" r="4.5" fill="#262b36" />
      <circle cx="39" cy="38" r="4.5" fill="#262b36" />
    </>
  )],
  [/pc|computer/, (
    <>
      <rect x="5" y="9" width="54" height="34" rx="4" fill="#2b3140" stroke="#d7dbe3" strokeWidth="2.5" />
      <path d="M10 38 24 22l9 10 8-8 13 14Z" fill="#6fb1ff" />
      <circle cx="46" cy="18" r="4" fill="#f2d24b" />
      <path d="M27 43h10l3 8H24Z" fill="#aab1bf" />
      <rect x="12" y="52" width="40" height="7" rx="2" fill="#d7dbe3" />
    </>
  )],
  [/pool|billiard|snooker/, (
    <>
      <path d="M11 44h6l-2 14h-3Zm36 0h6l-1 14h-3Z" fill="#3a3a40" />
      <rect x="3" y="13" width="58" height="34" rx="5" fill="#c98a3e" />
      <rect x="8" y="18" width="48" height="24" rx="2" fill="#2f9e60" />
      <g fill="#14161a"><circle cx="9" cy="19" r="3" /><circle cx="32" cy="18" r="2.6" /><circle cx="55" cy="19" r="3" /><circle cx="9" cy="41" r="3" /><circle cx="32" cy="42" r="2.6" /><circle cx="55" cy="41" r="3" /></g>
      <circle cx="20" cy="30" r="3.6" fill="#fff" />
      <circle cx="38" cy="26" r="3.6" fill="#f2d24b" />
      <circle cx="44" cy="30" r="3.6" fill="#e2453c" />
      <circle cx="38" cy="34" r="3.6" fill="#3d6fe0" />
    </>
  )],
  [/chess/, (
    <>
      <circle cx="24" cy="18" r="9" fill="#f4f5f7" />
      <path d="M16 28h16l-3 4 6 18H13l6-18Z" fill="#f4f5f7" />
      <rect x="9" y="50" width="30" height="8" rx="2" fill="#f4f5f7" />
      <path d="M42 22h4v4h3v-4h5v4h3v-4h1v12h-3l1 16H44l1-16h-3Z" fill="#7b8494" />
      <rect x="39" y="50" width="22" height="8" rx="2" fill="#7b8494" />
    </>
  )],
  [/hockey|foosball|tennis/, (
    <>
      <rect x="9" y="3" width="46" height="58" rx="8" fill="#3d6fe0" />
      <rect x="14" y="8" width="36" height="48" rx="4" fill="#eef4ff" />
      <path d="M14 32h36" stroke="#e2453c" strokeWidth="2.5" />
      <circle cx="32" cy="32" r="8" fill="none" stroke="#e2453c" strokeWidth="2.5" />
      <circle cx="32" cy="17" r="6" fill="#e2453c" /><circle cx="32" cy="17" r="2.2" fill="#8d1f1a" />
      <circle cx="32" cy="47" r="6" fill="#2f9e60" /><circle cx="32" cy="47" r="2.2" fill="#14603a" />
      <circle cx="42" cy="37" r="3.4" fill="#14161a" />
    </>
  )],
  [/ludo|board|carrom|dice/, (
    <>
      <rect x="5" y="5" width="54" height="54" rx="7" fill="#fdfaf2" />
      <rect x="9" y="9" width="19" height="19" rx="3" fill="#e2453c" />
      <rect x="36" y="9" width="19" height="19" rx="3" fill="#2f9e60" />
      <rect x="9" y="36" width="19" height="19" rx="3" fill="#3d6fe0" />
      <rect x="36" y="36" width="19" height="19" rx="3" fill="#f2c12e" />
      <path d="M28 28 32 32 28 36Z" fill="#3d6fe0" /><path d="M28 28h8l-4 4Z" fill="#e2453c" />
      <path d="M36 28v8l-4-4Z" fill="#2f9e60" /><path d="M28 36h8l-4-4Z" fill="#f2c12e" />
      <g fill="#fff"><circle cx="18.5" cy="18.5" r="4" /><circle cx="45.5" cy="18.5" r="4" /><circle cx="18.5" cy="45.5" r="4" /><circle cx="45.5" cy="45.5" r="4" /></g>
    </>
  )],
  [/racing|sim|wheel/, (
    <>
      <circle cx="32" cy="32" r="25" fill="none" stroke="#e8eaef" strokeWidth="8" />
      <path d="M26 6h12v8H26Z" fill="#e2453c" />
      <path d="M8 32h16m16 0h16M32 40v17" stroke="#aab1bf" strokeWidth="6" />
      <circle cx="32" cy="32" r="9" fill="#2b3140" />
    </>
  )],
  [/trampoline|jump/, (
    <>
      <path d="M12 40 8 58m44-18 4 18M32 44v14" stroke="#aab1bf" strokeWidth="4" strokeLinecap="round" />
      <ellipse cx="32" cy="40" rx="28" ry="9" fill="#3d6fe0" />
      <ellipse cx="32" cy="39" rx="20" ry="5.5" fill="#262b36" />
      <circle cx="33" cy="9" r="5" fill="#f2d24b" />
      <path d="M33 15v9m-9-10 9 5 9-6m-9 12-7 7m7-7 8 6" stroke="#f2d24b" strokeWidth="4" strokeLinecap="round" fill="none" />
    </>
  )],
];

// a fixed colour per game, so it is found by colour before it is read
export function gameColour(game: string, games: string[]) {
  const colours = ["#6fb1ff", "#f2d24b", "#4fd6c4", "#ff8fb1", "#a8d860", "#d8a878", "#7fd8f5", "#c3ccd6"];
  const i = [...games].sort().indexOf(game);
  return i < 0 ? "#f2f0ea" : colours[i % colours.length];
}

const OTHER = (
  <>
    <rect x="8" y="8" width="48" height="48" rx="12" fill="#e8eaef" />
    <path d="m26 21 18 11-18 11Z" fill="#262b36" />
  </>
);

// The venue's own picture (public/games/<game-name>.png) wins over the drawing.
export default function GameArt({ type }: { type: string }) {
  const kinds = ["png", "webp", "jpg"];
  const [tried, setTried] = useState(kinds.length);
  const slug = type.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (tried < kinds.length) {
    return <img className="lx-art" alt="" src={`/games/${slug}.${kinds[tried]}`} onError={() => setTried(tried + 1)} />;
  }
  const drawing = ART.find(([match]) => match.test(type.toLowerCase()))?.[1] ?? OTHER;
  return (
    <svg className="lx-art" viewBox="0 0 64 64" aria-hidden="true">
      {drawing}
    </svg>
  );
}
