import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { centerAdminRequest, centerSessionCookie } from "../api";
import { StaffDashboardView } from "./staff-view";

export const instant = false;

export default async function CenterAdminStaffPage() {
  const token = (await cookies()).get(centerSessionCookie)?.value;
  if (!token) {
    redirect("/center-admin/login");
  }

  const res = await centerAdminRequest("dashboard", {
    headers: { Authorization: `Bearer ${token}` },
  }).catch(() => null);

  if (res?.status === 401) {
    redirect("/center-admin/login");
  }
  if (res?.status === 403) {
    redirect("/center-admin/purchase");
  }

  const data = res?.ok ? await res.json() : null;
  if (!data) {
    return (
      <div className="min-h-screen bg-[#0e0f12] text-white flex items-center justify-center p-6">
        <div className="bg-[#16171d] border border-zinc-800 rounded-2xl p-8 max-w-md text-center">
          <h2 className="text-lg font-bold text-white mb-2">Staff Desk Unavailable</h2>
          <p className="text-xs text-zinc-400 mb-6">
            Unable to load branch desk data. Please check the backend API and retry.
          </p>
          <a
            href="/center-admin/staff"
            className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold transition"
          >
            Retry
          </a>
        </div>
      </div>
    );
  }

  if (data.admin?.role === "center_admin") {
    redirect((data.maxCenters ?? 1) > 1 ? "/center-admin/owner" : "/center-admin");
  }

  return <StaffDashboardView key={data.center?.id} data={data} />;
}
