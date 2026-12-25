import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { IdempotencyService } from '../../common/idempotency/idempotency.service';
import { OutboxService } from '../../common/outbox/outbox.service';
import { AccessService, type CenterPrincipal } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import { PricingService } from '../pricing/pricing.service';
import { hasPriceOption, priceRowFor } from '../pricing/player-price-table';
import {
  calculateSegmentBillingPaise,
  type RateSegmentInput,
} from '../pricing/billing';
import { cleanAdvance, recordTenders } from '../billing/tenders';

function toInrInt(paise: number) {
  return Math.round(paise / 100);
}

function newSlipNumber() {
  return `PL-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`;
}

interface PauseLogEntry {
  pausedAt: string;
  resumedAt?: string;
  durationSeconds?: number;
}

@Injectable()
export class SessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly pricing: PricingService,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly outbox: OutboxService,
  ) {}

  async getSessions(principal: CenterPrincipal) {
    return this.prisma.session.findMany({
      where: { venueId: principal.venueId },
      orderBy: { startedAt: 'desc' },
      take: 50,
      include: {
        station: { select: { id: true, name: true, stationType: true } },
        billingSlip: true,
      },
    });
  }

  async getSessionDetail(id: string, principal: CenterPrincipal) {
    const gameSession = await this.prisma.session.findUnique({
      where: { id },
      include: {
        station: true,
        billingSlip: { include: { items: true, payments: true } },
      },
    });
    if (!gameSession) throw new NotFoundException('Session not found');
    this.access.assertSameCenter(
      gameSession.venueId ?? gameSession.station.venueId,
      principal,
    );
    return gameSession;
  }

  async startSession(
    body: unknown,
    principal: CenterPrincipal,
    operationId?: string,
  ) {
    this.access.assertPermission(principal, 'session:operate');
    const venue = principal.venue;
    const venueId = principal.venueId;

    if (
      venue.status === 'suspended' ||
      venue.organization.status === 'suspended' ||
      venue.organization.subscription?.status === 'suspended'
    ) {
      throw new ForbiddenException(
        'Center or organization subscription is suspended. New sessions are blocked.',
      );
    }

    const input = (body || {}) as {
      stationId?: string;
      customerName?: string;
      customerPhone?: string;
      customerId?: string;
      bookingId?: string;
      groupName?: string;
      durationMinutes?: number;
      sessionMode?: string;
      playerCount?: number;
      controllersCheckedOut?: number;
      extraControllers?: number;
      sourceType?: string;
      startedMinutesAgo?: number;
      priceOption?: string;
      advancePayments?: unknown;
    };

    if (!input.stationId) {
      throw new BadRequestException('Please select a station.');
    }
    const startedMinutesAgo = Number(input.startedMinutesAgo ?? 0);
    if (!Number.isInteger(startedMinutesAgo) || startedMinutesAgo < 0 || startedMinutesAgo > 720) {
      throw new BadRequestException('A session can start at most 12 hours ago.');
    }
    const advance = cleanAdvance(input.advancePayments);
    const advancePaise = advance.reduce((sum, t) => sum + t.amountPaise, 0);
    if (advancePaise > 0) this.access.assertPermission(principal, 'billing:collect');

    return this.idempotency.execute({
      scopeKey: `venue:${venueId}:session:start`,
      operationId,
      payload: input,
      actorEmail: principal.email,
      venueId,
      run: async () => {
        const station = await this.prisma.station.findUnique({
          where: { id: input.stationId },
        });
        if (!station) throw new NotFoundException('Station not found.');
        this.access.assertSameCenter(station.venueId, principal);
        if (station.status === 'maintenance') {
          throw new BadRequestException('Station is currently under maintenance.');
        }

        const now = new Date(Date.now() - startedMinutesAgo * 60_000);
        const rateInfo = this.pricing.resolveStationRatesPaise(station, venue, now);

        if (startedMinutesAgo > 0) {
          const clash = await this.prisma.session.findFirst({
            where: { stationId: station.id, endedAt: { gt: now } },
            orderBy: { endedAt: 'desc' },
            select: { endedAt: true },
          });
          if (clash?.endedAt) {
            const ended = clash.endedAt.toLocaleTimeString('en-IN', {
              hour: 'numeric',
              minute: '2-digit',
              timeZone: 'Asia/Kolkata',
            });
            throw new BadRequestException(
              `The last game on ${station.name} ended at ${ended}. Choose a later start time.`,
            );
          }
        }

        const member = input.customerId
          ? await this.prisma.customerProfile.findFirst({
              where: { id: input.customerId, venueId },
              select: { id: true, name: true, phone: true },
            })
          : null;
        if (input.customerId && !member) throw new NotFoundException('Member not found.');

        const openShift = advancePaise
          ? await this.prisma.shift.findFirst({
              where: { venueId, status: 'open' },
              orderBy: { openedAt: 'desc' },
            })
          : null;
        const playerCount = Math.max(
          1,
          Math.min(12, Math.round(Number(input.playerCount) || 1)),
        );
        const extraControllers = Math.max(
          0,
          Math.min(8, Math.round(Number(input.extraControllers) || 0)),
        );
        const controllersCheckedOut = Math.max(
          1,
          Math.round(Number(input.controllersCheckedOut) || 1 + extraControllers),
        );
        const sessionMode = input.sessionMode === 'open' ? 'open' : 'countdown';
        const durationMinutes =
          sessionMode === 'open'
            ? 0
            : Math.max(
                15,
                Math.min(720, Math.round(Number(input.durationMinutes) || 60)),
              );

        const priceOption = String(input.priceOption ?? '').trim();
        if (priceOption && !hasPriceOption(station.playerPriceTable, priceOption)) {
          throw new BadRequestException(`${station.name} has no price for "${priceOption.slice(0, 30)}".`);
        }
        const tableRow = priceRowFor(station.playerPriceTable, playerCount, priceOption);

        const initialSegment: RateSegmentInput = {
          stationId: station.id,
          stationName: priceOption ? `${station.name}, ${priceOption}` : station.name,
          stationType: station.stationType,
          ...(priceOption ? { priceOption } : {}),
          startedAt: now.toISOString(),
          // A station with a price table charges the price for this many players, so the bill keeps that rate.
          hourlyRatePaise: tableRow ? tableRow.hour : rateInfo.hourlyRatePaise,
          halfHourRatePaise: tableRow ? tableRow.half : rateInfo.halfHourRatePaise,
          extraControllerPaise: rateInfo.extraControllerPaise,
          extraControllers,
          playerCount,
          perPlayerPricing: tableRow ? false : rateInfo.perPlayerPricing,
        };

        try {
          const created = await this.prisma.$transaction(async (tx) => {
            const lock = await tx.station.updateMany({
              where: {
                id: station.id,
                venueId,
                status: { in: ['ready', 'reserved'] },
              },
              data: { status: 'occupied' },
            });

            if (lock.count !== 1) {
              throw new ConflictException(
                `Station ${station.name} already has an active or paused session.`,
              );
            }

            const activeCheck = await tx.session.findFirst({
              where: {
                stationId: station.id,
                status: { in: ['active', 'paused'] },
              },
              select: { id: true },
            });
            if (activeCheck) {
              throw new ConflictException(
                `Station ${station.name} already has an active or paused session.`,
              );
            }

            const s = await tx.session.create({
              data: {
                venueId,
                stationId: station.id,
                customerId: member?.id ?? null,
                bookingId: input.bookingId || null,
                customerName:
                  member?.name || String(input.customerName ?? '').trim().slice(0, 80) || 'Walk-in Guest',
                customerPhone: input.customerPhone?.trim() || member?.phone || null,
                groupName: String(input.groupName ?? '').trim().slice(0, 60) || null,
                sessionMode,
                sourceType: input.sourceType || (input.bookingId ? 'booking' : 'walk_in'),
                playerCount,
                controllersCheckedOut,
                extraControllers,
                startedAt: now,
                durationMinutes,
                hourlyRateInr: toInrInt(initialSegment.hourlyRatePaise),
                halfHourRateInr: toInrInt(initialSegment.halfHourRatePaise),
                rateAmount: toInrInt(initialSegment.hourlyRatePaise),
                rateSegments: [initialSegment] as unknown as object,
                transferHistory: [],
                status: 'active',
              },
              include: {
                station: { select: { id: true, name: true, stationType: true } },
              },
            });

            if (input.bookingId) {
              await tx.booking.updateMany({
                where: { id: input.bookingId, venueId },
                data: { status: 'checked_in', sessionId: s.id },
              });
            }

            // The advance is real money received now, so it is saved as a payment on the session's open bill.
            if (advancePaise > 0) {
              const bill = await tx.billingSlip.create({
                data: {
                  slipNumber: newSlipNumber(),
                  venueId,
                  sessionId: s.id,
                  customerId: s.customerId,
                  shiftId: openShift?.id || null,
                  billType: 'session',
                  stationName: station.name,
                  stationType: station.stationType,
                  customerName: s.customerName,
                  startedAt: now,
                  endedAt: now,
                  paidPaise: advancePaise,
                  paymentStatus: 'draft_open',
                  issuedBy: principal.email,
                },
              });
              const saved = await recordTenders(tx, {
                venueId,
                billId: bill.id,
                shiftId: openShift?.id || null,
                collectedBy: principal.email,
                tenders: advance,
              });
              await tx.billingSlip.update({
                where: { id: bill.id },
                data: { paymentMethod: saved.paymentMethod },
              });
            }

            await this.audit.record(
              {
                actorEmail: principal.email,
                actorRole: principal.canonicalRole,
                orgId: principal.orgId,
                venueId,
                action: 'session.started',
                entityType: 'Session',
                entityId: s.id,
                details: `Started ${sessionMode} session on ${station.name} for "${s.customerName}" (${playerCount} players, ${extraControllers} extra controllers).${startedMinutesAgo ? ` Start time set ${startedMinutesAgo} min earlier.` : ''}${advancePaise ? ` Advance ₹${(advancePaise / 100).toFixed(2)} [${advance.map((t) => t.method).join('+')}].` : ''}`,
              },
              tx,
            );

            return s;
          });

          return created;
        } catch (err: any) {
          if (err?.code === 'P2002') {
            throw new ConflictException(
              `Station ${station.name} already has an active or paused session.`,
            );
          }
          throw err;
        }
      },
    });
  }

  async extendSession(sessionId: string, body: unknown, principal: CenterPrincipal) {
    this.access.assertPermission(principal, 'session:operate');
    const input = body as { addMinutes?: number };
    const addMinutes = Math.max(
      15,
      Math.min(240, Math.round(Number(input.addMinutes) || 30)),
    );

    const existing = await this.prisma.session.findUnique({
      where: { id: sessionId },
    });
    if (!existing) throw new NotFoundException('Session not found.');
    this.access.assertSameCenter(existing.venueId, principal);
    if (existing.status === 'completed') {
      throw new BadRequestException('Cannot extend a completed session.');
    }

    return this.prisma.session.update({
      where: { id: sessionId },
      data: {
        sessionMode: 'countdown',
        durationMinutes: existing.durationMinutes + addMinutes,
      },
    });
  }

  /** Take pieces of a product off a running session's bill, newest first, and put them back in stock. */
  private async takeOffProduct(
    tx: Prisma.TransactionClient,
    session: { id: string; station: { name: string } },
    productId: string,
    quantity: number | undefined,
    principal: CenterPrincipal,
  ) {
    const venueId = principal.venueId;
    const bill = await tx.billingSlip.findUnique({ where: { sessionId: session.id } });
    if (!bill) return;
    if (bill.paymentStatus !== 'draft_open') {
      throw new BadRequestException('This bill is already made, so items cannot be taken off here.');
    }
    const lines = await tx.billLineItem.findMany({
      where: { billId: bill.id, itemType: 'product', productId },
      orderBy: { createdAt: 'desc' },
    });

    let left = Math.max(1, Math.min(50, Math.round(Number(quantity) || 1)));
    let restock = 0;
    for (const line of lines) {
      if (left === 0) break;
      const off = Math.min(left, line.quantity);
      // Matching on the quantity just read stops two counters from taking off the same piece.
      const same = { id: line.id, quantity: line.quantity };
      const changed =
        off === line.quantity
          ? await tx.billLineItem.deleteMany({ where: same })
          : await tx.billLineItem.updateMany({
              where: same,
              data: { quantity: line.quantity - off, totalPaise: line.unitPricePaise * (line.quantity - off) },
            });
      if (changed.count !== 1) throw new ConflictException('This bill was just changed. Please try again.');
      left -= off;
      if (line.stockDeducted) restock += off;
    }
    if (restock === 0) return;

    await tx.product.updateMany({
      where: { id: productId, venueId },
      data: { stockQty: { increment: restock } },
    });
    await tx.stockMovement.create({
      data: {
        venueId,
        productId,
        movementType: 'return',
        qtyDelta: restock,
        reason: `Taken off session on ${session.station.name}`,
        referenceId: session.id,
        actorEmail: principal.email,
      },
    });
  }

  async addSessionExtra(sessionId: string, body: unknown, principal: CenterPrincipal) {
    this.access.assertPermission(principal, 'session:operate');
    const venueId = principal.venueId;
    const input = body as {
      extraControllersDelta?: number;
      productId?: string;
      removeProductId?: string;
      quantity?: number;
    };

    const existing = await this.prisma.session.findUnique({
      where: { id: sessionId },
      include: { station: true },
    });
    if (!existing) throw new NotFoundException('Session not found.');
    this.access.assertSameCenter(existing.venueId, principal);
    if (existing.status === 'completed') {
      throw new BadRequestException(
        'Session already ended. Add items directly to its bill.',
      );
    }

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      if (
        typeof input.extraControllersDelta === 'number' &&
        input.extraControllersDelta !== 0
      ) {
        const delta = Math.round(input.extraControllersDelta);
        const nextExtra = Math.max(0, existing.extraControllers + delta);
        const segments = Array.isArray(existing.rateSegments)
          ? ([...(existing.rateSegments as unknown as RateSegmentInput[])] as RateSegmentInput[])
          : [];
        if (segments.length > 0) {
          segments[segments.length - 1] = {
            ...segments[segments.length - 1],
            extraControllers: nextExtra,
          };
        }
        await tx.session.update({
          where: { id: sessionId },
          data: {
            extraControllers: nextExtra,
            controllersCheckedOut: Math.max(
              1,
              existing.controllersCheckedOut + delta,
            ),
            rateSegments: segments as unknown as object,
          },
        });
      }

      if (input.productId) {
        const qty = Math.max(
          1,
          Math.min(50, Math.round(Number(input.quantity) || 1)),
        );
        const product = await tx.product.findUnique({
          where: { id: input.productId },
        });
        if (!product || product.venueId !== venueId) {
          throw new NotFoundException('Inventory product not found.');
        }

        const dec = await tx.product.updateMany({
          where: { id: product.id, venueId, stockQty: { gte: qty } },
          data: { stockQty: { decrement: qty } },
        });
        if (dec.count !== 1) {
          throw new BadRequestException(`Insufficient stock for ${product.name}.`);
        }

        await tx.stockMovement.create({
          data: {
            venueId,
            productId: product.id,
            movementType: 'sale',
            qtyDelta: -qty,
            reason: `Added to session on ${existing.station.name}`,
            referenceId: existing.id,
            actorEmail: principal.email,
          },
        });

        let bill = await tx.billingSlip.findUnique({
          where: { sessionId: existing.id },
        });
        if (!bill) {
          bill = await tx.billingSlip.create({
            data: {
              slipNumber: newSlipNumber(),
              venueId,
              sessionId: existing.id,
              customerId: existing.customerId,
              billType: 'session',
              stationName: existing.station.name,
              stationType: existing.station.stationType,
              customerName: existing.customerName,
              startedAt: existing.startedAt,
              endedAt: now,
              paymentStatus: 'draft_open',
              issuedBy: principal.email,
            },
          });
        }

        await tx.billLineItem.create({
          data: {
            billId: bill.id,
            itemType: 'product',
            productId: product.id,
            description: product.name,
            quantity: qty,
            unitPricePaise: product.pricePaise,
            totalPaise: product.pricePaise * qty,
            stockDeducted: true,
          },
        });
      }

      if (input.removeProductId) {
        await this.takeOffProduct(tx, existing, input.removeProductId, input.quantity, principal);
      }

      return tx.session.findUnique({
        where: { id: sessionId },
        include: {
          station: true,
          billingSlip: { include: { items: true, payments: true } },
        },
      });
    });
  }

  async transferStation(
    sessionId: string,
    body: unknown,
    principal: CenterPrincipal,
    operationId?: string,
  ) {
    this.access.assertPermission(principal, 'session:operate');
    const venueId = principal.venueId;
    const input = (body || {}) as {
      targetStationId?: string;
      previewOnly?: boolean;
    };

    if (!input.targetStationId) {
      throw new BadRequestException('Target station ID is required.');
    }

    if (input.previewOnly) {
      const [existing, target] = await Promise.all([
        this.prisma.session.findUnique({
          where: { id: sessionId },
          include: { station: true },
        }),
        this.prisma.station.findUnique({ where: { id: input.targetStationId } }),
      ]);
      if (!existing) throw new NotFoundException('Session not found.');
      if (!target) throw new NotFoundException('Target station not found.');
      this.access.assertSameCenter(existing.venueId, principal);
      this.access.assertSameCenter(target.venueId, principal);
      if (existing.status === 'completed') {
        throw new BadRequestException('Cannot transfer a completed session.');
      }
      if (existing.stationId === target.id) {
        throw new BadRequestException('Player is already on this station.');
      }
      const targetRates = this.pricing.resolveStationRatesPaise(
        target,
        principal.venue,
      );
      return {
        preview: true,
        fromStation: existing.station.name,
        toStation: target.name,
        toStationType: target.stationType,
        currentHourlyPaise: existing.hourlyRateInr * 100,
        newHourlyPaise: targetRates.hourlyRatePaise,
        newHalfHourPaise: targetRates.halfHourRatePaise,
      };
    }

    return this.idempotency.execute({
      scopeKey: `venue:${venueId}:session:${sessionId}:transfer`,
      operationId,
      payload: input,
      actorEmail: principal.email,
      venueId,
      run: async () => {
        const [existing, target] = await Promise.all([
          this.prisma.session.findUnique({
            where: { id: sessionId },
            include: { station: true },
          }),
          this.prisma.station.findUnique({
            where: { id: input.targetStationId },
          }),
        ]);

        if (!existing) throw new NotFoundException('Session not found.');
        if (!target) throw new NotFoundException('Target station not found.');
        this.access.assertSameCenter(existing.venueId, principal);
        this.access.assertSameCenter(target.venueId, principal);

        if (existing.status === 'completed') {
          throw new BadRequestException('Cannot transfer a completed session.');
        }
        if (existing.stationId === target.id) {
          throw new BadRequestException('Player is already on this station.');
        }

        const normalRates = this.pricing.resolveStationRatesPaise(
          target,
          principal.venue,
        );
        // The new station may have its own price for this many players.
        // A choice such as "With VR" moves along when the new station has it too.
        const option = (Array.isArray(existing.rateSegments) ? (existing.rateSegments as unknown as RateSegmentInput[]) : []).at(-1)?.priceOption ?? '';
        const targetRow = priceRowFor(target.playerPriceTable, existing.playerCount, option);
        const targetRates = targetRow
          ? { ...normalRates, hourlyRatePaise: targetRow.hour, halfHourRatePaise: targetRow.half, perPlayerPricing: false }
          : normalRates;
        const now = new Date();
        const targetNextStatus = existing.status === 'paused' ? 'paused' : 'occupied';

        const updated = await this.prisma.$transaction(async (tx) => {
          // Lock the source session first via conditional update check to serialize competing transfers on the same session
          const claimTarget = await tx.station.updateMany({
            where: { id: target.id, venueId, status: 'ready' },
            data: { status: targetNextStatus },
          });
          if (claimTarget.count !== 1) {
            throw new ConflictException(
              `Target station ${target.name} is not available.`,
            );
          }

          const segments = Array.isArray(existing.rateSegments)
            ? ([...(existing.rateSegments as unknown as RateSegmentInput[])] as RateSegmentInput[])
            : [
                {
                  stationId: existing.stationId,
                  stationName: existing.station.name,
                  stationType: existing.station.stationType,
                  startedAt: existing.startedAt.toISOString(),
                  hourlyRatePaise: existing.hourlyRateInr * 100,
                  halfHourRatePaise: existing.halfHourRateInr * 100,
                  extraControllerPaise: principal.venue.extraControllerRatePaise,
                  extraControllers: existing.extraControllers,
                  playerCount: existing.playerCount,
                  perPlayerPricing: existing.station.perPlayerPricing,
                },
              ];

          const openSeg = segments[segments.length - 1];
          const sameCharge =
            openSeg &&
            openSeg.hourlyRatePaise === targetRates.hourlyRatePaise &&
            openSeg.halfHourRatePaise === targetRates.halfHourRatePaise &&
            Boolean(openSeg.perPlayerPricing) === targetRates.perPlayerPricing &&
            (openSeg.extraControllerPaise ?? 0) === targetRates.extraControllerPaise;
          if (sameCharge) {
            // Same price on the new station: one running time, so a swap never charges a second minimum.
            segments[segments.length - 1] = {
              ...openSeg,
              stationId: target.id,
              stationName: `${openSeg.stationName} → ${target.name}`,
              stationType: target.stationType,
            };
          } else {
            if (openSeg) {
              // Played time on the old station: all time so far, less pauses and earlier stations.
              const openPauseMs = existing.pausedAt ? now.getTime() - existing.pausedAt.getTime() : 0;
              const playedSec = Math.floor(
                (now.getTime() - existing.startedAt.getTime() - openPauseMs) / 1000 - existing.totalPausedSeconds,
              );
              const earlierSec = (segments.slice(0, -1) as RateSegmentInput[]).reduce((sum, s) => sum + (s.activeSeconds ?? 0), 0);
              segments[segments.length - 1] = {
                ...openSeg,
                endedAt: now.toISOString(),
                activeSeconds: Math.max(0, playedSec - earlierSec),
              };
            }
            segments.push({
              stationId: target.id,
              stationName: target.name,
              stationType: target.stationType,
              startedAt: now.toISOString(),
              hourlyRatePaise: targetRates.hourlyRatePaise,
              halfHourRatePaise: targetRates.halfHourRatePaise,
              extraControllerPaise: targetRates.extraControllerPaise,
              extraControllers: existing.extraControllers,
              playerCount: existing.playerCount,
              perPlayerPricing: targetRates.perPlayerPricing,
              ...(option && hasPriceOption(target.playerPriceTable, option) ? { priceOption: option } : {}),
            });
          }

          const transfers = Array.isArray(existing.transferHistory)
            ? [...(existing.transferHistory as object[])]
            : [];
          transfers.push({
            at: now.toISOString(),
            fromStationId: existing.stationId,
            fromStationName: existing.station.name,
            toStationId: target.id,
            toStationName: target.name,
            newHourlyPaise: targetRates.hourlyRatePaise,
          });

          // Conditional CAS update guarantees competing transfers on the same session lose cleanly
          const cas = await tx.session.updateMany({
            where: {
              id: existing.id,
              stationId: existing.stationId,
              status: { in: ['active', 'paused'] },
            },
            data: {
              stationId: target.id,
              hourlyRateInr: toInrInt(targetRates.hourlyRatePaise),
              halfHourRateInr: toInrInt(targetRates.halfHourRatePaise),
              rateSegments: segments as unknown as object,
              transferHistory: transfers as unknown as object,
            },
          });
          if (cas.count !== 1) {
            throw new ConflictException(
              'Session was already modified or transferred concurrently.',
            );
          }

          await tx.station.update({
            where: { id: existing.stationId },
            data: { status: 'ready' },
          });

          await this.audit.record(
            {
              actorEmail: principal.email,
              actorRole: principal.canonicalRole,
              orgId: principal.orgId,
              venueId,
              action: 'session.station_transferred',
              entityType: 'Session',
              entityId: existing.id,
              details: `Moved "${existing.customerName}" from ${existing.station.name} to ${target.name} (previous time retained at original rate).`,
            },
            tx,
          );

          return tx.session.findUnique({
            where: { id: existing.id },
            include: { station: true },
          });
        });

        return updated;
      },
    });
  }

  async pauseSession(
    id: string,
    principal: CenterPrincipal,
    operationId?: string,
  ) {
    this.access.assertPermission(principal, 'session:operate');
    return this.idempotency.execute({
      scopeKey: `venue:${principal.venueId}:session:${id}:pause`,
      operationId,
      payload: { id, action: 'pause' },
      actorEmail: principal.email,
      venueId: principal.venueId,
      run: async () => {
        const gameSession = await this.prisma.session.findUnique({
          where: { id },
          include: { station: true },
        });
        if (!gameSession) throw new NotFoundException('Session not found');
        this.access.assertSameCenter(
          gameSession.venueId ?? gameSession.station.venueId,
          principal,
        );
        if (gameSession.status !== 'active') {
          throw new ConflictException(
            'Only an active running session can be paused.',
          );
        }

        const now = new Date();
        const existingLogs = Array.isArray(gameSession.pauseLogs)
          ? (gameSession.pauseLogs as unknown as PauseLogEntry[])
          : [];
        const nextLogs: PauseLogEntry[] = [
          ...existingLogs,
          { pausedAt: now.toISOString() },
        ];

        const [updated] = await this.prisma.$transaction([
          this.prisma.session.update({
            where: { id },
            data: {
              status: 'paused',
              pausedAt: now,
              pauseLogs: nextLogs as unknown as object,
            },
            include: { station: true },
          }),
          this.prisma.station.update({
            where: { id: gameSession.stationId },
            data: { status: 'paused' },
          }),
        ]);
        return updated;
      },
    });
  }

  async resumeSession(
    id: string,
    principal: CenterPrincipal,
    operationId?: string,
  ) {
    this.access.assertPermission(principal, 'session:operate');
    return this.idempotency.execute({
      scopeKey: `venue:${principal.venueId}:session:${id}:resume`,
      operationId,
      payload: { id, action: 'resume' },
      actorEmail: principal.email,
      venueId: principal.venueId,
      run: async () => {
        const gameSession = await this.prisma.session.findUnique({
          where: { id },
          include: { station: true },
        });
        if (!gameSession) throw new NotFoundException('Session not found');
        this.access.assertSameCenter(
          gameSession.venueId ?? gameSession.station.venueId,
          principal,
        );
        if (gameSession.status !== 'paused' || !gameSession.pausedAt) {
          throw new ConflictException('Session is not currently paused.');
        }

        const now = new Date();
        const addedPauseSec = Math.max(
          0,
          Math.floor((now.getTime() - gameSession.pausedAt.getTime()) / 1000),
        );
        const existingLogs = Array.isArray(gameSession.pauseLogs)
          ? ([...(gameSession.pauseLogs as unknown as PauseLogEntry[])] as PauseLogEntry[])
          : [];
        if (existingLogs.length > 0 && !existingLogs[existingLogs.length - 1].resumedAt) {
          existingLogs[existingLogs.length - 1] = {
            ...existingLogs[existingLogs.length - 1],
            resumedAt: now.toISOString(),
            durationSeconds: addedPauseSec,
          };
        }

        const [updated] = await this.prisma.$transaction([
          this.prisma.session.update({
            where: { id },
            data: {
              status: 'active',
              pausedAt: null,
              totalPausedSeconds: gameSession.totalPausedSeconds + addedPauseSec,
              pauseLogs: existingLogs as unknown as object,
            },
            include: { station: true },
          }),
          this.prisma.station.update({
            where: { id: gameSession.stationId },
            data: { status: 'occupied' },
          }),
        ]);
        return updated;
      },
    });
  }

  async endPlayAndIssueBill(
    sessionId: string,
    principal: CenterPrincipal,
    operationId?: string,
  ) {
    this.access.assertPermission(principal, 'session:operate');
    const venueId = principal.venueId;

    return this.idempotency.execute({
      scopeKey: `venue:${venueId}:session:${sessionId}:end`,
      operationId,
      payload: { sessionId, action: 'stop' },
      actorEmail: principal.email,
      venueId,
      run: async () => {
        const existing = await this.prisma.session.findUnique({
          where: { id: sessionId },
          include: {
            station: true,
            venue: true,
            billingSlip: { include: { items: true, payments: true } },
          },
        });
        if (!existing) throw new NotFoundException('Session not found.');
        this.access.assertSameCenter(existing.venueId, principal);

        if (existing.status === 'completed' && existing.billingSlip) {
          return { session: existing, billingSlip: existing.billingSlip };
        }

        const endedAt = new Date();
        const rawSegments = Array.isArray(existing.rateSegments)
          ? ([...(existing.rateSegments as unknown as RateSegmentInput[])] as RateSegmentInput[])
          : [];
        const segments: RateSegmentInput[] =
          rawSegments.length > 0
            ? rawSegments
            : [
                {
                  stationId: existing.stationId,
                  stationName: existing.station.name,
                  stationType: existing.station.stationType,
                  startedAt: existing.startedAt.toISOString(),
                  hourlyRatePaise: existing.hourlyRateInr * 100,
                  halfHourRatePaise: existing.halfHourRateInr * 100,
                  extraControllerPaise: principal.venue.extraControllerRatePaise,
                  extraControllers: existing.extraControllers,
                  playerCount: existing.playerCount,
                  perPlayerPricing: existing.station.perPlayerPricing,
                },
              ];

        const billing = calculateSegmentBillingPaise({
          segments,
          startedAt: existing.startedAt,
          endedAt,
          totalPausedSeconds: existing.totalPausedSeconds,
          pausedAt: existing.pausedAt,
          billingRule: existing.venue?.billingRule || principal.venue.billingRule,
          graceMinutes: principal.venue.graceMinutes,
          pauseBillingMode: principal.venue.pauseBillingMode,
          taxRatePercent: existing.venue?.taxRatePercent ?? principal.venue.taxRatePercent,
        });

        const shopItemsPaise = (existing.billingSlip?.items || []).reduce(
          (sum, i) => sum + i.totalPaise,
          0,
        );

        let depositAppliedPaise = 0;
        if (existing.bookingId) {
          const booking = await this.prisma.booking.findUnique({
            where: { id: existing.bookingId },
            select: { depositPaise: true },
          });
          depositAppliedPaise = booking?.depositPaise ?? 0;
        }

        const subtotalPaise =
          billing.playSubtotalPaise + billing.controllerSubtotalPaise + shopItemsPaise;
        const taxPaise = Math.round(
          (subtotalPaise * Math.max(0, principal.venue.taxRatePercent)) / 100,
        );
        const totalPaise = Math.max(0, subtotalPaise + taxPaise - depositAppliedPaise);
        // An advance taken at the start may cover part or all of the bill.
        const paidPaise = existing.billingSlip?.paidPaise ?? 0;
        const paymentStatus =
          paidPaise >= totalPaise ? 'paid' : paidPaise > 0 ? 'partial' : 'awaiting_payment';

        const openShift = await this.prisma.shift.findFirst({
          where: { venueId, status: 'open' },
          orderBy: { openedAt: 'desc' },
        });

        const result = await this.prisma.$transaction(async (tx) => {
          await tx.station.update({
            where: { id: existing.stationId },
            data: { status: 'ready' },
          });

          const updatedSession = await tx.session.update({
            where: { id: existing.id },
            data: {
              endedAt,
              pausedAt: null,
              totalPausedSeconds: billing.pausedSeconds,
              activeSeconds: billing.activeSeconds,
              billedAmountPaise: totalPaise,
              billedAmountInr: toInrInt(totalPaise),
              status: 'completed',
            },
          });

          let bill = existing.billingSlip;
          if (!bill) {
            bill = await tx.billingSlip.create({
              data: {
                slipNumber: newSlipNumber(),
                venueId,
                sessionId: existing.id,
                customerId: existing.customerId,
                shiftId: openShift?.id || null,
                billType: 'session',
                stationName: existing.station.name,
                stationType: existing.station.stationType,
                customerName: existing.customerName,
                startedAt: existing.startedAt,
                endedAt,
                wallSeconds: billing.wallSeconds,
                pausedSeconds: billing.pausedSeconds,
                activeSeconds: billing.activeSeconds,
                hourlyRateInr: existing.hourlyRateInr,
                halfHourRateInr: existing.halfHourRateInr,
                billingRule: principal.venue.billingRule,
                subtotalInr: toInrInt(subtotalPaise),
                taxInr: toInrInt(taxPaise),
                totalInr: toInrInt(totalPaise),
                subtotalPaise,
                taxPaise,
                depositAppliedPaise,
                totalPaise,
                paymentStatus: totalPaise === 0 ? 'paid' : 'awaiting_payment',
                paymentMethod: totalPaise === 0 ? 'deposit' : 'pending',
                issuedBy: principal.email,
                saleDate: existing.startedAt,
              },
              include: { items: true, payments: true },
            });
          } else {
            bill = await tx.billingSlip.update({
              where: { id: bill.id },
              data: {
                shiftId: openShift?.id || bill.shiftId,
                stationName: existing.station.name,
                stationType: existing.station.stationType,
                startedAt: existing.startedAt,
                endedAt,
                wallSeconds: billing.wallSeconds,
                pausedSeconds: billing.pausedSeconds,
                activeSeconds: billing.activeSeconds,
                // A bill opened earlier (for example when a drink was added) has no rates yet:
                // store the session's rates so the slip shows what the player was charged.
                hourlyRateInr: existing.hourlyRateInr,
                halfHourRateInr: existing.halfHourRateInr,
                billingRule: principal.venue.billingRule,
                subtotalInr: toInrInt(subtotalPaise),
                taxInr: toInrInt(taxPaise),
                totalInr: toInrInt(totalPaise),
                subtotalPaise,
                taxPaise,
                depositAppliedPaise,
                totalPaise,
                paymentStatus,
                ...(paymentStatus === 'paid' ? { paidAt: endedAt } : {}),
              },
              include: { items: true, payments: true },
            });
            // Fully covered by the advance: this is the moment the visit counts, as when a bill is collected.
            if (paymentStatus === 'paid' && paidPaise > 0 && existing.customerId) {
              await tx.customerProfile.update({
                where: { id: existing.customerId },
                data: {
                  visitCount: { increment: 1 },
                  loyaltyPoints: { increment: Math.floor(totalPaise / 10000) },
                },
              });
            }
          }

          if (billing.playSubtotalPaise > 0) {
            await tx.billLineItem.create({
              data: {
                billId: bill.id,
                itemType: 'play',
                description:
                  billing.segmentBreakdowns.length > 1
                    ? `Play Time (${billing.segmentBreakdowns.map((s) => s.stationName).join(' → ')})`
                    : `Play Time — ${billing.segmentBreakdowns[0]?.stationName ?? existing.station.name}`,
                quantity: 1,
                unitPricePaise: billing.playSubtotalPaise,
                totalPaise: billing.playSubtotalPaise,
                stockDeducted: true,
              },
            });
          }
          if (billing.controllerSubtotalPaise > 0) {
            await tx.billLineItem.create({
              data: {
                billId: bill.id,
                itemType: 'controller',
                description: `Extra Controllers (${existing.extraControllers})`,
                quantity: existing.extraControllers,
                unitPricePaise: billing.controllerSubtotalPaise,
                totalPaise: billing.controllerSubtotalPaise,
                stockDeducted: true,
              },
            });
          }

          await this.audit.record(
            {
              actorEmail: principal.email,
              actorRole: principal.canonicalRole,
              orgId: principal.orgId,
              venueId,
              action: 'session.ended_play',
              entityType: 'BillingSlip',
              entityId: bill.id,
              details: `Ended play on ${existing.station.name}. Station released. Bill ${bill.slipNumber} (₹${(totalPaise / 100).toFixed(2)}) ${paidPaise ? `with ₹${(paidPaise / 100).toFixed(2)} paid in advance` : 'awaiting payment'}.`,
            },
            tx,
          );

          await this.outbox.enqueue(tx, {
            orgId: principal.orgId,
            venueId,
            eventType: 'session.ended',
            aggregateType: 'BillingSlip',
            aggregateId: bill.id,
            payload: {
              sessionId: existing.id,
              billId: bill.id,
              slipNumber: bill.slipNumber,
              totalPaise,
              customerId: existing.customerId,
            },
          });

          // Read again: the play and controller lines were added after the bill was saved.
          const billingSlip = await tx.billingSlip.findUniqueOrThrow({ where: { id: bill.id }, include: { items: true, payments: true, session: { select: { rateSegments: true } } } });
          return { session: updatedSession, billingSlip };
        });

        return result;
      },
    });
  }
}
