import {
  authJsonHeaders,
  centerAdminRequest,
  parseJsonOrThrow,
} from "../http/api-client";

export async function fetchOwnerOverview(token: string) {
  return centerAdminRequest("owner/overview", {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function createBranchCenter(token: string, data: Record<string, unknown>) {
  const res = await centerAdminRequest("centers", {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to create branch center");
}

export async function switchBranchCenter(token: string, venueId: string) {
  const res = await centerAdminRequest(`centers/${venueId}/switch`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJsonOrThrow(res, "Failed to switch active center");
}

export async function createStaff(
  token: string,
  data: { venueId: string; name: string; email: string; password: string; role: "staff" | "manager" },
) {
  const res = await centerAdminRequest("staff", {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to create staff account");
}

export async function updateStaff(
  token: string,
  staffId: string,
  data: {
    enabled?: boolean;
    venueId?: string;
    role?: "staff" | "manager";
    password?: string;
    name?: string;
  },
) {
  const res = await centerAdminRequest(`staff/${staffId}`, {
    method: "PATCH",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to update staff access");
}
