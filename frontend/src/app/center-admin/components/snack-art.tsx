// A small drawing for each kind of drink or snack, picked from its name.

import type { ReactNode } from "react";

const CAN = (body: string, band: string) => (
  <>
    <path d="M22 14h20l3 5v28l-3 5H22l-3-5V19z" fill={body} />
    <path d="M19 26h26v13H19z" fill={band} />
    <path d="M22 14h20l1.5 3h-23z" fill="#d9dde0" />
    <path d="M24 20v29" stroke="#fff" strokeOpacity="0.35" strokeWidth="3" strokeLinecap="round" />
  </>
);
const BOTTLE = (body: string, cap: string) => (
  <>
    <path d="M28 14h8v7c0 4 5 6 5 12v17a4 4 0 0 1-4 4H27a4 4 0 0 1-4-4V33c0-6 5-8 5-12z" fill={body} />
    <path d="M23 35h18v10H23z" fill="#fff" fillOpacity="0.85" />
    <rect x="27" y="8" width="10" height="6" rx="1.5" fill={cap} />
  </>
);

const ART: [RegExp, ReactNode][] = [
  [/controller|joystick|gamepad/i, (
    <>
      <path d="M20 22h24c7 0 11 7 12 17 .6 7-7 9-11 3l-3-4H22l-3 4c-4 6-11.6 4-11-3 1-10 5-17 12-17z" fill="#e9ecef" />
      <path d="M18 29h8M22 25v8" stroke="#30363c" strokeWidth="3" strokeLinecap="round" />
      <circle cx="42" cy="26" r="2.2" fill="#c8f031" /><circle cx="46" cy="30" r="2.2" fill="#ff6a5c" />
    </>
  )],
  [/water|bisleri|aqua|kinley/i, BOTTLE("#8fd3ff", "#2f7fd1")],
  [/chai|tea|coffee|latte|boost|horlicks/i, (
    <>
      <path d="M15 27h28v14a11 11 0 0 1-11 11h-6a11 11 0 0 1-11-11z" fill="#f4efe6" />
      <path d="M43 31h4a6 6 0 0 1 0 12h-5" fill="none" stroke="#f4efe6" strokeWidth="4" />
      <ellipse cx="29" cy="28" rx="13" ry="3.5" fill="#a4622d" />
      <path d="M24 20c-3-4 3-5 0-9M33 20c-3-4 3-5 0-9" fill="none" stroke="#cfcfcf" strokeWidth="2.5" strokeLinecap="round" />
    </>
  )],
  [/lays|chips|kurkure|bingo|crisps|nachos|wafer/i, (
    <>
      <path d="M17 11l4 2 4-2 4 2 3-2 4 2 4-2 4 2 3-2-1 42-3 2-4-2-4 2-4-2-4 2-4-2-4 2-3-2z" fill="#f3c02c" />
      <circle cx="32" cy="29" r="9" fill="#d8392f" />
      <path d="M24 44c4-5 12-5 16 0-4 3-12 3-16 0z" fill="#fff1b8" />
    </>
  )],
  [/samosa|puff|roll|patties|cutlet|vada|pakoda/i, (
    <>
      <path d="M32 12c3 0 23 32 21 36s-40 4-42 0 18-36 21-36z" fill="#d9923b" />
      <path d="M32 18c-5 8-9 16-12 25M32 18c5 8 9 16 12 25" fill="none" stroke="#a8651d" strokeWidth="2.5" strokeLinecap="round" />
    </>
  )],
  [/burger|sandwich|toast|pizza|bun/i, (
    <>
      <path d="M12 29c0-10 9-15 20-15s20 5 20 15z" fill="#e0a04a" />
      <path d="M10 31h44v4H10z" fill="#7cc14a" /><path d="M12 36h40v6H12z" fill="#7a3d1e" />
      <path d="M12 43h40v3a6 6 0 0 1-6 6H18a6 6 0 0 1-6-6z" fill="#e0a04a" />
      <path d="M24 21h2M33 19h2M41 23h2" stroke="#fff1d6" strokeWidth="2.5" strokeLinecap="round" />
    </>
  )],
  [/noodle|maggi|pasta|popcorn|fries/i, (
    <>
      <path d="M16 28h32l-4 24H20z" fill="#d8392f" />
      <path d="M24 28l2 24M32 28v24M40 28l-2 24" stroke="#fff" strokeWidth="3" />
      <path d="M15 28c-1-7 6-9 9-6 1-7 11-8 13-2 6-3 13 2 12 8z" fill="#ffe08a" />
    </>
  )],
  [/ice ?cream|cone|kulfi|sundae/i, (
    <>
      <path d="M21 31h22L32 56z" fill="#d9923b" />
      <circle cx="32" cy="22" r="13" fill="#ff9fb8" /><path d="M19 27h26v5H19z" fill="#ff9fb8" />
    </>
  )],
  [/choco|dairy|kitkat|snicker|munch|bar\b|biscuit|cookie|oreo/i, (
    <>
      <path d="M20 10h24v26H20z" fill="#7a4222" />
      <path d="M32 10v26M20 23h24" stroke="#4f2912" strokeWidth="2.5" />
      <path d="M17 31l5 3 5-3 5 3 5-3 5 3 5-3v22H17z" fill="#6b3fb0" />
    </>
  )],
  [/red ?bull|energy|monster|sting/i, CAN("#2b56c5", "#dfe5ea")],
  [/pepsi/i, CAN("#1f5fc4", "#ffffff")],
  [/sprite|7 ?up|dew|limca|lime|lemon|soda/i, CAN("#2fa84f", "#f2e64b")],
  [/fanta|orange|mirinda|juice|mango|maaza|slice|frooti/i, BOTTLE("#ff9d2e", "#2fa84f")],
  [/coke|cola|thums/i, CAN("#d62f2b", "#ffffff")],
  [/pass|card|member/i, (
    <>
      <rect x="9" y="18" width="46" height="29" rx="5" fill="#c8f031" /><path d="M9 25h46v6H9z" fill="#1c2300" />
    </>
  )],
  [/drink|shake|milk/i, CAN("#8a94a0", "#ffffff")],
  [/snack/i, (
    <>
      <path d="M12 32h40a20 18 0 0 1-40 0z" fill="#e9ecef" />
      <circle cx="22" cy="28" r="6" fill="#d9923b" /><circle cx="33" cy="25" r="7" fill="#e8b04f" /><circle cx="43" cy="29" r="5" fill="#d9923b" />
    </>
  )],
];

const BOX = (
  <>
    <path d="M12 22l20-9 20 9v22l-20 9-20-9z" fill="#b98a55" /><path d="M12 22l20 9 20-9M32 31v22" fill="none" stroke="#7d5930" strokeWidth="2.5" />
  </>
);

export function SnackArt({ name }: { name: string }) {
  return (
    <svg viewBox="0 0 64 64" className="snk-art" aria-hidden="true">
      <ellipse cx="32" cy="56" rx="17" ry="3" fill="#000" opacity="0.4" />
      {ART.find(([words]) => words.test(name))?.[1] ?? BOX}
    </svg>
  );
}
