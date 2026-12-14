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
import { SessionsService } from './sessions.service';

@Controller('v1/center-admin/sessions')
@UseGuards(CenterAuthGuard)
export class SessionsController {
  constructor(private readonly sessions: SessionsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  getSessions(@CurrentCenterPrincipal() principal: CenterPrincipal) {
    return this.sessions.getSessions(principal);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  getSessionDetail(
    @Param('id') id: string,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.sessions.getSessionDetail(id, principal);
  }

  @Post('start')
  @Header('Cache-Control', 'no-store')
  startSession(
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
    @Headers('x-operation-id') opHeader?: string,
    @Headers('idempotency-key') idempHeader?: string,
  ) {
    return this.sessions.startSession(
      body,
      principal,
      extractOperationId(body, opHeader ?? idempHeader),
    );
  }

  @Post(':id/extend')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  extendSession(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.sessions.extendSession(id, body, principal);
  }

  @Post(':id/extras')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  addSessionExtra(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.sessions.addSessionExtra(id, body, principal);
  }

  @Post(':id/transfer')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  transferStation(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
    @Headers('x-operation-id') opHeader?: string,
    @Headers('idempotency-key') idempHeader?: string,
  ) {
    return this.sessions.transferStation(
      id,
      body,
      principal,
      extractOperationId(body, opHeader ?? idempHeader),
    );
  }

  @Post(':id/pause')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  pauseSession(
    @Param('id') id: string,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
    @Headers('x-operation-id') opHeader?: string,
    @Headers('idempotency-key') idempHeader?: string,
  ) {
    return this.sessions.pauseSession(
      id,
      principal,
      extractOperationId(undefined, opHeader ?? idempHeader),
    );
  }

  @Post(':id/resume')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  resumeSession(
    @Param('id') id: string,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
    @Headers('x-operation-id') opHeader?: string,
    @Headers('idempotency-key') idempHeader?: string,
  ) {
    return this.sessions.resumeSession(
      id,
      principal,
      extractOperationId(undefined, opHeader ?? idempHeader),
    );
  }

  @Post(':id/stop')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  stopSession(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
    @Headers('x-operation-id') opHeader?: string,
    @Headers('idempotency-key') idempHeader?: string,
  ) {
    return this.sessions.endPlayAndIssueBill(
      id,
      principal,
      extractOperationId(body, opHeader ?? idempHeader),
    );
  }
}
