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
  [/flight|plane|aircraft/, (
    <>
      <path d="M32 4c3 0 4 4 4 8v12l22 12v6L36 36v12l8 6v4l-12-3-12 3v-4l8-6V36L6 42v-6l22-12V12c0-4 1-8 4-8Z" fill="#eef1f6" />
      <path d="M32 4c3 0 4 4 4 8v6h-8v-6c0-4 1-8 4-8Z" fill="#6fb1ff" />
      <path d="M32 20v26" stroke="#c3ccd6" strokeWidth="2" />
    </>
  )],
  [/dart/, (
    <>
      <circle cx="30" cy="34" r="24" fill="#262b36" />
      <circle cx="30" cy="34" r="19" fill="#e2453c" />
      <circle cx="30" cy="34" r="14" fill="#f4f5f7" />
      <circle cx="30" cy="34" r="9" fill="#2f9e60" />
      <circle cx="30" cy="34" r="4" fill="#e2453c" />
      <path d="M31 33 52 12" stroke="#aab1bf" strokeWidth="3" strokeLinecap="round" />
      <path d="M47 17l3-10 7 7Z" fill="#f2d24b" />
    </>
  )],
  [/bowl|lane/, (
    <>
      <path d="M22 4a6 6 0 0 1 4 10.5C31 22 34 30 34 40c0 8-3 14-3 18H13c0-4-3-10-3-18 0-10 3-18 8-25.5A6 6 0 0 1 22 4Z" fill="#f4f5f7" />
      <rect x="12.5" y="22" width="19" height="4" fill="#e2453c" />
      <circle cx="47" cy="46" r="12" fill="#3d6fe0" />
      <circle cx="43" cy="41" r="1.8" fill="#14161a" /><circle cx="49" cy="40" r="1.8" fill="#14161a" /><circle cx="46" cy="46" r="1.8" fill="#14161a" />
      <path d="M40 38c3-3 7-4 11-3" stroke="#9ec0ff" strokeWidth="2" strokeLinecap="round" fill="none" />
    </>
  )],
  [/badminton|shuttle/, (
    <>
      <g transform="rotate(-35 22 24)">
        <ellipse cx="22" cy="24" rx="12" ry="16" fill="#6fb1ff" fillOpacity="0.18" stroke="#e8eaef" strokeWidth="3.5" />
        <path d="M22 9v30M13 18h18M11 25h22M13 32h18" stroke="#aab1bf" strokeWidth="1" />
      </g>
      <path d="M31 37 43 54" stroke="#2f9e60" strokeWidth="5" strokeLinecap="round" />
      <path d="M44 10h12l-4 20h-4Z" fill="#f4f5f7" />
      <path d="M46 10v10M50 10v20M54 10v10" stroke="#c3ccd6" strokeWidth="1" />
      <circle cx="50" cy="32" r="4.5" fill="#f2d24b" />
    </>
  )],
  [/pickle/, (
    <>
      <g transform="rotate(-30 26 28)">
        <rect x="12" y="8" width="28" height="30" rx="12" fill="#2f9e60" />
        <rect x="12" y="8" width="28" height="30" rx="12" fill="none" stroke="#1d6b40" strokeWidth="2.5" />
        <rect x="21" y="36" width="10" height="20" rx="4" fill="#262b36" />
      </g>
      <circle cx="48" cy="18" r="9" fill="#f2d24b" />
      <g fill="#b88a00"><circle cx="45" cy="15" r="1.5" /><circle cx="51" cy="15" r="1.5" /><circle cx="48" cy="19" r="1.5" /><circle cx="44" cy="21" r="1.5" /><circle cx="52" cy="21" r="1.5" /></g>
    </>
  )],
  [/futsal|football|soccer/, (
    <>
      <circle cx="32" cy="32" r="25" fill="#f4f5f7" />
      <path d="M32 20l10 7-4 12H26l-4-12Z" fill="#262b36" />
      <path d="M32 20V8M42 27l12-4M38 39l8 10M26 39l-8 10M22 27 10 23" stroke="#262b36" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="32" cy="32" r="25" fill="none" stroke="#aab1bf" strokeWidth="2" />
    </>
  )],
  [/cricket|turf/, (
    <>
      <g transform="rotate(-35 32 32)">
        <rect x="25" y="4" width="14" height="38" rx="4" fill="#e3b778" />
        <rect x="25" y="14" width="14" height="2" fill="#c98a3e" />
        <rect x="29" y="40" width="6" height="16" rx="2" fill="#262b36" />
      </g>
      <circle cx="14" cy="47" r="9" fill="#e2453c" />
      <path d="M8 42c4 2 4 8 0 11M20 40c-4 2-4 9 0 12" stroke="#f4f5f7" strokeWidth="1.4" fill="none" strokeLinecap="round" />
    </>
  )],
  [/basketball|hoop/, (
    <>
      <rect x="6" y="5" width="36" height="24" rx="3" fill="#eef1f6" />
      <rect x="14" y="10" width="20" height="14" rx="1" fill="none" stroke="#e2453c" strokeWidth="2.5" />
      <ellipse cx="24" cy="31" rx="9" ry="3" fill="none" stroke="#f0883a" strokeWidth="3" />
      <path d="M16 33l4 12h8l4-12M20 33l2 12M28 33l-2 12" fill="none" stroke="#f4f5f7" strokeWidth="1.6" strokeLinejoin="round" />
      <circle cx="47" cy="45" r="12" fill="#f0883a" />
      <path d="M35 45h24M47 33v24M38 37c5 4 5 14 0 18M56 37c-5 4-5 14 0 18" stroke="#6b2d0c" strokeWidth="1.6" fill="none" />
    </>
  )],
  [/dance/, (
    <>
      <rect x="4" y="4" width="56" height="56" rx="9" fill="#262b36" />
      <g fill="#323948"><rect x="23" y="7" width="18" height="18" rx="3" /><rect x="7" y="23" width="18" height="18" rx="3" /><rect x="39" y="23" width="18" height="18" rx="3" /><rect x="23" y="39" width="18" height="18" rx="3" /></g>
      <path d="M32 10l8 9h-5v7h-6v-7h-5Z" fill="#e2453c" />
      <path d="M10 32l9-8v5h7v6h-7v5Z" fill="#6fb1ff" />
      <path d="M54 32l-9-8v5h-7v6h7v5Z" fill="#2f9e60" />
      <path d="M32 54l8-9h-5v-7h-6v7h-5Z" fill="#f2d24b" />
      <circle cx="32" cy="32" r="5" fill="#4fd6c4" />
    </>
  )],
  [/arcade/, (
    <>
      <path d="M16 4h32l4 54H12Z" fill="#3d3a8c" />
      <rect x="16" y="4" width="32" height="5" rx="1" fill="#f2d24b" />
      <rect x="19" y="11" width="26" height="19" rx="2" fill="#14161a" />
      <rect x="21" y="13" width="22" height="15" fill="#4fd6c4" fillOpacity="0.85" />
      <path d="M26 21h4v4h-4Zm8-5h4v4h-4Z" fill="#14161a" />
      <path d="M13 36h38l2 8H11Z" fill="#262b36" />
      <rect x="23" y="32" width="2" height="6" fill="#aab1bf" /><circle cx="24" cy="31" r="3.2" fill="#e2453c" />
      <circle cx="36" cy="40" r="2.3" fill="#f2d24b" /><circle cx="43" cy="40" r="2.3" fill="#6fb1ff" />
      <rect x="18" y="46" width="28" height="9" fill="#2f2c70" />
    </>
  )],
  [/karaoke/, (
    <>
      <rect x="22" y="4" width="20" height="26" rx="10" fill="#aab1bf" />
      <path d="M22 13h20M22 19h20M22 25h20" stroke="#7b8494" strokeWidth="2" />
      <path d="M26 30h12l-3 27h-6Z" fill="#262b36" />
      <rect x="27" y="40" width="10" height="4" fill="#e2453c" />
      <path d="M53 10v16" stroke="#f2d24b" strokeWidth="3" strokeLinecap="round" /><circle cx="49" cy="27" r="4.5" fill="#f2d24b" />
      <path d="M11 20v14" stroke="#4fd6c4" strokeWidth="3" strokeLinecap="round" /><circle cx="8" cy="35" r="4" fill="#4fd6c4" />
    </>
  )],
  [/laser/, (
    <>
      <rect x="4" y="18" width="38" height="13" rx="4" fill="#4a5163" />
      <rect x="34" y="13" width="15" height="22" rx="5" fill="#262b36" />
      <path d="M17 31h13l-3 22H15Z" fill="#262b36" />
      <rect x="14" y="11" width="11" height="7" rx="2" fill="#6fb1ff" />
      <circle cx="9" cy="24.5" r="3" fill="#4fd6c4" />
      <path d="M52 24h4M58 24h2" stroke="#e2453c" strokeWidth="3" strokeLinecap="round" />
    </>
  )],
  [/escape/, (
    <>
      <rect x="6" y="6" width="32" height="52" rx="3" fill="#7a4a2b" />
      <rect x="11" y="11" width="22" height="17" rx="2" fill="#8f5a35" />
      <rect x="11" y="33" width="22" height="18" rx="2" fill="#8f5a35" />
      <circle cx="33" cy="34" r="2.6" fill="#f2d24b" />
      <circle cx="49" cy="15" r="7" fill="none" stroke="#f2d24b" strokeWidth="4" />
      <path d="M49 22v26m0-6h6m-6 8h8" stroke="#f2d24b" strokeWidth="4" strokeLinecap="round" fill="none" />
    </>
  )],
  [/party|birthday/, (
    <>
      <path d="M22 37l-3 5h6Z" fill="#ff8fb1" /><path d="M22 42c-3 6 3 8 0 16" stroke="#aab1bf" strokeWidth="2" fill="none" />
      <ellipse cx="22" cy="22" rx="12" ry="15" fill="#ff8fb1" />
      <ellipse cx="17" cy="16" rx="3" ry="5" fill="#fff" fillOpacity="0.35" />
      <path d="M42 40l-3 5h6Z" fill="#6fb1ff" /><path d="M42 45c3 5-3 8 0 13" stroke="#aab1bf" strokeWidth="2" fill="none" />
      <ellipse cx="42" cy="26" rx="11" ry="14" fill="#6fb1ff" />
      <ellipse cx="38" cy="20" rx="2.6" ry="4.5" fill="#fff" fillOpacity="0.35" />
      <circle cx="56" cy="9" r="2.4" fill="#f2d24b" /><circle cx="8" cy="46" r="2.4" fill="#4fd6c4" /><circle cx="54" cy="52" r="2" fill="#ff8fb1" />
    </>
  )],
  [/private|lounge|gaming room/, (
    <>
      <rect x="12" y="5" width="40" height="26" rx="3" fill="#2b3140" stroke="#d7dbe3" strokeWidth="2.5" />
      <rect x="16" y="9" width="32" height="18" rx="1" fill="#4fd6c4" fillOpacity="0.85" />
      <path d="M32 31v5" stroke="#aab1bf" strokeWidth="3" />
      <rect x="10" y="36" width="44" height="14" rx="6" fill="#8d72e8" />
      <rect x="4" y="40" width="11" height="17" rx="5" fill="#6a4cc4" /><rect x="49" y="40" width="11" height="17" rx="5" fill="#6a4cc4" />
      <rect x="14" y="44" width="36" height="12" rx="5" fill="#7a5cd6" />
    </>
  )],
  [/stream|booth/, (
    <>
      <rect x="4" y="14" width="36" height="25" rx="5" fill="#262b36" />
      <circle cx="22" cy="27" r="9" fill="#4a5163" /><circle cx="22" cy="27" r="5" fill="#6fb1ff" />
      <path d="M40 22l18-9v26l-18-9Z" fill="#262b36" />
      <circle cx="10" cy="20" r="2.3" fill="#e2453c" />
      <path d="M22 39v8m0 0L12 59m10-12 10 12" stroke="#aab1bf" strokeWidth="3" strokeLinecap="round" fill="none" />
    </>
  )],
  [/mobile|phone/, (
    <>
      <rect x="17" y="3" width="30" height="58" rx="7" fill="#262b36" stroke="#d7dbe3" strokeWidth="2.5" />
      <rect x="21" y="11" width="22" height="38" rx="2" fill="#4a79e0" />
      <circle cx="32" cy="30" r="8" fill="none" stroke="#f4f5f7" strokeWidth="2" />
      <path d="M32 17v7m0 12v7M19 30h7m12 0h7" stroke="#f4f5f7" strokeWidth="2" />
      <rect x="28" y="54" width="8" height="2.4" rx="1.2" fill="#d7dbe3" />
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
  [/racing|sim|wheel/, (
    <>
      <circle cx="32" cy="32" r="25" fill="none" stroke="#e8eaef" strokeWidth="8" />
      <path d="M26 6h12v8H26Z" fill="#e2453c" />
      <path d="M8 32h16m16 0h16M32 40v17" stroke="#aab1bf" strokeWidth="6" />
      <circle cx="32" cy="32" r="9" fill="#2b3140" />
    </>
  )],
  [/table tennis|ping|\btt\b/, (
    <>
      <rect x="3" y="34" width="58" height="10" rx="3" fill="#3d6fe0" />
      <rect x="9" y="44" width="4" height="14" fill="#3a3a40" /><rect x="51" y="44" width="4" height="14" fill="#3a3a40" />
      <rect x="30.5" y="26" width="3" height="10" fill="#f4f5f7" />
      <circle cx="20" cy="17" r="11" fill="#e2453c" />
      <rect x="18" y="26" width="4" height="9" rx="2" fill="#d8a878" />
      <circle cx="48" cy="16" r="4.5" fill="#f4f5f7" />
    </>
  )],
  [/carrom/, (
    <>
      <rect x="4" y="4" width="56" height="56" rx="6" fill="#b9772f" />
      <rect x="9" y="9" width="46" height="46" rx="3" fill="#f3e2b3" />
      <g fill="#14161a"><circle cx="12" cy="12" r="4" /><circle cx="52" cy="12" r="4" /><circle cx="12" cy="52" r="4" /><circle cx="52" cy="52" r="4" /></g>
      <circle cx="32" cy="32" r="10" fill="none" stroke="#e2453c" strokeWidth="2" />
      <circle cx="32" cy="32" r="3" fill="#e2453c" />
      <circle cx="26" cy="28" r="2.8" fill="#14161a" /><circle cx="38" cy="29" r="2.8" fill="#fdfaf2" stroke="#aab1bf" /><circle cx="33" cy="39" r="2.8" fill="#14161a" /><circle cx="27" cy="37" r="2.8" fill="#fdfaf2" stroke="#aab1bf" />
      <circle cx="22" cy="48" r="4" fill="#3d6fe0" />
    </>
  )],
  [/foosball/, (
    <>
      <rect x="4" y="12" width="56" height="40" rx="6" fill="#2f9e60" />
      <rect x="8" y="16" width="48" height="32" rx="3" fill="#3cb878" />
      <path d="M32 16v32" stroke="#e8f5ee" strokeWidth="1.6" /><circle cx="32" cy="32" r="6" fill="none" stroke="#e8f5ee" strokeWidth="1.6" />
      <path d="M2 24h60M2 40h60" stroke="#aab1bf" strokeWidth="2.5" strokeLinecap="round" />
      <g fill="#e2453c"><rect x="14" y="19" width="4" height="10" rx="1.5" /><rect x="22" y="19" width="4" height="10" rx="1.5" /></g>
      <g fill="#3d6fe0"><rect x="38" y="35" width="4" height="10" rx="1.5" /><rect x="46" y="35" width="4" height="10" rx="1.5" /></g>
      <circle cx="34" cy="31" r="2.8" fill="#f4f5f7" />
    </>
  )],
  [/hockey|foosball|shuffle/, (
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
  [/chess/, (
    <>
      <circle cx="24" cy="18" r="9" fill="#f4f5f7" />
      <path d="M16 28h16l-3 4 6 18H13l6-18Z" fill="#f4f5f7" />
      <rect x="9" y="50" width="30" height="8" rx="2" fill="#f4f5f7" />
      <path d="M42 22h4v4h3v-4h5v4h3v-4h1v12h-3l1 16H44l1-16h-3Z" fill="#7b8494" />
      <rect x="39" y="50" width="22" height="8" rx="2" fill="#7b8494" />
    </>
  )],
  [/ludo|board|dice/, (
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
  [/switch|nintendo/, (
    <>
      <rect x="4" y="12" width="15" height="40" rx="7.5" fill="#3dc3e8" />
      <rect x="45" y="12" width="15" height="40" rx="7.5" fill="#ff5a5a" />
      <rect x="18" y="12" width="28" height="40" rx="3" fill="#262b36" />
      <rect x="21" y="15.5" width="22" height="33" rx="1.5" fill="#4fd6c4" fillOpacity="0.85" />
      <circle cx="11.5" cy="24" r="3.4" fill="#14566a" /><circle cx="52.5" cy="40" r="3.4" fill="#8a1f1f" />
      <circle cx="11.5" cy="40" r="1.8" fill="#14566a" /><circle cx="52.5" cy="24" r="1.8" fill="#8a1f1f" />
    </>
  )],
  [/ps\d|\bps\b|xbox|console|nintendo|switch|retro|playstation/, (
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
  [/pc|computer|esports/, (
    <>
      <rect x="5" y="9" width="54" height="34" rx="4" fill="#2b3140" stroke="#d7dbe3" strokeWidth="2.5" />
      <path d="M10 38 24 22l9 10 8-8 13 14Z" fill="#6fb1ff" />
      <circle cx="46" cy="18" r="4" fill="#f2d24b" />
      <path d="M27 43h10l3 8H24Z" fill="#aab1bf" />
      <rect x="12" y="52" width="40" height="7" rx="2" fill="#d7dbe3" />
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
    <rect x="6" y="6" width="52" height="52" rx="14" fill="#e8eaef" />
    <path d="M32 14l5 12 13 1-10 8 3 13-11-7-11 7 3-13-10-8 13-1Z" fill="#f2d24b" stroke="#c9a21f" strokeWidth="2" strokeLinejoin="round" />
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
