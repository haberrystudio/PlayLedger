import { calculateSessionBilling } from './billing';

describe('calculateSessionBilling', () => {
  it('excludes paused time so 40m wall-clock with 15m pause bills at 30-min rate instead of hourly rate', () => {
    const startedAt = new Date('2026-12-04T10:00:00.000Z');
    const endedAt = new Date('2026-12-04T10:40:00.000Z'); // 40 min wall = 2400s
    const result = calculateSessionBilling({
      startedAt,
      endedAt,
      totalPausedSeconds: 15 * 60, // 900s paused -> 25 min active (1500s)
      hourlyRateInr: 240,
      halfHourRateInr: 140,
      billingRule: 'slab_30m',
      taxRatePercent: 0,
    });

    expect(result.wallSeconds).toBe(2400);
    expect(result.pausedSeconds).toBe(900);
    expect(result.activeSeconds).toBe(1500);
    expect(result.wallSubtotalInr).toBe(240); // without pause exclusion it would be 1 hr
    expect(result.subtotalInr).toBe(140); // with pause excluded it drops to 30-min rate
    expect(result.totalInr).toBe(140);
  });

  it('excludes ongoing pause interval when session is stopped directly while paused', () => {
    const startedAt = new Date('2026-12-04T10:00:00.000Z');
    const pausedAt = new Date('2026-12-04T10:20:00.000Z');
    const endedAt = new Date('2026-12-04T10:50:00.000Z'); // 50m wall, 30m paused -> 20m active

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
    expect(result.taxInr).toBe(32); // 18% of 180 = 32.4 -> 32
    expect(result.totalInr).toBe(212);
  });

  it('computes pro-rata billing accurately excluding paused seconds', () => {
    const startedAt = new Date('2026-12-04T10:00:00.000Z');
    const endedAt = new Date('2026-12-04T10:30:00.000Z'); // 30m wall
    const result = calculateSessionBilling({
      startedAt,
      endedAt,
      totalPausedSeconds: 15 * 60, // 15m paused -> 15m active
      hourlyRateInr: 200,
      halfHourRateInr: 120,
      billingRule: 'pro_rata',
      taxRatePercent: 0,
    });

    expect(result.activeSeconds).toBe(900);
    expect(result.subtotalInr).toBe(60); // half of 30m price
  });
});
