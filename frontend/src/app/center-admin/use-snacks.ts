"use client";

// Snacks, drinks and extra controllers on a running session.
//
// While the cashier is tapping, this file holds one exact number per item: what should be on the bill.
// The screen shows that number, and the difference to what the server has is saved in the background,
// one request at a time. A page refresh that arrives half way can therefore never change the count.

import { useEffect, useRef, useState } from "react";
import { addSessionExtraAction } from "./client-actions";

export interface SnackLine {
  id: string;
  productId?: string | null;
  itemType?: string;
  description: string;
  quantity: number;
  unitPricePaise?: number;
  totalPaise: number;
}

export interface SnackProduct {
  id: string;
  name: string;
  pricePaise: number;
  stockQty?: number;
}

/** Extra controllers are counted the same way, under this id. */
export const CONTROLLER: SnackProduct = { id: "extra-controller", name: "Extra controller", pricePaise: 0 };

interface Entry {
  product: SnackProduct;
  count: number; // what the cashier wants on the bill
  have: number; // what the server last said is on it
  lines: SnackLine[]; // the server's bill lines for this product
  missed?: boolean; // one reload has already come in that did not agree yet
}
type Entries = Record<string, Record<string, Entry>>; // session id -> product id -> entry

const WAIT_MS = 350; // taps closer together than this are saved together
const MAX_STEP = 50; // most the server takes in one request

const total = (lines: SnackLine[]) => lines.reduce((sum, l) => sum + l.quantity, 0);

function fromSession(session: any, productId: string): { have: number; lines: SnackLine[] } {
  if (productId === CONTROLLER.id) return { have: Math.max(0, session?.extraControllers ?? 0), lines: [] };
  const lines = (session?.billingSlip?.items ?? []).filter((i: SnackLine) => i.productId === productId);
  return { have: total(lines), lines };
}

/** The bill lines for `count` pieces: new pieces at today's price, the newest ones taken off first. */
function linesFor({ product, count, lines }: Entry): SnackLine[] {
  let spare = total(lines) - count;
  if (spare < 0) {
    const quantity = -spare;
    return [...lines, { id: `new-${product.id}`, productId: product.id, itemType: "product", description: product.name, quantity, unitPricePaise: product.pricePaise, totalPaise: product.pricePaise * quantity }];
  }
  const kept: SnackLine[] = [];
  for (const line of [...lines].reverse()) {
    const off = Math.min(spare, line.quantity);
    spare -= off;
    const quantity = line.quantity - off;
    if (quantity > 0) kept.unshift({ ...line, quantity, totalPaise: Math.round((line.totalPaise / line.quantity) * quantity) });
  }
  return kept;
}

export function useSnacks({
  stations,
  onSaved,
  onError,
}: {
  stations: any[]; // straight from the server
  onSaved: () => void;
  onError: (message: string) => void;
}) {
  const live = useRef<Entries>({});
  const [entries, setEntries] = useState<Entries>({});
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const running = useRef<Record<string, Promise<boolean> | undefined>>({});

  const sessionById = (sessionId: string) => stations.find((s) => s.sessions?.[0]?.id === sessionId)?.sessions[0];

  const put = (sessionId: string, productId: string, entry: Entry | null) => {
    const lines = { ...live.current[sessionId] };
    if (entry) lines[productId] = entry;
    else delete lines[productId];
    live.current = { ...live.current, [sessionId]: lines };
    if (!Object.keys(lines).length) delete live.current[sessionId];
    setEntries(live.current);
  };

  // Let go of a number once the reloaded page agrees with it. A reload that began before the last
  // save does not agree yet, so it gets one more chance; after that the server is right.
  useEffect(() => {
    for (const [sessionId, items] of Object.entries(live.current)) {
      if (running.current[sessionId]) continue;
      const session = sessionById(sessionId);
      for (const [productId, entry] of Object.entries(items)) {
        if (entry.count !== entry.have) continue; // still to be saved
        if (!session || entry.missed || fromSession(session, productId).have === entry.have) put(sessionId, productId, null);
        else put(sessionId, productId, { ...entry, missed: true });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a reload of the page data matters here
  }, [stations]);

  const saveAll = async (sessionId: string) => {
    let ok = true;
    for (;;) {
      const next = Object.values(live.current[sessionId] ?? {}).find((e) => e.count !== e.have);
      if (!next) break;
      const id = next.product.id;
      const by = Math.max(-MAX_STEP, Math.min(MAX_STEP, next.count - next.have));
      try {
        const session = await addSessionExtraAction(
          sessionId,
          id === CONTROLLER.id ? { extraControllersDelta: by } : by > 0 ? { productId: id, quantity: by } : { removeProductId: id, quantity: -by },
          { quiet: true },
        );
        const saved = fromSession(session, id);
        const now = live.current[sessionId]?.[id] ?? next;
        // Keep taps made while saving, and follow the server if another counter changed the same item.
        put(sessionId, id, { ...now, ...saved, missed: false, count: Math.max(0, now.count + saved.have - (next.have + by)) });
      } catch (err: any) {
        ok = false;
        const now = live.current[sessionId]?.[id] ?? next;
        put(sessionId, id, { ...now, count: now.have });
        onError(err?.message || `${next.product.name} was not saved. Please try again.`);
      }
    }
    return ok;
  };

  /** Save this session's taps now. Resolves to false if something could not be saved. */
  const flush = (sessionId: string): Promise<boolean> => {
    clearTimeout(timers.current[sessionId]);
    // A save that is already running picks up newer taps by itself.
    return (running.current[sessionId] ??= saveAll(sessionId).then((ok) => {
      delete running.current[sessionId];
      if (live.current[sessionId]) onSaved();
      return ok;
    }));
  };

  /** One tap on + or −. */
  const change = (sessionId: string, product: SnackProduct, by: number) => {
    const entry = live.current[sessionId]?.[product.id] ?? { product, ...fromSession(sessionById(sessionId), product.id), count: fromSession(sessionById(sessionId), product.id).have };
    const count = Math.max(0, entry.count + by);
    if (count === entry.count) return;
    put(sessionId, product.id, { ...entry, count, missed: false });
    clearTimeout(timers.current[sessionId]);
    timers.current[sessionId] = setTimeout(() => void flush(sessionId), WAIT_MS);
  };

  /** The stations with every tapped number already on its bill. */
  const withSnacks = (list: any[]) =>
    list.map((station) => {
      const session = station.sessions?.[0];
      const own: Record<string, Entry> | undefined = session && entries[session.id];
      if (!own) return station;
      const next = { ...session };
      let items: SnackLine[] = session.billingSlip?.items ?? [];
      for (const entry of Object.values(own)) {
        const id = entry.product.id;
        if (id === CONTROLLER.id) {
          next.extraControllers = entry.count;
          continue;
        }
        // Swap this product's lines in place, so the bill does not jump around.
        const at = items.findIndex((i) => i.productId === id);
        const others = items.filter((i) => i.productId !== id);
        others.splice(at < 0 ? others.length : at, 0, ...linesFor(entry));
        items = others;
      }
      next.billingSlip = { ...session.billingSlip, items };
      return { ...station, sessions: [next] };
    });

  /** Pieces tapped but not yet taken from the stock number on screen (less than 0 when some were put back). */
  const notInStockYet = (productId: string) =>
    Object.entries(entries).reduce((sum, [sessionId, own]) => {
      const entry = own[productId];
      return entry ? sum + entry.count - fromSession(sessionById(sessionId), productId).have : sum;
    }, 0);

  const saving = Object.values(entries).some((own) => Object.values(own).some((e) => e.count !== e.have));

  return { change, flush, withSnacks, notInStockYet, entries, saving };
}

/** One line per item: two Test Drinks read "Test Drink × 2", not two lines. */
export function groupLines(items: SnackLine[]): SnackLine[] {
  const groups = new Map<string, SnackLine>();
  for (const item of items) {
    const each = item.unitPricePaise ?? Math.round(item.totalPaise / Math.max(1, item.quantity));
    // Only products are joined, and a changed price keeps its own line.
    const key = item.productId ? `${item.productId}|${each}` : item.id;
    const group = groups.get(key);
    if (group) {
      group.quantity += item.quantity;
      group.totalPaise += item.totalPaise;
    } else {
      groups.set(key, { ...item, id: key, unitPricePaise: each });
    }
  }
  return [...groups.values()];
}
