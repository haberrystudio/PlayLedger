"use client";

// The price list, laid out like the one on the wall: each game, ½ hour and 1 hour, one price or a price for each number of players.

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveRateConfigAction } from "../client-actions";
import GameArt from "./game-art";
import { OPTION } from "./session-quote";
import { Card } from "./manage-ui";
import "./price-list.css";

interface Row {
  half: string;
  hour: string;
}
/** Prices in rupees, as typed. `players[0]` is the price for 1 player, and the only price when `byPlayers` is off. */
export interface PriceForm {
  byPlayers: boolean;
  players: Row[];
  options: (Row & { name: string })[];
}

const MAX_PLAYERS = 8;
const MAX_OPTIONS = 4;
const EMPTY: Row = { half: "", hour: "" };
const toRow = (half: number, hour: number): Row => ({ half: String(half / 100), hour: String(hour / 100) });
const paise = (rs: string) => Math.round(Number(rs) * 100);
const valid = (v: string) => /^\d+(\.\d{1,2})?$/.test(v) && Number(v) >= 1 && Number(v) <= 1000000;
const filled = (r: Row) => valid(r.half) && valid(r.hour) && Number(r.hour) >= Number(r.half);

export function toPriceForm(station: any): PriceForm {
  const table: Record<string, { half: number; hour: number }> = station.playerPriceTable ?? {};
  const base = toRow(station.halfHourRatePaise || station.halfHourRateInr * 100, station.hourlyRatePaise || station.hourlyRateInr * 100);
  const sizes = Object.keys(table).map(Number).filter(Number.isInteger);
  const most = sizes.length ? Math.max(...sizes) : 0;
  return {
    byPlayers: most > 0,
    players: most ? Array.from({ length: most }, (_, i) => (table[i + 1] ? toRow(table[i + 1].half, table[i + 1].hour) : i === 0 ? base : { ...EMPTY })) : [base],
    options: Object.entries(table).filter(([k]) => k.startsWith(OPTION)).map(([k, v]) => ({ name: k.slice(OPTION.length), ...toRow(v.half, v.hour) })),
  };
}

/** What is still wrong with these prices, in plain words. Empty when they can be saved. */
export function priceProblem(f: PriceForm): string {
  const rows = f.byPlayers ? f.players : f.players.slice(0, 1);
  if (![...rows, ...f.options].every(filled)) return "Enter ₹1–₹10,00,000 with up to two decimals. The hour price must cover the half hour.";
  const names = f.options.map((o) => o.name.trim().toLowerCase());
  if (names.some((n) => !n)) return "Give each choice a name, such as With VR.";
  if (new Set(names).size !== names.length) return "Two choices have the same name.";
  return "";
}

/** The prices as the server keeps them, in paise. */
export function fromPriceForm(f: PriceForm) {
  const table: Record<string, { half: number; hour: number }> = {};
  if (f.byPlayers) f.players.forEach((r, i) => (table[String(i + 1)] = { half: paise(r.half), hour: paise(r.hour) }));
  for (const o of f.options) table[OPTION + o.name.trim()] = { half: paise(o.half), hour: paise(o.hour) };
  return { halfHourRatePaise: paise(f.players[0].half), hourlyRatePaise: paise(f.players[0].hour), playerPriceTable: Object.keys(table).length ? table : null };
}

export function PriceEditor({ game, value, onChange }: { game: string; value: PriceForm; onChange: (next: PriceForm) => void }) {
  const rows = value.byPlayers ? value.players : value.players.slice(0, 1);
  const setPlayer = (i: number, patch: Partial<Row>) => onChange({ ...value, players: value.players.map((r, n) => (n === i ? { ...r, ...patch } : r)) });
  const setOption = (i: number, patch: Partial<PriceForm["options"][number]>) => onChange({ ...value, options: value.options.map((o, n) => (n === i ? { ...o, ...patch } : o)) });
  const money = (label: string, amount: string, set: (v: string) => void) => (
    <span className="pr-rs">
      <input type="number" inputMode="decimal" min={1} max={1000000} step="0.01" required aria-label={`${game}, ${label}, rupees`} value={amount} onChange={(e) => set(e.target.value)} />
    </span>
  );
  return (
    <div className="pr-edit">
      <div className="pr-mode" role="group" aria-label={`How ${game} is priced`}>
        <button type="button" aria-pressed={!value.byPlayers} onClick={() => onChange({ ...value, byPlayers: false })}>
          One price
        </button>
        <button
          type="button"
          aria-pressed={value.byPlayers}
          onClick={() => onChange({ ...value, byPlayers: true, players: value.players.length > 1 ? value.players : [value.players[0], { ...EMPTY }] })}
        >
          By players
        </button>
      </div>
      <div className="pr-rows">
        <span />
        <span className="pr-col">½ hour</span>
        <span className="pr-col">1 hour</span>
        <span />
        {rows.map((r, i) => {
          const label = !value.byPlayers ? (value.options.length ? "Normal" : "Price") : `${i + 1} player${i ? "s" : ""}`;
          return (
            <div key={i} className="pr-row">
              <b>{label}</b>
              {money(`${label}, half hour`, r.half, (half) => setPlayer(i, { half }))}
              {money(`${label}, 1 hour`, r.hour, (hour) => setPlayer(i, { hour }))}
              {value.byPlayers && i > 0 ? (
                <button type="button" className="pr-x" aria-label={`Remove ${label}`} onClick={() => onChange({ ...value, players: value.players.filter((_, n) => n !== i), byPlayers: value.players.length > 2 })}>
                  ✕
                </button>
              ) : (
                <span />
              )}
            </div>
          );
        })}
        {value.options.map((o, i) => (
          <div key={`o${i}`} className="pr-row">
            <input type="text" required maxLength={30} placeholder="With VR" aria-label={`${game}, name of choice ${i + 1}`} value={o.name} onChange={(e) => setOption(i, { name: e.target.value })} />
            {money(`${o.name || "choice"}, half hour`, o.half, (half) => setOption(i, { half }))}
            {money(`${o.name || "choice"}, 1 hour`, o.hour, (hour) => setOption(i, { hour }))}
            <button type="button" className="pr-x" aria-label={`Remove ${o.name || "this choice"}`} onClick={() => onChange({ ...value, options: value.options.filter((_, n) => n !== i) })}>
              ✕
            </button>
          </div>
        ))}
      </div>
      <div className="pr-more">
        {value.byPlayers && value.players.length < MAX_PLAYERS && (
          <button type="button" onClick={() => onChange({ ...value, players: [...value.players, { ...EMPTY }] })}>
            + {value.players.length + 1} players
          </button>
        )}
        {value.options.length < MAX_OPTIONS && (
          <button type="button" onClick={() => onChange({ ...value, options: [...value.options, { name: "", ...EMPTY }] })}>
            + Add a choice, like With VR
          </button>
        )}
      </div>
    </div>
  );
}

export function PriceList({ stations, onNotify }: { stations: any[]; onNotify: (t: "ok" | "err", m: string) => void }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [edits, setEdits] = useState<Record<string, PriceForm>>({});
  const games = Array.from(new Set<string>(stations.map((s) => s.stationType))).sort((a, b) => a.localeCompare(b));
  const same = (a: PriceForm, b: PriceForm) => JSON.stringify(a) === JSON.stringify(b);
  const changed = Object.keys(edits).filter((g) => games.includes(g));

  const save = () => {
    const wrong = changed.find((g) => priceProblem(edits[g]));
    if (wrong) return onNotify("err", `${wrong}: ${priceProblem(edits[wrong])}`);
    startTransition(async () => {
      try {
        await saveRateConfigAction({ gamePrices: changed.map((g) => ({ stationType: g, ...fromPriceForm(edits[g]) })) });
        setEdits({});
        onNotify("ok", `New prices saved for ${changed.join(", ")}.`);
        router.refresh();
      } catch (err: any) {
        onNotify("err", err?.message || "The prices were not saved. Please try again.");
      }
    });
  };

  if (!games.length) return null;
  return (
    <Card title="Price list" hint="One price for every station of the same game. Players already playing keep their old price." className="pr-card">
      <ul className="pr-list">
        {games.map((game) => {
          const own = stations.filter((s) => s.stationType === game);
          const saved = toPriceForm(own[0]);
          const mixed = !own.every((s) => same(toPriceForm(s), saved));
          const value = edits[game] ?? saved;
          const problem = edits[game] ? priceProblem(value) : "";
          return (
            <li key={game} data-changed={edits[game] ? "" : undefined}>
              <div className="pr-game">
                <i aria-hidden="true">
                  <GameArt type={game} />
                </i>
                <div>
                  <h3>{game}</h3>
                  <p>{own.length === 1 ? own[0].name : `${own.length} stations`}</p>
                </div>
              </div>
              <PriceEditor
                game={game}
                value={value}
                onChange={(next) =>
                  setEdits((old) => {
                    const rest = { ...old };
                    delete rest[game];
                    return same(next, saved) && !mixed ? rest : { ...rest, [game]: next };
                  })
                }
              />
              {mixed && <p className="pr-note">These stations have different prices now. Changing one here makes them all the same.</p>}
              {problem && <p className="pr-note" role="status">{problem}</p>}
            </li>
          );
        })}
      </ul>
      {changed.length > 0 && (
        <div className="pr-save">
          <span>
            {changed.length} game{changed.length > 1 ? "s" : ""} changed
          </span>
          <button type="button" className="mg-btn" disabled={isPending} onClick={() => setEdits({})}>
            Undo
          </button>
          <button type="button" className="mg-btn is-main" disabled={isPending} onClick={save}>
            {isPending ? "Saving" : "Save prices"}
          </button>
        </div>
      )}
    </Card>
  );
}
