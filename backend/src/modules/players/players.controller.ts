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
import { PlayersService } from './players.service';

@Controller('v1/center-admin')
@UseGuards(CenterAuthGuard)
export class PlayersController {
  constructor(private readonly players: PlayersService) {}

  @Get('players')
  @Header('Cache-Control', 'no-store')
  getPlayersAndPasses(@CurrentCenterPrincipal() principal: CenterPrincipal) {
    return this.players.getPlayersAndPasses(principal);
  }

  @Post('players')
  @Header('Cache-Control', 'no-store')
  createCustomerProfile(
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.players.createCustomerProfile(body, principal);
  }

  @Post('passes')
  @Header('Cache-Control', 'no-store')
  issuePlayerPass(
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.players.issuePlayerPass(body, principal);
  }

  @Post('passes/:id/redeem')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  redeemPassUnit(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.players.redeemPassUnit(id, body, principal);
  }
}
