import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import type { CenterPrincipal } from '../access/access.service';
import { CurrentCenterPrincipal } from '../access/decorators/access.decorators';
import { CenterAuthGuard } from '../access/guards/access.guard';
import { ReportsService } from './reports.service';

@Controller('v1/center-admin')
@UseGuards(CenterAuthGuard)
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('reports')
  @Header('Cache-Control', 'no-store')
  getReportsSummary(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('venueId') venueId?: string,
    @CurrentCenterPrincipal() principal?: CenterPrincipal,
  ) {
    return this.reports.getReportsSummary({ from, to, venueId }, principal!);
  }

  @Post('offline/sync')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  syncOfflineActions(
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.reports.syncOfflineActions(body, principal);
  }
}
