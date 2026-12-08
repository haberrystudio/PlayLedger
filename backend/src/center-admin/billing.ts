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

  // Default: slab_30m (30-min & hourly slab pricing)
  const fullHours = Math.floor(seconds / 3600);
  const rem = seconds % 3600;
  if (rem === 0) return fullHours * hourlyRateInr;
  if (rem <= 1800) return fullHours * hourlyRateInr + halfHourRateInr;
  return (fullHours + 1) * hourlyRateInr;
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
