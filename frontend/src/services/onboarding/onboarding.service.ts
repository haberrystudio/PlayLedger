import {
  authJsonHeaders,
  centerAdminRequest,
  extractApiError,
} from "../http/api-client";

export async function checkRegisterEmailAvailability(email: string): Promise<{
  valid: boolean;
  registered: boolean;
}> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { valid: false, registered: false };
  }
  try {
    const res = await centerAdminRequest(
      `register/check-email?email=${encodeURIComponent(cleanEmail)}`,
      { method: "GET" },
      5_000,
    );
    if (!res.ok) return { valid: false, registered: false };
    return (await res.json()) as { valid: boolean; registered: boolean };
  } catch {
    return { valid: false, registered: false };
  }
}

export async function requestRegisterOtp(data: {
  name: string;
  centerName: string;
  email: string;
  countryCode: string;
  phone?: string;
  country: string;
  state: string;
  district: string;
  password: string;
}) {
  const res = await centerAdminRequest(
    "register/request-otp",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    },
    25_000,
  );
  if (!res.ok) {
    return {
      ok: false as const,
      error: await extractApiError(res, "Could not send verification OTP."),
    };
  }
  const payload = (await res.json()) as {
    otpSent: boolean;
    challengeId: string;
    email: string;
    expiresInSeconds: number;
  };
  return { ok: true as const, ...payload };
}

export async function resendRegisterOtp(data: Record<string, unknown>) {
  const res = await centerAdminRequest(
    "register/resend-otp",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    },
    25_000,
  );
  if (!res.ok) {
    return {
      ok: false as const,
      error: await extractApiError(res, "Failed to resend verification OTP."),
    };
  }
  const payload = (await res.json()) as {
    otpSent: boolean;
    challengeId: string;
    email: string;
    expiresInSeconds: number;
  };
  return { ok: true as const, ...payload };
}

export async function verifyRegisterOtp(data: { email: string; otp: string; challengeId: string }) {
  const res = await centerAdminRequest("register/verify-otp", {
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
  const session = (await res.json()) as { token: string; maxAge: number };
  return { ok: true as const, session };
}

export async function completeGoogleRegistration(data: {
  onboardingToken: string;
  name: string;
  centerName: string;
  countryCode: string;
  phone?: string;
  country: string;
  state: string;
  district: string;
}) {
  const res = await centerAdminRequest(
    "google/complete-registration",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    },
    20_000,
  );
  if (!res.ok) {
    return {
      ok: false as const,
      error: await extractApiError(res, "Could not complete Google registration."),
    };
  }
  const session = (await res.json()) as { token: string; maxAge: number };
  return { ok: true as const, session };
}

export async function fetchPurchaseStatus(token: string) {
  return centerAdminRequest("purchase/status", {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function createPurchaseOrder(token: string, planKey: "single" | "owner") {
  const res = await centerAdminRequest(
    "purchase/create-order",
    {
      method: "POST",
      headers: authJsonHeaders(token),
      body: JSON.stringify({ planKey }),
    },
    20_000,
  );
  if (!res.ok) {
    return {
      ok: false as const,
      error: await extractApiError(res, "Could not create Razorpay order."),
    };
  }
  const order = (await res.json()) as {
    keyId: string;
    orderId: string;
    amountPaise: number;
    currency: string;
    planKey: "single" | "owner";
    planName: string;
    maxCenters: number;
    totalAmountDisplay: string;
    centerName: string;
    adminName: string;
    adminEmail: string;
    adminPhone: string;
  };
  return { ok: true as const, ...order };
}

export async function verifyPurchasePayment(
  token: string,
  data: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  },
) {
  const res = await centerAdminRequest(
    "purchase/verify-payment",
    {
      method: "POST",
      headers: authJsonHeaders(token),
      body: JSON.stringify(data),
    },
    20_000,
  );
  if (!res.ok) {
    return {
      ok: false as const,
      error: await extractApiError(res, "Payment verification failed."),
    };
  }
  const body = (await res.json()) as { planName?: string };
  return { ok: true as const, planName: body.planName };
}

export async function recordPurchaseFailure(
  token: string,
  data: {
    orderId?: string;
    paymentId?: string;
    code?: string;
    reason?: string;
    planName?: string;
  },
) {
  return centerAdminRequest(
    "purchase/record-failure",
    {
      method: "POST",
      headers: authJsonHeaders(token),
      body: JSON.stringify(data),
    },
    10_000,
  );
}
