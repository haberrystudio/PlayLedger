import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { centerSessionCookie, fetchOwnerOverview } from "@/services";
import { OwnerDashboardView, type OwnerOverviewData } from "./owner-view";

export const instant = false;

export default async function CenterAdminOwnerPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const token = (await cookies()).get(centerSessionCookie)?.value;
  if (!token) {
    redirect("/center-admin/login");
  }

  const res = await fetchOwnerOverview(token).catch(() => null);

  if (res?.status === 401) {
    redirect("/center-admin/login");
  }
  if (res?.status === 403) {
    const err = await res.json().catch(() => ({}));
    const msg = String(err?.message || "");
    if (msg.toLowerCase().includes("owner")) {
      redirect("/center-admin/staff");
    }
    redirect("/center-admin/purchase");
  }

  const data: OwnerOverviewData | null = res?.ok ? await res.json() : null;
  if (!data) {
    return (
      <div className="min-h-screen bg-[#0c0c0c] text-white flex items-center justify-center p-6">
        <div className="bg-[#171717] border border-zinc-800 rounded-2xl p-8 max-w-md text-center">
          <h2 className="text-lg font-bold text-white mb-2">Owner Workspace Unavailable</h2>
          <p className="text-xs text-zinc-400 mb-6">
            Unable to load multi-center owner overview. Please verify the backend API is running.
          </p>
          <a
            href="/center-admin/owner"
            className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-600 text-[#141a00] text-xs font-semibold transition"
          >
            Retry
          </a>
        </div>
      </div>
    );
  }

  const { tab } = await searchParams;
  return <OwnerDashboardView data={data} startTab={tab === "staff" ? "staff" : "centers"} />;
}
