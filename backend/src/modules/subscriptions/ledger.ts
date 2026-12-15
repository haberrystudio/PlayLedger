import { BadRequestException } from '@nestjs/common';

type Entry = { id: string; kind: string; amount: number; target: string | null };

export function balance(entries: Entry[]) {
  const reversed = new Set(entries.map(e => e.target));
  return entries.reduce((sum, e) => {
    if (e.kind === 'reverse' || reversed.has(e.id)) return sum;
    return sum + (e.kind === 'charge' ? e.amount : -e.amount);
  }, 0);
}

export function posting(entries: Entry[], input: Record<string, unknown>) {
  const due = balance(entries);
  const { kind, value } = input;
  const item = { reference: null, target: null };
  if (kind === 'reverse') {
    const original = entries.find(e => e.id === input.target);
    if (!original || original.kind === 'reverse' || entries.some(e => e.target === original.id)) {
      throw new BadRequestException('Choose an unreversed entry.');
    }
    if (original.kind === 'charge' && original.amount > due) {
      throw new BadRequestException('Reverse related credits first.');
    }
    return { ...item, kind, amount: original.amount, target: original.id };
  }
  if (kind === 'waive' && due > 0) return { ...item, kind: 'offer', amount: due };
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0 || value > 100000000) {
    throw new BadRequestException('Enter a positive amount up to ₹10 lakh.');
  }
  if (kind === 'charge') return { ...item, kind, amount: value };
  if (kind === 'percent' && value > 10000) throw new BadRequestException('Maximum discount is 100%.');
  const amount = kind === 'percent' ? Math.round(due * value / 10000) : value;
  if (amount < 1 || amount > due) throw new BadRequestException('Credit must be within the outstanding balance.');
  if (kind === 'percent' || kind === 'offer') return { ...item, kind: 'offer', amount };
  if (kind === 'payment') {
    const reference = String(input.reference ?? '').trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9._/-]{2,79}$/.test(reference)) {
      throw new BadRequestException('Enter a unique receipt or bank reference (3–80 characters).');
    }
    return { ...item, kind, amount, reference };
  }
  throw new BadRequestException('Unsupported billing action.');
}
