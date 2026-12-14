import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { AccessService, type CenterPrincipal } from '../access/access.service';
import { AuditService } from '../audit/audit.service';

function toInrInt(paise: number) {
  return Math.round(paise / 100);
}

@Injectable()
export class ShiftsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  async getShiftState(principal: CenterPrincipal) {
    const venueId = principal.venueId;

    const [activeShift, recentShifts] = await Promise.all([
      this.prisma.shift.findFirst({
        where: { venueId, status: 'open' },
        orderBy: { openedAt: 'desc' },
        include: { cashMovements: { orderBy: { createdAt: 'desc' } } },
      }),
      this.prisma.shift.findMany({
        where: { venueId, status: 'closed' },
        orderBy: { closedAt: 'desc' },
        take: 15,
      }),
    ]);

    return { activeShift, recentShifts };
  }

  async openShift(body: unknown, principal: CenterPrincipal) {
    this.access.assertPermission(principal, 'shift:operate');
    const venueId = principal.venueId;
    const input = body as { startingCashPaise?: number; handoverNotes?: string };

    const existing = await this.prisma.shift.findFirst({
      where: { venueId, status: 'open' },
    });
    if (existing) {
      throw new ConflictException('An open shift already exists for this center.');
    }

    const startingCashPaise = Math.max(
      0,
      Math.round(Number(input.startingCashPaise) || 0),
    );
    return this.prisma.shift.create({
      data: {
        venueId,
        cashierName: principal.name,
        openedByEmail: principal.email,
        startingCashPaise,
        currentCashPaise: startingCashPaise,
        expectedCashPaise: startingCashPaise,
        totalUpiPaise: 0,
        totalCardPaise: 0,
        startingCash: toInrInt(startingCashPaise),
        currentCash: toInrInt(startingCashPaise),
        totalUpi: 0,
        totalCard: 0,
        handoverNotes: input.handoverNotes?.trim() || null,
        status: 'open',
      },
    });
  }

  async recordCashMovement(shiftId: string, body: unknown, principal: CenterPrincipal) {
    this.access.assertPermission(principal, 'shift:operate');
    const shift = await this.prisma.shift.findUnique({ where: { id: shiftId } });
    if (!shift) throw new NotFoundException('Shift not found.');
    this.access.assertSameCenter(shift.venueId, principal);
    if (shift.status !== 'open') {
      throw new BadRequestException('Shift is already closed.');
    }

    const input = body as {
      type?: 'cash_in' | 'cash_out' | 'drop';
      amountPaise?: number;
      reason?: string;
    };
    const type = ['cash_in', 'cash_out', 'drop'].includes(input.type || '')
      ? String(input.type)
      : 'cash_out';
    const amountPaise = Math.max(100, Math.round(Number(input.amountPaise) || 0));
    const delta = type === 'cash_in' ? amountPaise : -amountPaise;

    return this.prisma.$transaction(async (tx) => {
      const movement = await tx.cashMovement.create({
        data: {
          venueId: principal.venueId,
          shiftId: shift.id,
          type,
          amountPaise,
          reason: input.reason?.trim() || `Shift ${type.replace('_', ' ')}`,
          actorEmail: principal.email,
        },
      });

      await tx.shift.update({
        where: { id: shift.id },
        data: {
          currentCashPaise: { increment: delta },
          expectedCashPaise: { increment: delta },
          currentCash: { increment: toInrInt(delta) },
        },
      });

      return movement;
    });
  }

  async closeShiftWithCount(
    shiftId: string,
    body: unknown,
    principal: CenterPrincipal,
  ) {
    this.access.assertPermission(principal, 'shift:operate');
    const shift = await this.prisma.shift.findUnique({
      where: { id: shiftId },
      include: { cashMovements: true },
    });
    if (!shift) throw new NotFoundException('Shift not found.');
    this.access.assertSameCenter(shift.venueId, principal);
    if (shift.status !== 'open') {
      throw new BadRequestException('Shift is already closed.');
    }

    const input = body as { countedCashPaise?: number; handoverNotes?: string };
    const countedCashPaise = Math.max(
      0,
      Math.round(Number(input.countedCashPaise) || 0),
    );
    const expectedCashPaise = shift.expectedCashPaise;
    const cashDiffPaise = countedCashPaise - expectedCashPaise;

    const runningSessions = await this.prisma.session.count({
      where: {
        venueId: principal.venueId,
        status: { in: ['active', 'paused'] },
      },
    });

    const closed = await this.prisma.shift.update({
      where: { id: shift.id },
      data: {
        status: 'closed',
        closedAt: new Date(),
        closedByEmail: principal.email,
        countedCashPaise,
        cashDiffPaise,
        handoverNotes:
          input.handoverNotes?.trim() ||
          `${runningSessions} live sessions handed over at shift close.`,
      },
    });

    await this.audit.record({
      actorEmail: principal.email,
      actorRole: principal.canonicalRole,
      orgId: principal.orgId,
      venueId: principal.venueId,
      action: 'shift.closed',
      entityType: 'Shift',
      entityId: shift.id,
      details: `Closed shift: Expected ₹${(expectedCashPaise / 100).toFixed(2)}, Counted ₹${(countedCashPaise / 100).toFixed(2)}, Diff ₹${(cashDiffPaise / 100).toFixed(2)}.`,
    });

    return { closed, runningSessionsHandedOver: runningSessions };
  }
}
