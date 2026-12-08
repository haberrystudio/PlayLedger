import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { centerAdminRequest, centerSessionCookie } from "../api";
import { PurchaseOnboardingView, type PurchaseStatusData } from "./purchase-view";

export const instant = false;

export default async function CenterAdminPurchasePage() {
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
    return (
      <div className="h-dvh w-full bg-[#c7ef8a] flex items-center justify-center p-4 overflow-hidden">
        <div className="bg-white rounded-[24px] p-8 max-w-md text-center shadow-[0_18px_50px_rgba(20,50,20,0.12)]">
          <h2 className="text-lg font-bold text-zinc-900 mb-2">
            Membership Service Unavailable
          </h2>
          <p className="text-xs text-zinc-500 mb-5">
            Unable to load PlayLedger onboarding details. Please check your backend API and retry.
          </p>
          <a
            href="/center-admin/purchase"
            className="inline-flex items-center justify-center px-5 py-2.5 rounded-full bg-[#a2e54b] hover:bg-[#93da38] text-zinc-900 text-xs font-semibold transition"
          >
            Retry
          </a>
        </div>
      </div>
    );
  }

  if (data.purchased) {
    redirect("/center-admin");
  }

  return <PurchaseOnboardingView data={data} />;
}
