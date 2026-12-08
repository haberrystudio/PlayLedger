"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { centerAdminRequest, centerSessionCookie } from "./api";

async function requireCenterToken() {
  const token = (await cookies()).get(centerSessionCookie)?.value;
  if (!token) throw new Error("Unauthorized");
  return token;
}

async function handleResponse(res: Response, fallback: string) {
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: fallback }));
    const msg = Array.isArray(err.message) ? err.message.join(", ") : err.message;
    throw new Error(msg || fallback);
  }
  revalidatePath("/center-admin");
  return res.json();
}

export async function centerSignIn(_previous: string, form: FormData) {
  let session: { token: string; maxAge: number };
  try {
    const response = await centerAdminRequest("login", {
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

  (await cookies()).set(centerSessionCookie, session.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: session.maxAge,
  });
  redirect("/center-admin");
}

export async function requestRegisterOtpAction(data: {
  name: string;
  centerName: string;
  email: string;
  countryCode: string;
  phone?: string;
  country: string;
  state: string;
  district: string;
  password: string;
}): Promise<
  | { ok: true; otpSent: boolean; email: string; expiresInSeconds: number }
  | { ok: false; error: string }
> {
  try {
    const response = await centerAdminRequest(
      "register/request-otp",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      },
      25_000
    );
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      const msg = Array.isArray(err.message) ? err.message.join(", ") : err.message;
      return { ok: false, error: msg || "Could not send verification OTP." };
    }
    const payload = (await response.json()) as {
      otpSent: boolean;
      email: string;
      expiresInSeconds: number;
    };
    return { ok: true, ...payload };
  } catch {
    return {
      ok: false,
      error: "Unable to reach the server to send OTP. Please try again.",
    };
  }
}

export async function resendRegisterOtpAction(data: {
  email: string;
  name?: string;
  centerName?: string;
  countryCode?: string;
  phone?: string;
  country?: string;
  state?: string;
  district?: string;
  password?: string;
}): Promise<
  | { ok: true; otpSent: boolean; email: string; expiresInSeconds: number }
  | { ok: false; error: string }
> {
  try {
    const response = await centerAdminRequest(
      "register/resend-otp",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      },
      25_000
    );
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      const msg = Array.isArray(err.message) ? err.message.join(", ") : err.message;
      return { ok: false, error: msg || "Failed to resend verification OTP." };
    }
    const payload = (await response.json()) as {
      otpSent: boolean;
      email: string;
      expiresInSeconds: number;
    };
    return { ok: true, ...payload };
  } catch {
    return {
      ok: false,
      error: "Unable to reach the server to resend OTP. Please try again.",
    };
  }
}

export async function verifyRegisterOtpAction(data: {
  email: string;
  otp: string;
}): Promise<{ ok: false; error: string } | void> {
  let session: { token: string; maxAge: number };
  try {
    const response = await centerAdminRequest("register/verify-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      const msg = Array.isArray(err.message) ? err.message.join(", ") : err.message;
      return { ok: false, error: msg || "Invalid or expired OTP code." };
    }
    session = await response.json();
  } catch {
    return {
      ok: false,
      error: "Unable to verify OTP right now. Please try again.",
    };
  }

  (await cookies()).set(centerSessionCookie, session.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: session.maxAge,
  });
  redirect("/center-admin");
}

export async function centerSignOut() {
  const store = await cookies();
  const token = store.get(centerSessionCookie)?.value;
  store.delete(centerSessionCookie);

  if (token) {
    try {
      await centerAdminRequest("logout", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      // ignore backend revocation failure on sign-out
    }
  }
  redirect("/center-admin/login");
}

export async function updateCenterSettingsAction(data: {
  name?: string;
  address?: string;
  phone?: string;
  email?: string;
  timezone?: string;
  openingTime?: string;
  closingTime?: string;
  taxRatePercent?: number;
  billingRule?: string;
}) {
  const token = await requireCenterToken();
  const res = await centerAdminRequest("settings", {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(data),
  });
  return handleResponse(res, "Failed to update center settings");
}

export async function createStationAction(data: {
  name: string;
  stationType: string;
  hourlyRateInr: number;
  halfHourRateInr: number;
  specs?: string;
}) {
  const token = await requireCenterToken();
  const res = await centerAdminRequest("stations", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(data),
  });
  return handleResponse(res, "Failed to create station");
}

export async function updateStationAction(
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
  const token = await requireCenterToken();
  const res = await centerAdminRequest(`stations/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(data),
  });
  return handleResponse(res, "Failed to update station");
}

export async function deleteStationAction(id: string) {
  const token = await requireCenterToken();
  const res = await centerAdminRequest(`stations/${id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
  return handleResponse(res, "Failed to delete station");
}

export async function startSessionAction(data: {
  stationId: string;
  customerName: string;
  customerPhone?: string;
  durationMinutes?: number;
}) {
  const token = await requireCenterToken();
  const res = await centerAdminRequest("sessions/start", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(data),
  });
  return handleResponse(res, "Failed to start session");
}

export async function pauseSessionAction(sessionId: string) {
  const token = await requireCenterToken();
  const res = await centerAdminRequest(`sessions/${sessionId}/pause`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  return handleResponse(res, "Failed to pause session");
}

export async function resumeSessionAction(sessionId: string) {
  const token = await requireCenterToken();
  const res = await centerAdminRequest(`sessions/${sessionId}/resume`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  return handleResponse(res, "Failed to resume session");
}

export async function stopSessionAction(
  sessionId: string,
  options?: { paymentMethod?: string; markPaid?: boolean },
) {
  const token = await requireCenterToken();
  const res = await centerAdminRequest(`sessions/${sessionId}/stop`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(options || {}),
  });
  return handleResponse(res, "Failed to stop session");
}

export async function settleSlipAction(slipId: string, paymentMethod: string) {
  const token = await requireCenterToken();
  const res = await centerAdminRequest(`slips/${slipId}/settle`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ paymentMethod }),
  });
  return handleResponse(res, "Failed to settle billing slip");
}

export async function saveFloorPlanAction(payload: {
  floorPlan: { width: number; height: number; gridSize: number; elements: any[] };
  stationPlacements: Array<{
    stationId: string;
    floorX: number | null;
    floorY: number | null;
    floorW?: number;
    floorH?: number;
    floorRotation?: number;
    isPlacedOnFloor: boolean;
  }>;
}) {
  const token = await requireCenterToken();
  const res = await centerAdminRequest("floor-plan", {
    method: "PUT",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  return handleResponse(res, "Failed to save 2D floor plan");
}
