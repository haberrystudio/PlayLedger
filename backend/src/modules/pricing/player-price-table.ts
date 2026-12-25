export interface PriceRow {
  half: number;
  hour: number;
}

/** A named choice on the same machine, such as "With VR", is kept in the table under this prefix. */
const OPTION = 'opt:';

/**
 * A station's own price table, in paise: { "1": { half: 6000, hour: 10000 }, "opt:With VR": { ... } }.
 * Keeps only clean rows: 1-12 players, and up to 6 named choices.
 */
export function cleanPlayerPriceTable(raw: unknown): Record<string, PriceRow> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: Record<string, PriceRow> = {};
  let options = 0;
  for (const [key, row] of Object.entries(raw as Record<string, unknown>)) {
    const players = Number(key);
    const option = key.startsWith(OPTION) ? key.slice(OPTION.length).trim() : '';
    const isPlayers = Number.isInteger(players) && players >= 1 && players <= 12;
    if (!isPlayers && (!option || option.length > 30 || options >= 6)) continue;
    const r = row as { half?: unknown; hour?: unknown } | null;
    const half = Math.round(Number(r?.half));
    const hour = Math.round(Number(r?.hour));
    if (!Number.isFinite(half) || !Number.isFinite(hour) || half <= 0 || hour <= 0) continue;
    if (!isPlayers) options += 1;
    out[isPlayers ? String(players) : OPTION + option] = { half: Math.min(half, 100000000), hour: Math.min(hour, 100000000) };
  }
  return Object.keys(out).length ? out : null;
}

/** The table's price for this choice or this many players. Null means the station's normal price applies. */
export function priceRowFor(raw: unknown, players: number, option = ''): PriceRow | null {
  const table = cleanPlayerPriceTable(raw);
  if (!table) return null;
  if (option && table[OPTION + option]) return table[OPTION + option];
  const sizes = Object.keys(table).map(Number).filter(Number.isInteger);
  if (!sizes.length) return null;
  // More players than the table lists: use the largest listed row.
  return table[String(players)] ?? table[String(Math.max(...sizes))];
}

export const hasPriceOption = (raw: unknown, option: string) => Boolean(cleanPlayerPriceTable(raw)?.[OPTION + option]);

/** Validate writes without invalidating older sessions during replay. */
export function validRates(half: number, hour: number, raw?: unknown) {
  const valid = (n: number) => Number.isInteger(n) && n >= 100 && n <= 100000000;
  if (!valid(half) || !valid(hour) || hour < half) return false;
  if (raw == null) return true;
  if (typeof raw !== 'object' || Array.isArray(raw)) return false;
  const rows = Object.entries(raw);
  const table = cleanPlayerPriceTable(raw);
  return rows.length === Object.keys(table ?? {}).length && rows.every(([key, row]) =>
    table?.[key] && valid(row.half) && valid(row.hour) && row.hour >= row.half);
}
