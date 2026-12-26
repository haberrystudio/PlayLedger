import { calculateSegmentBillingPaise } from '../pricing/billing';
import { validRates, cleanPlayerPriceTable, hasPriceOption, priceRowFor } from '../pricing/player-price-table';

// Runs against a local snapshot and again against authoritative rows in PostgreSQL.
// Never accept a client-supplied total, role, venue or actor.
export interface CounterEvent {
  id: string;
  at: string;
  path: string;
  body: Record<string, unknown>;
  drawerId?: string | null;
  before?: string;
  after?: string;
}
type Row = Record<string, any>;
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}
function integer(value: unknown, min: number, max: number) {
  const n = Number(value);
  check(Number.isSafeInteger(n) && n >= min && n <= max, 'Number outside allowed range');
  return n;
}
const inr = (n: number) => Math.round(n / 100);
const str = (s: unknown, n = 100) => (typeof s === 'string' ? s.trim().slice(0, n) : '');

export function classify(path: string) {
  if (/^stations(\/[\w-]+\/(edit|remove))?$/.test(path)) return 'station:manage';
  if (/^bills\/[\w-]+\/(payments|discount|refund)$/.test(path)) return 'billing:collect';
  if (/^shifts\/(open|[\w-]+\/(cash-movement|close))$/.test(path)) return 'shift:operate';
  if (path === 'inventory/products') return 'inventory:manage';
  if (path === 'players' || path === 'passes' || /^passes\/[\w-]+\/redeem$/.test(path)) return 'player:manage';
  if (path === 'bookings' || /^bookings\/[\w-]+\/status$/.test(path)) return 'booking:operate';
  if (path === 'pos/shop-sale' || path === 'pos/group-bill') return 'billing:collect';
  if (path === 'floor-plan') return 'floor_plan:edit';
  if (path === 'expenses') return 'shift:operate';
  if (/^inventory\/products\/[\w-]+\/adjust$/.test(path)) return 'inventory:manage';
  if (/^slips\/[\w-]+\/settle$/.test(path)) return 'billing:collect';
  if (/^sessions\/(start|[\w-]+\/(pause|resume|extend|stop|extras|transfer))$/.test(path)) return 'session:operate';
  throw new Error('This operation needs an online connection.');
}

export function decide(e: CounterEvent, state: Row): Row {
  const { path, body: b, at, id } = e;
  const { center: v, admin, station: t, session: s, bill, product } = state;
  const venueId = v.id;
  const permission = classify(path);
  check(admin.permissions.includes(permission), 'Permission denied');
  const when = new Date(at);
  check(Number.isFinite(+when), 'Invalid counter time');
  const actorEmail = admin.email;
  const target = path.split('/')[1];
  if (path.startsWith('shifts/')) {
    const shift = state.shift;
    const handoverNotes = str(b.handoverNotes, 500) || null;
    if (path === 'shifts/open') {
      check(!shift, 'A shift is already open');
      const n = integer(b.startingCashPaise, 0, 2147483647);
      const opened = {
        id,
        venueId,
        cashierName: admin.name || actorEmail,
        openedByEmail: actorEmail,
        openedAt: at,
        status: 'open',
        startingCashPaise: n,
        currentCashPaise: n,
        expectedCashPaise: n,
        startingCash: inr(n),
        currentCash: inr(n),
        totalUpi: 0,
        totalCard: 0,
        totalUpiPaise: 0,
        totalCardPaise: 0,
        handoverNotes,
      };
      return { opened, result: { ...opened, cashMovements: [] } };
    }
    check(shift && shift.id === target && shift.status === 'open', 'Drawer changed');
    const before = [shift.id, shift.expectedCashPaise, shift.totalUpiPaise, shift.totalCardPaise];
    if (path.endsWith('/close')) {
      const countedCashPaise = integer(b.countedCashPaise, 0, 2147483647);
      const cashDiffPaise = countedCashPaise - shift.expectedCashPaise;
      check(!cashDiffPaise || handoverNotes, 'Explain the drawer difference');
      const shiftPatch = {
        countedCashPaise,
        cashDiffPaise,
        handoverNotes,
        status: 'closed',
        closedAt: at,
        closedByEmail: actorEmail,
      };
      return {
        before,
        shiftPatch,
        result: { closed: { ...shift, ...shiftPatch }, runningSessionsHandedOver: state.running },
      };
    }
    const amountPaise = integer(b.amountPaise, 1, 2147483647),
      type = str(b.type),
      reason = str(b.reason, 500);
    check(['cash_in', 'cash_out', 'drop'].includes(type) && reason, 'Check movement and reason');
    const cashMovement = { id, venueId, amountPaise, type, reason, shiftId: target, actorEmail, createdAt: at };
    const delta = type === 'cash_in' ? amountPaise : -amountPaise;
    const currentCashPaise = integer(shift.currentCashPaise + delta, 0, 2147483647);
    return {
      before,
      cashMovement,
      shiftPatch: {
        currentCashPaise,
        currentCash: inr(currentCashPaise),
        expectedCashPaise: shift.expectedCashPaise + delta,
      },
      result: cashMovement,
    };
  }
  if (path === 'players') {
    const name = str(b.name),
      phone = str(b.phone, 32) || null;
    check(name && !state.phoneTaken, 'Enter a name and a unique phone number');
    const customer = {
      id,
      venueId,
      name,
      phone,
      email: str(b.email, 254).toLowerCase() || null,
      favoriteStation: str(b.favoriteStation) || null,
      visitCount: 0,
      loyaltyPoints: 0,
      createdAt: at,
    };
    return { customer, result: customer };
  }
  if (path === 'passes') {
    const customer = state.customer;
    const name = str(b.name),
      units = integer(b.totalUnits ?? 10, 1, 1000000);
    check(name && customer && customer.id === b.customerId, 'Choose an existing player and pass name');
    const pass = {
      id,
      venueId,
      customerId: customer.id,
      name,
      passType: b.passType === 'visits' ? 'visits' : 'hours',
      totalUnits: units,
      remainingUnits: units,
      pricePaise: integer(b.pricePaise ?? 0, 0, 2147483647),
      status: 'active',
      createdAt: at,
      expiresAt: new Date(+when + integer(b.validDays ?? 30, 1, 3650) * 86400000).toISOString(),
    };
    return { pass, result: { ...pass, customer: { name: customer.name, phone: customer.phone } } };
  }
  if (path.startsWith('passes/')) {
    const p = state.pass,
      units = integer(b.units ?? 1, 1, 1000000);
    check(
      p &&
        p.id === target &&
        p.status === 'active' &&
        (!p.expiresAt || Date.parse(p.expiresAt) > +when) &&
        p.remainingUnits >= units,
      'Pass expired or insufficient units',
    );
    const remainingUnits = p.remainingUnits - units;
    const passPatch = { remainingUnits, status: remainingUnits ? 'active' : 'exhausted' };
    return { before: p.remainingUnits, passPatch, result: { ...p, ...passPatch } };
  }
  if (path === 'inventory/products') {
    check(admin.role !== 'staff' && admin.canonicalRole !== 'STAFF', 'Manager required');
    const name = str(b.name),
      category = str(b.category) || 'drink';
    check(name && ['drink', 'snack', 'accessory', 'pass'].includes(category), 'Check product name and category');
    const fields = {
      name,
      category,
      pricePaise: integer(b.pricePaise, 100, 100000000),
      sku: str(b.sku) || null,
      lowStockThreshold: integer(b.lowStockThreshold ?? 5, 0, 1000000),
    };
    if (b.id) {
      check(product && product.id === b.id, 'Product missing');
      return {
        before: [
          product.name,
          product.pricePaise,
          product.category,
          product.sku ?? null,
          product.lowStockThreshold,
        ],
        productPatch: fields,
        result: { ...product, ...fields },
      };
    }
    const stockQty = integer(b.stockQty ?? 0, 0, 1000000);
    const newProduct = { id, venueId, ...fields, stockQty, active: true };
    return {
      newProduct,
      result: newProduct,
      opening: stockQty
        ? {
            venueId,
            productId: id,
            movementType: 'receipt',
            qtyDelta: stockQty,
            reason: 'Initial opening stock',
            actorEmail,
            createdAt: at,
          }
        : null,
    };
  }
  if (path === 'bookings') {
    const station = state.stations.find((x: Row) => x.id === b.stationId);
    const customerName = str(b.customerName);
    const start = Date.parse(str(b.startTime)),
      end = Date.parse(str(b.endTime));
    check(
      station && customerName && start < end && (!b.customerId || state.customer?.id === b.customerId),
      'Check booking details',
    );
    check(
      !state.bookings.some(
        (x: Row) =>
          x.stationId === station.id &&
          ['confirmed', 'checked_in'].includes(x.status) &&
          Date.parse(x.startTime) < end &&
          Date.parse(x.endTime) > start,
      ),
      'Station already booked',
    );
    const booking = {
      id,
      venueId,
      stationId: station.id,
      customerName,
      customerPhone: str(b.customerPhone, 32) || null,
      customerId: b.customerId || null,
      partySize: integer(b.partySize ?? 1, 1, 1000),
      depositPaise: integer(b.depositPaise ?? 0, 0, 2147483647),
      notes: str(b.notes, 500) || null,
      startTime: new Date(start).toISOString(),
      endTime: new Date(end).toISOString(),
      status: 'confirmed',
    };
    return {
      booking,
      result: { ...booking, station: { id: station.id, name: station.name, stationType: station.stationType } },
    };
  }
  if (path.startsWith('bookings/')) {
    const booking = state.bookings.find((x: Row) => x.id === target);
    const status = str(b.status);
    check(
      booking && ['cancelled', 'no_show'].includes(status) && booking.status === 'confirmed',
      'Check booking online',
    );
    return { before: booking.status, bookingStatus: status, result: { ...booking, status } };
  }
  if (path === 'floor-plan') {
    const plan = b.floorPlan as Row;
    check(plan && Array.isArray(plan.elements) && Array.isArray(b.stationPlacements), 'Invalid layout');
    const stations: Row[] = state.stations;
    const placements = b.stationPlacements.map((p) => {
      check(p && stations.some((t) => t.id === p.stationId), 'Station missing');
      const data = {
        floorX: p.floorX ?? null,
        floorY: p.floorY ?? null,
        floorW: p.floorW ?? 110,
        floorH: p.floorH ?? 76,
        floorRotation: p.floorRotation ?? 0,
        isPlacedOnFloor: !!p.isPlacedOnFloor,
      };
      for (const n of [data.floorX, data.floorY, data.floorW, data.floorH, data.floorRotation])
        check(n === null || (Number.isFinite(n) && Math.abs(n) <= 10000), 'Invalid coordinates');
      return { id: p.stationId, data };
    });
    const floorPlan = {
      width: integer(plan.width || 960, 1, 10000),
      height: integer(plan.height || 580, 1, 10000),
      gridSize: integer(plan.gridSize || 20, 1, 1000),
      elements: plan.elements,
      ...(Array.isArray(plan.outline) ? { outline: plan.outline } : {}),
    };
    const canonical = (value: any): any =>
      Array.isArray(value)
        ? value.map(canonical)
        : value && typeof value === 'object'
          ? Object.fromEntries(
              Object.keys(value)
                .sort()
                .map((key) => [key, canonical(value[key])]),
            )
          : value;
    return {
      before: [
        canonical(v.floorPlan ?? null),
        placements.map((p) => {
          const t = stations.find((t) => t.id === p.id)!;
          return [t.id, t.floorX, t.floorY, t.floorW, t.floorH, t.floorRotation, t.isPlacedOnFloor];
        }),
      ],
      floorPlan,
      placements,
      result: { venueId, venueName: v.name, floorPlan },
    };
  }
  if (permission === 'station:manage') {
    const create = path === 'stations';
    check(create || t, 'Station missing');
    if (!create && (path.endsWith('/remove') || b.status)) {
      check(['ready', 'maintenance'].includes(t.status), 'Station is in use');
      const before = [t.id, t.status, t.name, t.hourlyRatePaise, t.halfHourRatePaise];
      if (path.endsWith('/remove')) {
        check(!state.stationUsed, 'This station has history. Use maintenance mode instead.');
        return { before, removeStation: true, result: { deleted: true, id: t.id } };
      }
      check(['ready', 'maintenance'].includes(String(b.status)), 'Invalid status');
      return { before, stationStatus: b.status, result: { ...t, status: b.status } };
    }
    const name = typeof b.name === 'string' ? b.name.trim().replace(/\s+/g, ' ') : '';
    const stationType = str(b.stationType, 60);
    check(
      /^(?=.*[\p{L}\p{N}])[\p{L}\p{M}\p{N} ._#()&-]{1,50}$/u.test(name) && stationType,
      'Check station name and type',
    );
    check(!state.duplicate, 'Station name already in use');
    function price(value: unknown) {
      check(typeof value === 'number' && /^\d+(\.\d{1,2})?$/.test(String(value)), 'Invalid station rate');
      return Math.round(value * 100);
    }
    const half = price(b.halfHourRateInr),
      hour = price(b.hourlyRateInr);
    check(validRates(half, hour, b.playerPriceTable), 'Invalid station pricing');
    const fields = {
      name,
      stationType,
      specs: str(b.specs, 500) || null,
      playerPriceTable: cleanPlayerPriceTable(b.playerPriceTable),
      hourlyRateInr: inr(hour),
      halfHourRateInr: inr(half),
      hourlyRatePaise: hour,
      halfHourRatePaise: half,
    };
    const base = create
      ? {
          id,
          venueId,
          status: 'ready',
          floorName: 'Ground Floor',
          zoneName: 'Main Arena',
          floorW: 110,
          floorH: 76,
          floorX: null,
          floorY: null,
          floorRotation: 0,
          isPlacedOnFloor: false,
          extraControllerPaise: 5000,
          perPlayerPricing: false,
          totalControllers: 2,
          workingControllers: 2,
          gamesInstalled: [],
          equipmentStatus: 'healthy',
          sessions: [],
        }
      : t;
    const before = create
      ? null
      : [
          t.name,
          t.stationType,
          t.hourlyRatePaise,
          t.halfHourRatePaise,
          t.specs ?? null,
          Object.entries(t.playerPriceTable ?? {})
            .sort()
            .map(([k, v]: [string, any]) => [k, v.half, v.hour]),
        ];
    return { before, stationFields: fields, result: { ...base, ...fields } };
  }
  if (path === 'expenses') {
    const spentOn = str(b.spentOn) || new Date(+when + 19800000).toISOString().slice(0, 10);
    check(/^\d{4}-\d\d-\d\d$/.test(spentOn) && new Date(spentOn).toISOString().startsWith(spentOn), 'Invalid date');
    const expense = {
      id,
      venueId,
      category: str(b.category, 40) || 'Other',
      amountPaise: integer(b.amountPaise, 100, 1000000000),
      note: str(b.note, 200),
      spentOn: spentOn + 'T00:00:00.000Z',
      paidBy: str(b.paidBy) || 'cash',
      actorEmail,
      createdAt: at,
    };
    check(expense.paidBy === 'cash', 'Offline expenses must be cash');
    return { expense, result: expense };
  }
  if (permission === 'inventory:manage') {
    check(product, 'Product unavailable');
    const movementType = str(b.movementType) || 'receipt';
    check(['receipt', 'damaged', 'adjustment'].includes(movementType), 'Invalid movement');
    const qty = integer(b.qty, -100000, 100000);
    const qtyDelta = movementType === 'receipt' ? Math.abs(qty) : movementType === 'damaged' ? -Math.abs(qty) : qty;
    const stockQty = product.stockQty + qtyDelta;
    check(qty && stockQty >= 0, 'Insufficient stock or invalid quantity');
    return {
      before: product.stockQty,
      stockQty,
      result: { ...product, stockQty },
      movement: {
        id,
        venueId,
        productId: product.id,
        movementType,
        qtyDelta,
        actorEmail,
        reason: str(b.reason),
        createdAt: at,
      },
    };
  }
  if (path === 'pos/shop-sale' || path === 'pos/group-bill') {
    const group = path === 'pos/group-bill';
    const sources: Row[] = [],
      items: Row[] = [],
      sales: Row[] = [],
      payments: Row[] = [];
    const before: unknown[] = [state.shiftId ?? null];
    if (group) {
      check(
        Array.isArray(b.billIds) &&
          b.billIds.length >= 2 &&
          b.billIds.length <= 100 &&
          new Set(b.billIds).size === b.billIds.length,
        'Select distinct unpaid bills',
      );
      for (const key of b.billIds) {
        const src = state.bills.find((bill: Row) => bill.id === key);
        check(
          src &&
            ['unpaid', 'partial', 'awaiting_payment'].includes(src.paymentStatus) &&
            !src.customerId &&
            !src.refundedPaise &&
            !src.discountPaise &&
            !src.depositAppliedPaise &&
            src.items?.length &&
            !src.items.some((i: Row) => i.productId && !i.stockDeducted),
          'Check selected bills online',
        );
        sources.push(src);
        before.push([src.id, src.totalPaise, src.paidPaise, src.paymentStatus]);
        for (const line of src.items)
          items.push({
            itemType: line.itemType,
            productId: line.productId ?? null,
            description: line.description + ' (' + src.stationName + ')',
            quantity: line.quantity,
            unitPricePaise: line.unitPricePaise,
            totalPaise: line.totalPaise,
            stockDeducted: true,
          });
        for (const p of src.payments || []) payments.push({ ...p, billId: id });
      }
    } else {
      check(
        !b.customerId && Array.isArray(b.items) && b.items.length > 0 && b.items.length <= 100,
        'Select shop items',
      );
      for (const line of b.items) {
        const p = state.products.find((item: Row) => item.id === line.productId);
        const quantity = integer(line.quantity, 1, 50);
        check(
          p && p.active !== false && p.stockQty >= quantity && !sales.some((row) => row.productId === p.id),
          'Check stock and quantities',
        );
        before.push([p.id, p.stockQty, p.pricePaise]);
        sales.push({
          venueId,
          productId: p.id,
          movementType: 'sale',
          qtyDelta: -quantity,
          referenceId: id,
          actorEmail,
          createdAt: at,
        });
        items.push({
          itemType: 'product',
          productId: p.id,
          description: p.name,
          quantity,
          unitPricePaise: p.pricePaise,
          totalPaise: p.pricePaise * quantity,
          stockDeducted: true,
        });
      }
    }
    const paidPaise = payments.reduce((n, p) => n + p.amountPaise, 0);
    check(paidPaise === sources.reduce((n, p) => n + p.paidPaise, 0), 'Refresh incomplete payment history');
    const subtotalPaise = items.reduce((n, item) => n + item.totalPaise, 0);
    const taxPaise = Math.round((subtotalPaise * Math.max(0, v.taxRatePercent || 0)) / 100);
    const totalPaise = integer(subtotalPaise + taxPaise, 1, 2147483647);
    check(totalPaise > paidPaise, 'Check overpaid bills online');
    const invoice = {
      id,
      venueId,
      shiftId: state.shiftId ?? null,
      slipNumber: 'PC-' + id,
      billType: group ? 'group' : 'shop',
      stationName: group ? sources.map((src) => src.stationName).join(' + ') : 'Counter POS',
      stationType: group ? 'Group Bill' : 'Shop',
      customerName: group
        ? str(b.groupName) || sources[0].customerName + ' (Group)'
        : str(b.customerName) || 'Walk-in Shop Customer',
      startedAt: at,
      endedAt: at,
      issuedAt: at,
      saleDate: at,
      issuedBy: actorEmail,
      paidPaise,
      paymentStatus: paidPaise ? 'partial' : 'awaiting_payment',
      paymentMethod: payments.length ? 'split' : 'pending',
      subtotalPaise,
      subtotalInr: inr(subtotalPaise),
      taxPaise,
      taxInr: inr(taxPaise),
      totalPaise,
      totalInr: inr(totalPaise),
    };
    return {
      before: [...before, totalPaise],
      invoice,
      items,
      sales,
      merged: sources.map((src) => src.id),
      result: { ...invoice, items: items.map((p, i) => ({ ...p, id: id + '-' + i })), payments },
    };
  }
  if (permission === 'billing:collect') {
    if (path.endsWith('/discount') || path.endsWith('/refund')) {
      check(
        ['OWNER', 'CENTER_ADMIN'].includes(admin.canonicalRole),
        'Manager approval requires an online connection',
      );
      const reason = str(b.reason, 500);
      check(
        reason && bill && !['draft_open', 'merged_into_group', 'refunded'].includes(bill.paymentStatus),
        'Check bill and reason',
      );
      const before = [
        bill.totalPaise,
        bill.paidPaise,
        bill.refundedPaise || 0,
        bill.discountPaise || 0,
        bill.paymentStatus,
      ];
      if (path.endsWith('/discount')) {
        check(
          !bill.paidPaise && ['unpaid', 'awaiting_payment'].includes(bill.paymentStatus),
          'Only unpaid bills can be discounted',
        );
        const discountPaise = integer(b.discountPaise, 0, bill.subtotalPaise);
        const base = bill.subtotalPaise - discountPaise;
        const taxPaise = Math.round((base * Math.max(0, v.taxRatePercent || 0)) / 100);
        const totalPaise = integer(base + taxPaise - (bill.depositAppliedPaise || 0), 1, 2147483647);
        const discount = {
          discountPaise,
          discountReason: reason + ' (' + actorEmail + ')',
          totalPaise,
          taxPaise,
          totalInr: inr(totalPaise),
          taxInr: inr(taxPaise),
        };
        return { before: [...before, totalPaise], discount, result: { ...bill, ...discount } };
      }
      const method = str(b.method);
      check(['cash', 'upi', 'card'].includes(method), 'Check refund method');
      const amountPaise = integer(b.amountPaise, 1, bill.paidPaise - (bill.refundedPaise || 0));
      const refundedPaise = (bill.refundedPaise || 0) + amountPaise;
      const settlement = {
        refundedPaise,
        paymentStatus: refundedPaise === bill.paidPaise ? 'refunded' : bill.paymentStatus,
      };
      const payment = {
        id,
        venueId,
        billId: bill.id,
        shiftId: state.shiftId ?? null,
        paymentMethod: method,
        amountPaise,
        collectedBy: actorEmail,
        collectedAt: at,
        verificationMode: 'manual_recorded',
        isRefund: true,
        refundReason: reason,
        authorizedBy: actorEmail,
      };
      return {
        before,
        settlement,
        payments: [payment],
        result: { ...bill, ...settlement, payments: [...(bill.payments || []), payment] },
      };
    }
    if (path.startsWith('bills/')) {
      check(
        bill &&
          ['unpaid', 'partial', 'awaiting_payment'].includes(bill.paymentStatus) &&
          !bill.refundedPaise &&
          !bill.customerId &&
          !bill.depositAppliedPaise &&
          !bill.items?.some((i: Row) => i.productId && !i.stockDeducted) &&
          +when >= Date.parse(bill.issuedAt),
        'This bill needs online review',
      );
      check(Array.isArray(b.payments) && b.payments.length > 0 && b.payments.length <= 12, 'Check payments');
      const payments = b.payments.map((p, i) => {
        check(
          p &&
            ['cash', 'upi', 'card'].includes(p.method) &&
            (!p.verificationMode || p.verificationMode === 'manual_recorded'),
          'Manual payments only',
        );
        return {
          id: id + '-' + i,
          venueId,
          billId: bill.id,
          shiftId: state.shiftId ?? null,
          paymentMethod: p.method,
          amountPaise: integer(p.amountPaise, 1, 2147483647),
          collectedBy: actorEmail,
          collectedAt: at,
          verificationMode: 'manual_recorded',
          providerRef: str(p.providerRef, 100) || null,
        };
      });
      const paidPaise = (bill.paidPaise || 0) + payments.reduce((sum, p) => sum + p.amountPaise, 0);
      check(paidPaise <= bill.totalPaise, 'Payment exceeds remaining balance');
      const paid = paidPaise === bill.totalPaise;
      const ledger = [...(bill.payments || []), ...payments];
      const paymentMethod =
        new Set(ledger.map((p) => p.paymentMethod)).size > 1 ? 'split' : payments[0].paymentMethod;
      const settlement = {
        paidPaise,
        paymentMethod,
        paymentStatus: paid ? 'paid' : 'partial',
        paidAt: paid ? at : null,
      };
      return {
        before: [bill.totalPaise, bill.paymentStatus, bill.paidPaise || 0],
        payments,
        settlement,
        result: { ...bill, ...settlement, payments: ledger },
      };
    }
    check(b.paymentMethod === 'cash', 'Only cash can be settled offline');
    check(
      bill &&
        ['unpaid', 'awaiting_payment'].includes(bill.paymentStatus) &&
        !bill.paidPaise &&
        !bill.refundedPaise &&
        bill.totalPaise > 0 &&
        +when >= Date.parse(bill.issuedAt),
      'Refresh this bill online',
    );
    const settlement = { paymentMethod: 'cash', paymentStatus: 'paid', paidPaise: bill.totalPaise, paidAt: at };
    const payment = {
      id,
      venueId,
      billId: bill.id,
      shiftId: bill.shiftId ?? null,
      paymentMethod: 'cash',
      amountPaise: bill.totalPaise,
      collectedBy: actorEmail,
      collectedAt: at,
    };
    return {
      before: [bill.totalPaise, bill.paymentStatus],
      payment,
      settlement,
      result: { ...bill, ...settlement, payments: [...(bill.payments ?? []), payment] },
    };
  }
  check(t, 'Station missing');
  if (path === 'sessions/start') {
    check(t.status === 'ready' && !s && !b.bookingId, 'Only ready walk-in stations can start offline');
    check(!b.startedMinutesAgo && !b.customerId, 'Linked customers and backdating need internet');
    const playerCount = integer(b.playerCount ?? 1, 1, 12);
    const extraControllers = integer(b.extraControllers ?? 0, 0, 8);
    const priceOption = str(b.priceOption, 30);
    check(!priceOption || hasPriceOption(t.playerPriceTable, priceOption), 'This station has no such price');
    const row = priceRowFor(t.playerPriceTable, playerCount, priceOption);
    const ist = new Date(+when + 19800000);
    const weekend = [0, 6].includes(ist.getUTCDay());
    const peak = ist.getUTCHours() >= v.peakStartHour && ist.getUTCHours() < v.peakEndHour;
    const base = t.hourlyRatePaise || t.hourlyRateInr * 100;
    const half = t.halfHourRatePaise || t.halfHourRateInr * 100;
    const rate = weekend
      ? (t.weekendHourlyPaise ?? Math.round((base * Math.max(100, v.weekendMultiplierPct)) / 100))
      : peak
        ? (t.peakHourlyPaise ?? Math.round((base * Math.max(100, v.peakMultiplierPct)) / 100))
        : base;
    const segment = {
      stationId: t.id,
      stationName: priceOption ? `${t.name}, ${priceOption}` : t.name,
      stationType: t.stationType,
      ...(priceOption ? { priceOption } : {}),
      startedAt: at,
      hourlyRatePaise: row?.hour ?? rate,
      halfHourRatePaise: row?.half ?? Math.round((rate * half) / Math.max(1, base)),
      extraControllerPaise: t.extraControllerPaise || v.extraControllerRatePaise,
      extraControllers,
      playerCount,
      perPlayerPricing: row ? false : t.perPlayerPricing,
    };
    const sessionMode = b.sessionMode === 'open' ? 'open' : 'countdown';
    const start = {
      id,
      venueId,
      stationId: t.id,
      customerName: str(b.customerName) || 'Walk-in',
      customerPhone: str(b.customerPhone, 20) || null,
      groupName: str(b.groupName) || null,
      sessionMode,
      durationMinutes: sessionMode === 'open' ? 0 : integer(b.durationMinutes ?? 60, 15, 720),
      playerCount,
      extraControllers,
      controllersCheckedOut: 1 + extraControllers,
      startedAt: at,
      totalPausedSeconds: 0,
      pausedAt: null,
      pauseLogs: [],
      rateSegments: [segment],
      hourlyRateInr: inr(segment.hourlyRatePaise),
      halfHourRateInr: inr(segment.halfHourRatePaise),
      rateAmount: inr(segment.hourlyRatePaise),
      status: 'active',
    };
    if (Array.isArray(b.advancePayments) && b.advancePayments.length) {
      check(
        admin.permissions.includes('billing:collect') && b.advancePayments.length <= 2,
        'Check advance or permissions',
      );
      const payments = b.advancePayments.map((p, i) => {
        check(p && ['cash', 'upi'].includes(p.method), 'Cash or manual UPI only');
        return {
          id: id + '-' + i,
          billId: id,
          venueId,
          shiftId: state.shiftId ?? null,
          paymentMethod: p.method,
          amountPaise: integer(p.amountPaise, 1, 100000000),
          collectedBy: actorEmail,
          collectedAt: at,
          verificationMode: 'manual_recorded',
        };
      });
      const draft = {
        id,
        slipNumber: 'PC-' + id,
        venueId,
        sessionId: id,
        shiftId: state.shiftId ?? null,
        stationName: t.name,
        stationType: t.stationType,
        customerName: start.customerName,
        startedAt: at,
        endedAt: at,
        issuedAt: at,
        issuedBy: actorEmail,
        paidPaise: payments.reduce((n, p) => n + p.amountPaise, 0),
        paymentStatus: 'draft_open',
        paymentMethod: payments.length > 1 ? 'split' : payments[0].paymentMethod,
      };
      return {
        before: [t.status, segment, draft.shiftId],
        start,
        draft,
        payments,
        status: 'occupied',
        result: { ...start, billingSlip: { ...draft, items: [], payments } },
      };
    }
    return { before: [t.status, segment], start, status: 'occupied', result: start };
  }
  check(
    s && ['paused', 'active'].includes(s.status) && +when >= Date.parse(s.pausedAt || s.startedAt),
    'Session changed or clock invalid',
  );
  const action = path.split('/')[2];
  const before = [s.id, s.status, s.durationMinutes, s.totalPausedSeconds, s.pausedAt, s.extraControllers];
  const logs = [...(s.pauseLogs || [])];
  const patch: Row = {};
  if (action === 'transfer') {
    const dest = state.destination;
    const segments: Row[] = [...(s.rateSegments || [])];
    const prev = segments.at(-1);
    check(
      prev && dest && dest.id === b.targetStationId && dest.id !== t.id && dest.status === 'ready',
      'Choose a free station',
    );
    const option =
      prev.priceOption && hasPriceOption(dest.playerPriceTable, prev.priceOption) ? prev.priceOption : '';
    const { start } = decide(
      {
        id,
        at,
        path: 'sessions/start',
        body: {
          stationId: dest.id,
          playerCount: s.playerCount,
          extraControllers: s.extraControllers,
          priceOption: option,
        },
      },
      { ...state, station: dest, session: null },
    );
    const next = start.rateSegments[0];
    if (b.previewOnly)
      return {
        preview: true,
        result: {
          preview: true,
          fromStation: t.name,
          toStation: dest.name,
          toStationType: dest.stationType,
          currentHourlyPaise: prev.hourlyRatePaise,
          newHourlyPaise: next.hourlyRatePaise,
          newHalfHourPaise: next.halfHourRatePaise,
        },
      };
    const same = ['hourlyRatePaise', 'halfHourRatePaise', 'extraControllerPaise', 'perPlayerPricing'].every(
      (k) => prev[k] === next[k],
    );
    if (same)
      segments[segments.length - 1] = {
        ...prev,
        stationId: dest.id,
        stationName: prev.stationName + ' → ' + dest.name,
        stationType: dest.stationType,
      };
    else {
      const played =
        Math.floor(((s.pausedAt ? Date.parse(s.pausedAt) : +when) - Date.parse(s.startedAt)) / 1000) -
        s.totalPausedSeconds;
      const prior = segments.slice(0, -1).reduce((sum, p) => sum + (p.activeSeconds || 0), 0);
      segments[segments.length - 1] = { ...prev, endedAt: at, activeSeconds: Math.max(0, played - prior) };
      segments.push(next);
    }
    Object.assign(patch, {
      stationId: dest.id,
      hourlyRateInr: start.hourlyRateInr,
      halfHourRateInr: start.halfHourRateInr,
      rateSegments: segments,
      transferHistory: [
        ...(s.transferHistory || []),
        {
          at,
          fromStationId: t.id,
          fromStationName: t.name,
          toStationId: dest.id,
          toStationName: dest.name,
          newHourlyPaise: next.hourlyRatePaise,
        },
      ],
    });
    return {
      before: [...before, t.id, next],
      patch,
      destination: dest.id,
      status: s.status === 'paused' ? 'paused' : 'occupied',
      result: { ...s, ...patch, station: { id: dest.id, name: dest.name, stationType: dest.stationType } },
    };
  }
  if (action === 'extras') {
    check(
      product && product.id === b.productId && !s.bookingId && !s.customerId && !b.removeProductId,
      'Select a snack for a walk-in',
    );
    const quantity = integer(b.quantity ?? 1, 1, 50);
    check(
      product.stockQty >= quantity && (!s.billingSlip || s.billingSlip.paymentStatus === 'draft_open'),
      'Check stock or bill',
    );
    const draft = s.billingSlip ?? {
      id,
      slipNumber: 'PC-' + id,
      venueId,
      sessionId: s.id,
      stationName: t.name,
      stationType: t.stationType,
      customerName: s.customerName,
      startedAt: s.startedAt,
      endedAt: at,
      issuedAt: at,
      issuedBy: actorEmail,
      paidPaise: 0,
      paymentStatus: 'draft_open',
    };
    const line = {
      id,
      billId: draft.id,
      itemType: 'product',
      productId: product.id,
      description: product.name,
      quantity,
      unitPricePaise: product.pricePaise,
      totalPaise: integer(product.pricePaise * quantity, 0, 2147483647),
      stockDeducted: true,
    };
    const billingSlip = { ...draft, items: [...(draft.items || []), line] };
    return {
      before: [...before, product.id, product.stockQty, product.pricePaise, draft.id],
      draft: s.billingSlip ? null : draft,
      line,
      status: t.status,
      stockQty: product.stockQty - quantity,
      movement: {
        id,
        venueId,
        productId: product.id,
        movementType: 'sale',
        qtyDelta: -quantity,
        actorEmail,
        referenceId: s.id,
        createdAt: at,
      },
      result: { ...s, billingSlip },
    };
  }
  if (action === 'pause') {
    check(s.status === 'active', 'Already paused');
    Object.assign(patch, { status: 'paused', pausedAt: at, pauseLogs: [...logs, { pausedAt: at }] });
  } else if (action === 'resume') {
    check(s.status === 'paused' && s.pausedAt, 'Session is not paused');
    const durationSeconds = Math.floor((+when - Date.parse(s.pausedAt)) / 1000);
    if (logs.length) logs[logs.length - 1] = { ...logs.at(-1), resumedAt: at, durationSeconds };
    Object.assign(patch, {
      status: 'active',
      pausedAt: null,
      pauseLogs: logs,
      totalPausedSeconds: s.totalPausedSeconds + durationSeconds,
    });
  } else if (action === 'extend') {
    patch.durationMinutes = s.durationMinutes + integer(b.addMinutes, 1, 720);
  } else {
    check(
      !s.bookingId &&
        !s.customerId &&
        (!s.billingSlip ||
          (s.billingSlip.paymentStatus === 'draft_open' &&
            !s.billingSlip.discountPaise &&
            !s.billingSlip.refundedPaise &&
            s.billingSlip.items?.every((i: Row) => i.stockDeducted))) &&
        s.rateSegments?.length &&
        !b.markPaid,
      'Finish bookings and open item bills online',
    );
    const calc = calculateSegmentBillingPaise({
      segments: s.rateSegments,
      startedAt: new Date(s.startedAt),
      endedAt: when,
      totalPausedSeconds: s.totalPausedSeconds,
      pausedAt: s.pausedAt ? new Date(s.pausedAt) : null,
      billingRule: v.billingRule,
      graceMinutes: v.graceMinutes,
      pauseBillingMode: v.pauseBillingMode,
      taxRatePercent: v.taxRatePercent,
    });
    const { wallSeconds, pausedSeconds, activeSeconds } = calc;
    const draft = s.billingSlip;
    const subtotalPaise =
      calc.playSubtotalPaise +
      calc.controllerSubtotalPaise +
      (draft?.items || []).reduce((n: number, i: Row) => n + i.totalPaise, 0);
    const taxPaise = Math.round((subtotalPaise * Math.max(0, v.taxRatePercent || 0)) / 100);
    const totalPaise = integer(subtotalPaise + taxPaise, 0, 2147483647);
    Object.assign(patch, {
      status: 'completed',
      endedAt: at,
      activeSeconds,
      totalPausedSeconds: pausedSeconds,
      pausedAt: null,
      billedAmountPaise: totalPaise,
      billedAmountInr: inr(totalPaise),
    });
    const invoice = {
      id,
      slipNumber: 'PC-' + id,
      venueId,
      sessionId: s.id,
      shiftId: state.shiftId ?? null,
      stationName: t.name,
      stationType: t.stationType,
      customerName: s.customerName,
      issuedBy: actorEmail,
      issuedAt: at,
      saleDate: at,
      startedAt: s.startedAt,
      endedAt: at,
      wallSeconds,
      pausedSeconds,
      activeSeconds,
      hourlyRateInr: s.hourlyRateInr,
      halfHourRateInr: s.halfHourRateInr,
      billingRule: v.billingRule,
      subtotalPaise,
      taxPaise,
      totalPaise,
      subtotalInr: inr(subtotalPaise),
      taxInr: inr(taxPaise),
      totalInr: inr(totalPaise),
      paymentStatus: 'unpaid',
      paymentMethod: 'pending',
      paidPaise: 0,
    };
    const items = [calc.playSubtotalPaise, calc.controllerSubtotalPaise]
      .map((amount, i) => ({
        itemType: i ? 'controller' : 'play',
        description: i ? 'Extra controllers' : 'Play time',
        unitPricePaise: amount,
        totalPaise: amount,
      }))
      .filter((item) => item.totalPaise > 0);
    if (draft) {
      const covered = draft.paidPaise >= totalPaise && draft.paidPaise > 0;
      Object.assign(invoice, {
        id: draft.id,
        slipNumber: draft.slipNumber,
        paidPaise: draft.paidPaise,
        paymentMethod: draft.paymentMethod || 'pending',
        paymentStatus: covered ? 'paid' : draft.paidPaise ? 'partial' : 'unpaid',
        paidAt: covered ? at : null,
      });
      before.push(draft.id, draft.paidPaise);
    }
    return {
      before: [...before, totalPaise, invoice.shiftId],
      patch,
      invoice,
      items,
      status: 'ready',
      result: {
        session: { ...s, ...patch },
        billingSlip: {
          ...invoice,
          items: [...(draft?.items || []), ...items.map((i, n) => ({ ...i, id: id + String(n), quantity: 1 }))],
          payments: draft?.payments || [],
          session: { rateSegments: s.rateSegments },
        },
      },
    };
  }
  return {
    before,
    patch,
    status: (patch.status ?? s.status) === 'paused' ? 'paused' : 'occupied',
    result: { ...s, ...patch },
  };
}
