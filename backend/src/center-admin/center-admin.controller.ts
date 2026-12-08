import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CenterAdminService } from './center-admin.service';

@Controller('v1/center-admin')
export class CenterAdminController {
  constructor(private readonly centerAdmin: CenterAdminService) {}

  @Post('login')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  login(@Body() body: unknown) {
    return this.centerAdmin.login(body);
  }

  @Get('register/check-email')
  @Header('Cache-Control', 'no-store')
  checkRegistrationEmail(@Query('email') email?: string) {
    return this.centerAdmin.checkRegistrationEmailAvailability(email);
  }

  @Post('register/request-otp')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  requestRegistrationOtp(@Body() body: unknown) {
    return this.centerAdmin.requestRegistrationOtp(body);
  }

  @Post('register/resend-otp')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  resendRegistrationOtp(@Body() body: unknown) {
    return this.centerAdmin.resendRegistrationOtp(body);
  }

  @Post('register/verify-otp')
  @Header('Cache-Control', 'no-store')
  @HttpCode(201)
  verifyRegistrationOtp(@Body() body: unknown) {
    return this.centerAdmin.verifyRegistrationOtp(body);
  }

  @Post('register')
  @Header('Cache-Control', 'no-store')
  register() {
    return this.centerAdmin.register();
  }

  @Post('forgot-password/request-otp')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  requestPasswordResetOtp(@Body() body: unknown) {
    return this.centerAdmin.requestPasswordResetOtp(body);
  }

  @Post('forgot-password/verify-otp')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  verifyPasswordResetOtp(@Body() body: unknown) {
    return this.centerAdmin.verifyPasswordResetOtp(body);
  }

  @Post('reset-password')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  resetPasswordWithToken(@Body() body: unknown) {
    return this.centerAdmin.resetPasswordWithToken(body);
  }

  @Post('logout')
  @HttpCode(204)
  logout(@Headers('authorization') authorization?: string) {
    return this.centerAdmin.logout(authorization);
  }

  // MEMBERSHIP ONBOARDING & RAZORPAY PURCHASE
  @Get('purchase/status')
  @Header('Cache-Control', 'no-store')
  getPurchaseStatus(@Headers('authorization') authorization?: string) {
    return this.centerAdmin.getPurchaseStatus(authorization);
  }

  @Post('purchase/create-order')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  createPurchaseOrder(
    @Body() body: unknown,
    @Headers('authorization') authorization?: string,
  ) {
    return this.centerAdmin.createPurchaseOrder(body, authorization);
  }

  @Post('purchase/verify-payment')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  verifyPurchasePayment(
    @Body() body: unknown,
    @Headers('authorization') authorization?: string,
  ) {
    return this.centerAdmin.verifyPurchasePayment(body, authorization);
  }

  @Post('purchase/record-failure')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  recordPurchaseFailure(
    @Body() body: unknown,
    @Headers('authorization') authorization?: string,
  ) {
    return this.centerAdmin.recordPurchaseFailure(body, authorization);
  }

  // OWNER MULTI-CENTER MANAGEMENT
  @Get('centers')
  @Header('Cache-Control', 'no-store')
  getCenters(@Headers('authorization') authorization?: string) {
    return this.centerAdmin.getCenters(authorization);
  }

  @Post('centers')
  @Header('Cache-Control', 'no-store')
  createCenter(
    @Body() body: unknown,
    @Headers('authorization') authorization?: string,
  ) {
    return this.centerAdmin.createCenter(body, authorization);
  }

  @Post('centers/:id/switch')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  switchActiveCenter(
    @Param('id') id: string,
    @Headers('authorization') authorization?: string,
  ) {
    return this.centerAdmin.switchActiveCenter(id, authorization);
  }

  // ARENA OWNER HUB & STAFF ACCESS MANAGEMENT
  @Get('owner/overview')
  @Header('Cache-Control', 'no-store')
  getOwnerOverview(@Headers('authorization') authorization?: string) {
    return this.centerAdmin.getOwnerOverview(authorization);
  }

  @Get('staff')
  @Header('Cache-Control', 'no-store')
  getStaff(@Headers('authorization') authorization?: string) {
    return this.centerAdmin.getStaff(authorization);
  }

  @Post('staff')
  @Header('Cache-Control', 'no-store')
  createStaff(
    @Body() body: unknown,
    @Headers('authorization') authorization?: string,
  ) {
    return this.centerAdmin.createStaff(body, authorization);
  }

  @Patch('staff/:id')
  @Header('Cache-Control', 'no-store')
  updateStaff(
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('authorization') authorization?: string,
  ) {
    return this.centerAdmin.updateStaff(id, body, authorization);
  }

  @Get('dashboard')
  @Header('Cache-Control', 'no-store')
  getDashboard(@Headers('authorization') authorization?: string) {
    return this.centerAdmin.getDashboard(authorization);
  }

  // CENTER SETTINGS
  @Get('settings')
  @Header('Cache-Control', 'no-store')
  getSettings(@Headers('authorization') authorization?: string) {
    return this.centerAdmin.getSettings(authorization);
  }

  @Patch('settings')
  @Header('Cache-Control', 'no-store')
  updateSettings(
    @Body() body: unknown,
    @Headers('authorization') authorization?: string,
  ) {
    return this.centerAdmin.updateSettings(body, authorization);
  }

  // CUSTOM STATIONS & PRICING
  @Get('stations')
  @Header('Cache-Control', 'no-store')
  getStations(@Headers('authorization') authorization?: string) {
    return this.centerAdmin.getStations(authorization);
  }

  @Post('stations')
  @Header('Cache-Control', 'no-store')
  createStation(
    @Body() body: unknown,
    @Headers('authorization') authorization?: string,
  ) {
    return this.centerAdmin.createStation(body, authorization);
  }

  @Patch('stations/:id')
  @Header('Cache-Control', 'no-store')
  updateStation(
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('authorization') authorization?: string,
  ) {
    return this.centerAdmin.updateStation(id, body, authorization);
  }

  @Delete('stations/:id')
  @Header('Cache-Control', 'no-store')
  deleteStation(
    @Param('id') id: string,
    @Headers('authorization') authorization?: string,
  ) {
    return this.centerAdmin.deleteStation(id, authorization);
  }

  // SESSIONS: START, PAUSE, RESUME, STOP
  @Get('sessions')
  @Header('Cache-Control', 'no-store')
  getSessions(@Headers('authorization') authorization?: string) {
    return this.centerAdmin.getSessions(authorization);
  }

  @Get('sessions/:id')
  @Header('Cache-Control', 'no-store')
  getSessionDetail(
    @Param('id') id: string,
    @Headers('authorization') authorization?: string,
  ) {
    return this.centerAdmin.getSessionDetail(id, authorization);
  }

  @Post('sessions/start')
  @Header('Cache-Control', 'no-store')
  startSession(
    @Body() body: unknown,
    @Headers('authorization') authorization?: string,
  ) {
    return this.centerAdmin.startSession(body, authorization);
  }

  @Post('sessions/:id/pause')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  pauseSession(
    @Param('id') id: string,
    @Headers('authorization') authorization?: string,
  ) {
    return this.centerAdmin.pauseSession(id, authorization);
  }

  @Post('sessions/:id/resume')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  resumeSession(
    @Param('id') id: string,
    @Headers('authorization') authorization?: string,
  ) {
    return this.centerAdmin.resumeSession(id, authorization);
  }

  @Post('sessions/:id/stop')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  stopSession(
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('authorization') authorization?: string,
  ) {
    return this.centerAdmin.stopSession(id, body, authorization);
  }

  // BILLING SLIPS
  @Get('slips')
  @Header('Cache-Control', 'no-store')
  getSlips(@Headers('authorization') authorization?: string) {
    return this.centerAdmin.getSlips(authorization);
  }

  @Get('slips/:id')
  @Header('Cache-Control', 'no-store')
  getSlip(
    @Param('id') id: string,
    @Headers('authorization') authorization?: string,
  ) {
    return this.centerAdmin.getSlip(id, authorization);
  }

  @Post('slips/:id/settle')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  settleSlip(
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('authorization') authorization?: string,
  ) {
    return this.centerAdmin.settleSlip(id, body, authorization);
  }

  // 2D FLOOR PLAN EDITOR
  @Get('floor-plan')
  @Header('Cache-Control', 'no-store')
  getFloorPlan(@Headers('authorization') authorization?: string) {
    return this.centerAdmin.getFloorPlan(authorization);
  }

  @Put('floor-plan')
  @Header('Cache-Control', 'no-store')
  saveFloorPlan(
    @Body() body: unknown,
    @Headers('authorization') authorization?: string,
  ) {
    return this.centerAdmin.saveFloorPlan(body, authorization);
  }
}
