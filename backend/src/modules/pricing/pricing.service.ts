import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { hashPassword } from '../../common/crypto/password';
import { PrismaService } from '../../database/prisma.service';
import { AccessService, type CenterPrincipal } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import { preview65MinuteRatePaise } from './billing';
import { cleanPlayerPriceTable } from './player-price-table';

/** The price list as sent by the app. Anything that is not a full, positive price is refused, never guessed. */
function cleanGamePrices(raw: unknown) {
  if (!Array.isArray(raw) || raw.length > 60) throw new BadRequestException('Check the price list and try again.');
  return (raw as Array<Record<string, unknown> | null>).map((g) => {
    const stationType = String(g?.stationType ?? '').trim();
    const half = Math.round(Number(g?.halfHourRatePaise));
    const hour = Math.round(Number(g?.hourlyRatePaise));
    const table = cleanPlayerPriceTable(g?.playerPriceTable);
    const sent = Object.keys((g?.playerPriceTable as object | null) ?? {}).length;
    const fine = (paise: number) => Number.isFinite(paise) && paise > 0 && paise <= 100000000;
    if (!stationType || !fine(half) || !fine(hour) || Object.keys(table ?? {}).length !== sent) {
      throw new BadRequestException(`Fill in every price${stationType ? ` for ${stationType}` : ''}.`);
    }
    return { stationType, half, hour, table: table as unknown as Prisma.InputJsonValue | null };
  });
}

@Injectable()
export class PricingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  isPeakOrWeekendRate(venue: { peakStartHour: number; peakEndHour: number }, now = new Date()) {
    const istOffsetMin = 330;
    const ist = new Date(now.getTime() + (istOffsetMin + now.getTimezoneOffset()) * 60000);
    const day = ist.getDay();
    const hour = ist.getHours();
    const isWeekend = day === 0 || day === 6;
    const isPeak = hour >= venue.peakStartHour && hour < venue.peakEndHour;
    return { isWeekend, isPeak };
  }

  resolveStationRatesPaise(
    station: {
      hourlyRatePaise: number;
      halfHourRatePaise: number;
      hourlyRateInr: number;
      halfHourRateInr: number;
      peakHourlyPaise: number | null;
      weekendHourlyPaise: number | null;
      extraControllerPaise: number;
      perPlayerPricing: boolean;
    },
    venue: {
      peakStartHour: number;
      peakEndHour: number;
      peakMultiplierPct: number;
      weekendMultiplierPct: number;
      extraControllerRatePaise: number;
    },
    at = new Date(),
  ) {
    const baseHourly =
      station.hourlyRatePaise > 0 ? station.hourlyRatePaise : station.hourlyRateInr * 100;
    const baseHalfHour =
      station.halfHourRatePaise > 0 ? station.halfHourRatePaise : station.halfHourRateInr * 100;

    const { isWeekend, isPeak } = this.isPeakOrWeekendRate(venue, at);
    let effectiveHourly = baseHourly;
    let effectiveHalfHour = baseHalfHour;

    if (isWeekend) {
      effectiveHourly =
        station.weekendHourlyPaise ??
        Math.round((baseHourly * Math.max(100, venue.weekendMultiplierPct)) / 100);
      effectiveHalfHour = Math.round((effectiveHourly / Math.max(1, baseHourly)) * baseHalfHour);
    } else if (isPeak) {
      effectiveHourly =
        station.peakHourlyPaise ??
        Math.round((baseHourly * Math.max(100, venue.peakMultiplierPct)) / 100);
      effectiveHalfHour = Math.round((effectiveHourly / Math.max(1, baseHourly)) * baseHalfHour);
    }

    return {
      hourlyRatePaise: effectiveHourly,
      halfHourRatePaise: effectiveHalfHour,
      extraControllerPaise:
        station.extraControllerPaise > 0
          ? station.extraControllerPaise
          : venue.extraControllerRatePaise,
      perPlayerPricing: station.perPlayerPricing,
      rateTier: isWeekend ? 'weekend' : isPeak ? 'peak' : 'standard',
    };
  }

  async getRateConfig(principal: CenterPrincipal) {
    const rules = await this.prisma.rateRule.findMany({
      where: { venueId: principal.venueId },
      orderBy: { stationType: 'asc' },
    });
    return {
      venuePricing: {
        billingRule: principal.venue.billingRule,
        graceMinutes: principal.venue.graceMinutes,
        peakStartHour: principal.venue.peakStartHour,
        peakEndHour: principal.venue.peakEndHour,
        peakMultiplierPct: principal.venue.peakMultiplierPct,
        weekendMultiplierPct: principal.venue.weekendMultiplierPct,
        pauseBillingMode: principal.venue.pauseBillingMode,
        extraControllerRatePaise: principal.venue.extraControllerRatePaise,
        hasManagerPin: Boolean(principal.venue.managerPinHash),
      },
      rules,
    };
  }

  async saveRateConfig(body: unknown, principal: CenterPrincipal) {
    this.access.assertAuthorizedManager(principal);

    const input = body as {
      stationType?: string;
      halfHourRatePaise?: number;
      hourlyRatePaise?: number;
      peakHourlyPaise?: number | null;
      weekendHourlyPaise?: number | null;
      extraControllerPaise?: number;
      perPlayerPricing?: boolean;
      graceMinutes?: number;
      roundingMode?: string;
      pausePolicy?: string;
      gamePrices?: unknown;
      venuePolicy?: {
        billingRule?: string;
        graceMinutes?: number;
        peakStartHour?: number;
        peakEndHour?: number;
        peakMultiplierPct?: number;
        weekendMultiplierPct?: number;
        pauseBillingMode?: string;
        extraControllerRatePaise?: number;
        managerPin?: string;
      };
    };

    const gamePrices = input.gamePrices === undefined ? [] : cleanGamePrices(input.gamePrices);
    if (gamePrices.length > 0) {
      // Running sessions keep the price they started with; only new sessions use these.
      await this.prisma.$transaction(
        gamePrices.map((g) =>
          this.prisma.station.updateMany({
            where: { venueId: principal.venueId, stationType: g.stationType },
            data: {
              hourlyRatePaise: g.hour,
              halfHourRatePaise: g.half,
              hourlyRateInr: Math.round(g.hour / 100),
              halfHourRateInr: Math.round(g.half / 100),
              peakHourlyPaise: null,
              weekendHourlyPaise: null,
              perPlayerPricing: false,
              playerPriceTable: g.table ?? Prisma.DbNull,
            },
          }),
        ),
      );
    }

    if (input.venuePolicy) {
      const vp = input.venuePolicy;
      const venueUpdate: Record<string, unknown> = {};
      if (vp.billingRule && ['slab_30m', 'slab_15m', 'pro_rata'].includes(vp.billingRule)) {
        venueUpdate.billingRule = vp.billingRule;
      }
      if (typeof vp.graceMinutes === 'number') {
        venueUpdate.graceMinutes = Math.max(0, Math.min(20, Math.round(vp.graceMinutes)));
      }
      if (typeof vp.peakStartHour === 'number') {
        venueUpdate.peakStartHour = Math.max(0, Math.min(23, Math.round(vp.peakStartHour)));
      }
      if (typeof vp.peakEndHour === 'number') {
        venueUpdate.peakEndHour = Math.max(0, Math.min(23, Math.round(vp.peakEndHour)));
      }
      if (typeof vp.peakMultiplierPct === 'number') {
        venueUpdate.peakMultiplierPct = Math.max(100, Math.min(300, Math.round(vp.peakMultiplierPct)));
      }
      if (typeof vp.weekendMultiplierPct === 'number') {
        venueUpdate.weekendMultiplierPct = Math.max(100, Math.min(300, Math.round(vp.weekendMultiplierPct)));
      }
      if (
        vp.pauseBillingMode &&
        ['exclude', 'charge_after_15m', 'include'].includes(vp.pauseBillingMode)
      ) {
        venueUpdate.pauseBillingMode = vp.pauseBillingMode;
      }
      if (typeof vp.extraControllerRatePaise === 'number') {
        venueUpdate.extraControllerRatePaise = Math.max(0, Math.round(vp.extraControllerRatePaise));
      }
      if (typeof vp.managerPin === 'string' && vp.managerPin.trim().length >= 4) {
        venueUpdate.managerPinHash = await hashPassword(vp.managerPin.trim());
      }

      if (Object.keys(venueUpdate).length > 0) {
        await this.prisma.venue.update({
          where: { id: principal.venueId },
          data: venueUpdate,
        });
      }
    }

    if (input.stationType?.trim()) {
      const stationType = input.stationType.trim().slice(0, 40);
      const halfHourPaise = Math.max(100, Math.round(Number(input.halfHourRatePaise) || 12000));
      const hourlyPaise = Math.max(100, Math.round(Number(input.hourlyRatePaise) || 20000));
      const extraControllerPaise = Math.max(0, Math.round(Number(input.extraControllerPaise) || 5000));
      const graceMinutes = Math.max(0, Math.min(20, Math.round(Number(input.graceMinutes) || 5)));
      const roundingMode = ['slab_30m', 'slab_15m', 'pro_rata'].includes(input.roundingMode || '')
        ? String(input.roundingMode)
        : 'slab_30m';

      await this.prisma.rateRule.upsert({
        where: {
          venueId_stationType: {
            venueId: principal.venueId,
            stationType,
          },
        },
        update: {
          halfHourRatePaise: halfHourPaise,
          hourlyRatePaise: hourlyPaise,
          peakHourlyPaise: input.peakHourlyPaise ?? null,
          weekendHourlyPaise: input.weekendHourlyPaise ?? null,
          extraControllerPaise,
          perPlayerPricing: Boolean(input.perPlayerPricing),
          graceMinutes,
          roundingMode,
          pausePolicy: input.pausePolicy || 'exclude',
        },
        create: {
          venueId: principal.venueId,
          stationType,
          halfHourRatePaise: halfHourPaise,
          hourlyRatePaise: hourlyPaise,
          peakHourlyPaise: input.peakHourlyPaise ?? null,
          weekendHourlyPaise: input.weekendHourlyPaise ?? null,
          extraControllerPaise,
          perPlayerPricing: Boolean(input.perPlayerPricing),
          graceMinutes,
          roundingMode,
          pausePolicy: input.pausePolicy || 'exclude',
        },
      });
    }

    await this.audit.record({
      actorEmail: principal.email,
      actorRole: principal.canonicalRole,
      orgId: principal.orgId,
      venueId: principal.venueId,
      action: 'center.rate_config_updated',
      entityType: 'Venue',
      entityId: principal.venueId,
      details: `Updated rate policies / station type rules for "${principal.venue.name}".`,
    });

    const refreshed = await this.access.resolveCenterPrincipal(`Bearer ${'0'.repeat(64)}`).catch(() => principal);
    return this.getRateConfig(refreshed);
  }

  previewSampleRate(body: unknown) {
    const input = body as {
      hourlyRatePaise?: number;
      halfHourRatePaise?: number;
      billingRule?: string;
      graceMinutes?: number;
    };
    const hourlyRatePaise = Math.max(100, Math.round(Number(input.hourlyRatePaise) || 20000));
    const halfHourRatePaise = Math.max(100, Math.round(Number(input.halfHourRatePaise) || 12000));
    const billingRule = input.billingRule || 'slab_30m';
    const graceMinutes = Math.max(0, Math.round(Number(input.graceMinutes) || 0));
    const totalPaise = preview65MinuteRatePaise({
      hourlyRatePaise,
      halfHourRatePaise,
      billingRule,
      graceMinutes,
    });
    return {
      sampleMinutes: 65,
      totalPaise,
      totalInr: totalPaise / 100,
    };
  }
}
