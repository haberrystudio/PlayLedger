import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { AccessService, type CenterPrincipal } from '../access/access.service';

@Injectable()
export class PlayersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
  ) {}

  async getPlayersAndPasses(principal: CenterPrincipal) {
    const venueId = principal.venueId;
    const [customers, passes] = await Promise.all([
      this.prisma.customerProfile.findMany({
        where: { venueId },
        orderBy: { visitCount: 'desc' },
        include: { passes: true },
        take: 100,
      }),
      this.prisma.playerPass.findMany({
        where: { venueId },
        orderBy: { createdAt: 'desc' },
        include: { customer: { select: { name: true, phone: true } } },
        take: 100,
      }),
    ]);
    return { customers, passes };
  }

  async createCustomerProfile(body: unknown, principal: CenterPrincipal) {
    this.access.assertPermission(principal, 'player:manage');
    const input = body as {
      name?: string;
      phone?: string;
      email?: string;
      favoriteStation?: string;
    };
    if (!input.name?.trim()) {
      throw new BadRequestException('Customer name is required.');
    }

    // One member per phone number, so visits and passes stay together.
    const phone = input.phone?.trim();
    if (phone) {
      const known = await this.prisma.customerProfile.findFirst({
        where: { venueId: principal.venueId, phone },
        select: { name: true },
      });
      if (known) throw new BadRequestException(`${known.name} already uses this phone number.`);
    }

    return this.prisma.customerProfile.create({
      data: {
        venueId: principal.venueId,
        name: input.name.trim(),
        phone: input.phone?.trim() || null,
        email: input.email?.trim().toLowerCase() || null,
        favoriteStation: input.favoriteStation?.trim() || null,
      },
    });
  }

  async issuePlayerPass(body: unknown, principal: CenterPrincipal) {
    this.access.assertPermission(principal, 'player:manage');
    const input = body as {
      customerId?: string;
      name?: string;
      passType?: string;
      totalUnits?: number;
      pricePaise?: number;
      validDays?: number;
    };
    if (!input.customerId || !input.name?.trim()) {
      throw new BadRequestException('Customer and Player pass name are required.');
    }

    const customer = await this.prisma.customerProfile.findUnique({
      where: { id: input.customerId },
    });
    if (!customer) throw new NotFoundException('Player not found.');
    this.access.assertSameCenter(customer.venueId, principal);

    const units = Math.max(1, Math.round(Number(input.totalUnits) || 10));
    const validDays = Math.max(1, Math.round(Number(input.validDays) || 30));

    return this.prisma.playerPass.create({
      data: {
        venueId: principal.venueId,
        customerId: customer.id,
        name: input.name.trim(),
        passType: input.passType === 'visits' ? 'visits' : 'hours',
        totalUnits: units,
        remainingUnits: units,
        pricePaise: Math.max(0, Math.round(Number(input.pricePaise) || 0)),
        expiresAt: new Date(Date.now() + validDays * 86400 * 1000),
        status: 'active',
      },
      include: { customer: { select: { name: true, phone: true } } },
    });
  }

  async redeemPassUnit(passId: string, body: unknown, principal: CenterPrincipal) {
    this.access.assertPermission(principal, 'player:manage');
    const input = body as { units?: number };
    const units = Math.max(1, Math.round(Number(input.units) || 1));

    const pass = await this.prisma.playerPass.findUnique({ where: { id: passId } });
    if (!pass) throw new NotFoundException('Player pass not found.');
    this.access.assertSameCenter(pass.venueId, principal);
    if (pass.expiresAt && pass.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException('This player pass has expired.');
    }
    if (pass.remainingUnits < units) {
      throw new BadRequestException(
        'Insufficient remaining hours/visits on this pass.',
      );
    }

    const nextRemaining = pass.remainingUnits - units;
    return this.prisma.playerPass.update({
      where: { id: passId },
      data: {
        remainingUnits: nextRemaining,
        status: nextRemaining === 0 ? 'exhausted' : 'active',
      },
    });
  }
}
