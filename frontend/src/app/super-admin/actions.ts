"use server";

import { authJsonHeaders, extractApiError, superAdminRequest } from "@/services/http/api-client";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import {
  confirmRestrictedPlatformMfa,
  createCenterAdmin,
  createOrganization,
  createPlatformAdmin,
  createRelease,
  createVenueForOrg,
  registerDevice,
  resolveDeviceSync,
  sessionCookie,
  setSubscriptionStatus,
  startRestrictedPlatformMfa,
  superAdminLogin,
  toggleReleasePause,
  updateCenterAdmin,
  updateOrganization,
  updatePlatformAdmin,
  updateSubscription,
  updateVenue,
} from "@/services";

async function requireToken() {
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token) throw new Error("Unauthorized");
  return token;
}

export async function signIn(_previous: string, form: FormData) {
  let payload: {
    token?: string;
    maxAge?: number;
    mfaEnrollmentRequired?: boolean;
    enrollmentToken?: string;
  };
  try {
    const response = await superAdminLogin({
      email: form.get("email"),
      password: form.get("password"),
      factor: form.get("factor"),
    });
    if (response.status === 429) return "Too many attempts. Try again in a minute.";
    if (response.status === 400 || response.status === 401) {
      return "Check your email, password and authenticator or recovery code.";
    }
    if (!response.ok) return "Sign-in is temporarily unavailable.";
    payload = await response.json();
  } catch {
    return "Sign-in is temporarily unavailable.";
  }

  if (payload.mfaEnrollmentRequired && payload.enrollmentToken) {
    return `MFA_ENROLL:${payload.enrollmentToken}`;
  }

  if (!payload.token || !payload.maxAge) {
    return "Sign-in is temporarily unavailable.";
  }

  (await cookies()).set(sessionCookie, payload.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: payload.maxAge,
  });
  redirect("/super-admin");
}

export async function startPlatformMfaEnrollAction(enrollmentToken: string) {
  try {
    const res = await startRestrictedPlatformMfa(enrollmentToken);
    if (!res.ok) {
      return { ok: false as const, error: await extractApiError(res, "Unable to start MFA setup.") };
    }
    return { ok: true as const, ...(await res.json()) };
  } catch {
    return { ok: false as const, error: "Unable to start MFA setup." };
  }
}

export async function confirmPlatformMfaEnrollAction(payload: {
  enrollmentToken: string;
  ticket: string;
  code: string;
}) {
  try {
    const res = await confirmRestrictedPlatformMfa(payload);
    if (!res.ok) {
      return { ok: false as const, error: await extractApiError(res, "Invalid or expired verification code.") };
    }
    return { ok: true as const, ...(await res.json()) };
  } catch {
    return { ok: false as const, error: "Could not complete MFA enrollment." };
  }
}

export async function createOrganizationAction(data: Record<string, unknown>) {
  const res = await createOrganization(await requireToken(), data);
  revalidatePath("/super-admin");
  return res;
}

export async function updateOrganizationAction(
  id: string,
  data: { name?: string; ownerName?: string; ownerEmail?: string; status?: string },
) {
  const res = await updateOrganization(await requireToken(), id, data);
  revalidatePath("/super-admin");
  return res;
}

export async function createVenueAction(
  orgId: string,
  data: Record<string, unknown>,
) {
  const res = await createVenueForOrg(await requireToken(), orgId, data);
  revalidatePath("/super-admin");
  return res;
}

export async function updateVenueAction(
  id: string,
  data: Record<string, unknown>,
) {
  const res = await updateVenue(await requireToken(), id, data);
  revalidatePath("/super-admin");
  return res;
}

export async function createCenterAdminAction(
  venueId: string,
  data: { name: string; email: string; password: string; role?: string },
) {
  const res = await createCenterAdmin(await requireToken(), venueId, data);
  revalidatePath("/super-admin");
  return res;
}

export async function updateCenterAdminAction(
  id: string,
  data: { name?: string; role?: string; enabled?: boolean; password?: string },
) {
  const res = await updateCenterAdmin(await requireToken(), id, data);
  revalidatePath("/super-admin");
  return res;
}

export async function setSubscriptionStatusAction(id: string, status: string) {
  const res = await setSubscriptionStatus(await requireToken(), id, status);
  revalidatePath("/super-admin");
  return res;
}

export async function updateSubscriptionAction(
  id: string,
  data: {
    plan?: string;
    status?: string;
    maxStations?: number;
    priceInr?: number;
    features?: string[];
  },
) {
  const res = await updateSubscription(await requireToken(), id, data);
  revalidatePath("/super-admin");
  return res;
}

export async function registerDeviceAction(data: {
  venueId: string;
  name: string;
  machineId: string;
  deviceType?: string;
  appVersion?: string;
}) {
  const res = await registerDevice(await requireToken(), data);
  revalidatePath("/super-admin");
  return res;
}

export async function deviceAccessAction(id:string,active:boolean) {
  const res = await superAdminRequest("devices/"+encodeURIComponent(id)+"/access",{
    method:"PATCH",headers:authJsonHeaders(await requireToken()),body:JSON.stringify({active})});
  if (!res.ok) throw new Error(await extractApiError(res,"Device update failed"));
  revalidatePath("/super-admin");
}

export async function metricsAction(){
  const res=await superAdminRequest("ops/metrics",{headers:authJsonHeaders(await requireToken())});
  if (!res.ok) throw new Error("Metrics unavailable");
  return res.json();
}

export async function resolveDeviceSyncAction(id: string) {
  const res = await resolveDeviceSync(await requireToken(), id);
  revalidatePath("/super-admin");
  return res;
}

export async function createPlatformAdminAction(data: {
  name: string;
  email: string;
  password: string;
  role: string;
}) {
  const res = await createPlatformAdmin(await requireToken(), data);
  revalidatePath("/super-admin");
  return res;
}

export async function updatePlatformAdminAction(
  id: string,
  data: { name?: string; role?: string; enabled?: boolean; password?: string },
) {
  const res = await updatePlatformAdmin(await requireToken(), id, data);
  revalidatePath("/super-admin");
  return res;
}

export async function createReleaseAction(data: {
  channel: string;
  version: string;
  releaseNotes: string;
  downloadUrl?: string;
  checksumSha256?: string;
}) {
  const res = await createRelease(await requireToken(), data);
  revalidatePath("/super-admin");
  return res;
}

export async function toggleReleasePauseAction(id: string) {
  const res = await toggleReleasePause(await requireToken(), id);
  revalidatePath("/super-admin");
  return res;
}


export async function membershipLedger(id: string, change?: Record<string, unknown>) {
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw new Error("Invalid account");
  const response = await superAdminRequest("subscriptions/" + id + "/ledger", {
    method: change ? "POST" : "GET",
    headers: authJsonHeaders(await requireToken()),
    body: change ? JSON.stringify(change) : undefined,
  });
  if (!response.ok) return { error: await extractApiError(response, "Could not load ledger") };
  if (change) revalidatePath("/super-admin");
  return { data: await response.json() };
}
