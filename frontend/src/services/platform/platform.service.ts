import {
  authJsonHeaders,
  parseJsonOrThrow,
  superAdminRequest,
} from "../http/api-client";

export async function fetchPlatformOverview(token: string) {
  return superAdminRequest("overview", {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function fetchPlatformDashboardSnapshot(token: string) {
  const headers = { Authorization: `Bearer ${token}` };
  const [
    overviewRes,
    orgsRes,
    subsRes,
    venuesRes,
    devicesRes,
    auditRes,
    releasesRes,
    platformAdminsRes,
    centerAdminsRes,
  ] = await Promise.all([
    superAdminRequest("overview", { headers }).catch(() => null),
    superAdminRequest("organizations", { headers }).catch(() => null),
    superAdminRequest("subscriptions", { headers }).catch(() => null),
    superAdminRequest("venues", { headers }).catch(() => null),
    superAdminRequest("devices", { headers }).catch(() => null),
    superAdminRequest("audit", { headers }).catch(() => null),
    superAdminRequest("releases", { headers }).catch(() => null),
    superAdminRequest("platform-admins", { headers }).catch(() => null),
    superAdminRequest("center-admins", { headers }).catch(() => null),
  ]);

  return {
    unauthorized: overviewRes?.status === 401,
    overview: overviewRes?.ok ? await overviewRes.json() : null,
    organizations: orgsRes?.ok ? await orgsRes.json() : [],
    subscriptions: subsRes?.ok ? await subsRes.json() : [],
    venues: venuesRes?.ok ? await venuesRes.json() : [],
    devices: devicesRes?.ok ? await devicesRes.json() : [],
    auditEvents: auditRes?.ok ? await auditRes.json() : [],
    releases: releasesRes?.ok ? await releasesRes.json() : [],
    platformAdmins: platformAdminsRes?.ok ? await platformAdminsRes.json() : [],
    centerAdmins: centerAdminsRes?.ok ? await centerAdminsRes.json() : [],
  };
}

export async function createOrganization(token: string, data: Record<string, unknown>) {
  const res = await superAdminRequest("organizations", {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to create organization");
}

export async function updateOrganization(
  token: string,
  id: string,
  data: Record<string, unknown>,
) {
  const res = await superAdminRequest(`organizations/${id}`, {
    method: "PATCH",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to update organization");
}

export async function createVenueForOrg(
  token: string,
  orgId: string,
  data: Record<string, unknown>,
) {
  const res = await superAdminRequest(`organizations/${orgId}/venues`, {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to add center");
}

export async function updateVenue(
  token: string,
  id: string,
  data: Record<string, unknown>,
) {
  const res = await superAdminRequest(`venues/${id}`, {
    method: "PATCH",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to update center");
}

export async function createCenterAdmin(
  token: string,
  venueId: string,
  data: Record<string, unknown>,
) {
  const res = await superAdminRequest(`venues/${venueId}/admins`, {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to create center admin");
}

export async function updateCenterAdmin(
  token: string,
  id: string,
  data: Record<string, unknown>,
) {
  const res = await superAdminRequest(`center-admins/${id}`, {
    method: "PATCH",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to update center admin");
}

export async function setSubscriptionStatus(token: string, id: string, status: string) {
  const res = await superAdminRequest(`subscriptions/${id}/status`, {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify({ status }),
  });
  return parseJsonOrThrow(res, "Failed to update subscription status");
}

export async function updateSubscription(
  token: string,
  id: string,
  data: Record<string, unknown>,
) {
  const res = await superAdminRequest(`subscriptions/${id}`, {
    method: "PATCH",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to update subscription");
}

export async function registerDevice(token: string, data: Record<string, unknown>) {
  const res = await superAdminRequest("devices", {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to register counter device");
}

export async function resolveDeviceSync(token: string, id: string) {
  const res = await superAdminRequest(`devices/${id}/resolve-sync`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJsonOrThrow(res, "Failed to resolve device sync");
}

export async function createPlatformAdmin(token: string, data: Record<string, unknown>) {
  const res = await superAdminRequest("platform-admins", {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to create platform admin");
}

export async function updatePlatformAdmin(
  token: string,
  id: string,
  data: Record<string, unknown>,
) {
  const res = await superAdminRequest(`platform-admins/${id}`, {
    method: "PATCH",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to update platform admin");
}

export async function createRelease(token: string, data: Record<string, unknown>) {
  const res = await superAdminRequest("releases", {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to publish release");
}

export async function toggleReleasePause(token: string, id: string) {
  const res = await superAdminRequest(`releases/${id}/toggle-pause`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  return parseJsonOrThrow(res, "Failed to toggle release rollout pause");
}
