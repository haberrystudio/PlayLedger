import {
  Body,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Controller,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import type { PlatformPrincipal } from '../access/access.service';
import { CurrentPlatformPrincipal } from '../access/decorators/access.decorators';
import { PlatformAuthGuard } from '../access/guards/access.guard';
import { OutboxService } from '../../common/outbox/outbox.service';
import { PlatformService } from './platform.service';

@Injectable()
class PlatformWriteGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const { method, platformPrincipal } = context.switchToHttp().getRequest<{
      method: string; platformPrincipal: PlatformPrincipal;
    }>();
    if (['GET', 'HEAD'].includes(method) || platformPrincipal.role === 'SYSTEM_ADMIN') return true;
    if (platformPrincipal.role === 'SUPPORT_L2' &&
        ['resolveDeviceSync', 'replayOutboxEvent'].includes(context.getHandler().name)) return true;
    throw new ForbiddenException('System administrator access required.');
  }
}

@Controller('v1/super-admin')
@UseGuards(PlatformAuthGuard, PlatformWriteGuard)
export class PlatformController {
  constructor(
    private readonly platform: PlatformService,
    private readonly outbox: OutboxService,
  ) {}

  @Get('overview')
  @Header('Cache-Control', 'no-store')
  overview(@CurrentPlatformPrincipal() actor: PlatformPrincipal) {
    return this.platform.overview(actor);
  }

  @Get('organizations')
  @Header('Cache-Control', 'no-store')
  getOrganizations() {
    return this.platform.getOrganizations();
  }

  @Post('organizations')
  @Header('Cache-Control', 'no-store')
  createOrganization(
    @Body() body: unknown,
    @CurrentPlatformPrincipal() actor: PlatformPrincipal,
  ) {
    return this.platform.createOrganization(body, actor);
  }

  @Patch('organizations/:id')
  @Header('Cache-Control', 'no-store')
  updateOrganization(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentPlatformPrincipal() actor: PlatformPrincipal,
  ) {
    return this.platform.updateOrganization(id, body, actor);
  }

  @Post('organizations/:orgId/venues')
  @Header('Cache-Control', 'no-store')
  createVenueForOrg(
    @Param('orgId') orgId: string,
    @Body() body: unknown,
    @CurrentPlatformPrincipal() actor: PlatformPrincipal,
  ) {
    return this.platform.createVenueForOrg(orgId, body, actor);
  }

  @Patch('venues/:id')
  @Header('Cache-Control', 'no-store')
  updateVenue(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentPlatformPrincipal() actor: PlatformPrincipal,
  ) {
    return this.platform.updateVenue(id, body, actor);
  }

  @Get('center-admins')
  @Header('Cache-Control', 'no-store')
  getCenterAdmins() {
    return this.platform.getCenterAdmins();
  }

  @Post('venues/:venueId/admins')
  @Header('Cache-Control', 'no-store')
  createCenterAdmin(
    @Param('venueId') venueId: string,
    @Body() body: unknown,
    @CurrentPlatformPrincipal() actor: PlatformPrincipal,
  ) {
    return this.platform.createCenterAdmin(venueId, body, actor);
  }

  @Patch('center-admins/:id')
  @Header('Cache-Control', 'no-store')
  updateCenterAdmin(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentPlatformPrincipal() actor: PlatformPrincipal,
  ) {
    return this.platform.updateCenterAdmin(id, body, actor);
  }

  @Get('venues')
  @Header('Cache-Control', 'no-store')
  getVenues() {
    return this.platform.getVenues();
  }

  @Get('devices')
  @Header('Cache-Control', 'no-store')
  getDevices() {
    return this.platform.getDevices();
  }

  @Post('devices')
  @Header('Cache-Control', 'no-store')
  registerDevice(
    @Body() body: unknown,
    @CurrentPlatformPrincipal() actor: PlatformPrincipal,
  ) {
    return this.platform.registerDevice(body, actor);
  }

  @Patch('devices/:id/access')
  deviceAccess(@Param('id') id: string, @Body() body:{active:boolean}, @CurrentPlatformPrincipal() actor: PlatformPrincipal) {
    return this.platform.setDeviceAccess(id,body?.active,actor);
  }

  @Post('devices/:id/resolve-sync')
  @Header('Cache-Control', 'no-store')
  resolveDeviceSync(
    @Param('id') id: string,
    @CurrentPlatformPrincipal() actor: PlatformPrincipal,
  ) {
    return this.platform.resolveDeviceSync(id, actor);
  }

  @Get('audit')
  @Header('Cache-Control', 'no-store')
  getAuditEvents() {
    return this.platform.getAuditEvents();
  }

  @Get('platform-admins')
  @Header('Cache-Control', 'no-store')
  getPlatformAdmins() {
    return this.platform.getPlatformAdmins();
  }

  @Post('platform-admins')
  @Header('Cache-Control', 'no-store')
  createPlatformAdmin(
    @Body() body: unknown,
    @CurrentPlatformPrincipal() actor: PlatformPrincipal,
  ) {
    return this.platform.createPlatformAdmin(body, actor);
  }

  @Patch('platform-admins/:id')
  @Header('Cache-Control', 'no-store')
  updatePlatformAdmin(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentPlatformPrincipal() actor: PlatformPrincipal,
  ) {
    return this.platform.updatePlatformAdmin(id, body, actor);
  }

  @Get('releases')
  @Header('Cache-Control', 'no-store')
  getReleases() {
    return this.platform.getReleases();
  }

  @Post('releases')
  @Header('Cache-Control', 'no-store')
  createRelease(
    @Body() body: unknown,
    @CurrentPlatformPrincipal() actor: PlatformPrincipal,
  ) {
    return this.platform.createRelease(body, actor);
  }

  @Post('releases/:id/toggle-pause')
  @Header('Cache-Control', 'no-store')
  toggleReleasePause(
    @Param('id') id: string,
    @CurrentPlatformPrincipal() actor: PlatformPrincipal,
  ) {
    return this.platform.toggleReleasePause(id, actor);
  }

  // OPERATIONAL VISIBILITY & WORKER OUTBOX REPLAY
  @Get('ops/metrics')
  @Header('Cache-Control', 'no-store')
  getOperationalMetrics() {
    return this.platform.getOperationalMetrics();
  }

  @Get('ops/outbox')
  @Header('Cache-Control', 'no-store')
  getOutboxEvents(@Query('status') status?: string) {
    return this.outbox.listEvents(status);
  }

  @Post('ops/outbox/:id/replay')
  @Header('Cache-Control', 'no-store')
  replayOutboxEvent(@Param('id') id: string) {
    return this.outbox.replayEvent(id);
  }
}
