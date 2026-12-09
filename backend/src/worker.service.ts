import { Injectable, Logger } from '@nestjs/common';
import { AppConfigService } from './config/config.module';
import { PrismaService } from './database/prisma.service';
import { AuditService } from './modules/audit/audit.service';

@Injectable()
export class OutboxWorkerService {
  private readonly logger = new Logger(OutboxWorkerService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly audit: AuditService,
  ) {}

  async processBatch(batchSize = this.config.get('workerBatchSize')): Promise<{
    claimed: number;
    succeeded: number;
    retried: number;
    deadLettered: number;
  }> {
    const now = new Date();
    // Claim due pending events atomically using PostgreSQL SKIP LOCKED
    const claimedEvents = await this.prisma.$transaction(async (tx) => {
      if (typeof (tx as any).$queryRawUnsafe === 'function') {
        const rows = (await (tx as any).$queryRawUnsafe(
          `UPDATE "outbox_events"
           SET "status" = 'processing'
           WHERE "id" IN (
             SELECT "id"
             FROM "outbox_events"
             WHERE "status" = 'pending' AND "next_attempt_at" <= $1
             ORDER BY "created_at" ASC
             FOR UPDATE SKIP LOCKED
             LIMIT $2
           )
           RETURNING *`,
          now,
          batchSize,
        )) as Array<{
          id: string;
          org_id: string | null;
          venue_id: string | null;
          event_type: string;
          aggregate_type: string;
          aggregate_id: string;
          payload: any;
          attempts: number;
          max_attempts: number;
        }>;
        return rows.map((r) => ({
          id: r.id,
          orgId: r.org_id,
          venueId: r.venue_id,
          eventType: r.event_type,
          aggregateType: r.aggregate_type,
          aggregateId: r.aggregate_id,
          payload: r.payload,
          attempts: r.attempts,
          maxAttempts: r.max_attempts,
        }));
      }
      return [];
    });

    let succeeded = 0;
    let retried = 0;
    let deadLettered = 0;

    for (const evt of claimedEvents) {
      try {
        await this.handleEvent(evt);
        await this.prisma.outboxEvent.update({
          where: { id: evt.id },
          data: {
            status: 'completed',
            processedAt: new Date(),
            lastError: null,
          },
        });
        succeeded += 1;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const nextAttemptCount = evt.attempts + 1;
        const exhausted = nextAttemptCount >= evt.maxAttempts;
        const backoffMs = Math.min(60_000, Math.pow(2, nextAttemptCount) * 1000);

        await this.prisma.outboxEvent.update({
          where: { id: evt.id },
          data: {
            status: exhausted ? 'failed' : 'pending',
            attempts: nextAttemptCount,
            nextAttemptAt: new Date(Date.now() + backoffMs),
            lastError: message.slice(0, 500),
          },
        });

        if (exhausted) {
          deadLettered += 1;
          this.logger.error(
            JSON.stringify({
              event: 'worker.outbox.dead_letter',
              outboxId: evt.id,
              eventType: evt.eventType,
              attempts: nextAttemptCount,
              error: message,
            }),
          );
        } else {
          retried += 1;
          this.logger.warn(
            JSON.stringify({
              event: 'worker.outbox.retry_scheduled',
              outboxId: evt.id,
              eventType: evt.eventType,
              attempts: nextAttemptCount,
              backoffMs,
              error: message,
            }),
          );
        }
      }
    }

    return {
      claimed: claimedEvents.length,
      succeeded,
      retried,
      deadLettered,
    };
  }

  async handleEvent(evt: {
    id: string;
    orgId: string | null;
    venueId: string | null;
    eventType: string;
    aggregateType: string;
    aggregateId: string;
    payload: any;
  }) {
    if (evt.payload?.simulateFailure) {
      throw new Error('Simulated worker failure for retry/DLQ test');
    }

    if (evt.venueId) {
      await this.prisma.venue.updateMany({
        where: { id: evt.venueId },
        data: { lastSyncAt: new Date() },
      });
    }

    if (
      evt.eventType === 'session.ended' ||
      evt.eventType === 'payment.collected' ||
      evt.eventType === 'payment.refunded'
    ) {
      await this.audit.record({
        actorEmail: 'worker@playledger.internal',
        actorRole: 'Worker',
        orgId: evt.orgId,
        venueId: evt.venueId,
        action: `worker.${evt.eventType}`,
        entityType: evt.aggregateType,
        entityId: evt.aggregateId,
        details: `Outbox event ${evt.eventType} reconciled asynchronously (outbox=${evt.id}).`,
      });
    }
  }
}
