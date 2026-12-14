import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

export interface PoolHealthSnapshot {
  connected: boolean;
  inFlightQueries: number;
  peakInFlightQueries: number;
  totalQueries: number;
  slowQueries: number;
  failedQueries: number;
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);
  private connected = false;
  private inFlightQueries = 0;
  private peakInFlightQueries = 0;
  private totalQueries = 0;
  private slowQueries = 0;
  private failedQueries = 0;

  async onModuleInit() {
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        await this.$connect();
        this.connected = true;
        return;
      } catch (err) {
        this.logger.warn(
          `Prisma initial connect attempt ${attempt}/3 failed: ${err instanceof Error ? err.message : String(err)}`,
        );
        if (attempt < 3) {
          await new Promise((r) => setTimeout(r, 1500));
        }
      }
    }
    this.logger.warn('Proceeding with lazy Prisma connection on first query.');
  }

  async measureQuery<T>(label: string, fn: () => Promise<T>, slowMs = 250): Promise<T> {
    this.inFlightQueries += 1;
    if (this.inFlightQueries > this.peakInFlightQueries) {
      this.peakInFlightQueries = this.inFlightQueries;
    }
    this.totalQueries += 1;
    const t0 = Date.now();
    try {
      const res = await fn();
      const elapsed = Date.now() - t0;
      if (elapsed >= slowMs) {
        this.slowQueries += 1;
        this.logger.warn(
          JSON.stringify({ event: 'db.slow_query', label, durationMs: elapsed }),
        );
      }
      this.connected = true;
      return res;
    } catch (err) {
      this.failedQueries += 1;
      throw err;
    } finally {
      this.inFlightQueries = Math.max(0, this.inFlightQueries - 1);
    }
  }

  getPoolHealth(): PoolHealthSnapshot {
    return {
      connected: this.connected,
      inFlightQueries: this.inFlightQueries,
      peakInFlightQueries: this.peakInFlightQueries,
      totalQueries: this.totalQueries,
      slowQueries: this.slowQueries,
      failedQueries: this.failedQueries,
    };
  }

  async onModuleDestroy() {
    await this.$disconnect();
    this.connected = false;
  }
}
