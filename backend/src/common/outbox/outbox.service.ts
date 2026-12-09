import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

export interface OutboxEnqueueInput {
  orgId?: string | null;
  venueId?: string | null;
  eventType: string;
  aggregateType: string;
  aggregateId: string;
  payload: Record<string, unknown>;
  maxAttempts?: number;
}

@Injectable()
export class OutboxService {
  constructor(private readonly prisma: PrismaService) {}

  async enqueue(tx: any, input: OutboxEnqueueInput) {
    if (!tx?.outboxEvent?.create) return null;
    return tx.outboxEvent.create({
      data: {
        orgId: input.orgId ?? null,
        venueId: input.venueId ?? null,
        eventType: input.eventType,
        aggregateType: input.aggregateType,
        aggregateId: input.aggregateId,
        payload: input.payload,
        status: 'pending',
        attempts: 0,
        maxAttempts: input.maxAttempts ?? 5,
        nextAttemptAt: new Date(),
      },
    });
  }

  async getBacklogStats() {
    const [pending, processing, failed, completed] = await Promise.all([
      this.prisma.outboxEvent.count({ where: { status: 'pending' } }),
      this.prisma.outboxEvent.count({ where: { status: 'processing' } }),
      this.prisma.outboxEvent.count({ where: { status: 'failed' } }),
      this.prisma.outboxEvent.count({ where: { status: 'completed' } }),
    ]);
    return { pending, processing, failed, completed };
  }

  async listEvents(status?: string) {
    return this.prisma.outboxEvent.findMany({
      where: status ? { status } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async replayEvent(id: string) {
    const existing = await this.prisma.outboxEvent.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Outbox event not found.');
    }
    return this.prisma.outboxEvent.update({
      where: { id },
      data: {
        status: 'pending',
        attempts: 0,
        lastError: null,
        nextAttemptAt: new Date(),
        processedAt: null,
      },
    });
  }
}
