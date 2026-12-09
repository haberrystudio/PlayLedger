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
import { BookingsService } from './bookings.service';

@Controller('v1/center-admin')
@UseGuards(CenterAuthGuard)
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Get('bookings')
  @Header('Cache-Control', 'no-store')
  getBookingsAndQueue(@CurrentCenterPrincipal() principal: CenterPrincipal) {
    return this.bookings.getBookingsAndQueue(principal);
  }

  @Post('bookings')
  @Header('Cache-Control', 'no-store')
  createBooking(
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.bookings.createBooking(body, principal);
  }

  @Patch('bookings/:id/status')
  @Header('Cache-Control', 'no-store')
  updateBookingStatus(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.bookings.updateBookingStatus(id, body, principal);
  }

  @Post('bookings/:id/check-in')
  @Header('Cache-Control', 'no-store')
  convertBookingToSession(
    @Param('id') id: string,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.bookings.convertBookingToSession(id, principal);
  }

  @Post('queue')
  @Header('Cache-Control', 'no-store')
  addToQueue(
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.bookings.addToQueue(body, principal);
  }

  @Post('queue/:id/seat')
  @Header('Cache-Control', 'no-store')
  seatQueueEntry(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.bookings.seatQueueEntry(id, body, principal);
  }

  @Get('tournaments')
  @Header('Cache-Control', 'no-store')
  getTournaments(@CurrentCenterPrincipal() principal: CenterPrincipal) {
    return this.bookings.getTournaments(principal);
  }

  @Post('tournaments')
  @Header('Cache-Control', 'no-store')
  createTournament(
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.bookings.createTournament(body, principal);
  }

  @Post('tournaments/:id/entries')
  @Header('Cache-Control', 'no-store')
  registerTournamentEntry(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentCenterPrincipal() principal: CenterPrincipal,
  ) {
    return this.bookings.registerTournamentEntry(id, body, principal);
  }
}
