import { Body, Controller, Header, Headers, HttpCode, Post } from '@nestjs/common';
import { AuthService } from './auth.service';

@Controller('v1')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('center-admin/login')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  centerLogin(@Body() body: unknown) {
    return this.auth.centerLogin(body);
  }

  @Post('center-admin/google/auth')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  centerGoogleAuth(@Body() body: unknown) {
    return this.auth.googleAuth(body);
  }

  @Post('center-admin/logout')
  @HttpCode(204)
  centerLogout(@Headers('authorization') authorization?: string) {
    return this.auth.centerLogout(authorization);
  }

  @Post('center-admin/forgot-password/request-otp')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  requestPasswordResetOtp(@Body() body: unknown) {
    return this.auth.requestPasswordResetOtp(body);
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
  resetPasswordWithToken(@Body() body: unknown) {
    return this.auth.resetPasswordWithToken(body);
  }

  @Post('super-admin/login')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  platformLogin(@Body() body: unknown) {
    return this.auth.platformLogin(body);
  }

  @Post('super-admin/logout')
  @HttpCode(204)
  platformLogout(@Headers('authorization') authorization?: string) {
    return this.auth.platformLogout(authorization);
  }
}
