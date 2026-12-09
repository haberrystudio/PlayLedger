import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import type { CenterPrincipal } from '../access/access.service';
import { CurrentCenterPrincipal } from '../access/decorators/access.decorators';
import { CenterAuthGuard } from '../access/guards/access.guard';
import { InventoryService } from './inventory.service';

@Controller('v1/center-admin/inventory')
@UseGuards(CenterAuthGuard)
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  getInventory(@CurrentCenterPrincipal() principal: CenterPrincipal) {
    return this.inventory.getInventory(principal);
  }

  @Post('products')
  @Header('Cache-Control', 'no-store')
  createOrUpdateProduct(
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.inventory.createOrUpdateProduct(body, principal);
  }

  @Post('products/:id/adjust')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  adjustProductStock(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.inventory.adjustProductStock(id, body, principal);
  }
}
