import {
  authJsonHeaders,
  centerAdminRequest,
  extractApiError,
  superAdminRequest,
} from "../http/api-client";

export async function centerLogin(credentials: {
  email?: unknown;
  password?: unknown;
  factor?: unknown;
  mfaToken?: unknown;
}) {
  return centerAdminRequest("login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(credentials),
  });
}

export async function startRestrictedPlatformMfa(enrollmentToken: string) {
  return superAdminRequest("mfa/setup", {
    method: "POST",
    headers: authJsonHeaders(),
    body: JSON.stringify({ enrollmentToken }),
  });
}

export async function confirmRestrictedPlatformMfa(payload: {
  enrollmentToken: string;
  ticket: string;
  code: string;
}) {
  return superAdminRequest("mfa/confirm", {
    method: "POST",
    headers: authJsonHeaders(),
    body: JSON.stringify(payload),
  });
}

export async function centerGoogleAuth(payload: {
  factor?: string;
  proof?:string;
  idToken?: string;
  code?: string;
  redirectUri?: string;
  codeVerifier?: string;
}) {
  return centerAdminRequest(
    "google/auth",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    20_000,
  );
}

export async function centerLogout(token: string) {
  return centerAdminRequest("logout", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function requestForgotPasswordOtp(email: string) {
  const res = await centerAdminRequest(
    "forgot-password/request-otp",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    },
    25_000,
  );
  if (!res.ok) {
    return {
      ok: false as const,
      error: await extractApiError(res, "Could not send password reset OTP."),
    };
  }
  const payload = (await res.json()) as {
    otpSent: boolean;
    email: string;
    expiresInSeconds: number;
  };
  return { ok: true as const, ...payload };
}

export async function verifyForgotPasswordOtp(data: { email: string; otp: string }) {
  const res = await centerAdminRequest("forgot-password/verify-otp", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    return {
      ok: false as const,
      error: await extractApiError(res, "Invalid or expired OTP code."),
    };
  }
  const verified = (await res.json()) as {
    verified: boolean;
    resetToken: string;
    email: string;
    expiresInSeconds: number;
  };
  return { ok: true as const, verified };
}

export async function resetPasswordWithToken(data: {
  email: string;
  resetToken: string;
  newPassword: string;
  confirmPassword:string;
  factor:string;
}) {
  const res = await centerAdminRequest("reset-password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    return {
      ok: false as const,
      error: await extractApiError(res, "Could not update password."),
    };
  }
  return { ok: true as const };
}

export async function superAdminLogin(credentials: { email: unknown; password: unknown; factor?: unknown }) {
  return superAdminRequest("login", {
    method: "POST",
    headers: authJsonHeaders(),
    body: JSON.stringify(credentials),
  });
}

export async function superAdminLogout(token: string) {
  return superAdminRequest("logout", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
}
