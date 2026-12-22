import { BadRequestException } from '@nestjs/common';

export const TENDER_METHODS = ['cash', 'upi', 'card', 'pass_credit'] as const;
export type TenderMethod = (typeof TENDER_METHODS)[number];

export interface Tender {
  method: TenderMethod;
  amountPaise: number;
  verificationMode?: 'manual_recorded' | 'provider_confirmed';
  providerRef?: string;
}

const toInrInt = (paise: number) => Math.round(paise / 100);

/** Saves money received against a bill and adds it to the open cash drawer. Run it inside a transaction. */
export async function recordTenders(
  tx: any,
  params: { venueId: string; billId: string; shiftId: string | null; collectedBy: string; tenders: Tender[] },
) {
  const byMethod: Record<TenderMethod, number> = { cash: 0, upi: 0, card: 0, pass_credit: 0 };
  for (const t of params.tenders) {
    await tx.counterPayment.create({
      data: {
        venueId: params.venueId,
        billId: params.billId,
        shiftId: params.shiftId,
        amountPaise: t.amountPaise,
        paymentMethod: t.method,
        verificationMode:
          t.verificationMode === 'provider_confirmed' ? 'provider_confirmed' : 'manual_recorded',
        providerRef: t.providerRef?.trim() || null,
        collectedBy: params.collectedBy,
      },
    });
    byMethod[t.method] += t.amountPaise;
  }

  if (params.shiftId) {
    await tx.shift.update({
      where: { id: params.shiftId, status: 'open' },
      data: {
        currentCashPaise: { increment: byMethod.cash },
        expectedCashPaise: { increment: byMethod.cash },
        totalUpiPaise: { increment: byMethod.upi },
        totalCardPaise: { increment: byMethod.card },
        currentCash: { increment: toInrInt(byMethod.cash) },
        totalUpi: { increment: toInrInt(byMethod.upi) },
        totalCard: { increment: toInrInt(byMethod.card) },
      },
    });
  }

  const methods = [...new Set(params.tenders.map((t) => t.method))];
  return { byMethod, methods, paymentMethod: methods.length > 1 ? 'split' : methods[0] || 'cash' };
}

/** Checks the advance taken when a session starts: cash, UPI or both, at most ₹1,00,000. */
export function cleanAdvance(raw: unknown): Tender[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new BadRequestException('Check the advance amount.');
  const tenders = raw.map((p) => ({ method: p?.method, amountPaise: p?.amountPaise }) as Tender);
  const ok = tenders.every(
    (t) => ['cash', 'upi'].includes(t.method) && Number.isSafeInteger(t.amountPaise) && t.amountPaise > 0,
  );
  const total = tenders.reduce((sum, t) => sum + t.amountPaise, 0);
  if (!ok || total > 10_000_000) throw new BadRequestException('Check the advance amount.');
  return tenders;
}
