import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { AccessService, type CenterPrincipal } from '../access/access.service';
import { indiaDay } from './expense-day';

const CATEGORIES = ['Rent', 'Salary', 'Electricity', 'Internet', 'Stock', 'Repair', 'Other'];
const PAID_BY = ['cash', 'upi', 'card', 'bank'];

@Injectable()
export class ExpensesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
  ) {}

  list(principal: CenterPrincipal) {
    this.access.assertPermission(principal, 'shift:operate');
    return this.prisma.expense.findMany({
      where: { venueId: principal.venueId, deletedAt: null },
      orderBy: [{ spentOn: 'desc' }, { createdAt: 'desc' }],
      take: 100,
    });
  }

  create(body: unknown, principal: CenterPrincipal) {
    this.access.assertPermission(principal, 'shift:operate');
    const input = (body ?? {}) as {
      category?: string;
      amountPaise?: number;
      note?: string;
      paidBy?: string;
      spentOn?: string;
    };
    const amountPaise = Math.round(Number(input.amountPaise));
    if (!Number.isFinite(amountPaise) || amountPaise < 100 || amountPaise > 100_000_000_0) {
      throw new BadRequestException('Enter an amount of at least 1 rupee.');
    }
    const day = /^\d{4}-\d{2}-\d{2}$/.test(input.spentOn ?? '') ? new Date(input.spentOn as string) : indiaDay(new Date());
    if (Number.isNaN(day.getTime())) throw new BadRequestException('Enter a real date.');

    return this.prisma.expense.create({
      data: {
        venueId: principal.venueId,
        category: CATEGORIES.includes(input.category ?? '') ? (input.category as string) : 'Other',
        amountPaise,
        note: input.note?.trim().slice(0, 200) || null,
        paidBy: PAID_BY.includes(input.paidBy ?? '') ? (input.paidBy as string) : 'cash',
        spentOn: day,
        actorEmail: principal.email,
      },
    });
  }

  // Kept in the database and only hidden, so a wrong removal can be undone.
  async remove(id: string, principal: CenterPrincipal) {
    this.access.assertPermission(principal, 'shift:operate');
    const done = await this.prisma.expense.updateMany({
      where: { id, venueId: principal.venueId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    if (done.count === 0) throw new NotFoundException('Expense not found.');
    return { ok: true };
  }
}
