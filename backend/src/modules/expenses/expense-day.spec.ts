import { indiaDay, indiaDayStart } from './expense-day';

describe('India day helpers', () => {
  it('starts the day at midnight in India, which is 18:30 UTC the day before', () => {
    expect(indiaDayStart(new Date('2026-12-22T12:00:00Z')).toISOString()).toBe('2026-12-21T18:30:00.000Z');
  });

  it('moves to the next day exactly at midnight in India', () => {
    expect(indiaDayStart(new Date('2026-12-22T18:29:59Z')).toISOString()).toBe('2026-12-21T18:30:00.000Z');
    expect(indiaDayStart(new Date('2026-12-22T18:30:00Z')).toISOString()).toBe('2026-12-22T18:30:00.000Z');
    expect(indiaDay(new Date('2026-12-22T18:30:00Z')).toISOString()).toBe('2026-12-23T00:00:00.000Z');
  });
});
