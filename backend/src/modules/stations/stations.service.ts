import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { cleanPlayerPriceTable, validRates } from '../pricing/player-price-table';
import { AccessService, type CenterPrincipal } from '../access/access.service';
import { AuditService } from '../audit/audit.service';

function stationName(value: unknown) {
  const name = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (!/^(?=.*[\p{L}\p{N}])[\p{L}\p{M}\p{N} ._#()&-]{1,50}$/u.test(name))
    throw new BadRequestException('Use 1–50 characters with letters or numbers and basic punctuation.');
  return name;
}

function rate(value: unknown) {
  if (typeof value !== 'number' || !/^\d+(\.\d{1,2})?$/.test(String(value)))
    throw new BadRequestException('Enter prices with at most two decimal places.');
  return Math.round(value * 100);
}

function checkRates(half: number, hour: number, table: unknown) {
  if (!validRates(half, hour, table))
    throw new BadRequestException('Enter ₹1–₹10,00,000 per rate. Hourly price must cover the half hour.');
}

@Injectable()
export class StationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  async getStations(principal: CenterPrincipal) {
    return this.prisma.station.findMany({
      where: { venueId: principal.venueId },
      orderBy: { name: 'asc' },
      include: {
        sessions: {
          where: { status: { in: ['active', 'paused'] } },
          take: 1,
        },
      },
    });
  }

  /** Bills are matched to stations by name, so two stations must not share one. */
  private async assertNameFree(venueId: string, name: string, exceptId?: string) {
    const taken = await this.prisma.station.findFirst({
      where: { venueId, name: { equals: name, mode: 'insensitive' }, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true },
    });
    if (taken) throw new ConflictException(`You already have a station called ${name}. Choose another name.`);
  }

  async createStation(body: unknown, principal: CenterPrincipal) {
    this.access.assertPermission(principal, 'station:manage');
    const venueId = principal.venueId;
    const input = body as {
      name?: string;
      stationType?: string;
      floorName?: string;
      zoneName?: string;
      hourlyRateInr?: number;
      halfHourRateInr?: number;
      extraControllerPaise?: number;
      perPlayerPricing?: boolean;
      playerPriceTable?: unknown;
      gamesInstalled?: string[];
      totalControllers?: number;
      specs?: string;
    };

    const name = stationName(input.name);
    checkRates(rate(input.halfHourRateInr), rate(input.hourlyRateInr), input.playerPriceTable);
    const stationType = input.stationType?.trim();
    const hourlyRateInr = Number(input.hourlyRateInr);
    const halfHourRateInr = Number(input.halfHourRateInr);

    if (!name || !stationType) {
      throw new BadRequestException(
        'Station name and type (e.g. PS5, PS4, Billiards, Carrom) are required.',
      );
    }
    if (
      !Number.isFinite(hourlyRateInr) ||
      hourlyRateInr < 0 ||
      !Number.isFinite(halfHourRateInr) ||
      halfHourRateInr < 0
    ) {
      throw new BadRequestException(
        'Valid non-negative hourly and 30-minute INR prices are required.',
      );
    }

    await this.assertNameFree(venueId, name);

    const totalControllers = Math.max(1, Math.min(12, Math.round(Number(input.totalControllers) || 2)));
    const station = await this.prisma.$transaction(async (tx) => {
      const created = await tx.station.create({
        data: {
          venueId,
          name,
          stationType,
          floorName: input.floorName?.trim() || 'Ground Floor',
          zoneName: input.zoneName?.trim() || 'Main Arena',
          hourlyRateInr: Math.round(hourlyRateInr),
          halfHourRateInr: Math.round(halfHourRateInr),
          hourlyRatePaise: Math.round(hourlyRateInr * 100),
          halfHourRatePaise: Math.round(halfHourRateInr * 100),
          extraControllerPaise: Math.max(
            0,
            Math.round(Number(input.extraControllerPaise) || 5000),
          ),
          perPlayerPricing: Boolean(input.perPlayerPricing),
          ...(cleanPlayerPriceTable(input.playerPriceTable) ? { playerPriceTable: cleanPlayerPriceTable(input.playerPriceTable) as object } : {}),
          gamesInstalled: Array.isArray(input.gamesInstalled)
            ? input.gamesInstalled.map((g) => String(g).trim()).filter(Boolean)
            : [],
          totalControllers,
          workingControllers: totalControllers,
          specs: input.specs?.trim() || null,
          status: 'ready',
        },
      });

      const count = await tx.station.count({ where: { venueId } });
      await tx.venue.update({ where: { id: venueId }, data: { stationCount: count } });
      await this.audit.record(
        {
          actorEmail: principal.email,
          actorRole: principal.canonicalRole,
          orgId: principal.orgId,
          venueId,
          action: 'station.created',
          entityType: 'Station',
          entityId: created.id,
          details: `Created station "${name}" (${stationType}) — ₹${halfHourRateInr.toFixed(2)}/30m, ₹${hourlyRateInr.toFixed(2)}/hr.`,
        },
        tx,
      );
      return created;
    });

    return station;
  }

  async updateStation(id: string, body: unknown, principal: CenterPrincipal) {
    this.access.assertPermission(principal, 'station:manage');
    const station = await this.prisma.station.findUnique({ where: { id } });
    if (!station) throw new NotFoundException('Station not found');
    this.access.assertSameCenter(station.venueId, principal);

    const input = body as {
      name?: string;
      stationType?: string;
      floorName?: string;
      zoneName?: string;
      hourlyRateInr?: number;
      halfHourRateInr?: number;
      extraControllerPaise?: number;
      perPlayerPricing?: boolean;
      playerPriceTable?: unknown;
      gamesInstalled?: string[];
      totalControllers?: number;
      workingControllers?: number;
      specs?: string;
      status?: string;
    };

    const data: Record<string, unknown> = {};
    if (input.hourlyRateInr !== undefined || input.halfHourRateInr !== undefined || input.playerPriceTable !== undefined) {
      checkRates(input.halfHourRateInr === undefined ? station.halfHourRatePaise : rate(input.halfHourRateInr),
        input.hourlyRateInr === undefined ? station.hourlyRatePaise : rate(input.hourlyRateInr), input.playerPriceTable);
    }
    if (input.name !== undefined) {
      const name = stationName(input.name);
      data.name = name;
      if (data.name !== station.name) await this.assertNameFree(station.venueId, name, id);
    }
    if (input.stationType?.trim()) data.stationType = input.stationType.trim();
    if (input.floorName?.trim()) data.floorName = input.floorName.trim();
    if (input.zoneName?.trim()) data.zoneName = input.zoneName.trim();
    if (input.hourlyRateInr !== undefined) {
      const hr = Number(input.hourlyRateInr);
      if (!Number.isFinite(hr) || hr < 0) throw new BadRequestException('Invalid hourly price');
      data.hourlyRateInr = Math.round(hr);
      data.hourlyRatePaise = Math.round(hr * 100);
    }
    if (input.halfHourRateInr !== undefined) {
      const half = Number(input.halfHourRateInr);
      if (!Number.isFinite(half) || half < 0) throw new BadRequestException('Invalid 30-min price');
      data.halfHourRateInr = Math.round(half);
      data.halfHourRatePaise = Math.round(half * 100);
    }
    if (input.extraControllerPaise !== undefined) {
      data.extraControllerPaise = Math.max(0, Math.round(Number(input.extraControllerPaise) || 0));
    }
    if (input.perPlayerPricing !== undefined) data.perPlayerPricing = Boolean(input.perPlayerPricing);
    if (input.playerPriceTable !== undefined) {
      // null or an empty table clears it, so the station goes back to its normal price.
      data.playerPriceTable = cleanPlayerPriceTable(input.playerPriceTable) ?? Prisma.DbNull;
    }
    if (Array.isArray(input.gamesInstalled)) {
      data.gamesInstalled = input.gamesInstalled.map((g) => String(g).trim()).filter(Boolean);
    }
    if (typeof input.totalControllers === 'number') {
      data.totalControllers = Math.max(1, Math.round(input.totalControllers));
    }
    if (typeof input.workingControllers === 'number') {
      data.workingControllers = Math.max(0, Math.round(input.workingControllers));
    }
    if (input.specs !== undefined) data.specs = input.specs?.trim() || null;
    if (input.status && ['ready', 'reserved', 'maintenance'].includes(input.status)) {
      if (['occupied', 'paused'].includes(station.status)) {
        throw new ConflictException(
          'Cannot change status while a session is running on this station.',
        );
      }
      data.status = input.status;
    }

    return this.prisma.station.update({ where: { id }, data });
  }

  async deleteStation(id: string, principal: CenterPrincipal) {
    this.access.assertPermission(principal, 'station:manage');
    const station = await this.prisma.station.findUnique({ where: { id } });
    if (!station) throw new NotFoundException('Station not found');
    this.access.assertSameCenter(station.venueId, principal);

    if (['occupied', 'paused'].includes(station.status)) {
      throw new ConflictException(
        'Stop the active session before removing this station.',
      );
    }

    await this.prisma.station.delete({ where: { id } });
    const count = await this.prisma.station.count({ where: { venueId: principal.venueId } });
    await this.prisma.venue.update({
      where: { id: principal.venueId },
      data: { stationCount: count },
    });

    return { deleted: true, id };
  }

  async getEquipmentOverview(principal: CenterPrincipal) {
    const [stations, issues] = await Promise.all([
      this.prisma.station.findMany({
        where: { venueId: principal.venueId },
        orderBy: { name: 'asc' },
      }),
      this.prisma.equipmentIssue.findMany({
        where: { venueId: principal.venueId },
        orderBy: { createdAt: 'desc' },
        include: { station: { select: { id: true, name: true, stationType: true } } },
        take: 100,
      }),
    ]);
    return { stations, issues };
  }

  async reportEquipmentIssue(body: unknown, principal: CenterPrincipal) {
    const input = body as {
      stationId?: string;
      issueType?: string;
      title?: string;
      severity?: string;
      putStationInMaintenance?: boolean;
      faultyControllersCount?: number;
    };

    if (!input.stationId || !input.title?.trim()) {
      throw new BadRequestException('Station and fault description are required.');
    }

    const station = await this.prisma.station.findUnique({
      where: { id: input.stationId },
    });
    if (!station) throw new NotFoundException('Station not found.');
    this.access.assertSameCenter(station.venueId, principal);

    const decControllers = Math.max(
      0,
      Math.round(Number(input.faultyControllersCount) || 0),
    );

    return this.prisma.$transaction(async (tx) => {
      const issue = await tx.equipmentIssue.create({
        data: {
          venueId: principal.venueId,
          stationId: station.id,
          issueType: input.issueType || 'controller_fault',
          title: input.title!.trim(),
          severity: ['low', 'medium', 'high'].includes(input.severity || '')
            ? String(input.severity)
            : 'medium',
          status: 'open',
          reportedBy: principal.email,
        },
        include: { station: { select: { id: true, name: true, stationType: true } } },
      });

      await tx.station.update({
        where: { id: station.id },
        data: {
          equipmentStatus: input.putStationInMaintenance ? 'repair' : 'issue',
          workingControllers: Math.max(0, station.workingControllers - decControllers),
          ...(input.putStationInMaintenance && station.status === 'ready'
            ? { status: 'maintenance' }
            : {}),
        },
      });

      return issue;
    });
  }

  async resolveEquipmentIssue(issueId: string, body: unknown, principal: CenterPrincipal) {
    const input = body as { repairNotes?: string; restoreStationToReady?: boolean };
    const issue = await this.prisma.equipmentIssue.findUnique({
      where: { id: issueId },
      include: { station: true },
    });
    if (!issue) throw new NotFoundException('Equipment issue not found.');
    this.access.assertSameCenter(issue.venueId, principal);

    return this.prisma.$transaction(async (tx) => {
      const resolved = await tx.equipmentIssue.update({
        where: { id: issueId },
        data: {
          status: 'resolved',
          repairNotes: input.repairNotes?.trim() || 'Resolved & verified',
          resolvedBy: principal.email,
          resolvedAt: new Date(),
        },
      });

      const remainingOpen = await tx.equipmentIssue.count({
        where: { stationId: issue.stationId, status: { in: ['open', 'in_repair'] } },
      });

      if (remainingOpen === 0) {
        await tx.station.update({
          where: { id: issue.stationId },
          data: {
            equipmentStatus: 'healthy',
            workingControllers: issue.station.totalControllers,
            ...(input.restoreStationToReady && issue.station.status === 'maintenance'
              ? { status: 'ready' }
              : {}),
          },
        });
      }

      return resolved;
    });
  }
}
