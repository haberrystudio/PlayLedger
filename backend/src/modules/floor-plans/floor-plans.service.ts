import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { AccessService, type CenterPrincipal } from '../access/access.service';

@Injectable()
export class FloorPlansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
  ) {}

  async getFloorPlan(principal: CenterPrincipal) {
    const [venue, stations] = await Promise.all([
      this.prisma.venue.findUnique({
        where: { id: principal.venueId },
        select: { id: true, name: true, floorPlan: true },
      }),
      this.prisma.station.findMany({
        where: { venueId: principal.venueId },
        orderBy: { name: 'asc' },
        include: {
          sessions: {
            where: { status: { in: ['active', 'paused'] } },
            take: 1,
          },
        },
      }),
    ]);
    if (!venue) throw new NotFoundException('Center not found');
    return {
      venueId: venue.id,
      venueName: venue.name,
      floorPlan: venue.floorPlan ?? {
        width: 960,
        height: 580,
        gridSize: 20,
        elements: [],
      },
      stations,
    };
  }

  async saveFloorPlan(body: unknown, principal: CenterPrincipal) {
    this.access.assertPermission(principal, 'floor_plan:edit');
    const venueId = principal.venueId;
    const input = body as {
      floorPlan?: {
        width?: number;
        height?: number;
        gridSize?: number;
        elements?: unknown[];
        outline?: unknown;
      };
      stationPlacements?: Array<{
        stationId: string;
        floorX: number | null;
        floorY: number | null;
        floorW?: number;
        floorH?: number;
        floorRotation?: number;
        isPlacedOnFloor: boolean;
      }>;
    };

    if (!input.floorPlan || !Array.isArray(input.floorPlan.elements)) {
      throw new BadRequestException('Invalid floorPlan payload.');
    }

    const placements = Array.isArray(input.stationPlacements)
      ? input.stationPlacements
      : [];

    if (placements.length > 0) {
      const stationIds = placements.map((p) => p.stationId);
      const ownedStations = await this.prisma.station.findMany({
        where: { id: { in: stationIds } },
        select: { id: true, venueId: true },
      });
      for (const st of ownedStations) {
        this.access.assertSameCenter(st.venueId, principal);
      }
      if (ownedStations.length !== new Set(stationIds).size) {
        throw new ForbiddenException('One or more stations do not belong to your center.');
      }
    }

    // The floor's own shape: a list of corners. Anything that is not a clean list is dropped.
    const rawOutline = input.floorPlan.outline;
    const outline =
      Array.isArray(rawOutline) &&
      rawOutline.length >= 3 &&
      rawOutline.length <= 64 &&
      rawOutline.every(
        (pt) =>
          pt &&
          typeof pt === 'object' &&
          Number.isFinite((pt as { x: number }).x) &&
          Number.isFinite((pt as { y: number }).y),
      )
        ? rawOutline.map((pt) => ({
            x: Math.min(Math.max(Math.round((pt as { x: number }).x), 0), 4000),
            y: Math.min(Math.max(Math.round((pt as { y: number }).y), 0), 4000),
          }))
        : undefined;

    const cleanFloorPlan = {
      width: Number(input.floorPlan.width) || 960,
      height: Number(input.floorPlan.height) || 580,
      gridSize: Number(input.floorPlan.gridSize) || 20,
      elements: input.floorPlan.elements,
      ...(outline ? { outline } : {}),
    };

    await this.prisma.$transaction(async (tx) => {
      await tx.venue.update({
        where: { id: venueId },
        data: { floorPlan: cleanFloorPlan as unknown as object },
      });

      for (const p of placements) {
        await tx.station.update({
          where: { id: p.stationId },
          data: {
            floorX: p.floorX,
            floorY: p.floorY,
            floorW: p.floorW ?? 110,
            floorH: p.floorH ?? 76,
            floorRotation: p.floorRotation ?? 0,
            isPlacedOnFloor: Boolean(p.isPlacedOnFloor),
          },
        });
      }
    });

    return this.getFloorPlan(principal);
  }
}
