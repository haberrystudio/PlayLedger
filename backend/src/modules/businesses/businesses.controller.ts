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
import { BusinessesService } from './businesses.service';

@Controller('v1/center-admin')
@UseGuards(CenterAuthGuard)
export class BusinessesController {
  constructor(private readonly businesses: BusinessesService) {}

  @Get('centers')
  @Header('Cache-Control', 'no-store')
  getCenters(@CurrentCenterPrincipal() principal: CenterPrincipal) {
    return this.businesses.getCenters(principal);
  }

  @Post('centers')
  @Header('Cache-Control', 'no-store')
  createCenter(
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.businesses.createCenter(body, principal);
  }

  @Post('centers/:id/switch')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  switchActiveCenter(
    @Param('id') id: string,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.businesses.switchActiveCenter(id, principal);
  }

  @Get('owner/overview')
  @Header('Cache-Control', 'no-store')
  getOwnerOverview(@CurrentCenterPrincipal() principal: CenterPrincipal) {
    return this.businesses.getOwnerOverview(principal);
  }
}
