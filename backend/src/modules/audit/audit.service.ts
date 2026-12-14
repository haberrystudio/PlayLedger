import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

export interface AuditRecordInput {
  actorEmail: string;
  actorRole: string;
  orgId?: string | null;
  venueId?: string | null;
  requestId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  details: string;
  reason?: string | null;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(input: AuditRecordInput, tx?: any) {
    const client = tx ?? this.prisma;
    if (!client?.auditEvent?.create) return null;
    return client.auditEvent.create({
      data: {
        actorEmail: input.actorEmail,
        actorRole: input.actorRole,
        orgId: input.orgId ?? null,
        venueId: input.venueId ?? null,
        requestId: input.requestId ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        details: input.details,
        reason: input.reason ?? null,
      },
    });
  }

  async listRecent(filters?: { orgId?: string; venueId?: string; limit?: number }) {
    return this.prisma.auditEvent.findMany({
      where: {
        ...(filters?.orgId ? { orgId: filters.orgId } : {}),
        ...(filters?.venueId ? { venueId: filters.venueId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: filters?.limit ?? 150,
    });
  }
}
