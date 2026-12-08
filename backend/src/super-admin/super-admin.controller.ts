import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { SuperAdminService } from './super-admin.service';

@Controller('v1/super-admin')
export class SuperAdminController {
  constructor(private readonly superAdmin: SuperAdminService) {}

  @Post('login')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  login(@Body() body: unknown) {
    return this.superAdmin.login(body);
  }

  // 1. DASHBOARD OVERVIEW
  @Get('overview')
  @Header('Cache-Control', 'no-store')
  overview(@Headers('authorization') authorization?: string) {
    return this.superAdmin.overview(authorization);
  }

  // 2. ORGANIZATIONS, CENTERS & CENTER ADMINS
  @Get('organizations')
  @Header('Cache-Control', 'no-store')
  getOrganizations(@Headers('authorization') authorization?: string) {
    return this.superAdmin.getOrganizations(authorization);
  }

  @Post('organizations')
  @Header('Cache-Control', 'no-store')
  createOrganization(
    @Body() body: unknown,
    @Headers('authorization') authorization?: string,
  ) {
    return this.superAdmin.createOrganization(body, authorization);
  }

  @Patch('organizations/:id')
  @Header('Cache-Control', 'no-store')
  updateOrganization(
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('authorization') authorization?: string,
  ) {
    return this.superAdmin.updateOrganization(id, body, authorization);
  }

  @Post('organizations/:orgId/venues')
  @Header('Cache-Control', 'no-store')
  createVenueForOrg(
    @Param('orgId') orgId: string,
    @Body() body: unknown,
    @Headers('authorization') authorization?: string,
  ) {
    return this.superAdmin.createVenueForOrg(orgId, body, authorization);
  }

  @Patch('venues/:id')
  @Header('Cache-Control', 'no-store')
  updateVenue(
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('authorization') authorization?: string,
  ) {
    return this.superAdmin.updateVenue(id, body, authorization);
  }

  @Get('center-admins')
  @Header('Cache-Control', 'no-store')
  getCenterAdmins(@Headers('authorization') authorization?: string) {
    return this.superAdmin.getCenterAdmins(authorization);
  }

  @Post('venues/:venueId/admins')
  @Header('Cache-Control', 'no-store')
  createCenterAdmin(
    @Param('venueId') venueId: string,
    @Body() body: unknown,
    @Headers('authorization') authorization?: string,
  ) {
    return this.superAdmin.createCenterAdmin(venueId, body, authorization);
  }

  @Patch('center-admins/:id')
  @Header('Cache-Control', 'no-store')
  updateCenterAdmin(
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('authorization') authorization?: string,
  ) {
    return this.superAdmin.updateCenterAdmin(id, body, authorization);
  }

  // 3. SUBSCRIPTIONS
  @Get('subscriptions')
  @Header('Cache-Control', 'no-store')
  getSubscriptions(@Headers('authorization') authorization?: string) {
    return this.superAdmin.getSubscriptions(authorization);
  }

  @Post('subscriptions/:id/status')
  @Header('Cache-Control', 'no-store')
  setSubscriptionStatus(
    @Param('id') id: string,
    @Body('status') status: string,
    @Headers('authorization') authorization?: string,
  ) {
    return this.superAdmin.setSubscriptionStatus(id, status, authorization);
  }

  @Patch('subscriptions/:id')
  @Header('Cache-Control', 'no-store')
  updateSubscription(
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('authorization') authorization?: string,
  ) {
    return this.superAdmin.updateSubscription(id, body, authorization);
  }

  // 4. VENUE OPERATIONS
  @Get('venues')
  @Header('Cache-Control', 'no-store')
  getVenues(@Headers('authorization') authorization?: string) {
    return this.superAdmin.getVenues(authorization);
  }

  // 5. DEVICES & SYNC
  @Get('devices')
  @Header('Cache-Control', 'no-store')
  getDevices(@Headers('authorization') authorization?: string) {
    return this.superAdmin.getDevices(authorization);
  }

  @Post('devices')
  @Header('Cache-Control', 'no-store')
  registerDevice(
    @Body() body: unknown,
    @Headers('authorization') authorization?: string,
  ) {
    return this.superAdmin.registerDevice(body, authorization);
  }

  @Post('devices/:id/resolve-sync')
  @Header('Cache-Control', 'no-store')
  resolveDeviceSync(
    @Param('id') id: string,
    @Headers('authorization') authorization?: string,
  ) {
    return this.superAdmin.resolveDeviceSync(id, authorization);
  }

  // 6. SUPPORT, AUDIT & PLATFORM ADMIN ACCOUNTS
  @Get('audit')
  @Header('Cache-Control', 'no-store')
  getAuditEvents(@Headers('authorization') authorization?: string) {
    return this.superAdmin.getAuditEvents(authorization);
  }

  @Get('platform-admins')
  @Header('Cache-Control', 'no-store')
  getPlatformAdmins(@Headers('authorization') authorization?: string) {
    return this.superAdmin.getPlatformAdmins(authorization);
  }

  @Post('platform-admins')
  @Header('Cache-Control', 'no-store')
  createPlatformAdmin(
    @Body() body: unknown,
    @Headers('authorization') authorization?: string,
  ) {
    return this.superAdmin.createPlatformAdmin(body, authorization);
  }

  @Patch('platform-admins/:id')
  @Header('Cache-Control', 'no-store')
  updatePlatformAdmin(
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('authorization') authorization?: string,
  ) {
    return this.superAdmin.updatePlatformAdmin(id, body, authorization);
  }

  // 7. RELEASES
  @Get('releases')
  @Header('Cache-Control', 'no-store')
  getReleases(@Headers('authorization') authorization?: string) {
    return this.superAdmin.getReleases(authorization);
  }

  @Post('releases')
  @Header('Cache-Control', 'no-store')
  createRelease(
    @Body() body: unknown,
    @Headers('authorization') authorization?: string,
  ) {
    return this.superAdmin.createRelease(body, authorization);
  }

  @Post('releases/:id/toggle-pause')
  @Header('Cache-Control', 'no-store')
  toggleReleasePause(
    @Param('id') id: string,
    @Headers('authorization') authorization?: string,
  ) {
    return this.superAdmin.toggleReleasePause(id, authorization);
  }

  // LOGOUT
  @Post('logout')
  @HttpCode(204)
  logout(@Headers('authorization') authorization?: string) {
    return this.superAdmin.logout(authorization);
  }
}
