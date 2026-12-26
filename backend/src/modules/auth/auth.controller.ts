import {
  Body,
  Controller,
  Header,
  Headers,
  HttpCode,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { securityContextFromRequest } from '../../common/crypto/challenge';
import { AuthService } from './auth.service';

@Controller('v1')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('center-admin/login')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  centerLogin(@Body() body: unknown, @Req() req: Request) {
    return this.auth.centerLogin(body, securityContextFromRequest(req));
  }

  @Post('center-admin/google/auth')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  centerGoogleAuth(@Body() body: unknown, @Req() req: Request) {
    return this.auth.googleAuth(body, securityContextFromRequest(req));
  }

  @Post('center-admin/logout')
  @HttpCode(204)
  centerLogout(@Headers('authorization') authorization?: string) {
    return this.auth.centerLogout(authorization);
  }

  @Post('center-admin/forgot-password/request-otp')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  requestPasswordResetOtp(@Body() body: unknown, @Req() req: Request) {
    return this.auth.requestPasswordResetOtp(body, securityContextFromRequest(req));
  }

  @Post('center-admin/forgot-password/verify-otp')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  verifyPasswordResetOtp(@Body() body: unknown) {
    return this.auth.verifyPasswordResetOtp(body);
  }

  @Post('center-admin/reset-password')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  resetPasswordWithToken(@Body() body: unknown, @Req() req: Request) {
    return this.auth.resetPasswordWithToken(body, securityContextFromRequest(req));
  }

  @Post('super-admin/login')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  platformLogin(@Body() body: unknown, @Req() req: Request) {
    return this.auth.platformLogin(body, securityContextFromRequest(req));
  }

  @Post('super-admin/mfa/setup')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  platformRestrictedMfaSetup(@Body() body: unknown) {
    return this.auth.startRestrictedPlatformMfa(body);
  }

  @Post('super-admin/mfa/confirm')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  platformRestrictedMfaConfirm(@Body() body: unknown, @Req() req: Request) {
    return this.auth.confirmRestrictedPlatformMfa(body, securityContextFromRequest(req));
  }

  @Post('super-admin/logout')
  @HttpCode(204)
  platformLogout(@Headers('authorization') authorization?: string) {
    return this.auth.platformLogout(authorization);
  }
}
