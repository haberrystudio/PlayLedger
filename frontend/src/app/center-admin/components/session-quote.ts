// What a session will cost, worked out the same way as the server's bill
// (backend/src/modules/pricing/billing.ts and pricing.service.ts). The server's bill is always the final one.

const IST_MS = 330 * 60_000;

/** Price per hour and per half hour, in paise, for this many players at this moment. */
export function sessionRates(station: any, center: any, players: number, at: number) {
  const table = station.playerPriceTable as Record<string, { half: number; hour: number }> | null | undefined;
  const sizes = Object.keys(table ?? {}).map(Number);
  if (table && sizes.length) {
    const row = table[String(players)] ?? table[String(Math.max(...sizes))];
    return { hour: row.hour, half: row.half, perPlayer: false };
  }
  const hour = station.hourlyRatePaise > 0 ? station.hourlyRatePaise : station.hourlyRateInr * 100;
  const half = station.halfHourRatePaise > 0 ? station.halfHourRatePaise : station.halfHourRateInr * 100;
  const india = new Date(at + IST_MS);
  const weekend = [0, 6].includes(india.getUTCDay());
  const peak = india.getUTCHours() >= center.peakStartHour && india.getUTCHours() < center.peakEndHour;
  const raise = (pct: number) => Math.round((hour * Math.max(100, pct || 100)) / 100);
  const now = weekend
    ? (station.weekendHourlyPaise ?? raise(center.weekendMultiplierPct))
    : peak
      ? (station.peakHourlyPaise ?? raise(center.peakMultiplierPct))
      : hour;
  return { hour: now, half: Math.round((now / Math.max(1, hour)) * half), perPlayer: Boolean(station.perPlayerPricing) };
}

function playPaise(seconds: number, hour: number, half: number, rule: string, graceMinutes: number) {
  const grace = Math.max(0, graceMinutes) * 60;
  if (rule === "pro_rata") {
    const s = Math.max(60, seconds - (seconds > 1800 ? Math.min(grace, 300) : 0));
    if (s <= 1800) return Math.max(100, Math.round((s / 1800) * half));
    const rem = s % 3600;
    const extra = rem === 0 ? 0 : rem <= 1800 ? Math.round((rem / 1800) * half) : Math.round((rem / 3600) * hour);
    return Math.floor(s / 3600) * hour + extra;
  }
  if (rule === "slab_15m") return Math.round((Math.ceil(Math.max(60, seconds - grace) / 900) / 2) * half);
  const hours = Math.floor(seconds / 3600);
  const rem = seconds % 3600;
  if (rem === 0 || (hours > 0 && rem <= grace)) return hours * hour;
  return rem <= 1800 + grace ? hours * hour + half : (hours + 1) * hour;
}

/** The full bill in paise for a timed session, with extra controllers and tax. */
export function quotePaise(
  station: any,
  center: any,
  q: { minutes: number; players: number; extraControllers: number; at: number },
) {
  const rate = sessionRates(station, center, q.players, q.at);
  const seconds = q.minutes * 60;
  const play = playPaise(seconds, rate.hour, rate.half, center.billingRule, center.graceMinutes ?? 0) * (rate.perPlayer ? q.players : 1);
  const controller = station.extraControllerPaise > 0 ? station.extraControllerPaise : (center.extraControllerRatePaise ?? 0);
  const subtotal = play + q.extraControllers * controller * Math.max(1, Math.ceil(seconds / 3600));
  return subtotal + Math.round((subtotal * Math.max(0, center.taxRatePercent ?? 0)) / 100);
}
