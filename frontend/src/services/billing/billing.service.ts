import {
  authJsonHeaders,
  centerAdminRequest,
  parseJsonOrThrow,
} from "../http/api-client";

export async function settleSlip(
  token: string,
  slipId: string,
  paymentMethod: string,
) {
  const res = await centerAdminRequest(`slips/${slipId}/settle`, {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify({ paymentMethod }),
  });
  return parseJsonOrThrow(res, "Failed to settle billing slip");
}

export async function createShopSale(
  token: string,
  data: {
    customerName?: string;
    customerId?: string;
    items: Array<{ productId: string; quantity: number }>;
  },
) {
  const res = await centerAdminRequest("pos/shop-sale", {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to create shop sale");
}

export async function createGroupBill(
  token: string,
  data: { billIds: string[]; groupName?: string },
) {
  const res = await centerAdminRequest("pos/group-bill", {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to combine group bill");
}

export async function addBillItem(
  token: string,
  billId: string,
  data: {
    productId?: string;
    description?: string;
    quantity?: number;
    unitPricePaise?: number;
    itemType?: string;
  },
) {
  const res = await centerAdminRequest(`bills/${billId}/items`, {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to add item to bill");
}

export async function applyBillDiscount(
  token: string,
  billId: string,
  data: { discountPaise: number; reason: string; managerPin?: string },
) {
  const res = await centerAdminRequest(`bills/${billId}/discount`, {
    method: "POST",
    headers: authJsonHeaders(token),
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to apply discount");
}

export async function collectBillPayments(
  token: string,
  billId: string,
  data: {
    payments: Array<{
      method: "cash" | "upi" | "card" | "pass_credit";
      amountPaise: number;
      verificationMode?: "manual_recorded" | "provider_confirmed";
      providerRef?: string;
    }>;
  },
  operationId?: string,
) {
  const res = await centerAdminRequest(`bills/${billId}/payments`, {
    method: "POST",
    headers: {
      ...authJsonHeaders(token),
      ...(operationId ? { "x-operation-id": operationId } : {}),
    },
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to collect payment");
}

export async function refundBillPayment(
  token: string,
  billId: string,
  data: {
    amountPaise: number;
    method: "cash" | "upi" | "card";
    reason: string;
    managerPin?: string;
  },
  operationId?: string,
) {
  const res = await centerAdminRequest(`bills/${billId}/refund`, {
    method: "POST",
    headers: {
      ...authJsonHeaders(token),
      ...(operationId ? { "x-operation-id": operationId } : {}),
    },
    body: JSON.stringify(data),
  });
  return parseJsonOrThrow(res, "Failed to issue refund");
}
