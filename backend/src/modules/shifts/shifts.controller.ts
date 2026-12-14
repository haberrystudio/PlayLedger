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
import { ShiftsService } from './shifts.service';

@Controller('v1/center-admin/shifts')
@UseGuards(CenterAuthGuard)
export class ShiftsController {
  constructor(private readonly shifts: ShiftsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  getShiftState(@CurrentCenterPrincipal() principal: CenterPrincipal) {
    return this.shifts.getShiftState(principal);
  }

  @Post('open')
  @Header('Cache-Control', 'no-store')
  openShift(
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.shifts.openShift(body, principal);
  }

  @Post(':id/cash-movement')
  @Header('Cache-Control', 'no-store')
  recordCashMovement(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.shifts.recordCashMovement(id, body, principal);
  }

  @Post(':id/close')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  closeShiftWithCount(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.shifts.closeShiftWithCount(id, body, principal);
  }
}
