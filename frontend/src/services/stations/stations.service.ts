import {
  authJsonHeaders,
  centerAdminRequest,
  parseJsonOrThrow,
} from "../http/api-client";

export async function createStation(
  token: string,
  data: {
    name: string;
    stationType: string;
    hourlyRateInr: number;
    halfHourRateInr: number;
    specs?: string;
  },
) {
  const res = await centerAdminRequest("stations", {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to create station");
}

export async function updateStation(
  token: string,
  id: string,
  data: {
    name?: string;
    stationType?: string;
    hourlyRateInr?: number;
    halfHourRateInr?: number;
    specs?: string;
    status?: string;
  },
) {
  const res = await centerAdminRequest(`stations/${id}`, {
    method: "PATCH",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to update station");
}

export async function deleteStation(token: string, id: string) {
  const res = await centerAdminRequest(`stations/${id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJsonOrThrow(res, "Failed to delete station");
}

export async function saveRateConfig(token: string, data: Record<string, unknown>) {
  const res = await centerAdminRequest("rates", {
    method: "PUT",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to save rate configuration");
}

export async function reportEquipmentIssue(token: string, data: Record<string, unknown>) {
  const res = await centerAdminRequest("equipment/issues", {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to report equipment issue");
}

export async function resolveEquipmentIssue(
  token: string,
  issueId: string,
  data: { repairNotes?: string; restoreStationToReady?: boolean },
) {
  const res = await centerAdminRequest(`equipment/issues/${issueId}/resolve`, {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to resolve equipment issue");
}
