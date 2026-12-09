import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { AccessService, type CenterPrincipal } from '../access/access.service';

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
  ) {}

  async getInventory(principal: CenterPrincipal) {
    const venueId = principal.venueId;
    const [products, movements] = await Promise.all([
      this.prisma.product.findMany({
        where: { venueId },
        orderBy: [{ category: 'asc' }, { name: 'asc' }],
      }),
      this.prisma.stockMovement.findMany({
        where: { venueId },
        orderBy: { createdAt: 'desc' },
        include: { product: { select: { name: true, category: true } } },
        take: 80,
      }),
    ]);

    return {
      products,
      lowStockProducts: products.filter(
        (p) => p.active && p.stockQty <= p.lowStockThreshold,
      ),
      movements,
    };
  }

  async createOrUpdateProduct(body: unknown, principal: CenterPrincipal) {
    this.access.assertAuthorizedManager(principal);

    const input = body as {
      id?: string;
      name?: string;
      category?: string;
      sku?: string;
      pricePaise?: number;
      stockQty?: number;
      lowStockThreshold?: number;
    };
    if (!input.name?.trim()) throw new BadRequestException('Product name is required.');
    const pricePaise = Math.max(100, Math.round(Number(input.pricePaise) || 5000));
    const category = ['drink', 'snack', 'accessory', 'pass'].includes(input.category || '')
      ? String(input.category)
      : 'drink';

    if (input.id) {
      const existing = await this.prisma.product.findUnique({ where: { id: input.id } });
      if (!existing) throw new NotFoundException('Product not found.');
      this.access.assertSameCenter(existing.venueId, principal);

      return this.prisma.product.update({
        where: { id: input.id },
        data: {
          name: input.name.trim(),
          category,
          sku: input.sku?.trim() || null,
          pricePaise,
          lowStockThreshold: Math.max(0, Math.round(Number(input.lowStockThreshold) || 5)),
        },
      });
    }

    const initialStock = Math.max(0, Math.round(Number(input.stockQty) || 0));
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.product.create({
        data: {
          venueId: principal.venueId,
          name: input.name!.trim(),
          category,
          sku: input.sku?.trim() || null,
          pricePaise,
          stockQty: initialStock,
          lowStockThreshold: Math.max(0, Math.round(Number(input.lowStockThreshold) || 5)),
        },
      });

      if (initialStock > 0) {
        await tx.stockMovement.create({
          data: {
            venueId: principal.venueId,
            productId: created.id,
            movementType: 'receipt',
            qtyDelta: initialStock,
            reason: 'Initial opening stock',
            actorEmail: principal.email,
          },
        });
      }
      return created;
    });
  }

  async adjustProductStock(productId: string, body: unknown, principal: CenterPrincipal) {
    const input = body as {
      movementType?: 'receipt' | 'damaged' | 'adjustment';
      qty?: number;
      reason?: string;
    };

    const product = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!product) throw new NotFoundException('Product not found.');
    this.access.assertSameCenter(product.venueId, principal);

    const qty = Math.round(Number(input.qty) || 0);
    if (qty === 0) throw new BadRequestException('Quantity must be non-zero.');
    const movementType = ['receipt', 'damaged', 'adjustment'].includes(
      input.movementType || '',
    )
      ? String(input.movementType)
      : 'receipt';

    const delta =
      movementType === 'damaged'
        ? -Math.abs(qty)
        : movementType === 'receipt'
          ? Math.abs(qty)
          : qty;
    if (product.stockQty + delta < 0) {
      throw new BadRequestException('Stock quantity cannot drop below zero.');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.product.update({
        where: { id: product.id },
        data: { stockQty: { increment: delta } },
      });

      await tx.stockMovement.create({
        data: {
          venueId: principal.venueId,
          productId: product.id,
          movementType,
          qtyDelta: delta,
          reason: input.reason?.trim() || `Manual ${movementType}`,
          actorEmail: principal.email,
        },
      });
      return updated;
    });
  }
}
