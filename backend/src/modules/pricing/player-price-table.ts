/** Price by player count, in paise: { "1": { half: 6000, hour: 10000 }, ... }. Keeps only clean rows for 1-12 players. */
export function cleanPlayerPriceTable(raw: unknown): Record<string, { half: number; hour: number }> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: Record<string, { half: number; hour: number }> = {};
  for (const [key, row] of Object.entries(raw as Record<string, unknown>)) {
    const players = Number(key);
    if (!Number.isInteger(players) || players < 1 || players > 12) continue;
    const r = row as { half?: unknown; hour?: unknown } | null;
    const half = Math.round(Number(r?.half));
    const hour = Math.round(Number(r?.hour));
    if (!Number.isFinite(half) || !Number.isFinite(hour) || half <= 0 || hour <= 0) continue;
    out[String(players)] = { half: Math.min(half, 100000000), hour: Math.min(hour, 100000000) };
  }
  return Object.keys(out).length ? out : null;
}
