import {
  authJsonHeaders,
  centerAdminRequest,
  parseJsonOrThrow,
} from "../http/api-client";

export async function fetchCenterDashboard(token: string) {
  return centerAdminRequest("dashboard", {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function updateCenterSettings(
  token: string,
  data: Record<string, unknown>,
) {
  const res = await centerAdminRequest("settings", {
    method: "PATCH",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to update center settings");
}

export async function saveFloorPlan(token: string, payload: Record<string, unknown>) {
  const res = await centerAdminRequest("floor-plan", {
    method: "PUT",
    headers: authJsonHeaders(token),
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(res, "Failed to save 2D floor plan");
}

export async function fetchPublicLobbyDisplay(venueId: string) {
  const res = await centerAdminRequest(`display/${encodeURIComponent(venueId)}`).catch(() => null);
  return res?.ok ? res.json() : null;
}
