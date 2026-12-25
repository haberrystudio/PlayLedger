import { calculateSessionBilling, computeDurationChargePaise } from './billing';

describe('calculateSessionBilling', () => {
  it('excludes paused time so 40m wall-clock with 15m pause bills at 30-min rate instead of hourly rate', () => {
    const startedAt = new Date('2026-12-04T10:00:00.000Z');
    const endedAt = new Date('2026-12-04T10:40:00.000Z');
    const result = calculateSessionBilling({
      startedAt,
      endedAt,
      totalPausedSeconds: 15 * 60,
      hourlyRateInr: 240,
      halfHourRateInr: 140,
      billingRule: 'slab_30m',
      taxRatePercent: 0,
    });

    expect(result.wallSeconds).toBe(2400);
    expect(result.pausedSeconds).toBe(900);
    expect(result.activeSeconds).toBe(1500);
    expect(result.wallSubtotalInr).toBe(240);
    expect(result.subtotalInr).toBe(140);
    expect(result.totalInr).toBe(140);
  });

  it('excludes ongoing pause interval when session is stopped directly while paused', () => {
    const startedAt = new Date('2026-12-04T10:00:00.000Z');
    const pausedAt = new Date('2026-12-04T10:20:00.000Z');
    const endedAt = new Date('2026-12-04T10:50:00.000Z');

    const result = calculateSessionBilling({
      startedAt,
      endedAt,
      totalPausedSeconds: 0,
      pausedAt,
      hourlyRateInr: 300,
      halfHourRateInr: 180,
      billingRule: 'slab_30m',
      taxRatePercent: 18,
    });

    expect(result.wallSeconds).toBe(3000);
    expect(result.pausedSeconds).toBe(1800);
    expect(result.activeSeconds).toBe(1200);
    expect(result.subtotalInr).toBe(180);
    expect(result.taxInr).toBe(32);
    expect(result.totalInr).toBe(212);
  });

  it('computes pro-rata billing accurately excluding paused seconds', () => {
    const startedAt = new Date('2026-12-04T10:00:00.000Z');
    const endedAt = new Date('2026-12-04T10:30:00.000Z');
    const result = calculateSessionBilling({
      startedAt,
      endedAt,
      totalPausedSeconds: 15 * 60,
      hourlyRateInr: 200,
      halfHourRateInr: 120,
      billingRule: 'pro_rata',
      taxRatePercent: 0,
    });

    expect(result.activeSeconds).toBe(900);
    expect(result.subtotalInr).toBe(60);
  });
});

describe('computeDurationChargePaise', () => {
  const pool = (minutes: number, rule: string, grace = 5) =>
    computeDurationChargePaise(minutes * 60, 17000, 9000, rule, grace) / 100;

  it.each(['slab_30m', 'slab_15m', 'pro_rata'])('charges the list price for 30 and 60 minutes (%s)', (rule) => {
    expect(pool(30, rule)).toBe(90);
    expect(pool(60, rule)).toBe(170);
    expect(pool(90, rule)).toBe(260);
    expect(pool(120, rule)).toBe(340);
  });

  it.each(['slab_30m', 'slab_15m', 'pro_rata'])('never costs less for playing longer (%s)', (rule) => {
    let last = 0;
    for (let m = 1; m <= 200; m += 1) {
      const now = pool(m, rule);
      expect(now).toBeGreaterThanOrEqual(last);
      expect(Number.isInteger(computeDurationChargePaise(m * 60, 17000, 9000, rule, 5))).toBe(true);
      last = now;
    }
  });

  it('charges by the minute between the half hour and the hour', () => {
    expect(pool(40, 'pro_rata')).toBe(116.67);
    expect(pool(15, 'pro_rata')).toBe(45);
    expect(pool(65, 'pro_rata')).toBe(170); // 5 free minutes
  });
});

it.each(['slab_30m', 'slab_15m', 'pro_rata'])('keeps paise at exact boundaries for %s', rule => {
  expect(computeDurationChargePaise(1800, 1040, 330, rule)).toBe(330);
  expect(computeDurationChargePaise(3600, 1040, 330, rule)).toBe(1040);
  expect(computeDurationChargePaise(5400, 1040, 330, rule)).toBe(1370);
});
