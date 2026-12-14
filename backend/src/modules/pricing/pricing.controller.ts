import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import type { CenterPrincipal } from '../access/access.service';
import { CurrentCenterPrincipal } from '../access/decorators/access.decorators';
import { CenterAuthGuard } from '../access/guards/access.guard';
import { PricingService } from './pricing.service';

@Controller('v1/center-admin/rates')
export class PricingController {
  constructor(private readonly pricing: PricingService) {}

  @Get()
  @UseGuards(CenterAuthGuard)
  @Header('Cache-Control', 'no-store')
  getRateConfig(@CurrentCenterPrincipal() principal: CenterPrincipal) {
    return this.pricing.getRateConfig(principal);
  }

  @Put()
  @UseGuards(CenterAuthGuard)
  @Header('Cache-Control', 'no-store')
  saveRateConfig(
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.pricing.saveRateConfig(body, principal);
  }

  @Post('preview')
  @HttpCode(200)
  previewSampleRate(@Body() body: unknown) {
    return this.pricing.previewSampleRate(body);
  }
}
