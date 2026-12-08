"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { superAdminRequest, sessionCookie } from "./api";

async function requireToken() {
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token) throw new Error("Unauthorized");
  return token;
}

async function handleApiResponse(res: Response, fallbackMsg: string) {
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: fallbackMsg }));
    const msg = Array.isArray(err.message) ? err.message.join(", ") : err.message;
    throw new Error(msg || fallbackMsg);
  }
  revalidatePath("/super-admin");
  return res.json();
}

export async function signIn(_previous: string, form: FormData) {
  let session: { token: string; maxAge: number };
  try {
    const response = await superAdminRequest("login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: form.get("email"), password: form.get("password") }),
    });
    if (response.status === 429) return "Too many attempts. Try again in a minute.";
    if (response.status === 400 || response.status === 401) return "Invalid email or password.";
    if (!response.ok) return "Sign-in is temporarily unavailable.";
    session = await response.json();
  } catch {
    return "Sign-in is temporarily unavailable.";
  }

  (await cookies()).set(sessionCookie, session.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: session.maxAge,
  });
  redirect("/super-admin");
}

export async function createOrganizationAction(data: {
  name: string;
  ownerName: string;
  ownerEmail: string;
  venueName?: string;
  venueAddress?: string;
  venuePhone?: string;
  plan?: string;
  centerAdminName?: string;
  centerAdminEmail?: string;
  centerAdminPassword?: string;
}) {
  const token = await requireToken();
  const res = await superAdminRequest("organizations", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(data),
  });
  return handleApiResponse(res, "Failed to create organization");
}

export async function updateOrganizationAction(
  id: string,
  data: { name?: string; ownerName?: string; ownerEmail?: string; status?: string },
) {
  const token = await requireToken();
  const res = await superAdminRequest(`organizations/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(data),
  });
  return handleApiResponse(res, "Failed to update organization");
}

export async function createVenueAction(
  orgId: string,
  data: {
    name: string;
    address?: string;
    phone?: string;
    email?: string;
    timezone?: string;
    openingTime?: string;
    closingTime?: string;
    billingRule?: string;
    taxRatePercent?: number;
  },
) {
  const token = await requireToken();
  const res = await superAdminRequest(`organizations/${orgId}/venues`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(data),
  });
  return handleApiResponse(res, "Failed to add center");
}

export async function updateVenueAction(
  id: string,
  data: {
    name?: string;
    address?: string;
    phone?: string;
    status?: string;
    openingTime?: string;
    closingTime?: string;
    billingRule?: string;
    taxRatePercent?: number;
  },
) {
  const token = await requireToken();
  const res = await superAdminRequest(`venues/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(data),
  });
  return handleApiResponse(res, "Failed to update center");
}

export async function createCenterAdminAction(
  venueId: string,
  data: { name: string; email: string; password: string; role?: string },
) {
  const token = await requireToken();
  const res = await superAdminRequest(`venues/${venueId}/admins`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(data),
  });
  return handleApiResponse(res, "Failed to create center admin");
}

export async function updateCenterAdminAction(
  id: string,
  data: { name?: string; role?: string; enabled?: boolean; password?: string },
) {
  const token = await requireToken();
  const res = await superAdminRequest(`center-admins/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(data),
  });
  return handleApiResponse(res, "Failed to update center admin");
}

export async function setSubscriptionStatusAction(id: string, status: string) {
  const token = await requireToken();
  const res = await superAdminRequest(`subscriptions/${id}/status`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ status }),
  });
  return handleApiResponse(res, "Failed to update subscription status");
}

export async function updateSubscriptionAction(
  id: string,
  data: { plan?: string; status?: string; maxStations?: number; priceInr?: number; features?: string[] },
) {
  const token = await requireToken();
  const res = await superAdminRequest(`subscriptions/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(data),
  });
  return handleApiResponse(res, "Failed to update subscription");
}

export async function registerDeviceAction(data: {
  venueId: string;
  name: string;
  machineId: string;
  deviceType?: string;
  appVersion?: string;
}) {
  const token = await requireToken();
  const res = await superAdminRequest("devices", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(data),
  });
  return handleApiResponse(res, "Failed to register counter device");
}

export async function resolveDeviceSyncAction(id: string) {
  const token = await requireToken();
  const res = await superAdminRequest(`devices/${id}/resolve-sync`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  return handleApiResponse(res, "Failed to resolve device sync");
}

export async function createPlatformAdminAction(data: {
  name: string;
  email: string;
  password: string;
  role: string;
}) {
  const token = await requireToken();
  const res = await superAdminRequest("platform-admins", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(data),
  });
  return handleApiResponse(res, "Failed to create platform admin");
}

export async function updatePlatformAdminAction(
  id: string,
  data: { name?: string; role?: string; enabled?: boolean; password?: string },
) {
  const token = await requireToken();
  const res = await superAdminRequest(`platform-admins/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(data),
  });
  return handleApiResponse(res, "Failed to update platform admin");
}

export async function createReleaseAction(data: {
  channel: string;
  version: string;
  releaseNotes: string;
  downloadUrl?: string;
}) {
  const token = await requireToken();
  const res = await superAdminRequest("releases", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(data),
  });
  return handleApiResponse(res, "Failed to publish release");
}

export async function toggleReleasePauseAction(id: string) {
  const token = await requireToken();
  const res = await superAdminRequest(`releases/${id}/toggle-pause`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  return handleApiResponse(res, "Failed to toggle release rollout pause");
}
