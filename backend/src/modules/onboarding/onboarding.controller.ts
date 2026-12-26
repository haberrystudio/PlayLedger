import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Post,
  Query,
} from '@nestjs/common';
import { OnboardingService } from './onboarding.service';

@Controller('v1/center-admin')
export class OnboardingController {
  constructor(private readonly onboarding: OnboardingService) {}

  @Get('register/check-email')
  @Header('Cache-Control', 'no-store')
  checkRegistrationEmail(@Query('email') email?: string) {
    return this.onboarding.checkRegistrationEmailAvailability(email);
  }

  @Post('register/request-otp')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  requestRegistrationOtp(@Body() body: unknown) {
    return this.onboarding.requestRegistrationOtp(body);
  }

  @Post('register/resend-otp')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  resendRegistrationOtp(@Body() body: unknown) {
    return this.onboarding.resendRegistrationOtp(body);
  }

  @Post('register/verify-otp')
  @Header('Cache-Control', 'no-store')
  @HttpCode(201)
  verifyRegistrationOtp(@Body() body: unknown) {
    return this.onboarding.verifyRegistrationOtp(body);
  }

  @Post('google/complete-registration')
  @Header('Cache-Control', 'no-store')
  @HttpCode(201)
  completeGoogleRegistration(@Body() body: unknown) {
    return this.onboarding.completeGoogleRegistration(body);
  }

  @Post('register')
  @Header('Cache-Control', 'no-store')
  register() {
    return this.onboarding.register();
  }

  @Get('purchase/status')
  @Header('Cache-Control', 'no-store')
  getPurchaseStatus(@Headers('authorization') authorization?: string) {
    return this.onboarding.getPurchaseStatus(authorization);
  }

  @Post('purchase/create-order')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  createPurchaseOrder(
    @Body() body: unknown,
    @Headers('authorization') authorization?: string,
  ) {
    return this.onboarding.createPurchaseOrder(body, authorization);
  }

  @Post('purchase/verify-payment')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  verifyPurchasePayment(
    @Body() body: unknown,
    @Headers('authorization') authorization?: string,
  ) {
    return this.onboarding.verifyPurchasePayment(body, authorization);
  }

  @Post('purchase/record-failure')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  recordPurchaseFailure(
    @Body() body: unknown,
    @Headers('authorization') authorization?: string,
  ) {
    return this.onboarding.recordPurchaseFailure(body, authorization);
  }
}
