import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { extractOperationId } from '../../common/idempotency/idempotency.service';
import type { CenterPrincipal } from '../access/access.service';
import { CurrentCenterPrincipal } from '../access/decorators/access.decorators';
import { CenterAuthGuard } from '../access/guards/access.guard';
import { BillingService } from './billing.service';

@Controller('v1/center-admin')
@UseGuards(CenterAuthGuard)
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Get('slips')
  @Header('Cache-Control', 'no-store')
  getSlips(@CurrentCenterPrincipal() principal: CenterPrincipal) {
    return this.billing.getSlips(principal);
  }

  @Get('slips/:id')
  @Header('Cache-Control', 'no-store')
  getSlip(
    @Param('id') id: string,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.billing.getSlip(id, principal);
  }

  @Post('slips/:id/settle')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  settleSlip(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
    @Headers('x-operation-id') opHeader?: string,
    @Headers('idempotency-key') idempHeader?: string,
  ) {
    return this.billing.settleSlip(
      id,
      body,
      principal,
      extractOperationId(body, opHeader ?? idempHeader),
    );
  }

  @Post('pos/shop-sale')
  @Header('Cache-Control', 'no-store')
  createShopSale(
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.billing.createShopSale(body, principal);
  }

  @Post('pos/group-bill')
  @Header('Cache-Control', 'no-store')
  createGroupBill(
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.billing.createGroupBill(body, principal);
  }

  @Post('bills/:id/items')
  @Header('Cache-Control', 'no-store')
  addBillItem(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.billing.addBillItem(id, body, principal);
  }

  @Post('bills/:id/discount')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  applyBillDiscount(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.billing.applyBillDiscount(id, body, principal);
  }

  @Post('bills/:id/payments')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  collectBillPayments(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
    @Headers('x-operation-id') opHeader?: string,
    @Headers('idempotency-key') idempHeader?: string,
  ) {
    return this.billing.collectBillPayments(
      id,
      body,
      principal,
      extractOperationId(body, opHeader ?? idempHeader),
    );
  }

  @Post('bills/:id/refund')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  refundBillPayment(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
    @Headers('x-operation-id') opHeader?: string,
    @Headers('idempotency-key') idempHeader?: string,
  ) {
    return this.billing.refundBillPayment(
      id,
      body,
      principal,
      extractOperationId(body, opHeader ?? idempHeader),
    );
  }
}
