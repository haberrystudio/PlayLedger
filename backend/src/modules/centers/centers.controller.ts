import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Patch,
  UseGuards,
} from '@nestjs/common';
import type { CenterPrincipal } from '../access/access.service';
import { CurrentCenterPrincipal } from '../access/decorators/access.decorators';
import { CenterAuthGuard } from '../access/guards/access.guard';
import { CentersService } from './centers.service';

@Controller('v1/center-admin')
export class CentersController {
  constructor(private readonly centers: CentersService) {}

  @Get('dashboard')
  @UseGuards(CenterAuthGuard)
  @Header('Cache-Control', 'no-store')
  getDashboard(@CurrentCenterPrincipal() principal: CenterPrincipal) {
    return this.centers.getDashboard(principal);
  }

  @Get('settings')
  @UseGuards(CenterAuthGuard)
  @Header('Cache-Control', 'no-store')
  getSettings(@CurrentCenterPrincipal() principal: CenterPrincipal) {
    return this.centers.getSettings(principal);
  }

  @Patch('settings')
  @UseGuards(CenterAuthGuard)
  @Header('Cache-Control', 'no-store')
  updateSettings(
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.centers.updateSettings(body, principal);
  }

  @Get('display/:venueId')
  @Header('Cache-Control', 'no-store')
  getPublicCustomerDisplay(@Param('venueId') venueId: string) {
    return this.centers.getPublicCustomerDisplay(venueId);
  }
}
