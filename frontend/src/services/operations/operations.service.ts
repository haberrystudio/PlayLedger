import {
  authJsonHeaders,
  centerAdminRequest,
  parseJsonOrThrow,
} from "../http/api-client";

// Bookings & Queue
export async function createBooking(token: string, data: Record<string, unknown>) {
  const res = await centerAdminRequest("bookings", {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to create booking");
}

export async function updateBookingStatus(
  token: string,
  bookingId: string,
  status: string,
) {
  const res = await centerAdminRequest(`bookings/${bookingId}/status`, {
    method: "PATCH",
    headers: authJsonHeaders(token),
    body: JSON.stringify({ status }),
  });
  return parseJsonOrThrow(res, "Failed to update booking");
}

export async function convertBookingToSession(token: string, bookingId: string) {
  const res = await centerAdminRequest(`bookings/${bookingId}/check-in`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJsonOrThrow(res, "Failed to check in booking");
}

export async function addToQueue(token: string, data: Record<string, unknown>) {
  const res = await centerAdminRequest("queue", {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to add group to queue");
}

export async function seatQueueEntry(
  token: string,
  queueId: string,
  data: { stationId: string; durationMinutes?: number },
) {
  const res = await centerAdminRequest(`queue/${queueId}/seat`, {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to seat queue entry");
}

// Players & Passes
export async function createCustomerProfile(
  token: string,
  data: Record<string, unknown>,
) {
  const res = await centerAdminRequest("players", {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to save customer profile");
}

export async function issuePlayerPass(token: string, data: Record<string, unknown>) {
  const res = await centerAdminRequest("passes", {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to issue player pass");
}

export async function redeemPassUnit(token: string, passId: string, units = 1) {
  const res = await centerAdminRequest(`passes/${passId}/redeem`, {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify({ units }),
  });
  return parseJsonOrThrow(res, "Failed to redeem pass unit");
}

// Inventory & Stock
export async function createOrUpdateProduct(
  token: string,
  data: Record<string, unknown>,
) {
  const res = await centerAdminRequest("inventory/products", {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to save product");
}

export async function adjustProductStock(
  token: string,
  productId: string,
  data: { movementType: "receipt" | "damaged" | "adjustment"; qty: number; reason?: string },
) {
  const res = await centerAdminRequest(`inventory/products/${productId}/adjust`, {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to update stock");
}

// Shifts & Cash Drawer
export async function openShift(
  token: string,
  data: { startingCashPaise: number; handoverNotes?: string },
) {
  const res = await centerAdminRequest("shifts/open", {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to open shift");
}

export async function recordCashMovement(
  token: string,
  shiftId: string,
  data: { type: "cash_in" | "cash_out" | "drop"; amountPaise: number; reason: string },
) {
  const res = await centerAdminRequest(`shifts/${shiftId}/cash-movement`, {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to record cash movement");
}

export async function closeShiftWithCount(
  token: string,
  shiftId: string,
  data: { countedCashPaise: number; handoverNotes?: string },
) {
  const res = await centerAdminRequest(`shifts/${shiftId}/close`, {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to close shift");
}

// Expenses
export async function fetchExpenses(token: string) {
  const res = await centerAdminRequest("expenses", { headers: { Authorization: `Bearer ${token}` } });
  return parseJsonOrThrow(res, "Failed to load expenses");
}

export async function createExpense(token: string, data: Record<string, unknown>) {
  const res = await centerAdminRequest("expenses", { method: "POST", headers: authJsonHeaders(token), body: JSON.stringify(data) });
  return parseJsonOrThrow(res, "Failed to save the expense");
}

export async function deleteExpense(token: string, id: string) {
  const res = await centerAdminRequest(`expenses/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
  return parseJsonOrThrow(res, "Failed to remove the expense");
}

// Reports, Tournaments & Offline Sync
export async function fetchReportsSummary(
  token: string,
  query: { from?: string; to?: string; venueId?: string },
) {
  const qs = new URLSearchParams();
  if (query.from) qs.set("from", query.from);
  if (query.to) qs.set("to", query.to);
  if (query.venueId) qs.set("venueId", query.venueId);
  const res = await centerAdminRequest(`reports?${qs.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJsonOrThrow(res, "Failed to load reports");
}

export async function createTournament(token: string, data: Record<string, unknown>) {
  const res = await centerAdminRequest("tournaments", {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to create tournament");
}

export async function registerTournamentEntry(
  token: string,
  tournamentId: string,
  data: Record<string, unknown>,
) {
  const res = await centerAdminRequest(`tournaments/${tournamentId}/entries`, {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to register player");
}

export async function syncOfflineActions(
  token: string,
  data: {
    pcId: string;
    actions: Array<{ idempotencyKey: string; actionType: string; payload: Record<string, unknown> }>;
  },
) {
  const res = await centerAdminRequest("offline/sync", {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to sync offline outbox");
}
