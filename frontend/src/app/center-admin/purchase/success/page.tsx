import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { centerAdminRequest, centerSessionCookie } from "../../api";
import type { PurchaseStatusData } from "../purchase-view";
import { PurchaseSuccessView } from "./success-view";

export const instant = false;

export default async function CenterAdminPurchaseSuccessPage({
  searchParams,
}: {
  searchParams: Promise<{
    paymentId?: string;
    orderId?: string;
    plan?: string;
    amount?: string;
  }>;
}) {
  const token = (await cookies()).get(centerSessionCookie)?.value;
  if (!token) {
    redirect("/center-admin/login");
  }

  const res = await centerAdminRequest("purchase/status", {
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => null);

  if (res?.status === 401) {
    redirect("/center-admin/login");
  }

  const data: PurchaseStatusData | null = res?.ok ? await res.json() : null;
  if (!data) {
    redirect("/center-admin");
  }
  if (!data.purchased) {
    redirect("/center-admin/purchase");
  }

  const params = await searchParams;
  const paymentId = typeof params?.paymentId === "string" ? params.paymentId.trim() : "";
  const orderId = typeof params?.orderId === "string" ? params.orderId.trim() : "";
  const planName =
    typeof params?.plan === "string" && params.plan.trim() ? params.plan.trim() : data.plan;
  const amountDisplay =
    typeof params?.amount === "string" && params.amount.trim()
      ? params.amount.trim()
      : data.totalAmountDisplay;

  const targetHref = (data.maxCenters ?? 1) > 1 ? "/center-admin/owner" : "/center-admin";

  return (
    <PurchaseSuccessView
      centerName={data.centerName}
      adminEmail={data.adminEmail}
      plan={planName}
      totalAmountDisplay={amountDisplay}
      paymentId={paymentId}
      orderId={orderId}
      targetHref={targetHref}
    />
  );
}
