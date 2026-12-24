// What a session will cost, worked out the same way as the server's bill
// (backend/src/modules/pricing/billing.ts and pricing.service.ts). The server's bill is always the final one.

const IST_MS = 330 * 60_000;

/** A named choice on the same machine, such as "With VR", is stored in the price table under this prefix. */
export const OPTION = "opt:";

type PriceTable = Record<string, { half: number; hour: number }> | null | undefined;

/** The named choices of a station, such as ["With VR"]. */
export const priceOptions = (station: any) =>
  Object.keys((station.playerPriceTable as PriceTable) ?? {}).filter((k) => k.startsWith(OPTION)).map((k) => k.slice(OPTION.length));

/** The player counts that have a price of their own. */
export const pricedPlayers = (station: any) =>
  Object.keys((station.playerPriceTable as PriceTable) ?? {}).map(Number).filter(Number.isInteger).sort((a, b) => a - b);

/** Price per hour and per half hour, in paise, for this many players (or this choice) at this moment. */
export function sessionRates(station: any, center: any, players: number, at: number, option = "") {
  const table = station.playerPriceTable as PriceTable;
  const sizes = pricedPlayers(station);
  const row = (option && table?.[OPTION + option]) || (sizes.length ? (table?.[String(players)] ?? table?.[String(Math.max(...sizes))]) : null);
  if (row) return { hour: row.hour, half: row.half, perPlayer: false };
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

/** The price of exactly this much time: half hour price at 30 minutes, hour price at 60, evenly in between. */
function priceForMinutes(seconds: number, hour: number, half: number) {
  const rem = seconds % 3600;
  const part = rem <= 1800 ? (rem / 1800) * half : half + ((rem - 1800) / 1800) * (Math.max(hour, half) - half);
  return Math.max(100, Math.round((Math.floor(seconds / 3600) * hour + part) / 100) * 100);
}

function playPaise(seconds: number, hour: number, half: number, rule: string, graceMinutes: number) {
  if (seconds <= 0) return 0;
  const grace = Math.max(0, graceMinutes) * 60;
  if (rule === "pro_rata") {
    const over = seconds % 1800;
    return priceForMinutes(seconds > 1800 && over <= Math.min(grace, 300) ? seconds - over : seconds, hour, half);
  }
  if (rule === "slab_15m") return priceForMinutes(Math.ceil(Math.max(60, seconds - grace) / 900) * 900, hour, half);
  const hours = Math.floor(seconds / 3600);
  const rem = seconds % 3600;
  if (rem === 0 || (hours > 0 && rem <= grace)) return hours * hour;
  return rem <= 1800 + grace ? hours * hour + half : (hours + 1) * hour;
}

/** One extra controller for an hour, in paise. */
export const controllerPaise = (station: any, center: any): number =>
  station.extraControllerPaise > 0 ? station.extraControllerPaise : (center.extraControllerRatePaise ?? 0);

/** The full bill in paise for a timed session, with extra controllers and tax. */
export function quotePaise(
  station: any,
  center: any,
  q: { minutes: number; players: number; extraControllers: number; at: number; option?: string },
) {
  const rate = sessionRates(station, center, q.players, q.at, q.option);
  const seconds = q.minutes * 60;
  const play = playPaise(seconds, rate.hour, rate.half, center.billingRule, center.graceMinutes ?? 0) * (rate.perPlayer ? q.players : 1);
  const subtotal = play + q.extraControllers * controllerPaise(station, center) * Math.max(1, Math.ceil(seconds / 3600));
  return subtotal + Math.round((subtotal * Math.max(0, center.taxRatePercent ?? 0)) / 100);
}

/** What a running session costs right now without snacks, in rupees: every station it was moved through, as on the server's bill. */
export function runningInr(station: any, session: any, center: any, activeSeconds: number, pausedSeconds = 0) {
  const pause = center.pauseBillingMode === "include" ? pausedSeconds : center.pauseBillingMode === "charge_after_15m" ? Math.max(0, pausedSeconds - 900) : 0;
  const saved: any[] = Array.isArray(session.rateSegments) ? session.rateSegments.filter((s: any) => s?.hourlyRatePaise > 0) : [];
  const segments = saved.length
    ? saved
    : [{ hourlyRatePaise: session.hourlyRateInr * 100, halfHourRatePaise: session.halfHourRateInr * 100, perPlayerPricing: station.perPlayerPricing, playerCount: session.playerCount }];
  const done = segments.slice(0, -1).reduce((sum, s) => sum + (s.activeSeconds ?? 0), 0);
  let play = 0;
  let controllers = 0;
  segments.forEach((s, i) => {
    const last = i === segments.length - 1;
    const seconds = last ? Math.max(0, activeSeconds + pause - done) : (s.activeSeconds ?? 0);
    play += playPaise(seconds, s.hourlyRatePaise, s.halfHourRatePaise, center.billingRule, center.graceMinutes ?? 0) * (s.perPlayerPricing ? Math.max(1, s.playerCount ?? 1) : 1);
    const extra = Math.max(0, (last ? session.extraControllers : s.extraControllers) ?? 0);
    controllers += extra * (s.extraControllerPaise ?? controllerPaise(station, center)) * Math.max(1, Math.ceil(seconds / 3600));
  });
  return { play: play / 100, controllers: controllers / 100 };
}
