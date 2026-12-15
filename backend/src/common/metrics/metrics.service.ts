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

  private readonly recentFailures: {at:string; route:string; status:number; durationMs:number}[]=[];
  private readonly sink = process.env.PLAYLEDGER_METRICS_URL;
  private readonly timer = this.sink?.startsWith('https://') ? setInterval(()=>void this.publish(),30000).unref() : undefined;
  onModuleDestroy() { if(this.timer) clearInterval(this.timer); }
  private async publish() {
    try {
      const res=await fetch(this.sink!,{method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),
        headers:{'content-type':'application/json',...(process.env.PLAYLEDGER_METRICS_TOKEN ?
          {authorization:'Bearer '+process.env.PLAYLEDGER_METRICS_TOKEN}:{})},
        body:JSON.stringify({instance:process.env.HOSTNAME||'api',at:new Date(),...this.getSnapshot()})});
      if(!res.ok) throw Error();
    } catch { console.warn('Metrics collector unavailable'); }
  }

  recordHttpRequest(routeKey: string, durationMs: number, statusCode: number) {
    let entry = this.routes.get(routeKey);
    if (!entry) {
      entry = { count: 0, errorCount: 0, totalMs: 0, maxMs: 0, samples: [] };
      this.routes.set(routeKey, entry);
    }
    entry.count += 1;
    if (statusCode >= 500) {
      entry.errorCount += 1;
      this.recentFailures.unshift({at:new Date().toISOString(),route:routeKey,status:statusCode,durationMs});
      if (this.recentFailures.length>50) this.recentFailures.pop();
    }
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
      failures:this.recentFailures.slice(),
    };
  }
}
