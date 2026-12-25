export interface BillingCalculationInput {
  startedAt: Date;
  endedAt: Date;
  totalPausedSeconds: number;
  pausedAt?: Date | null;
  hourlyRateInr: number;
  halfHourRateInr: number;
  billingRule: string;
  taxRatePercent: number;
}

export interface BillingCalculationResult {
  wallSeconds: number;
  pausedSeconds: number;
  activeSeconds: number;
  subtotalInr: number;
  wallSubtotalInr: number;
  taxInr: number;
  totalInr: number;
}

export interface RateSegmentInput {
  stationId: string;
  stationName: string;
  stationType: string;
  startedAt: string;
  endedAt?: string;
  hourlyRatePaise: number;
  halfHourRatePaise: number;
  extraControllerPaise?: number;
  extraControllers?: number;
  playerCount?: number;
  perPlayerPricing?: boolean;
  /** The named choice the players picked, such as "With VR". */
  priceOption?: string;
  activeSeconds?: number;
}

export interface MultiSegmentBillingInput {
  segments: RateSegmentInput[];
  startedAt: Date;
  endedAt: Date;
  totalPausedSeconds: number;
  pausedAt?: Date | null;
  billingRule: string;
  graceMinutes?: number;
  pauseBillingMode?: string;
  taxRatePercent: number;
}

export interface MultiSegmentBillingResult {
  wallSeconds: number;
  pausedSeconds: number;
  billablePauseSeconds: number;
  activeSeconds: number;
  playSubtotalPaise: number;
  controllerSubtotalPaise: number;
  taxPaise: number;
  totalPaise: number;
  segmentBreakdowns: Array<{
    stationName: string;
    stationType: string;
    activeSeconds: number;
    hourlyRatePaise: number;
    halfHourRatePaise: number;
    playChargePaise: number;
    controllerChargePaise: number;
  }>;
}

function computeSubtotal(
  seconds: number,
  hourlyRateInr: number,
  halfHourRateInr: number,
  billingRule: string,
): number {
  if (seconds <= 0) return 0;

  if (billingRule === 'pro_rata') {
    if (seconds <= 1800) {
      return Math.max(1, Math.round((seconds / 1800) * halfHourRateInr));
    }
    const fullHours = Math.floor(seconds / 3600);
    const rem = seconds % 3600;
    const remCharge =
      rem === 0
        ? 0
        : rem <= 1800
          ? Math.round((rem / 1800) * halfHourRateInr)
          : Math.round((rem / 3600) * hourlyRateInr);
    return fullHours * hourlyRateInr + remCharge;
  }

  const fullHours = Math.floor(seconds / 3600);
  const rem = seconds % 3600;
  if (rem === 0) return fullHours * hourlyRateInr;
  if (rem <= 1800) return fullHours * hourlyRateInr + halfHourRateInr;
  return (fullHours + 1) * hourlyRateInr;
}

/** Free minutes just after a half or full hour are not charged. Time before that is never cut. */
function withoutGrace(seconds: number, graceSeconds: number): number {
  const over = seconds % 1800;
  return seconds > 1800 && over <= graceSeconds ? seconds - over : seconds;
}

/**
 * The price of exactly this much time. 30 minutes costs the half hour price and 60 minutes the hour price;
 * time in between moves evenly from one to the other, so playing longer never costs less. Round once to the nearest paise.
 */
function priceForMinutes(seconds: number, hourPaise: number, halfPaise: number): number {
  const rem = seconds % 3600;
  const part =
    rem <= 1800
      ? (rem / 1800) * halfPaise
      : halfPaise + ((rem - 1800) / 1800) * (Math.max(hourPaise, halfPaise) - halfPaise);
  const paise = Math.floor(seconds / 3600) * hourPaise + part;
  return Math.max(100, Math.round(paise));
}

export function computeDurationChargePaise(
  seconds: number,
  hourlyRatePaise: number,
  halfHourRatePaise: number,
  billingRule: string,
  graceMinutes = 0,
): number {
  if (seconds <= 0) return 0;
  const graceSeconds = Math.max(0, graceMinutes) * 60;

  if (billingRule === 'pro_rata') {
    return priceForMinutes(withoutGrace(seconds, Math.min(graceSeconds, 300)), hourlyRatePaise, halfHourRatePaise);
  }

  if (billingRule === 'slab_15m') {
    const blocks = Math.ceil(Math.max(60, seconds - graceSeconds) / 900);
    return priceForMinutes(blocks * 900, hourlyRatePaise, halfHourRatePaise);
  }

  const fullHours = Math.floor(seconds / 3600);
  const rem = seconds % 3600;
  if (rem === 0) return fullHours * hourlyRatePaise;
  if (fullHours > 0 && rem <= graceSeconds) return fullHours * hourlyRatePaise;
  if (rem <= 1800 + graceSeconds) {
    return fullHours * hourlyRatePaise + halfHourRatePaise;
  }
  return (fullHours + 1) * hourlyRatePaise;
}

export function calculateSegmentBillingPaise(
  input: MultiSegmentBillingInput,
): MultiSegmentBillingResult {
  const wallSeconds = Math.max(
    0,
    Math.floor((input.endedAt.getTime() - input.startedAt.getTime()) / 1000),
  );
  const openPauseSeconds = input.pausedAt
    ? Math.max(
        0,
        Math.floor((input.endedAt.getTime() - input.pausedAt.getTime()) / 1000),
      )
    : 0;
  const pausedSeconds = Math.min(
    wallSeconds,
    Math.max(0, input.totalPausedSeconds) + openPauseSeconds,
  );

  let billablePauseSeconds = 0;
  if (input.pauseBillingMode === 'include') {
    billablePauseSeconds = pausedSeconds;
  } else if (input.pauseBillingMode === 'charge_after_15m') {
    billablePauseSeconds = Math.max(0, pausedSeconds - 900);
  }

  const activeSeconds = Math.max(0, wallSeconds - pausedSeconds + billablePauseSeconds);
  const segments = input.segments.length > 0 ? input.segments : [];

  const segmentWallWeights = segments.map((seg, idx) => {
    if (typeof seg.activeSeconds === 'number' && seg.activeSeconds >= 0 && seg.endedAt) {
      return { seg, weight: seg.activeSeconds, explicit: true };
    }
    const sStart = new Date(seg.startedAt).getTime();
    const sEnd = seg.endedAt
      ? new Date(seg.endedAt).getTime()
      : idx === segments.length - 1
        ? input.endedAt.getTime()
        : new Date(segments[idx + 1].startedAt).getTime();
    return { seg, weight: Math.max(1, Math.floor((sEnd - sStart) / 1000)), explicit: false };
  });

  const explicitSum = segmentWallWeights
    .filter((x) => x.explicit)
    .reduce((acc, x) => acc + x.weight, 0);
  const remainingActive = Math.max(0, activeSeconds - explicitSum);
  const implicitTotalWeight = segmentWallWeights
    .filter((x) => !x.explicit)
    .reduce((acc, x) => acc + x.weight, 0);

  let playSubtotalPaise = 0;
  let controllerSubtotalPaise = 0;
  const segmentBreakdowns: MultiSegmentBillingResult['segmentBreakdowns'] = [];

  for (const item of segmentWallWeights) {
    const segActiveSeconds = item.explicit
      ? item.weight
      : implicitTotalWeight > 0
        ? Math.round((item.weight / implicitTotalWeight) * remainingActive)
        : remainingActive;

    const baseCharge = computeDurationChargePaise(
      segActiveSeconds,
      item.seg.hourlyRatePaise,
      item.seg.halfHourRatePaise,
      input.billingRule,
      input.graceMinutes ?? 0,
    );
    const playerMultiplier = item.seg.perPlayerPricing
      ? Math.max(1, item.seg.playerCount ?? 1)
      : 1;
    const playChargePaise = baseCharge * playerMultiplier;

    const hoursFactor = Math.max(1, Math.ceil(Math.max(1, segActiveSeconds) / 3600));
    const extraControllers = Math.max(0, item.seg.extraControllers ?? 0);
    const controllerChargePaise =
      extraControllers * (item.seg.extraControllerPaise ?? 0) * hoursFactor;

    playSubtotalPaise += playChargePaise;
    controllerSubtotalPaise += controllerChargePaise;
    segmentBreakdowns.push({
      stationName: item.seg.stationName,
      stationType: item.seg.stationType,
      activeSeconds: segActiveSeconds,
      hourlyRatePaise: item.seg.hourlyRatePaise,
      halfHourRatePaise: item.seg.halfHourRatePaise,
      playChargePaise,
      controllerChargePaise,
    });
  }

  const subtotal = playSubtotalPaise + controllerSubtotalPaise;
  const taxPaise = Math.round((subtotal * Math.max(0, input.taxRatePercent)) / 100);
  const totalPaise = subtotal + taxPaise;

  return {
    wallSeconds,
    pausedSeconds,
    billablePauseSeconds,
    activeSeconds,
    playSubtotalPaise,
    controllerSubtotalPaise,
    taxPaise,
    totalPaise,
    segmentBreakdowns,
  };
}

export function preview65MinuteRatePaise(params: {
  hourlyRatePaise: number;
  halfHourRatePaise: number;
  billingRule: string;
  graceMinutes: number;
}) {
  return computeDurationChargePaise(
    65 * 60,
    params.hourlyRatePaise,
    params.halfHourRatePaise,
    params.billingRule,
    params.graceMinutes,
  );
}

export function calculateSessionBilling(
  input: BillingCalculationInput,
): BillingCalculationResult {
  const wallSeconds = Math.max(
    0,
    Math.floor((input.endedAt.getTime() - input.startedAt.getTime()) / 1000),
  );

  const openPauseSeconds = input.pausedAt
    ? Math.max(
        0,
        Math.floor((input.endedAt.getTime() - input.pausedAt.getTime()) / 1000),
      )
    : 0;

  const pausedSeconds = Math.min(
    wallSeconds,
    Math.max(0, input.totalPausedSeconds) + openPauseSeconds,
  );
  const activeSeconds = Math.max(0, wallSeconds - pausedSeconds);

  const subtotalInr = computeSubtotal(
    activeSeconds,
    input.hourlyRateInr,
    input.halfHourRateInr,
    input.billingRule,
  );
  const wallSubtotalInr = computeSubtotal(
    wallSeconds,
    input.hourlyRateInr,
    input.halfHourRateInr,
    input.billingRule,
  );

  const taxInr = Math.round((subtotalInr * Math.max(0, input.taxRatePercent)) / 100);
  const totalInr = subtotalInr + taxInr;

  return {
    wallSeconds,
    pausedSeconds,
    activeSeconds,
    subtotalInr,
    wallSubtotalInr,
    taxInr,
    totalInr,
  };
}
