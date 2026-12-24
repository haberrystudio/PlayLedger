import {
  authJsonHeaders,
  centerAdminRequest,
  parseJsonOrThrow,
} from "../http/api-client";

export async function startSession(
  token: string,
  data: {
    stationId: string;
    customerName: string;
    customerPhone?: string;
    groupName?: string;
    durationMinutes?: number;
    sessionMode?: string;
    playerCount?: number;
    extraControllers?: number;
    customerId?: string;
    startedMinutesAgo?: number;
    advancePayments?: { method: "cash" | "upi"; amountPaise: number }[];
  },
  operationId?: string,
) {
  const res = await centerAdminRequest("sessions/start", {
    method: "POST",
    headers: {
      ...authJsonHeaders(token),
      ...(operationId ? { "x-operation-id": operationId } : {}),
    },
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to start session");
}

export async function pauseSession(token: string, sessionId: string) {
  const res = await centerAdminRequest(`sessions/${sessionId}/pause`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJsonOrThrow(res, "Failed to pause session");
}

export async function resumeSession(token: string, sessionId: string) {
  const res = await centerAdminRequest(`sessions/${sessionId}/resume`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJsonOrThrow(res, "Failed to resume session");
}

export async function stopSession(
  token: string,
  sessionId: string,
  options?: { paymentMethod?: string; markPaid?: boolean },
) {
  const res = await centerAdminRequest(`sessions/${sessionId}/stop`, {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify(options || {}),
  });
  return parseJsonOrThrow(res, "Failed to stop session");
}

export async function extendSession(token: string, sessionId: string, addMinutes: number) {
  const res = await centerAdminRequest(`sessions/${sessionId}/extend`, {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify({ addMinutes }),
  });
  return parseJsonOrThrow(res, "Failed to extend session");
}

export async function addSessionExtra(
  token: string,
  sessionId: string,
  data: { extraControllersDelta?: number; productId?: string; removeProductId?: string; quantity?: number },
) {
  const res = await centerAdminRequest(`sessions/${sessionId}/extras`, {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to add session extra");
}

export async function transferStation(
  token: string,
  sessionId: string,
  data: { targetStationId: string; previewOnly?: boolean },
) {
  const res = await centerAdminRequest(`sessions/${sessionId}/transfer`, {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(
    res,
    data.previewOnly ? "Failed to preview station transfer" : "Failed to transfer station",
  );
}
