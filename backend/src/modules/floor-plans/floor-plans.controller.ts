import { Body, Controller, Get, Header, Put, UseGuards } from '@nestjs/common';
import type { CenterPrincipal } from '../access/access.service';
import { CurrentCenterPrincipal } from '../access/decorators/access.decorators';
import { CenterAuthGuard } from '../access/guards/access.guard';
import { FloorPlansService } from './floor-plans.service';

@Controller('v1/center-admin/floor-plan')
@UseGuards(CenterAuthGuard)
export class FloorPlansController {
  constructor(private readonly floorPlans: FloorPlansService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  getFloorPlan(@CurrentCenterPrincipal() principal: CenterPrincipal) {
    return this.floorPlans.getFloorPlan(principal);
  }

  @Put()
  @Header('Cache-Control', 'no-store')
  saveFloorPlan(
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.floorPlans.saveFloorPlan(body, principal);
  }
}
