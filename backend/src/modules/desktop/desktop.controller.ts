import { Prisma } from '@prisma/client';
import {
  Body,
  Controller,
  Post,
  UseGuards,
  ForbiddenException,
  ServiceUnavailableException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { sign, verify, createPrivateKey, createPublicKey } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import { CenterAuthGuard } from '../access/guards/access.guard';
import type { CenterPrincipal } from '../access/access.service';
import { CurrentCenterPrincipal } from '../access/decorators/access.decorators';
import { classify, decide, type CounterEvent } from './counter';

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
function signingKey() {
  const pem = process.env.DESKTOP_SIGNING_KEY;
  if (!pem) throw new ServiceUnavailableException('Offline signing is not configured');
  return createPrivateKey(Buffer.from(pem, 'base64'));
}

@Controller('v1/center-admin/desktop')
@UseGuards(CenterAuthGuard)
export class DesktopController {
  constructor(private readonly db: PrismaService) {}

  @Post('lease')
  async lease(@Body() body: { machine: string; version: string }, @CurrentCenterPrincipal() user: CenterPrincipal) {
    const key = signingKey();
    if (!uuid.test(body?.machine)) throw new BadRequestException();
    const venueId = user.venueId;
    if (user.venue.status === 'suspended' || (user.venue.pcCounterId && user.venue.pcCounterId !== body.machine))
      throw new ForbiddenException('Offline counter is not authorized for this center');
    const sub = await this.db.subscription.findUnique({ where: { orgId: user.orgId } });
    if (!sub || !['active', 'trial'].includes(sub.status)) throw new ForbiddenException();
    const issued = Date.now();
    const expires = sub.renewsAt.getTime();
    if (expires <= issued) throw new ForbiddenException('Membership renewal required');
    const machineId = venueId + ':' + body.machine;
    const device = await this.db.device.upsert({
      where: { machineId },
      create: {
        venueId,
        machineId,
        name: 'Windows ' + body.machine.slice(0, 8),
        appVersion: String(body.version).slice(0, 30),
      },
      update: { lastHeartbeatAt: new Date(), appVersion: String(body.version).slice(0, 30) },
    });
    if (device.venueId !== venueId || device.status === 'revoked') throw new ForbiddenException();
    const payload = JSON.stringify({
      venueId,
      adminId: user.adminId,
      machine: body.machine,
      issued,
      expires,
      protocol: 2,
    });
    return { payload, signature: sign(null, Buffer.from(payload), key).toString('base64') };
  }

  @Post('heartbeat')
  async heartbeat(
    @Body()
    body: {
      lease: { payload: string; signature: string };
      version: string;
      channel: string;
      pending: number;
      blocked: boolean;
      eventId?: string;
    },
    @CurrentCenterPrincipal() user: CenterPrincipal,
  ) {
    const lease = body?.lease;
    if (
      !lease?.payload ||
      !lease.signature ||
      !verify(
        null,
        Buffer.from(lease.payload),
        createPublicKey(signingKey()),
        Buffer.from(lease.signature, 'base64'),
      )
    )
      throw new ForbiddenException();
    const grant = JSON.parse(lease.payload);
    const venueId = user.venueId;
    if (
      grant.adminId !== user.adminId ||
      grant.venueId !== venueId ||
      user.venue.status === 'suspended' ||
      (user.venue.pcCounterId && user.venue.pcCounterId !== grant.machine)
    )
      throw new ForbiddenException();
    const machineId = venueId + ':' + grant.machine;
    const device = await this.db.device.findUnique({ where: { machineId } });
    if (!device || device.status === 'revoked' || device.venueId !== venueId) throw new ForbiddenException();
    const retry = device.lastSyncStatus === 'retry_requested';
    const pending = Math.max(0, Number(body.pending) || 0);
    const changed = await this.db.device.updateMany({
      where: { machineId, venueId, status: { not: 'revoked' }, lastSyncStatus: device.lastSyncStatus },
      data: {
        lastHeartbeatAt: new Date(),
        appVersion: String(body.version).slice(0, 30),
        status: 'healthy',
        lastSyncStatus: body.blocked ? 'unresolved_error' : pending ? 'pending' : 'ok',
        syncErrorMsg: pending
          ? pending + ' pending on counter' + (body.eventId && uuid.test(body.eventId) ? ' · ' + body.eventId : '')
          : null,
      },
    });
    if (!changed.count) throw new ConflictException('Device state changed');
    const release = await this.db.release.findFirst({
      where: { channel: body.channel === 'pilot' ? 'pilot' : 'stable', platform: 'windows_x64' },
      orderBy: { releasedAt: 'desc' },
      select: { version: true, checksumSha256: true, isPaused: true },
    });
    return { retry, release: release?.isPaused ? null : release };
  }

  @Post('sync')
  async sync(
    @Body() input: { lease: { payload: string; signature: string }; event: CounterEvent },
    @CurrentCenterPrincipal() user: CenterPrincipal,
  ) {
    const { lease, event: e } = input;
    if (
      !lease?.payload ||
      !lease.signature ||
      !verify(
        null,
        Buffer.from(lease.payload),
        createPublicKey(signingKey()),
        Buffer.from(lease.signature, 'base64'),
      )
    )
      throw new ForbiddenException();
    const grant = JSON.parse(lease.payload);
    const venueId = user.venueId;
    const time = Date.parse(e?.at);
    if (
      grant.venueId !== venueId ||
      grant.adminId !== user.adminId ||
      !Number.isFinite(time) ||
      time < grant.issued - 60000 ||
      time > grant.expires + 3 * 86400000 ||
      time > Date.now() + 60000
    )
      throw new ForbiddenException();
    if (!uuid.test(e.id) || typeof e.path !== 'string' || !e.body) throw new BadRequestException();
    const machineId = venueId + ':' + grant.machine;
    const idempotencyKey = 'counter:' + e.id;
    return this.db.$transaction(
      async (tx) => {
        const device = await tx.device.findUnique({ where: { machineId } });
        if (!device || device.venueId !== venueId || device.status === 'revoked') throw new ForbiddenException();
        const saved = await tx.offlineSyncLog.findUnique({ where: { idempotencyKey } });
        if (saved) {
          if (saved.pcId !== machineId || saved.venueId !== venueId) throw new ConflictException();
          return { id: e.id, duplicate: true };
        }
        let permission: string;
        try {
          permission = classify(e.path);
        } catch {
          throw new BadRequestException();
        }
        const [, id, productId] = e.path.split('/');
        const center = await tx.venue.findUniqueOrThrow({ where: { id: venueId } });
        if (center.status === 'suspended' || (center.pcCounterId && center.pcCounterId !== grant.machine))
          throw new ForbiddenException('Counter authorization has changed');
        const stationId = String(e.body.stationId ?? '');
        const session =
          permission === 'session:operate'
            ? await tx.session.findFirst({
                where: {
                  venueId,
                  ...(id === 'start' ? { stationId, status: { in: ['active', 'paused'] } } : { id }),
                },
                include: { billingSlip: { include: { items: true, payments: true } } },
              })
            : null;
        if (
          time > grant.expires &&
          (!session ||
            !/^sessions\/[\w-]+\/(resume|stop)$/.test(e.path) ||
            session.startedAt.getTime() > grant.expires)
        )
          throw new ForbiddenException();
        const station =
          permission === 'station:manage' && id
            ? await tx.station.findFirst({
                where: { id, venueId },
                include: { _count: { select: { sessions: true, bookings: true, equipmentIssues: true } } },
              })
            : permission === 'session:operate'
              ? await tx.station.findFirst({
                  where: { venueId, id: session?.stationId ?? stationId },
                })
              : null;
        const products = e.path === 'pos/shop-sale' ? await tx.product.findMany({ where: { venueId } }) : [];
        const bills =
          e.path === 'pos/group-bill' && Array.isArray(e.body.billIds)
            ? await tx.billingSlip.findMany({
                where: { venueId, id: { in: e.body.billIds.map(String) } },
                include: { items: true, payments: true },
              })
            : [];
        const bill =
          permission === 'billing:collect'
            ? await tx.billingSlip.findFirst({ where: { id, venueId }, include: { items: true, payments: true } })
            : null;
        const destination = e.path.endsWith('/transfer')
          ? await tx.station.findFirst({
              where: { id: String(e.body.targetStationId || ''), venueId, status: 'ready' },
            })
          : null;
        const stations =
          permission === 'floor_plan:edit' || permission === 'booking:operate'
            ? await tx.station.findMany({ where: { venueId } })
            : [];
        const phone = typeof e.body.phone === 'string' ? e.body.phone.trim().slice(0, 32) : '';
        const phoneTaken =
          e.path === 'players' && phone && !!(await tx.customerProfile.findFirst({ where: { venueId, phone } }));
        const customer =
          (permission === 'player:manage' || permission === 'booking:operate') && e.body.customerId
            ? await tx.customerProfile.findFirst({ where: { venueId, id: String(e.body.customerId) } })
            : null;
        const pass = e.path.startsWith('passes/')
          ? await tx.playerPass.findFirst({ where: { venueId, id } })
          : null;
        const bookings =
          permission === 'booking:operate'
            ? await tx.booking.findMany({
                where: {
                  venueId,
                  stationId: e.path === 'bookings' ? stationId : undefined,
                  id: e.path === 'bookings' ? undefined : id,
                },
              })
            : [];
        const product =
          e.path === 'inventory/products'
            ? e.body.id
              ? await tx.product.findFirst({ where: { venueId, id: String(e.body.id) } })
              : null
            : e.path.endsWith('/extras')
              ? await tx.product.findFirst({ where: { venueId, id: String(e.body.productId || '') } })
              : permission === 'inventory:manage'
                ? await tx.product.findFirst({ where: { id: productId, venueId } })
                : null;
        const shift = await tx.shift.findFirst({
          where: { venueId, status: 'open' },
          orderBy: { openedAt: 'desc' },
        });
        let change: Record<string, any>;
        try {
          change = decide(
            e,
            JSON.parse(
              JSON.stringify({
                center,
                admin: {
                  name: user.name,
                  role: user.role,
                  canonicalRole: user.canonicalRole,
                  email: user.email,
                  permissions: user.permissions,
                },
                shift,
                phoneTaken,
                customer,
                pass,
                bookings,
                stationUsed:
                  station &&
                  '_count' in station &&
                  Object.values(station._count as Record<string, number>).some((n) => n > 0),
                destination,
                products,
                bills,
                stations,
                station,
                session,
                bill,
                product,
                shiftId: shift?.id,
              }),
            ),
          );
        } catch (error) {
          throw new ConflictException((error as Error).message);
        }
        if (JSON.stringify(change.before ?? null) !== e.before)
          throw new ConflictException('Counter state changed. Review this item.');
        if (change.opened) await tx.shift.create({ data: change.opened });
        if (change.shiftPatch) {
          await tx.shift.update({ where: { id, venueId, status: 'open' }, data: change.shiftPatch });
          if (change.cashMovement) await tx.cashMovement.create({ data: change.cashMovement });
        }
        if (change.customer) await tx.customerProfile.create({ data: change.customer });
        if (change.pass) await tx.playerPass.create({ data: change.pass });
        if (change.passPatch) await tx.playerPass.update({ where: { id, venueId }, data: change.passPatch });
        if (change.newProduct) await tx.product.create({ data: change.newProduct });
        if (change.opening) await tx.stockMovement.create({ data: change.opening });
        if (change.productPatch)
          await tx.product.update({ where: { id: product!.id, venueId }, data: change.productPatch });
        if (change.booking) await tx.booking.create({ data: change.booking });
        if (change.bookingStatus)
          await tx.booking.update({ where: { id, venueId }, data: { status: change.bookingStatus } });
        if (change.floorPlan) {
          await tx.venue.update({ where: { id: venueId }, data: { floorPlan: change.floorPlan } });
          for (const p of change.placements)
            await tx.station.update({ where: { id: p.id, venueId }, data: p.data });
        }
        if (change.stationStatus)
          await tx.station.update({ where: { id, venueId }, data: { status: change.stationStatus } });
        if (change.removeStation) {
          await tx.station.delete({
            where: { id, venueId, sessions: { none: {} }, bookings: { none: {} }, equipmentIssues: { none: {} } },
          });
          await tx.venue.update({
            where: { id: venueId },
            data: { stationCount: await tx.station.count({ where: { venueId } }) },
          });
        }
        if (change.stationFields) {
          const data = change.stationFields;
          if (
            await tx.station.findFirst({
              where: {
                venueId,
                name: { equals: data.name, mode: 'insensitive' },
                ...(id ? { id: { not: id } } : {}),
              },
            })
          )
            throw new ConflictException('Station name already in use');
          if (!data.playerPriceTable) data.playerPriceTable = Prisma.DbNull;
          if (id) await tx.station.update({ where: { id, venueId }, data });
          else {
            await tx.station.create({ data: { ...data, id: e.id, venueId } });
            await tx.venue.update({
              where: { id: venueId },
              data: { stationCount: await tx.station.count({ where: { venueId } }) },
            });
          }
        }
        if (
          change.start &&
          (await tx.session.findFirst({ where: { venueId, stationId, startedAt: { gte: new Date(e.at) } } }))
        )
          throw new ConflictException('Another session was recorded for this station. Review before continuing.');
        if (change.start) await tx.session.create({ data: change.start });
        if (change.patch) await tx.session.update({ where: { id, venueId }, data: change.patch });
        if (change.destination) {
          await tx.station.update({ where: { id: station!.id, venueId }, data: { status: 'ready' } });
          await tx.station.update({
            where: { id: change.destination, venueId, status: 'ready' },
            data: { status: change.status },
          });
        } else if (change.status)
          await tx.station.update({ where: { id: station!.id, venueId }, data: { status: change.status } });
        if (change.draft) await tx.billingSlip.create({ data: change.draft });
        if (change.line) await tx.billLineItem.create({ data: change.line });
        if (change.invoice && session?.billingSlip) {
          const { id: billId, ...fields } = change.invoice;
          await tx.billingSlip.update({
            where: { id: billId, venueId },
            data: { ...fields, items: { create: change.items } },
          });
        } else if (change.invoice)
          await tx.billingSlip.create({ data: { ...change.invoice, items: { create: change.items } } });
        for (const sale of change.sales || []) {
          await tx.product.update({
            where: { id: sale.productId, venueId },
            data: { stockQty: { increment: sale.qtyDelta } },
          });
          await tx.stockMovement.create({ data: sale });
        }
        for (const source of change.merged || []) {
          await tx.counterPayment.updateMany({ where: { billId: source, venueId }, data: { billId: e.id } });
          await tx.billingSlip.update({
            where: { id: source, venueId },
            data: {
              paymentStatus: 'merged_into_group',
              paidPaise: 0,
              notes: 'Merged into group bill ' + change.invoice.slipNumber,
            },
          });
        }
        if (change.discount) await tx.billingSlip.update({ where: { id, venueId }, data: change.discount });
        if (change.discount || change.payments?.[0]?.isRefund) {
          await tx.auditEvent.create({
            data: {
              actorEmail: user.email,
              actorRole: user.canonicalRole ?? user.role,
              venueId,
              orgId: user.orgId,
              action: change.discount ? 'bill.discount_applied' : 'bill.refund_issued',
              entityType: 'BillingSlip',
              entityId: id,
              details: 'Offline counter ' + machineId + ' event ' + e.id,
              reason: String(e.body.reason).slice(0, 500),
            },
          });
        }
        if (change.payments) {
          if (e.drawerId !== (shift?.id ?? null)) throw new ConflictException('Drawer changed. Review payments.');
          if (change.settlement) await tx.billingSlip.update({ where: { id, venueId }, data: change.settlement });
          await tx.counterPayment.createMany({ data: change.payments });
          if (shift) {
            const sum = (method: string) =>
              change.payments.reduce(
                (n: number, p: any) =>
                  n + (p.paymentMethod === method ? (p.isRefund ? -p.amountPaise : p.amountPaise) : 0),
                0,
              );
            await tx.shift.update({
              where: { id: shift.id, status: 'open' },
              data: {
                currentCashPaise: { increment: sum('cash') },
                expectedCashPaise: { increment: sum('cash') },
                totalUpiPaise: { increment: sum('upi') },
                totalCardPaise: { increment: sum('card') },
                currentCash: { increment: Math.round(sum('cash') / 100) },
                totalUpi: { increment: Math.round(sum('upi') / 100) },
                totalCard: { increment: Math.round(sum('card') / 100) },
              },
            });
          }
        }
        if (change.payment) {
          await tx.billingSlip.update({ where: { id, venueId }, data: change.settlement });
          if (
            e.drawerId !== undefined
              ? e.drawerId !== (shift?.id ?? null)
              : change.payment.shiftId && change.payment.shiftId !== shift?.id
          )
            throw new ConflictException('Drawer changed. Review cash before replay.');
          change.payment.shiftId = shift?.id ?? null;
          await tx.counterPayment.create({ data: change.payment });
          if (shift) {
            const delta = change.payment.amountPaise;
            await tx.shift.update({
              where: { id: shift.id, status: 'open' },
              data: {
                currentCashPaise: { increment: delta },
                expectedCashPaise: { increment: delta },
                currentCash: { increment: Math.round(delta / 100) },
              },
            });
          }
        }
        if (change.expense) await tx.expense.create({ data: change.expense });
        if (change.movement) {
          await tx.product.update({
            where: { id: change.movement.productId, venueId },
            data: { stockQty: change.stockQty },
          });
          await tx.stockMovement.create({ data: change.movement });
        }
        await tx.auditEvent.create({
          data: {
            actorEmail: user.email,
            actorRole: user.canonicalRole ?? user.role,
            venueId,
            orgId: user.orgId,
            action: 'counter.synced',
            entityType: 'CounterEvent',
            entityId: e.id,
            details: e.path + ' on ' + machineId + ' at ' + e.at,
          },
        });
        await tx.offlineSyncLog.create({
          data: {
            venueId,
            pcId: machineId,
            actionType: e.path,
            idempotencyKey,
            payload: { at: e.at, actor: user.adminId },
          },
        });
        await tx.device.update({
          where: { machineId },
          data: { lastSyncStatus: 'ok', lastHeartbeatAt: new Date() },
        });
        await tx.venue.update({ where: { id: venueId }, data: { lastSyncAt: new Date() } });
        return { id: e.id };
      },
      { isolationLevel: 'Serializable', timeout: 20000 },
    );
  }
}
