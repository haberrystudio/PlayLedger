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

    const now = Date.now();
    const from = new Date(Math.floor((now+19800000)/86400000)*86400000-19800000);
    const [cash, movements, closed, alerts] = await Promise.all([
      this.prisma.counterPayment.groupBy({ by:['isRefund'], where:{ venueId, paymentMethod:'cash', collectedAt:{gte:from} }, _sum:{amountPaise:true} }),
      this.prisma.cashMovement.groupBy({ by:['type'], where:{venueId, createdAt:{gte:from}}, _sum:{amountPaise:true} }),
      this.prisma.shift.aggregate({where:{venueId,closedAt:{gte:from}},_sum:{cashDiffPaise:true}}),
      this.prisma.auditEvent.findMany({where:{venueId,action:{startsWith:'review.'},createdAt:{gte:from}},orderBy:{createdAt:'desc'},take:50}),
    ]);
    return { activeShift, recentShifts, alerts, daily:{
      netCash:cash.reduce((n,x)=> n+(x.isRefund?-1:1)*(x._sum.amountPaise??0),0),
      movements:movements.reduce((n,x)=> n+(x.type==='cash_in'?1:-1)*(x._sum.amountPaise??0),0),
      variance:closed._sum.cashDiffPaise??0,
    }};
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

    const startingCashPaise = input.startingCashPaise!;
    if (!Number.isSafeInteger(startingCashPaise) || startingCashPaise < 0)
      throw new BadRequestException('Enter the verified opening count.');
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
    const type = input.type!;
    const amountPaise = input.amountPaise!;
    if (!['cash_in','cash_out','drop'].includes(type) || !Number.isSafeInteger(amountPaise) || amountPaise < 1 || !input.reason?.trim())
      throw new BadRequestException('Enter movement type, amount and reason.');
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
        where: { id: shift.id, status: 'open' },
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
    const countedCashPaise = input.countedCashPaise!;
    if (!Number.isSafeInteger(countedCashPaise) || countedCashPaise < 0)
      throw new BadRequestException('Enter the verified closing count.');
    const expectedCashPaise = shift.expectedCashPaise;
    const cashDiffPaise = countedCashPaise - expectedCashPaise;

    if (cashDiffPaise && !input.handoverNotes?.trim())
      throw new BadRequestException('Explain the drawer difference before closing.');
    const runningSessions = await this.prisma.session.count({
      where: {
        venueId: principal.venueId,
        status: { in: ['active', 'paused'] },
      },
    });

    return this.prisma.$transaction(async tx => {
    const closed = await tx.shift.update({
      where: { id: shift.id, status: 'open', expectedCashPaise, totalUpiPaise: shift.totalUpiPaise, totalCardPaise: shift.totalCardPaise },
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
    }, tx);
    return { closed, runningSessionsHandedOver: runningSessions };
    });
  }
}
