import { ConflictException, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';

function canonicalJson(val: unknown): string {
  if (val === null || typeof val !== 'object') {
    return JSON.stringify(val);
  }
  if (Array.isArray(val)) {
    return `[${val.map((item) => canonicalJson(item)).join(',')}]`;
  }
  const obj = val as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => k !== 'operationId' && obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
}

export function hashOperationPayload(payload: unknown): string {
  return createHash('sha256').update(canonicalJson(payload ?? {})).digest('hex');
}

export function extractOperationId(
  body?: unknown,
  headerOpId?: string,
): string | undefined {
  const fromHeader = typeof headerOpId === 'string' ? headerOpId.trim() : '';
  const fromBody =
    body && typeof body === 'object' && typeof (body as any).operationId === 'string'
      ? String((body as any).operationId).trim()
      : '';
  const op = fromHeader || fromBody;
  return op ? op.slice(0, 120) : undefined;
}

@Injectable()
export class IdempotencyService {
  constructor(private readonly prisma: PrismaService) {}

  async execute<T>(params: {
    scopeKey: string;
    operationId?: string;
    payload: unknown;
    actorEmail: string;
    venueId?: string | null;
    ttlHours?: number;
    run: () => Promise<T>;
  }): Promise<T> {
    if (!params.operationId) {
      return params.run();
    }

    const requestHash = hashOperationPayload(params.payload);
    const expiresAt = new Date(
      Date.now() + (params.ttlHours ?? 24) * 60 * 60 * 1000,
    );

    const existing = await this.prisma.idempotencyRecord.findUnique({
      where: {
        scopeKey_operationId: {
          scopeKey: params.scopeKey,
          operationId: params.operationId,
        },
      },
    });

    if (existing) {
      if (existing.requestHash !== requestHash) {
        throw new ConflictException(
          `Operation ID "${params.operationId}" was already used with a different payload.`,
        );
      }
      if (existing.status === 'completed') {
        return existing.responseBody as T;
      }
      if (existing.status === 'in_progress') {
        throw new ConflictException(
          `Operation "${params.operationId}" is currently in progress. Please retry shortly.`,
        );
      }
      // Prior failed attempt with matching payload can retry cleanly below
      await this.prisma.idempotencyRecord.update({
        where: { id: existing.id },
        data: { status: 'in_progress', expiresAt },
      });
    } else {
      try {
        await this.prisma.idempotencyRecord.create({
          data: {
            scopeKey: params.scopeKey,
            operationId: params.operationId,
            requestHash,
            status: 'in_progress',
            actorEmail: params.actorEmail,
            venueId: params.venueId ?? null,
            expiresAt,
          },
        });
      } catch (err: any) {
        if (err?.code === 'P2002') {
          const raced = await this.prisma.idempotencyRecord.findUnique({
            where: {
              scopeKey_operationId: {
                scopeKey: params.scopeKey,
                operationId: params.operationId,
              },
            },
          });
          if (raced) {
            if (raced.requestHash !== requestHash) {
              throw new ConflictException(
                `Operation ID "${params.operationId}" was already used with a different payload.`,
              );
            }
            if (raced.status === 'completed') {
              return raced.responseBody as T;
            }
          }
          throw new ConflictException(
            `Concurrent operation "${params.operationId}" is in progress.`,
          );
        }
        throw err;
      }
    }

    try {
      const result = await params.run();
      await this.prisma.idempotencyRecord.update({
        where: {
          scopeKey_operationId: {
            scopeKey: params.scopeKey,
            operationId: params.operationId,
          },
        },
        data: {
          status: 'completed',
          responseStatus: 200,
          responseBody: (result ?? null) as any,
        },
      });
      return result;
    } catch (err) {
      await this.prisma.idempotencyRecord
        .update({
          where: {
            scopeKey_operationId: {
              scopeKey: params.scopeKey,
              operationId: params.operationId,
            },
          },
          data: { status: 'failed' },
        })
        .catch(() => undefined);
      throw err;
    }
  }
}
