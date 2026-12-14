import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { AccessService, type CenterPrincipal } from '../access/access.service';
import { SessionsService } from '../sessions/sessions.service';

@Injectable()
export class BookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly sessions: SessionsService,
  ) {}

  async getBookingsAndQueue(principal: CenterPrincipal) {
    const venueId = principal.venueId;
    const [bookings, queue] = await Promise.all([
      this.prisma.booking.findMany({
        where: { venueId },
        orderBy: { startTime: 'asc' },
        include: { station: { select: { id: true, name: true, stationType: true } } },
        take: 80,
      }),
      this.prisma.queueEntry.findMany({
        where: { venueId, status: 'waiting' },
        orderBy: { arrivedAt: 'asc' },
      }),
    ]);
    return { bookings, queue };
  }

  async createBooking(body: unknown, principal: CenterPrincipal) {
    this.access.assertPermission(principal, 'booking:operate');
    const venueId = principal.venueId;
    const input = body as {
      stationId?: string;
      customerName?: string;
      customerPhone?: string;
      customerId?: string;
      partySize?: number;
      startTime?: string;
      endTime?: string;
      depositPaise?: number;
      notes?: string;
    };

    if (!input.stationId || !input.customerName?.trim() || !input.startTime || !input.endTime) {
      throw new BadRequestException(
        'Station, player name, start time, and end time are required.',
      );
    }

    const startTime = new Date(input.startTime);
    const endTime = new Date(input.endTime);
    if (
      Number.isNaN(startTime.getTime()) ||
      Number.isNaN(endTime.getTime()) ||
      endTime <= startTime
    ) {
      throw new BadRequestException('Booking end time must be after start time.');
    }

    const station = await this.prisma.station.findUnique({ where: { id: input.stationId } });
    if (!station) throw new NotFoundException('Station not found.');
    this.access.assertSameCenter(station.venueId, principal);

    const overlap = await this.prisma.booking.findFirst({
      where: {
        venueId,
        stationId: station.id,
        status: { in: ['confirmed', 'checked_in'] },
        AND: [{ startTime: { lt: endTime } }, { endTime: { gt: startTime } }],
      },
    });
    if (overlap) {
      throw new ConflictException(
        `Station ${station.name} is already booked during ${startTime.toLocaleTimeString('en-IN')} – ${endTime.toLocaleTimeString('en-IN')}.`,
      );
    }

    return this.prisma.booking.create({
      data: {
        venueId,
        stationId: station.id,
        customerId: input.customerId || null,
        customerName: input.customerName.trim(),
        customerPhone: input.customerPhone?.trim() || null,
        partySize: Math.max(1, Math.round(Number(input.partySize) || 1)),
        startTime,
        endTime,
        depositPaise: Math.max(0, Math.round(Number(input.depositPaise) || 0)),
        status: 'confirmed',
        notes: input.notes?.trim() || null,
      },
      include: { station: { select: { id: true, name: true, stationType: true } } },
    });
  }

  async updateBookingStatus(bookingId: string, body: unknown, principal: CenterPrincipal) {
    this.access.assertPermission(principal, 'booking:operate');
    const input = body as { status?: string };
    const status = input.status || '';
    if (!['confirmed', 'cancelled', 'no_show', 'checked_in'].includes(status)) {
      throw new BadRequestException('Invalid booking status.');
    }

    const booking = await this.prisma.booking.findUnique({ where: { id: bookingId } });
    if (!booking) throw new NotFoundException('Booking not found.');
    this.access.assertSameCenter(booking.venueId, principal);

    return this.prisma.booking.update({
      where: { id: bookingId },
      data: { status },
    });
  }

  async convertBookingToSession(bookingId: string, principal: CenterPrincipal) {
    const booking = await this.prisma.booking.findUnique({ where: { id: bookingId } });
    if (!booking) throw new NotFoundException('Booking not found.');
    this.access.assertSameCenter(booking.venueId, principal);

    const mins = Math.max(
      30,
      Math.round((booking.endTime.getTime() - booking.startTime.getTime()) / 60000),
    );
    return this.sessions.startSession(
      {
        stationId: booking.stationId,
        customerName: booking.customerName,
        customerPhone: booking.customerPhone || undefined,
        customerId: booking.customerId || undefined,
        bookingId: booking.id,
        durationMinutes: mins,
        playerCount: booking.partySize,
        sourceType: 'booking',
      },
      principal,
    );
  }

  async addToQueue(body: unknown, principal: CenterPrincipal) {
    this.access.assertPermission(principal, 'booking:operate');
    const input = body as {
      customerName?: string;
      customerPhone?: string;
      partySize?: number;
      preferredType?: string;
      preferredGame?: string;
      notes?: string;
    };
    if (!input.customerName?.trim()) {
      throw new BadRequestException('Group or player name is required.');
    }
    return this.prisma.queueEntry.create({
      data: {
        venueId: principal.venueId,
        customerName: input.customerName.trim(),
        customerPhone: input.customerPhone?.trim() || null,
        partySize: Math.max(1, Math.round(Number(input.partySize) || 1)),
        preferredType: input.preferredType?.trim() || null,
        preferredGame: input.preferredGame?.trim() || null,
        notes: input.notes?.trim() || null,
        status: 'waiting',
      },
    });
  }

  async seatQueueEntry(queueId: string, body: unknown, principal: CenterPrincipal) {
    const input = body as { stationId?: string; durationMinutes?: number };
    const entry = await this.prisma.queueEntry.findUnique({ where: { id: queueId } });
    if (!entry) throw new NotFoundException('Queue entry not found.');
    this.access.assertSameCenter(entry.venueId, principal);

    const started = await this.sessions.startSession(
      {
        stationId: input.stationId,
        customerName: entry.customerName,
        customerPhone: entry.customerPhone || undefined,
        playerCount: entry.partySize,
        durationMinutes: input.durationMinutes || 60,
        sourceType: 'queue',
      },
      principal,
    );

    await this.prisma.queueEntry.update({
      where: { id: queueId },
      data: { status: 'seated' },
    });

    return started;
  }

  async getTournaments(principal: CenterPrincipal) {
    return this.prisma.tournament.findMany({
      where: { venueId: principal.venueId },
      orderBy: { startsAt: 'desc' },
      include: { entries: { orderBy: { createdAt: 'asc' } } },
    });
  }

  async createTournament(body: unknown, principal: CenterPrincipal) {
    this.access.assertAuthorizedManager(principal);
    const input = body as {
      name?: string;
      gameTitle?: string;
      stationType?: string;
      entryFeePaise?: number;
      prizePoolPaise?: number;
      maxPlayers?: number;
      startsAt?: string;
    };
    if (!input.name?.trim() || !input.gameTitle?.trim()) {
      throw new BadRequestException('Tournament name and game title are required.');
    }
    return this.prisma.tournament.create({
      data: {
        venueId: principal.venueId,
        name: input.name.trim(),
        gameTitle: input.gameTitle.trim(),
        stationType: input.stationType || 'PS5',
        entryFeePaise: Math.max(0, Math.round(Number(input.entryFeePaise) || 0)),
        prizePoolPaise: Math.max(0, Math.round(Number(input.prizePoolPaise) || 0)),
        maxPlayers: Math.max(2, Math.round(Number(input.maxPlayers) || 16)),
        startsAt: input.startsAt ? new Date(input.startsAt) : new Date(Date.now() + 86400 * 1000),
      },
      include: { entries: true },
    });
  }

  async registerTournamentEntry(tournamentId: string, body: unknown, principal: CenterPrincipal) {
    const t = await this.prisma.tournament.findUnique({ where: { id: tournamentId } });
    if (!t) throw new NotFoundException('Tournament not found.');
    this.access.assertSameCenter(t.venueId, principal);

    const input = body as {
      playerName?: string;
      playerPhone?: string;
      stationId?: string;
      paid?: boolean;
    };
    if (!input.playerName?.trim()) throw new BadRequestException('Player name is required.');

    return this.prisma.tournamentEntry.create({
      data: {
        tournamentId: t.id,
        playerName: input.playerName.trim(),
        playerPhone: input.playerPhone?.trim() || null,
        stationId: input.stationId || null,
        paid: Boolean(input.paid),
      },
    });
  }
}
