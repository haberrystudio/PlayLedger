import { Body, Controller, Post, UseGuards, ForbiddenException, ServiceUnavailableException,
  BadRequestException, ConflictException } from '@nestjs/common';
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
    const expires = Math.min(issued + 7 * 86400000, sub.renewsAt.getTime());
    if (expires <= issued) throw new ForbiddenException('Membership renewal required');
    const machineId = venueId + ':' + body.machine;
    const device = await this.db.device.upsert({
      where: { machineId }, create: { venueId, machineId, name: 'Windows ' + body.machine.slice(0, 8),
        appVersion: String(body.version).slice(0, 30) },
      update: { lastHeartbeatAt: new Date(), appVersion: String(body.version).slice(0, 30) },
    });
    if (device.venueId !== venueId || device.status === 'revoked') throw new ForbiddenException();
    const payload = JSON.stringify({ venueId, adminId: user.adminId, machine: body.machine, issued, expires });
    return { payload, signature: sign(null, Buffer.from(payload), key).toString('base64') };
  }

  @Post('heartbeat')
  async heartbeat(@Body() body: {lease:{payload:string;signature:string}; version:string; channel:string; pending:number; blocked:boolean; eventId?:string},
    @CurrentCenterPrincipal() user: CenterPrincipal) {
    const lease = body?.lease;
    if (!lease?.payload || !lease.signature ||
      !verify(null,Buffer.from(lease.payload),createPublicKey(signingKey()),Buffer.from(lease.signature,'base64')))
      throw new ForbiddenException();
    const grant = JSON.parse(lease.payload);
    const venueId = user.venueId;
    if (grant.adminId !== user.adminId || grant.venueId !== venueId || user.venue.status === 'suspended' ||
      (user.venue.pcCounterId && user.venue.pcCounterId !== grant.machine)) throw new ForbiddenException();
    const machineId = venueId + ':' + grant.machine;
    const device = await this.db.device.findUnique({where:{machineId}});
    if (!device || device.status === 'revoked' || device.venueId !== venueId) throw new ForbiddenException();
    const retry = device.lastSyncStatus === 'retry_requested';
    const pending = Math.max(0,Number(body.pending)||0);
    const changed = await this.db.device.updateMany({
      where:{machineId,venueId,status:{not:'revoked'},lastSyncStatus:device.lastSyncStatus},
      data:{lastHeartbeatAt:new Date(),appVersion:String(body.version).slice(0,30),status:'healthy',
        lastSyncStatus:body.blocked?'unresolved_error':pending?'pending':'ok',
        syncErrorMsg:pending ? pending+' pending on counter'+(body.eventId && uuid.test(body.eventId)?' · '+body.eventId:'') : null},
    });
    if (!changed.count) throw new ConflictException('Device state changed');
    const release = await this.db.release.findFirst({where:{channel:body.channel==='pilot'?'pilot':'stable',platform:'windows_x64'},
      orderBy:{releasedAt:'desc'},select:{version:true,checksumSha256:true,isPaused:true}});
    return {retry,release:release?.isPaused?null:release};
  }

  @Post('sync')
  async sync(@Body() input: { lease: { payload: string; signature: string }; event: CounterEvent },
    @CurrentCenterPrincipal() user: CenterPrincipal) {
    const { lease, event: e } = input;
    if (!lease?.payload || !lease.signature || !verify(null, Buffer.from(lease.payload), createPublicKey(signingKey()),
      Buffer.from(lease.signature, 'base64'))) throw new ForbiddenException();
    const grant = JSON.parse(lease.payload);
    const venueId = user.venueId;
    const time = Date.parse(e?.at);
    if (grant.venueId !== venueId || grant.adminId !== user.adminId || !Number.isFinite(time) ||
        time < grant.issued - 60000 || time > grant.expires + 86400000 || time > Date.now() + 60000) throw new ForbiddenException();
    if (!uuid.test(e.id) || typeof e.path !== 'string' || !e.body) throw new BadRequestException();
    const machineId = venueId + ':' + grant.machine;
    const idempotencyKey = 'counter:' + e.id;
    return this.db.$transaction(async tx => {
      const device = await tx.device.findUnique({ where: { machineId } });
      if (!device || device.venueId !== venueId || device.status === 'revoked') throw new ForbiddenException();
      const saved = await tx.offlineSyncLog.findUnique({ where: { idempotencyKey } });
      if (saved) {
        if (saved.pcId !== machineId || saved.venueId !== venueId) throw new ConflictException();
        return { id: e.id, duplicate: true };
      }
      let permission: string;
      try { permission = classify(e.path); } catch { throw new BadRequestException(); }
      const [, id, productId] = e.path.split('/');
      const center = await tx.venue.findUniqueOrThrow({ where: { id: venueId } });
      if (center.status === 'suspended' || (center.pcCounterId && center.pcCounterId !== grant.machine))
        throw new ForbiddenException('Counter authorization has changed');
      const stationId = String(e.body.stationId ?? '');
      const session = permission === 'session:operate' ? await tx.session.findFirst({
        where: { venueId, ...(id === 'start' ? { stationId, status: { in: ['active','paused'] } } : { id }) },
        include: { billingSlip: true },
      }) : null;
      if (time > grant.expires && (!session || !/^sessions\/[\w-]+\/(resume|stop)$/.test(e.path) ||
        session.startedAt.getTime() > grant.expires)) throw new ForbiddenException();
      const station = permission === 'session:operate' ? await tx.station.findFirst({
        where: { venueId, id: session?.stationId ?? stationId },
      }) : null;
      const bill = permission === 'billing:collect' ? await tx.billingSlip.findFirst({ where: { id, venueId } }) : null;
      const product = permission === 'inventory:manage' ? await tx.product.findFirst({ where: { id: productId, venueId } }) : null;
      const shift = await tx.shift.findFirst({ where: { venueId, status: 'open' }, orderBy: { openedAt: 'desc' } });
      let change: Record<string, any>;
      try {
        change = decide(e, JSON.parse(JSON.stringify({ center, admin: { email: user.email, permissions: user.permissions },
          station, session, bill, product, shiftId: shift?.id })));
      } catch (error) {
        throw new ConflictException((error as Error).message);
      }
      if (JSON.stringify(change.before ?? null) !== e.before) throw new ConflictException('Counter state changed. Review this item.');
      if (change.start && await tx.session.findFirst({ where: { venueId, stationId, startedAt: { gte: new Date(e.at) } } }))
        throw new ConflictException('Another session was recorded for this station. Review before continuing.');
      if (change.start) await tx.session.create({ data: change.start });
      if (change.patch) await tx.session.update({ where: { id, venueId }, data: change.patch });
      if (change.status) await tx.station.update({ where: { id: station!.id, venueId }, data: { status: change.status } });
      if (change.invoice) await tx.billingSlip.create({ data: { ...change.invoice, items: { create: change.items } } });
      if (change.payment) {
        await tx.billingSlip.update({ where: { id, venueId }, data: change.settlement });
        if (e.drawerId !== undefined ? e.drawerId !== (shift?.id ?? null) :
            change.payment.shiftId && change.payment.shiftId !== shift?.id)
          throw new ConflictException('Drawer changed. Review cash before replay.');
        change.payment.shiftId = shift?.id ?? null;
        await tx.counterPayment.create({ data: change.payment });
        if (shift) {
          const delta = change.payment.amountPaise;
          await tx.shift.update({where:{id:shift.id,status:'open'},data:{
            currentCashPaise:{increment:delta},expectedCashPaise:{increment:delta},currentCash:{increment:Math.round(delta/100)},
          }});
        }
      }
      if (change.expense) await tx.expense.create({ data: change.expense });
      if (change.movement) {
        await tx.product.update({ where: { id: productId, venueId }, data: { stockQty: change.stockQty } });
        await tx.stockMovement.create({ data: change.movement });
      }
      await tx.auditEvent.create({data:{actorEmail:user.email,actorRole:user.canonicalRole ?? user.role,
        venueId,orgId:user.orgId,action:'counter.synced',entityType:'CounterEvent',entityId:e.id,
        details:e.path+' on '+machineId+' at '+e.at}});
      await tx.offlineSyncLog.create({ data: { venueId, pcId: machineId, actionType: e.path, idempotencyKey,
        payload: { at: e.at, actor: user.adminId } } });
      await tx.device.update({ where: { machineId }, data: { lastSyncStatus: 'ok', lastHeartbeatAt: new Date() } });
      await tx.venue.update({ where: { id: venueId }, data: { lastSyncAt: new Date() } });
      return { id: e.id };
    }, { isolationLevel: 'Serializable', timeout: 20000 });
  }
}
