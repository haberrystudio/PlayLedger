import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentPlatformPrincipal } from '../access/decorators/access.decorators';
import { PlatformAuthGuard } from '../access/guards/access.guard';
import type { PlatformPrincipal } from '../access/access.service';
import { SubscriptionsService } from './subscriptions.service';

@Controller('v1/super-admin/subscriptions')
@UseGuards(PlatformAuthGuard)
export class SubscriptionsController {
  constructor(private readonly subscriptions: SubscriptionsService) {}

  @Get(':id/ledger')
  @Header('Cache-Control', 'no-store')
  ledger(@Param('id') id: string, @CurrentPlatformPrincipal() actor: PlatformPrincipal) {
    return this.subscriptions.ledger(id, actor);
  }

  @Post(':id/ledger')
  @Header('Cache-Control', 'no-store')
  post(@Param('id') id: string, @Body() body: Record<string, unknown>,
    @CurrentPlatformPrincipal() actor: PlatformPrincipal) {
    return this.subscriptions.post(id, body, actor);
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  getSubscriptions(@CurrentPlatformPrincipal() actor: PlatformPrincipal) {
    return this.subscriptions.getPlatformSubscriptions(actor);
  }

  @Post(':id/status')
  @Header('Cache-Control', 'no-store')
  setSubscriptionStatus(
    @Param('id') id: string,
    @Body('status') status: string,
    @CurrentPlatformPrincipal() actor: PlatformPrincipal,
  ) {
    return this.subscriptions.setSubscriptionStatus(id, status, actor);
  }

  @Patch(':id')
  @Header('Cache-Control', 'no-store')
  updateSubscription(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentPlatformPrincipal() actor: PlatformPrincipal,
  ) {
    return this.subscriptions.updateSubscription(id, body, actor);
  }
}
