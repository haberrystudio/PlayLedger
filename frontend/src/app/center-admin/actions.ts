"use server";

import { createHash,randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import {
  addBillItem,
  addSessionExtra,
  addToQueue,
  adjustProductStock,
  applyBillDiscount,
  centerGoogleAuth,
  centerGoogleOnboardingCookie,
  centerLogin,
  centerLogout,
  centerResetCookie,
  centerSessionCookie,
  checkRegisterEmailAvailability,
  closeShiftWithCount,
  collectBillPayments,
  completeGoogleRegistration,
  convertBookingToSession,
  createBooking,
  createBranchCenter,
  createCustomerProfile,
  createGroupBill,
  createOrUpdateProduct,
  createPurchaseOrder,
  createShopSale,
  createStaff,
  createStation,
  createTournament,
  deleteStation,
  extendSession,
  fetchReportsSummary,
  fetchExpenses,
  createExpense,
  deleteExpense,
  issuePlayerPass,
  openShift,
  pauseSession,
  recordCashMovement,
  recordPurchaseFailure,
  redeemPassUnit,
  refundBillPayment,
  registerTournamentEntry,
  reportEquipmentIssue,
  requestForgotPasswordOtp,
  requestRegisterOtp,
  resendRegisterOtp,
  resetPasswordWithToken,
  resolveEquipmentIssue,
  resumeSession,
  saveFloorPlan,
  saveRateConfig,
  seatQueueEntry,
  settleSlip,
  startSession,
  stopSession,
  switchBranchCenter,
  syncOfflineActions,
  transferStation,
  updateBookingStatus,
  updateCenterSettings,
  updateStaff,
  updateStation,
  verifyForgotPasswordOtp,
  verifyPurchasePayment,
  verifyRegisterOtp,
} from "@/services";
import { reply } from "./reply";

async function requireCenterToken() {
  const token = (await cookies()).get(centerSessionCookie)?.value;
  if (!token) throw new Error("You are signed out. Please sign in again.");
  return token;
}

type CenterAuthSessionPayload = {
  token: string;
  maxAge: number;
  membershipActive?: boolean;
  subscriptionStatus?: string;
  maxCenters?: number;
  admin?: { role?: string };
};

function redirectAfterCenterAuth(session: CenterAuthSessionPayload): never {
  if (session.membershipActive === false || session.subscriptionStatus === "unpurchased") {
    redirect("/center-admin/purchase");
  }
  if (session.admin?.role && session.admin.role !== "center_admin") {
    redirect("/center-admin/staff");
  }
  if ((session.maxCenters ?? 1) > 1) {
    redirect("/center-admin/owner");
  }
  redirect("/center-admin");
}

export async function centerSignIn(_previous: string, form: FormData) {
  let payload: CenterAuthSessionPayload & {
    mfaRequired?: boolean;
    mfaToken?: string;
  };
  try {
    const response = await centerLogin({
      email: form.get("email"),
      password: form.get("password"),
      factor: form.get("factor"),
      mfaToken: form.get("mfaToken"),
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

  if (payload.mfaRequired && payload.mfaToken) {
    return `MFA_REQUIRED:${payload.mfaToken}`;
  }

  const session = payload;
  (await cookies()).set(centerSessionCookie, session.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: session.maxAge,
  });

  redirectAfterCenterAuth(session);
}

export async function beginGoogleSignIn(){
 const proof=randomBytes(32).toString("hex");
 (await cookies()).set("pl_google_proof",proof,{httpOnly:true,sameSite:"strict",secure:process.env.NODE_ENV==="production",maxAge:600,path:"/"});
 return createHash("sha256").update(proof).digest("hex");
}

export async function centerGoogleAuthAction(payload: {
  factor?: string;
  idToken?: string;
  code?: string;
  redirectUri?: string;
  codeVerifier?: string;
}) {
  let data:
    | ({ status: "authenticated" } & CenterAuthSessionPayload)
    | { status: "mfa_required"; mfaToken: string }
    | {
        status: "needs_registration";
        onboardingToken: string;
        expiresInSeconds: number;
        profile: { email: string; name: string };
      };

  try {
    const response = await centerGoogleAuth({...payload,proof:(await cookies()).get("pl_google_proof")?.value});
    if (!response.ok) {
      const err = (await response.json().catch(() => null)) as { message?: string | string[] } | null;
      const msg = Array.isArray(err?.message) ? err.message.join(", ") : err?.message;
      return {
        ok: false as const,
        error: msg || "Could not sign in with Google.",
      };
    }
    data = await response.json();
  } catch {
    return {
      ok: false as const,
      error: "Unable to reach the server for Google sign-in.",
    };
  }

  if (data.status === "mfa_required") {
    return {
      ok: false as const,
      mfaRequired: true as const,
      mfaToken: data.mfaToken,
      error: "Enter your authenticator or recovery code to complete Google sign-in.",
    };
  }

  const store = await cookies();

  if (data.status === "authenticated") {
    const session = data;
    store.delete(centerGoogleOnboardingCookie);
    store.set(centerSessionCookie, session.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      maxAge: session.maxAge,
    });
    redirectAfterCenterAuth(session);
  }

  store.set(
    centerGoogleOnboardingCookie,
    JSON.stringify({
      token: data.onboardingToken,
      email: data.profile.email,
      name: data.profile.name,
    }),
    {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: data.expiresInSeconds || 900,
    },
  );
  redirect("/center-admin/register?google=1");
}

export async function completeGoogleRegisterAction(data: {
  name: string;
  centerName: string;
  countryCode: string;
  phone?: string;
  country: string;
  state: string;
  district: string;
}) {
  const store = await cookies();
  const raw = store.get(centerGoogleOnboardingCookie)?.value;
  let parsed: { token?: string; email?: string; name?: string } | null = null;
  if (raw) {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
  }

  if (!parsed?.token) {
    return {
      ok: false as const,
      error: "Your Google sign-up session expired. Please continue with Google again.",
    };
  }

  let result: Awaited<ReturnType<typeof completeGoogleRegistration>>;
  try {
    result = await completeGoogleRegistration({
      onboardingToken: parsed.token,
      ...data,
    });
  } catch {
    return {
      ok: false as const,
      error: "Unable to complete Google registration right now. Please try again.",
    };
  }

  if (!result.ok) {
    return { ok: false as const, error: result.error };
  }

  store.delete(centerGoogleOnboardingCookie);
  store.set(centerSessionCookie, result.session.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: result.session.maxAge,
  });
  redirect("/center-admin/purchase");
}

export async function cancelGoogleOnboardingAction() {
  (await cookies()).delete(centerGoogleOnboardingCookie);
  redirect("/center-admin/register");
}

export async function checkRegisterEmailAction(email: string) {
  return checkRegisterEmailAvailability(email);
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
}) {
  try {
    return await requestRegisterOtp(data);
  } catch {
    return {
      ok: false as const,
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
}) {
  try {
    return await resendRegisterOtp(data);
  } catch {
    return {
      ok: false as const,
      error: "Unable to reach the server to resend OTP. Please try again.",
    };
  }
}

export async function verifyRegisterOtpAction(data: { email: string; otp: string; challengeId: string }) {
  let result: Awaited<ReturnType<typeof verifyRegisterOtp>>;
  try {
    result = await verifyRegisterOtp(data);
  } catch {
    return {
      ok: false as const,
      error: "Unable to verify OTP right now. Please try again.",
    };
  }
  if (!result.ok) {
    return { ok: false as const, error: result.error };
  }

  (await cookies()).set(centerSessionCookie, result.session.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: result.session.maxAge,
  });
  redirect("/center-admin/purchase");
}

export async function createPurchaseOrderAction(planKey: "single" | "owner" = "single") {
  try {
    const token = await requireCenterToken();
    return await createPurchaseOrder(token, planKey);
  } catch {
    return { ok: false as const, error: "Unable to initiate Razorpay checkout." };
  }
}

export async function verifyPurchasePaymentAction(data: {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}) {
  try {
    const token = await requireCenterToken();
    const res = await verifyPurchasePayment(token, data);
    if (res.ok) {
      revalidatePath("/center-admin");
      revalidatePath("/center-admin/purchase");
    }
    return res;
  } catch {
    return {
      ok: false as const,
      error: "Could not verify payment with PlayLedger server.",
    };
  }
}

export async function recordPurchaseFailureAction(data: {
  orderId?: string;
  paymentId?: string;
  code?: string;
  reason?: string;
  planName?: string;
}): Promise<void> {
  try {
    const token = await requireCenterToken();
    await recordPurchaseFailure(token, data);
  } catch {
    // non-fatal audit logging failure
  }
}

export const createBranchCenterAction = reply(async function createBranchCenterAction(data: {
  name: string;
  country?: string;
  state?: string;
  district?: string;
  address?: string;
  phone?: string;
  email?: string;
  openingTime?: string;
  closingTime?: string;
  billingRule?: string;
  taxRatePercent?: number;
  switchTo?: boolean;
}) {
  const token = await requireCenterToken();
  const res = await createBranchCenter(token, data);
  revalidatePath("/center-admin");
  revalidatePath("/center-admin/owner");
  return res;
});

export const switchBranchCenterAction = reply(async function switchBranchCenterAction(venueId: string) {
  const token = await requireCenterToken();
  const res = await switchBranchCenter(token, venueId);
  revalidatePath("/center-admin");
  revalidatePath("/center-admin/owner");
  return res;
});

export const createStaffAction = reply(async function createStaffAction(data: {
  venueId: string;
  name: string;
  email: string;
  password: string;
  role: "staff" | "manager";
}) {
  const token = await requireCenterToken();
  const res = await createStaff(token, data);
  revalidatePath("/center-admin/owner");
  return res;
});

export const updateStaffAction = reply(async function updateStaffAction(
  staffId: string,
  data: {
    enabled?: boolean;
    venueId?: string;
    role?: "staff" | "manager";
    password?: string;
    name?: string;
  },
) {
  const token = await requireCenterToken();
  const res = await updateStaff(token, staffId, data);
  revalidatePath("/center-admin/owner");
  return res;
});

export async function requestForgotPasswordOtpAction(data: { email: string }) {
  try {
    return await requestForgotPasswordOtp(data.email);
  } catch {
    return {
      ok: false as const,
      error: "Unable to reach the server to send OTP. Please try again.",
    };
  }
}

export async function verifyForgotPasswordOtpAction(data: {
  email: string;
  otp: string;
}) {
  let result: Awaited<ReturnType<typeof verifyForgotPasswordOtp>>;
  try {
    result = await verifyForgotPasswordOtp(data);
  } catch {
    return {
      ok: false as const,
      error: "Unable to verify OTP right now. Please try again.",
    };
  }
  if (!result.ok) {
    return { ok: false as const, error: result.error };
  }

  (await cookies()).set(
    centerResetCookie,
    JSON.stringify({
      email: result.verified.email,
      token: result.verified.resetToken,
    }),
    {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: result.verified.expiresInSeconds || 900,
    },
  );
  redirect("/center-admin/reset-password");
}

export async function resetCenterPasswordAction(data: { newPassword: string; confirmPassword:string; factor:string }) {
  const store = await cookies();
  const raw = store.get(centerResetCookie)?.value;
  let parsed: { email?: string; token?: string } | null = null;
  if (raw) {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
  }

  if (!parsed?.email || !parsed?.token) {
    return {
      ok: false as const,
      error: "Your password reset session has expired. Please request a new OTP.",
    };
  }

  try {
    const res = await resetPasswordWithToken({
      email: parsed.email,
      resetToken: parsed.token,
      newPassword: data.newPassword,
      confirmPassword:data.confirmPassword,
      factor:data.factor,
    });
    if (!res.ok) return res;
  } catch {
    return {
      ok: false as const,
      error: "Unable to update password right now. Please try again.",
    };
  }

  store.delete(centerResetCookie);
  redirect("/center-admin/login?reset=1");
}

export async function centerSignOut() {
  const store = await cookies();
  const token = store.get(centerSessionCookie)?.value;
  store.delete(centerSessionCookie);

  if (token) {
    try {
      await centerLogout(token);
    } catch {
      // ignore backend revocation failure on sign-out
    }
  }
  redirect("/center-admin/login");
}

export const updateCenterSettingsAction = reply(async function updateCenterSettingsAction(data: Record<string, unknown>) {
  const res = await updateCenterSettings(await requireCenterToken(), data);
  revalidatePath("/center-admin");
  return res;
});

export const createStationAction = reply(async function createStationAction(data: {
  name: string;
  stationType: string;
  hourlyRateInr: number;
  halfHourRateInr: number;
  specs?: string;
  playerPriceTable?: Record<string, { half: number; hour: number }> | null;
}) {
  const res = await createStation(await requireCenterToken(), data);
  revalidatePath("/center-admin");
  return res;
});

export const updateStationAction = reply(async function updateStationAction(
  id: string,
  data: {
    name?: string;
    stationType?: string;
    hourlyRateInr?: number;
    halfHourRateInr?: number;
    specs?: string;
    playerPriceTable?: Record<string, { half: number; hour: number }> | null;
    status?: string;
  },
) {
  const res = await updateStation(await requireCenterToken(), id, data);
  revalidatePath("/center-admin");
  return res;
});

export const deleteStationAction = reply(async function deleteStationAction(id: string) {
  const res = await deleteStation(await requireCenterToken(), id);
  revalidatePath("/center-admin");
  return res;
});

export const startSessionAction = reply(async function startSessionAction(data: {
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
  priceOption?: string;
  advancePayments?: { method: "cash" | "upi"; amountPaise: number }[];
}, opts?: { quiet?: boolean }) {
  const res = await startSession(await requireCenterToken(), data);
  if (!opts?.quiet) revalidatePath("/center-admin");
  return res;
});

export const pauseSessionAction = reply(async function pauseSessionAction(sessionId: string, opts?: { quiet?: boolean }) {
  const res = await pauseSession(await requireCenterToken(), sessionId);
  if (!opts?.quiet) revalidatePath("/center-admin");
  return res;
});

export const resumeSessionAction = reply(async function resumeSessionAction(sessionId: string, opts?: { quiet?: boolean }) {
  const res = await resumeSession(await requireCenterToken(), sessionId);
  if (!opts?.quiet) revalidatePath("/center-admin");
  return res;
});

export const stopSessionAction = reply(async function stopSessionAction(
  sessionId: string,
  options?: { paymentMethod?: string; markPaid?: boolean; quiet?: boolean },
) {
  const { quiet, ...apiOptions } = options ?? {};
  const res = await stopSession(
    await requireCenterToken(),
    sessionId,
    Object.keys(apiOptions).length ? apiOptions : undefined,
  );
  if (!quiet) revalidatePath("/center-admin");
  return res;
});

export const settleSlipAction = reply(async function settleSlipAction(slipId: string, paymentMethod: string, opts?: { quiet?: boolean }) {
  const res = await settleSlip(await requireCenterToken(), slipId, paymentMethod);
  if (!opts?.quiet) revalidatePath("/center-admin");
  return res;
});

export const saveFloorPlanAction = reply(async function saveFloorPlanAction(payload: Record<string, unknown>) {
  const res = await saveFloorPlan(await requireCenterToken(), payload);
  revalidatePath("/center-admin");
  return res;
});

export const extendSessionAction = reply(async function extendSessionAction(sessionId: string, addMinutes: number, opts?: { quiet?: boolean }) {
  const res = await extendSession(await requireCenterToken(), sessionId, addMinutes);
  if (!opts?.quiet) revalidatePath("/center-admin");
  return res;
});

export const addSessionExtraAction = reply(async function addSessionExtraAction(
  sessionId: string,
  data: { extraControllersDelta?: number; productId?: string; removeProductId?: string; quantity?: number },
  opts?: { quiet?: boolean },
) {
  const res = await addSessionExtra(await requireCenterToken(), sessionId, data);
  if (!opts?.quiet) revalidatePath("/center-admin");
  return res;
});

export const transferStationAction = reply(async function transferStationAction(
  sessionId: string,
  data: { targetStationId: string; previewOnly?: boolean },
) {
  const res = await transferStation(await requireCenterToken(), sessionId, data);
  if (!data.previewOnly) revalidatePath("/center-admin");
  return res;
});

export const saveRateConfigAction = reply(async function saveRateConfigAction(data: Record<string, unknown>) {
  const res = await saveRateConfig(await requireCenterToken(), data);
  revalidatePath("/center-admin");
  return res;
});

export const createShopSaleAction = reply(async function createShopSaleAction(data: {
  customerName?: string;
  customerId?: string;
  items: Array<{ productId: string; quantity: number }>;
}) {
  const res = await createShopSale(await requireCenterToken(), data);
  revalidatePath("/center-admin");
  return res;
});

export const createGroupBillAction = reply(async function createGroupBillAction(data: {
  billIds: string[];
  groupName?: string;
}) {
  const res = await createGroupBill(await requireCenterToken(), data);
  revalidatePath("/center-admin");
  return res;
});

export const addBillItemAction = reply(async function addBillItemAction(
  billId: string,
  data: {
    productId?: string;
    description?: string;
    quantity?: number;
    unitPricePaise?: number;
    itemType?: string;
  },
) {
  const res = await addBillItem(await requireCenterToken(), billId, data);
  revalidatePath("/center-admin");
  return res;
});

export const applyBillDiscountAction = reply(async function applyBillDiscountAction(
  billId: string,
  data: { discountPaise: number; reason: string; managerPin?: string },
) {
  const res = await applyBillDiscount(await requireCenterToken(), billId, data);
  revalidatePath("/center-admin");
  return res;
});

export const collectBillPaymentsAction = reply(async function collectBillPaymentsAction(
  billId: string,
  data: {
    payments: Array<{
      method: "cash" | "upi" | "card" | "pass_credit";
      amountPaise: number;
      verificationMode?: "manual_recorded" | "provider_confirmed";
      providerRef?: string;
    }>;
  },
) {
  const res = await collectBillPayments(await requireCenterToken(), billId, data);
  revalidatePath("/center-admin");
  return res;
});

export const refundBillPaymentAction = reply(async function refundBillPaymentAction(
  billId: string,
  data: {
    amountPaise: number;
    method: "cash" | "upi" | "card";
    reason: string;
    managerPin?: string;
  },
) {
  const res = await refundBillPayment(await requireCenterToken(), billId, data);
  revalidatePath("/center-admin");
  return res;
});

export const createBookingAction = reply(async function createBookingAction(data: Record<string, unknown>) {
  const res = await createBooking(await requireCenterToken(), data);
  revalidatePath("/center-admin");
  return res;
});

export const updateBookingStatusAction = reply(async function updateBookingStatusAction(bookingId: string, status: string) {
  const res = await updateBookingStatus(await requireCenterToken(), bookingId, status);
  revalidatePath("/center-admin");
  return res;
});

export const convertBookingToSessionAction = reply(async function convertBookingToSessionAction(bookingId: string) {
  const res = await convertBookingToSession(await requireCenterToken(), bookingId);
  revalidatePath("/center-admin");
  return res;
});

export const addToQueueAction = reply(async function addToQueueAction(data: Record<string, unknown>) {
  const res = await addToQueue(await requireCenterToken(), data);
  revalidatePath("/center-admin");
  return res;
});

export const seatQueueEntryAction = reply(async function seatQueueEntryAction(
  queueId: string,
  data: { stationId: string; durationMinutes?: number },
) {
  const res = await seatQueueEntry(await requireCenterToken(), queueId, data);
  revalidatePath("/center-admin");
  return res;
});

export const createCustomerProfileAction = reply(async function createCustomerProfileAction(data: Record<string, unknown>) {
  const res = await createCustomerProfile(await requireCenterToken(), data);
  revalidatePath("/center-admin");
  return res;
});

export const issuePlayerPassAction = reply(async function issuePlayerPassAction(data: Record<string, unknown>) {
  const res = await issuePlayerPass(await requireCenterToken(), data);
  revalidatePath("/center-admin");
  return res;
});

export const redeemPassUnitAction = reply(async function redeemPassUnitAction(passId: string, units: number = 1) {
  const res = await redeemPassUnit(await requireCenterToken(), passId, units);
  revalidatePath("/center-admin");
  return res;
});

export const createOrUpdateProductAction = reply(async function createOrUpdateProductAction(data: Record<string, unknown>) {
  const res = await createOrUpdateProduct(await requireCenterToken(), data);
  revalidatePath("/center-admin");
  return res;
});

export const adjustProductStockAction = reply(async function adjustProductStockAction(
  productId: string,
  data: { movementType: "receipt" | "damaged" | "adjustment"; qty: number; reason?: string },
) {
  const res = await adjustProductStock(await requireCenterToken(), productId, data);
  revalidatePath("/center-admin");
  return res;
});

export const reportEquipmentIssueAction = reply(async function reportEquipmentIssueAction(data: Record<string, unknown>) {
  const res = await reportEquipmentIssue(await requireCenterToken(), data);
  revalidatePath("/center-admin");
  return res;
});

export const resolveEquipmentIssueAction = reply(async function resolveEquipmentIssueAction(
  issueId: string,
  data: { repairNotes?: string; restoreStationToReady?: boolean },
) {
  const res = await resolveEquipmentIssue(await requireCenterToken(), issueId, data);
  revalidatePath("/center-admin");
  return res;
});

export const readDrawerAction = reply(async function readDrawerAction() {
  const {centerAdminRequest,parseJsonOrThrow,authJsonHeaders} = await import("@/services/http/api-client");
  const res = await centerAdminRequest("shifts",{headers:authJsonHeaders(await requireCenterToken())});
  return parseJsonOrThrow(res,"Connect to refresh the daily summary.");
});

export const openShiftAction = reply(async function openShiftAction(data: {
  startingCashPaise: number;
  handoverNotes?: string;
}) {
  const res = await openShift(await requireCenterToken(), data);
  revalidatePath("/center-admin");
  return res;
});

export const recordCashMovementAction = reply(async function recordCashMovementAction(
  shiftId: string,
  data: { type: "cash_in" | "cash_out" | "drop"; amountPaise: number; reason: string },
) {
  const res = await recordCashMovement(await requireCenterToken(), shiftId, data);
  revalidatePath("/center-admin");
  return res;
});

export const closeShiftWithCountAction = reply(async function closeShiftWithCountAction(
  shiftId: string,
  data: { countedCashPaise: number; handoverNotes?: string },
) {
  const res = await closeShiftWithCount(await requireCenterToken(), shiftId, data);
  revalidatePath("/center-admin");
  return res;
});

export const getExpensesAction = reply(async function getExpensesAction() {
  return fetchExpenses(await requireCenterToken());
});

export const createExpenseAction = reply(async function createExpenseAction(data: Record<string, unknown>) {
  return createExpense(await requireCenterToken(), data);
});

export const deleteExpenseAction = reply(async function deleteExpenseAction(id: string) {
  return deleteExpense(await requireCenterToken(), id);
});

export const getReportsSummaryAction = reply(async function getReportsSummaryAction(query: {
  from?: string;
  to?: string;
  venueId?: string;
}) {
  return fetchReportsSummary(await requireCenterToken(), query);
});

export const createTournamentAction = reply(async function createTournamentAction(data: Record<string, unknown>) {
  const res = await createTournament(await requireCenterToken(), data);
  revalidatePath("/center-admin");
  return res;
});

export const registerTournamentEntryAction = reply(async function registerTournamentEntryAction(
  tournamentId: string,
  data: Record<string, unknown>,
) {
  const res = await registerTournamentEntry(await requireCenterToken(), tournamentId, data);
  revalidatePath("/center-admin");
  return res;
});

export const syncOfflineActionsAction = reply(async function syncOfflineActionsAction(data: {
  pcId: string;
  actions: Array<{ idempotencyKey: string; actionType: string; payload: Record<string, unknown> }>;
}) {
  const res = await syncOfflineActions(await requireCenterToken(), data);
  revalidatePath("/center-admin");
  return res;
});
