import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import type { CenterPrincipal } from '../access/access.service';
import { CurrentCenterPrincipal } from '../access/decorators/access.decorators';
import { CenterAuthGuard } from '../access/guards/access.guard';
import { StationsService } from './stations.service';

@Controller('v1/center-admin')
@UseGuards(CenterAuthGuard)
export class StationsController {
  constructor(private readonly stations: StationsService) {}

  @Get('stations')
  @Header('Cache-Control', 'no-store')
  getStations(@CurrentCenterPrincipal() principal: CenterPrincipal) {
    return this.stations.getStations(principal);
  }

  @Post('stations')
  @Header('Cache-Control', 'no-store')
  createStation(
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.stations.createStation(body, principal);
  }

  @Patch('stations/:id')
  @Header('Cache-Control', 'no-store')
  updateStation(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.stations.updateStation(id, body, principal);
  }

  @Delete('stations/:id')
  @Header('Cache-Control', 'no-store')
  deleteStation(
    @Param('id') id: string,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.stations.deleteStation(id, principal);
  }

  @Get('equipment')
  @Header('Cache-Control', 'no-store')
  getEquipmentOverview(@CurrentCenterPrincipal() principal: CenterPrincipal) {
    return this.stations.getEquipmentOverview(principal);
  }

  @Post('equipment/issues')
  @Header('Cache-Control', 'no-store')
  reportEquipmentIssue(
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.stations.reportEquipmentIssue(body, principal);
  }

  @Post('equipment/issues/:id/resolve')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  resolveEquipmentIssue(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.stations.resolveEquipmentIssue(id, body, principal);
  }
}
