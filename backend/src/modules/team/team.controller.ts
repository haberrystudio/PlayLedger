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
import type { CenterPrincipal } from '../access/access.service';
import { CurrentCenterPrincipal } from '../access/decorators/access.decorators';
import { CenterAuthGuard } from '../access/guards/access.guard';
import { TeamService } from './team.service';

@Controller('v1/center-admin/staff')
@UseGuards(CenterAuthGuard)
export class TeamController {
  constructor(private readonly team: TeamService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  getStaff(@CurrentCenterPrincipal() principal: CenterPrincipal) {
    return this.team.getStaff(principal);
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  createStaff(
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.team.createStaff(body, principal);
  }

  @Patch(':id')
  @Header('Cache-Control', 'no-store')
  updateStaff(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.team.updateStaff(id, body, principal);
  }
}
