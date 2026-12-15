import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { verifyPassword } from '../../common/crypto/password';
import { IdempotencyService } from '../../common/idempotency/idempotency.service';
import { OutboxService } from '../../common/outbox/outbox.service';
import { PrismaService } from '../../database/prisma.service';
import { AccessService, type CenterPrincipal } from '../access/access.service';
import { AuditService } from '../audit/audit.service';

function toInrInt(paise: number) {
  return Math.round(paise / 100);
}

@Injectable()
export class BillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly idempotency: IdempotencyService,
    private readonly outbox: OutboxService,
  ) {}

  async getSlips(principal: CenterPrincipal) {
    return this.prisma.billingSlip.findMany({
      where: { venueId: principal.venueId, paymentStatus: { not: 'merged_into_group' } },
      orderBy: { issuedAt: 'desc' },
      take: 100,
      include: { items: true, payments: true },
    });
  }

  async getSlip(id: string, principal: CenterPrincipal) {
    const slip = await this.prisma.billingSlip.findUnique({
      where: { id },
      include: {
        venue: { select: { name: true, address: true, phone: true, email: true } },
        session: { select: { pauseLogs: true } },
        items: true,
        payments: true,
      },
    });
    if (!slip) throw new NotFoundException('Billing slip not found');
    this.access.assertSameCenter(slip.venueId, principal);
    return slip;
  }

  private async assertManagerAuth(principal: CenterPrincipal, managerPin?: string) {
    if (principal.canonicalRole === 'OWNER' || principal.canonicalRole === 'CENTER_ADMIN') {
      return principal.email;
    }
    if (principal.venue.managerPinHash && managerPin) {
      const ok = await verifyPassword(managerPin, principal.venue.managerPinHash).catch(() => false);
      if (ok) return `${principal.email} (Manager PIN Override)`;
    }
    throw new ForbiddenException(
      'Manager or Owner approval is required for discounts and refunds.',
    );
  }

  private async recomputeBillTotals(tx: any, billId: string, taxRatePercent: number) {
    const bill = await tx.billingSlip.findUnique({
      where: { id: billId },
      include: { items: true, payments: true },
    });
    if (!bill) throw new NotFoundException('Bill not found.');

    const itemsSumPaise = bill.items.reduce((s: number, it: any) => s + it.totalPaise, 0);
    const playFallbackPaise = bill.items.length === 0 ? bill.subtotalPaise : 0;
    const subtotalPaise = Math.max(0, itemsSumPaise + playFallbackPaise);
    const taxableBase = Math.max(0, subtotalPaise - bill.discountPaise);
    const taxPaise = Math.round((taxableBase * Math.max(0, taxRatePercent)) / 100);
    const totalPaise = Math.max(0, taxableBase + taxPaise - bill.depositAppliedPaise);

    const collectedPaise = bill.payments
      .filter((p: any) => !p.isRefund)
      .reduce((s: number, p: any) => s + p.amountPaise, 0);
    const refundedPaise = bill.payments
      .filter((p: any) => p.isRefund)
      .reduce((s: number, p: any) => s + p.amountPaise, 0);
    const netPaid = Math.max(0, collectedPaise - refundedPaise);

    let paymentStatus = bill.paymentStatus;
    if (refundedPaise > 0 && netPaid === 0 && collectedPaise > 0) {
      paymentStatus = 'refunded';
    } else if (collectedPaise >= totalPaise && totalPaise > 0) {
      paymentStatus = 'paid';
    } else if (collectedPaise > 0) {
      paymentStatus = 'partial';
    } else if (bill.paymentStatus !== 'draft_open') {
      paymentStatus = 'awaiting_payment';
    }

    return tx.billingSlip.update({
      where: { id: billId },
      data: {
        subtotalPaise,
        subtotalInr: toInrInt(subtotalPaise),
        taxPaise,
        taxInr: toInrInt(taxPaise),
        totalPaise,
        totalInr: toInrInt(totalPaise),
        paidPaise: collectedPaise,
        refundedPaise,
        paymentStatus,
        ...(paymentStatus === 'paid' && !bill.paidAt ? { paidAt: new Date() } : {}),
      },
      include: { items: true, payments: true },
    });
  }

  async createShopSale(body: unknown, principal: CenterPrincipal) {
    this.access.assertPermission(principal, 'billing:collect');
    const venueId = principal.venueId;
    const input = body as {
      customerName?: string;
      customerId?: string;
      items?: Array<{ productId: string; quantity: number }>;
    };

    if (!Array.isArray(input.items) || input.items.length === 0) {
      throw new BadRequestException('Select at least one shop item.');
    }

    const openShift = await this.prisma.shift.findFirst({
      where: { venueId, status: 'open' },
      orderBy: { openedAt: 'desc' },
    });

    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const slipNumber = `POS-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`;
      const created = await tx.billingSlip.create({
        data: {
          slipNumber,
          venueId,
          customerId: input.customerId || null,
          shiftId: openShift?.id || null,
          billType: 'shop',
          stationName: 'Counter POS',
          stationType: 'Shop',
          customerName: input.customerName?.trim() || 'Walk-in Shop Customer',
          startedAt: now,
          endedAt: now,
          paymentStatus: 'awaiting_payment',
          issuedBy: principal.email,
          saleDate: now,
        },
      });

      for (const line of input.items!) {
        const qty = Math.max(1, Math.min(50, Math.round(Number(line.quantity) || 1)));
        const product = await tx.product.findUnique({ where: { id: line.productId } });
        if (!product || product.venueId !== venueId) {
          throw new NotFoundException('Product not found.');
        }

        const dec = await tx.product.updateMany({
          where: { id: product.id, venueId, stockQty: { gte: qty } },
          data: { stockQty: { decrement: qty } },
        });
        if (dec.count !== 1) {
          throw new BadRequestException(`Insufficient stock for ${product.name}.`);
        }

        await tx.stockMovement.create({
          data: {
            venueId,
            productId: product.id,
            movementType: 'sale',
            qtyDelta: -qty,
            reason: `Counter POS sale (${slipNumber})`,
            referenceId: created.id,
            actorEmail: principal.email,
          },
        });

        await tx.billLineItem.create({
          data: {
            billId: created.id,
            itemType: 'product',
            productId: product.id,
            description: product.name,
            quantity: qty,
            unitPricePaise: product.pricePaise,
            totalPaise: product.pricePaise * qty,
            stockDeducted: true,
          },
        });
      }

      return this.recomputeBillTotals(tx, created.id, principal.venue.taxRatePercent);
    });
  }

  async createGroupBill(body: unknown, principal: CenterPrincipal) {
    this.access.assertPermission(principal, 'billing:collect');
    const venueId = principal.venueId;
    const input = body as { billIds?: string[]; groupName?: string };

    if (!Array.isArray(input.billIds) || input.billIds.length < 2) {
      throw new BadRequestException(
        'Select at least 2 awaiting bills to combine into a group bill.',
      );
    }

    const sources = await this.prisma.billingSlip.findMany({
      where: {
        id: { in: input.billIds },
        venueId,
        paymentStatus: { in: ['awaiting_payment', 'unpaid'] },
      },
      include: { items: true },
    });

    if (sources.length < 2) {
      throw new BadRequestException(
        'Selected bills must be awaiting payment and belong to this center.',
      );
    }

    const openShift = await this.prisma.shift.findFirst({
      where: { venueId, status: 'open' },
      orderBy: { openedAt: 'desc' },
    });

    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const slipNumber = `GRP-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`;
      const merged = await tx.billingSlip.create({
        data: {
          slipNumber,
          venueId,
          shiftId: openShift?.id || null,
          billType: 'group',
          stationName: sources.map((s) => s.stationName).join(' + '),
          stationType: 'Group Bill',
          customerName: input.groupName?.trim() || `${sources[0].customerName} (Group)`,
          startedAt: now,
          endedAt: now,
          depositAppliedPaise: sources.reduce((sum, s) => sum + s.depositAppliedPaise, 0),
          discountPaise: sources.reduce((sum, s) => sum + s.discountPaise, 0),
          paymentStatus: 'awaiting_payment',
          issuedBy: principal.email,
          saleDate: now,
        },
      });

      for (const src of sources) {
        if (src.items.length > 0) {
          for (const it of src.items) {
            await tx.billLineItem.create({
              data: {
                billId: merged.id,
                itemType: it.itemType,
                productId: it.productId,
                description: `${it.description} (${src.stationName})`,
                quantity: it.quantity,
                unitPricePaise: it.unitPricePaise,
                totalPaise: it.totalPaise,
                stockDeducted: true,
              },
            });
          }
        } else if (src.subtotalPaise > 0) {
          await tx.billLineItem.create({
            data: {
              billId: merged.id,
              itemType: 'play',
              description: `${src.stationName} — ${src.customerName}`,
              quantity: 1,
              unitPricePaise: src.subtotalPaise,
              totalPaise: src.subtotalPaise,
              stockDeducted: true,
            },
          });
        }

        await tx.billingSlip.update({
          where: { id: src.id },
          data: {
            paymentStatus: 'merged_into_group',
            notes: `Merged into group bill ${slipNumber}`,
          },
        });
      }

      return this.recomputeBillTotals(tx, merged.id, principal.venue.taxRatePercent);
    });
  }

  async addBillItem(billId: string, body: unknown, principal: CenterPrincipal) {
    this.access.assertPermission(principal, 'billing:collect');
    const venueId = principal.venueId;
    const input = body as {
      productId?: string;
      description?: string;
      quantity?: number;
      unitPricePaise?: number;
      itemType?: string;
    };

    const bill = await this.prisma.billingSlip.findUnique({ where: { id: billId } });
    if (!bill) throw new NotFoundException('Bill not found.');
    this.access.assertSameCenter(bill.venueId, principal);
    if (bill.paymentStatus === 'paid' || bill.paymentStatus === 'refunded') {
      throw new BadRequestException('Cannot add items to a settled bill.');
    }

    const qty = Math.max(1, Math.min(50, Math.round(Number(input.quantity) || 1)));

    return this.prisma.$transaction(async (tx) => {
      if (input.productId) {
        const product = await tx.product.findUnique({ where: { id: input.productId } });
        if (!product || product.venueId !== venueId) {
          throw new NotFoundException('Product not found.');
        }

        const dec = await tx.product.updateMany({
          where: { id: product.id, venueId, stockQty: { gte: qty } },
          data: { stockQty: { decrement: qty } },
        });
        if (dec.count !== 1) {
          throw new BadRequestException(`Insufficient stock for ${product.name}.`);
        }

        await tx.stockMovement.create({
          data: {
            venueId,
            productId: product.id,
            movementType: 'sale',
            qtyDelta: -qty,
            reason: `Added to bill ${bill.slipNumber}`,
            referenceId: bill.id,
            actorEmail: principal.email,
          },
        });

        await tx.billLineItem.create({
          data: {
            billId: bill.id,
            itemType: 'product',
            productId: product.id,
            description: product.name,
            quantity: qty,
            unitPricePaise: product.pricePaise,
            totalPaise: product.pricePaise * qty,
            stockDeducted: true,
          },
        });
      } else {
        const unitPaise = Math.max(0, Math.round(Number(input.unitPricePaise) || 0));
        await tx.billLineItem.create({
          data: {
            billId: bill.id,
            itemType: input.itemType || 'fee',
            description: input.description?.trim() || 'Counter Charge',
            quantity: qty,
            unitPricePaise: unitPaise,
            totalPaise: unitPaise * qty,
            stockDeducted: true,
          },
        });
      }

      return this.recomputeBillTotals(tx, bill.id, principal.venue.taxRatePercent);
    });
  }

  async applyBillDiscount(billId: string, body: unknown, principal: CenterPrincipal) {
    const input = body as { discountPaise?: number; reason?: string; managerPin?: string };
    const authorizedBy = await this.assertManagerAuth(principal, input.managerPin);

    const bill = await this.prisma.billingSlip.findUnique({ where: { id: billId } });
    if (!bill) throw new NotFoundException('Bill not found.');
    this.access.assertSameCenter(bill.venueId, principal);

    const discountPaise = Number(input.discountPaise);
    const reason = input.reason?.trim();
    if (!reason || !Number.isSafeInteger(discountPaise) || discountPaise < 0 ||
        discountPaise > bill.subtotalPaise || bill.paidPaise ||
        !['unpaid','awaiting_payment','draft_open'].includes(bill.paymentStatus))
      throw new BadRequestException('Check discount, reason and unpaid bill status.');

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.billingSlip.update({
        where: { id: billId, venueId: principal.venueId, paidPaise: 0, paymentStatus: bill.paymentStatus,
          subtotalPaise: bill.subtotalPaise, discountPaise: bill.discountPaise },
        data: { discountPaise, discountReason: `${reason} (${authorizedBy})` },
      });
      await this.audit.record(
        {
          actorEmail: authorizedBy,
          actorRole: principal.canonicalRole,
          orgId: principal.orgId,
          venueId: principal.venueId,
          action: 'bill.discount_applied',
          entityType: 'BillingSlip',
          entityId: billId,
          details: `Applied ₹${(discountPaise / 100).toFixed(2)} discount to ${bill.slipNumber}. Reason: ${reason}`,
          reason,
        },
        tx,
      );
      return this.recomputeBillTotals(tx, billId, principal.venue.taxRatePercent);
    });

    return updated;
  }

  async settleSlip(
    id: string,
    body: unknown,
    principal: CenterPrincipal,
    operationId?: string,
  ) {
    const bill = await this.prisma.billingSlip.findUnique({ where: { id } });
    if (!bill) throw new NotFoundException('Billing slip not found');
    this.access.assertSameCenter(bill.venueId, principal);
    if (bill.paymentStatus === 'paid') {
      return bill;
    }

    const input = (body || {}) as { paymentMethod?: string };
    const method =
      input.paymentMethod && ['cash', 'upi', 'card'].includes(input.paymentMethod)
        ? (input.paymentMethod as 'cash' | 'upi' | 'card')
        : 'upi';

    const remainingPaise = Math.max(0, bill.totalPaise - bill.paidPaise);
    return this.collectBillPayments(
      id,
      { payments: [{ method, amountPaise: remainingPaise }] },
      principal,
      operationId,
    );
  }

  async collectBillPayments(
    billId: string,
    body: unknown,
    principal: CenterPrincipal,
    operationId?: string,
  ) {
    this.access.assertPermission(principal, 'billing:collect');
    const venueId = principal.venueId;
    const input = (body || {}) as {
      payments?: Array<{
        method: 'cash' | 'upi' | 'card' | 'pass_credit';
        amountPaise: number;
        verificationMode?: 'manual_recorded' | 'provider_confirmed';
        providerRef?: string;
      }>;
    };

    if (!Array.isArray(input.payments) || input.payments.length === 0) {
      throw new BadRequestException('Provide at least one payment tender entry.');
    }

    return this.idempotency.execute({
      scopeKey: `venue:${venueId}:bill:${billId}:pay`,
      operationId,
      payload: input,
      actorEmail: principal.email,
      venueId,
      run: async () => {
        const bill = await this.prisma.billingSlip.findUnique({
          where: { id: billId },
          include: { items: true, payments: true },
        });
        if (!bill) throw new NotFoundException('Bill not found.');
        this.access.assertSameCenter(bill.venueId, principal);

        const openShift = await this.prisma.shift.findFirst({
          where: { venueId, status: 'open' },
          orderBy: { openedAt: 'desc' },
        });

        const result = await this.prisma.$transaction(async (tx) => {
          // Serialize competing tills on the bill, then verify the balance under the lock.
          const locked = await tx.billingSlip.updateMany({
            where: { id: bill.id, venueId, paymentStatus: { in: ['unpaid','partial','awaiting_payment'] },
              totalPaise: bill.totalPaise, paidPaise: bill.paidPaise, refundedPaise: bill.refundedPaise },
            data: { paidPaise: { increment: 0 } },
          });
          const tenders = input.payments!;
          if (!locked.count || !tenders.length || tenders.some(p => !p || !Number.isSafeInteger(p.amountPaise) ||
            p.amountPaise <= 0 || !['cash','upi','card','pass_credit'].includes(p.method)) ||
            tenders.reduce((n,p)=>n+p.amountPaise,0) > bill.totalPaise - bill.paidPaise)
            throw new BadRequestException('Invalid payment or balance changed. Refresh the bill.');
          let cashDeltaPaise = 0;
          let upiDeltaPaise = 0;
          let cardDeltaPaise = 0;
          const methodsUsed: string[] = [];

          for (const p of input.payments!) {
            const amountPaise = Math.round(Number(p.amountPaise) || 0);
            if (amountPaise <= 0) continue;
            const method = ['cash', 'upi', 'card', 'pass_credit'].includes(p.method)
              ? p.method
              : 'cash';
            methodsUsed.push(method);

            const verificationMode =
              p.verificationMode === 'provider_confirmed'
                ? 'provider_confirmed'
                : 'manual_recorded';

            await tx.counterPayment.create({
              data: {
                venueId,
                billId: bill.id,
                shiftId: openShift?.id || null,
                amountPaise,
                paymentMethod: method,
                verificationMode,
                providerRef: p.providerRef?.trim() || null,
                collectedBy: principal.email,
              },
            });

            if (method === 'cash') cashDeltaPaise += amountPaise;
            if (method === 'upi') upiDeltaPaise += amountPaise;
            if (method === 'card') cardDeltaPaise += amountPaise;
          }

          if (openShift) {
            await tx.shift.update({
              where: { id: openShift.id, status: 'open' },
              data: {
                currentCashPaise: { increment: cashDeltaPaise },
                expectedCashPaise: { increment: cashDeltaPaise },
                totalUpiPaise: { increment: upiDeltaPaise },
                totalCardPaise: { increment: cardDeltaPaise },
                currentCash: { increment: toInrInt(cashDeltaPaise) },
                totalUpi: { increment: toInrInt(upiDeltaPaise) },
                totalCard: { increment: toInrInt(cardDeltaPaise) },
              },
            });
          }

          for (const item of bill.items) {
            if (item.itemType === 'product' && item.productId && !item.stockDeducted) {
              const dec = await tx.product.updateMany({
                where: {
                  id: item.productId,
                  venueId,
                  stockQty: { gte: item.quantity },
                },
                data: { stockQty: { decrement: item.quantity } },
              });
              if (dec.count === 1) {
                await tx.stockMovement.create({
                  data: {
                    venueId,
                    productId: item.productId,
                    movementType: 'sale',
                    qtyDelta: -item.quantity,
                    reason: `Settled on bill ${bill.slipNumber}`,
                    referenceId: bill.id,
                    actorEmail: principal.email,
                  },
                });
                await tx.billLineItem.update({
                  where: { id: item.id },
                  data: { stockDeducted: true },
                });
              }
            }
          }

          const uniqueMethods = Array.from(new Set(methodsUsed));
          await tx.billingSlip.update({
            where: { id: bill.id },
            data: {
              paymentMethod:
                uniqueMethods.length > 1 ? 'split' : uniqueMethods[0] || 'cash',
            },
          });

          const updated = await this.recomputeBillTotals(
            tx,
            bill.id,
            principal.venue.taxRatePercent,
          );

          if (updated.paymentStatus === 'paid' && bill.customerId) {
            const pointsEarned = Math.floor(updated.totalPaise / 10000);
            await tx.customerProfile.update({
              where: { id: bill.customerId },
              data: {
                visitCount: { increment: 1 },
                loyaltyPoints: { increment: pointsEarned },
              },
            });
          }

          await this.audit.record(
            {
              actorEmail: principal.email,
              actorRole: principal.canonicalRole,
              orgId: principal.orgId,
              venueId,
              action: 'bill.payment_collected',
              entityType: 'BillingSlip',
              entityId: bill.id,
              details: `Collected payment(s) [${uniqueMethods.join('+')}] on ${bill.slipNumber}. Status: ${updated.paymentStatus}.`,
            },
            tx,
          );

          await this.outbox.enqueue(tx, {
            orgId: principal.orgId,
            venueId,
            eventType: 'payment.collected',
            aggregateType: 'BillingSlip',
            aggregateId: bill.id,
            payload: {
              billId: bill.id,
              slipNumber: bill.slipNumber,
              methods: uniqueMethods,
              cashDeltaPaise,
              upiDeltaPaise,
              cardDeltaPaise,
              paymentStatus: updated.paymentStatus,
            },
          });

          return updated;
        });

        return result;
      },
    });
  }

  async refundBillPayment(
    billId: string,
    body: unknown,
    principal: CenterPrincipal,
    operationId?: string,
  ) {
    const input = (body || {}) as {
      amountPaise?: number;
      method?: 'cash' | 'upi' | 'card';
      reason?: string;
      managerPin?: string;
    };
    const authorizedBy = await this.assertManagerAuth(principal, input.managerPin);
    const venueId = principal.venueId;

    return this.idempotency.execute({
      scopeKey: `venue:${venueId}:bill:${billId}:refund`,
      operationId,
      payload: input,
      actorEmail: principal.email,
      venueId,
      run: async () => {
        const bill = await this.prisma.billingSlip.findUnique({
          where: { id: billId },
        });
        if (!bill) throw new NotFoundException('Bill not found.');
        this.access.assertSameCenter(bill.venueId, principal);

        const maxRefundable = Math.max(0, bill.paidPaise - bill.refundedPaise);
        const amountPaise = Number(input.amountPaise);
        const reason = input.reason?.trim();
        const method = input.method;
        if (!reason || !Number.isSafeInteger(amountPaise) || amountPaise <= 0 || amountPaise > maxRefundable ||
            !method || !['cash','upi','card'].includes(method))
          throw new BadRequestException('Check refund amount, method and reason.');

        const openShift = await this.prisma.shift.findFirst({
          where: { venueId, status: 'open' },
          orderBy: { openedAt: 'desc' },
        });

        return this.prisma.$transaction(async (tx) => {
          const lock = await tx.billingSlip.updateMany({
            where: { id: bill.id, venueId, paidPaise: bill.paidPaise, refundedPaise: bill.refundedPaise },
            data: { refundedPaise: { increment: 0 } },
          });
          if (!lock.count) throw new BadRequestException('Bill changed. Refresh before refunding.');
          await tx.counterPayment.create({
            data: {
              venueId,
              billId: bill.id,
              shiftId: openShift?.id || null,
              amountPaise,
              paymentMethod: method,
              verificationMode: 'manual_recorded',
              isRefund: true,
              refundReason: reason,
              authorizedBy,
              collectedBy: principal.email,
            },
          });

          if (openShift && method !== 'cash') {
            await tx.shift.update({where:{id:openShift.id,status:'open'}, data:method === 'upi' ? {totalUpiPaise:{decrement:amountPaise},totalUpi:{decrement:toInrInt(amountPaise)}} : {totalCardPaise:{decrement:amountPaise},totalCard:{decrement:toInrInt(amountPaise)}}});
          }
          if (openShift && method === 'cash') {
            await tx.shift.update({
              where: { id: openShift.id, status: 'open' },
              data: {
                currentCashPaise: { decrement: amountPaise },
                expectedCashPaise: { decrement: amountPaise },
                currentCash: { decrement: toInrInt(amountPaise) },
              },
            });
          }

          const updated = await this.recomputeBillTotals(
            tx,
            bill.id,
            principal.venue.taxRatePercent,
          );

          await this.audit.record(
            {
              actorEmail: authorizedBy,
              actorRole: principal.canonicalRole,
              orgId: principal.orgId,
              venueId,
              action: 'bill.refund_issued',
              entityType: 'BillingSlip',
              entityId: bill.id,
              details: `Refunded ₹${(amountPaise / 100).toFixed(2)} via ${method} on ${bill.slipNumber}. Reason: ${reason}`,
              reason,
            },
            tx,
          );

          await this.outbox.enqueue(tx, {
            orgId: principal.orgId,
            venueId,
            eventType: 'payment.refunded',
            aggregateType: 'BillingSlip',
            aggregateId: bill.id,
            payload: { billId: bill.id, amountPaise, method, reason },
          });

          return updated;
        });
      },
    });
  }
}
