import { Injectable } from '@nestjs/common';

interface RouteLatencyStats {
  count: number;
  errorCount: number;
  totalMs: number;
  maxMs: number;
  samples: number[];
}

@Injectable()
export class MetricsService {
  private readonly routes = new Map<string, RouteLatencyStats>();
  private failedPaymentReconciliations = 0;

  recordHttpRequest(routeKey: string, durationMs: number, statusCode: number) {
    let entry = this.routes.get(routeKey);
    if (!entry) {
      entry = { count: 0, errorCount: 0, totalMs: 0, maxMs: 0, samples: [] };
      this.routes.set(routeKey, entry);
    }
    entry.count += 1;
    if (statusCode >= 500) entry.errorCount += 1;
    entry.totalMs += durationMs;
    if (durationMs > entry.maxMs) entry.maxMs = durationMs;
    entry.samples.push(durationMs);
    if (entry.samples.length > 200) entry.samples.shift();
  }

  recordFailedPaymentReconciliation() {
    this.failedPaymentReconciliations += 1;
  }

  getSnapshot() {
    const routeMetrics: Record<
      string,
      { count: number; errorCount: number; avgMs: number; p95Ms: number; maxMs: number }
    > = {};

    for (const [key, entry] of this.routes.entries()) {
      const sorted = [...entry.samples].sort((a, b) => a - b);
      const p95Idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
      routeMetrics[key] = {
        count: entry.count,
        errorCount: entry.errorCount,
        avgMs: entry.count > 0 ? Math.round((entry.totalMs / entry.count) * 100) / 100 : 0,
        p95Ms: sorted[p95Idx] ?? 0,
        maxMs: entry.maxMs,
      };
    }

    return {
      failedPaymentReconciliations: this.failedPaymentReconciliations,
      routes: routeMetrics,
    };
  }
}
