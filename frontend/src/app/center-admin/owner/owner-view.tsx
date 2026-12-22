"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { SearchableSelect } from "../components/searchable-select";
import { COUNTRIES, LOCATION_DATA, PHONE_COUNTRY_CODES } from "../data/locations";
import {
  centerSignOut,
  createBranchCenterAction,
  createStaffAction,
  switchBranchCenterAction,
  updateStaffAction,
} from "../actions";

export interface OwnerOverviewData {
  admin: {
    id: string;
    name: string;
    email: string;
    role: string;
    activeVenueId: string;
  };
  organization: {
    id: string;
    name: string;
    status: string;
  };
  plan: string;
  maxCenters: number;
  centers: {
    id: string;
    name: string;
    country: string;
    state: string | null;
    district: string | null;
    address: string | null;
    phone: string | null;
    email: string | null;
    openingTime: string;
    closingTime: string;
    billingRule: string;
    taxRatePercent: number;
    status: string;
    stationCount: number;
    staffCount: number;
    activeSessionCount: number;
    revenueInr: number;
  }[];
  staff: {
    id: string;
    name: string;
    email: string;
    role: string;
    enabled: boolean;
    venueId: string;
    venueName: string;
    createdAt: string;
  }[];
}

export function OwnerDashboardView({ data }: { data: OwnerOverviewData }) {
  const router = useRouter();
  const [tab, setTab] = useState<"centers" | "staff">("centers");
  const [isPending, startTransition] = useTransition();
  const [enteringId, setEnteringId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Create Game Center Modal
  const [isCreateCenterOpen, setIsCreateCenterOpen] = useState(false);
  const [centerForm, setCenterForm] = useState({
    name: "",
    country: "India",
    state: "",
    district: "",
    address: "",
    countryCode: "+91",
    phone: "",
    email: data.admin.email,
    openingTime: "09:00",
    closingTime: "23:00",
    billingRule: "slab_30m",
    taxRatePercent: 0,
  });

  // Create Staff Modal
  const [isCreateStaffOpen, setIsCreateStaffOpen] = useState(false);
  const [showStaffPass, setShowStaffPass] = useState(false);
  const [staffForm, setStaffForm] = useState({
    venueId: data.centers[0]?.id || "",
    name: "",
    email: "",
    password: "",
    role: "staff" as "staff" | "manager",
  });

  // Reset Staff Password Modal
  const [resetTarget, setResetTarget] = useState<{
    id: string;
    name: string;
    email: string;
  } | null>(null);
  const [newStaffPassword, setNewStaffPassword] = useState("");
  const [showResetPass, setShowResetPass] = useState(false);

  const notify = (type: "ok" | "err", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  };

  const statesForCountry = Object.keys(LOCATION_DATA[centerForm.country] || {});
  const districtsForState = centerForm.state
    ? LOCATION_DATA[centerForm.country]?.[centerForm.state] || []
    : [];

  const phoneCodeOptions = useMemo(
    () =>
      PHONE_COUNTRY_CODES.map((c) => ({
        value: `${c.code}|${c.country}`,
        label: c.country,
        badge: c.flag,
        meta: c.code,
        searchText: `${c.country} ${c.code}`,
      })),
    []
  );

  const selectedPhoneOptionValue = useMemo(() => {
    const matchByCountry = PHONE_COUNTRY_CODES.find(
      (c) => c.code === centerForm.countryCode && c.country === centerForm.country
    );
    const matchByCode = PHONE_COUNTRY_CODES.find((c) => c.code === centerForm.countryCode);
    const found = matchByCountry || matchByCode || PHONE_COUNTRY_CODES[0];
    return `${found.code}|${found.country}`;
  }, [centerForm.countryCode, centerForm.country]);

  const countryOptions = useMemo(
    () =>
      COUNTRIES.map((c) => ({
        value: c,
        label: c,
        badge: PHONE_COUNTRY_CODES.find((p) => p.country === c)?.flag,
      })),
    []
  );

  const stateOptions = useMemo(
    () => statesForCountry.map((st) => ({ value: st, label: st })),
    [statesForCountry]
  );

  const districtOptions = useMemo(
    () => districtsForState.map((d) => ({ value: d, label: d })),
    [districtsForState]
  );

  const totalStations = data.centers.reduce((s, c) => s + c.stationCount, 0);
  const totalActiveSessions = data.centers.reduce((s, c) => s + c.activeSessionCount, 0);
  const totalRevenueInr = data.centers.reduce((s, c) => s + c.revenueInr, 0);
  const staffCount = data.staff.filter((s) => s.role !== "center_admin").length;

  const handleEnterCenter = (venueId: string) => {
    setEnteringId(venueId);
    startTransition(async () => {
      try {
        await switchBranchCenterAction(venueId);
        router.push("/center-admin");
        router.refresh();
      } catch (err: any) {
        notify("err", err?.message || "Could not open center.");
        setEnteringId(null);
      }
    });
  };

  const handleCreateCenter = (e: React.FormEvent) => {
    e.preventDefault();
    if (!centerForm.state || !centerForm.district) {
      notify("err", "Please select country, state, and district for the new game center.");
      return;
    }
    if (centerForm.phone && !/^\d{10}$/.test(centerForm.phone)) {
      notify("err", "Please enter a valid 10-digit phone number.");
      return;
    }

    startTransition(async () => {
      try {
        await createBranchCenterAction({
          name: centerForm.name,
          country: centerForm.country,
          state: centerForm.state,
          district: centerForm.district,
          address: centerForm.address,
          phone: centerForm.phone ? `${centerForm.countryCode} ${centerForm.phone}` : undefined,
          email: centerForm.email,
          openingTime: centerForm.openingTime,
          closingTime: centerForm.closingTime,
          billingRule: centerForm.billingRule,
          taxRatePercent: Number(centerForm.taxRatePercent),
          switchTo: false,
        });
        setIsCreateCenterOpen(false);
        setCenterForm({
          name: "",
          country: "India",
          state: "",
          district: "",
          address: "",
          countryCode: "+91",
          phone: "",
          email: data.admin.email,
          openingTime: "09:00",
          closingTime: "23:00",
          billingRule: "slab_30m",
          taxRatePercent: 0,
        });
        notify("ok", "New game center created successfully.");
        router.refresh();
      } catch (err: any) {
        notify("err", err?.message || "Failed to create game center.");
      }
    });
  };

  const handleCreateStaff = (e: React.FormEvent) => {
    e.preventDefault();
    if (staffForm.password.length < 8) {
      notify("err", "Staff password must be at least 8 characters.");
      return;
    }
    startTransition(async () => {
      try {
        await createStaffAction(staffForm);
        setIsCreateStaffOpen(false);
        setStaffForm({
          venueId: data.centers[0]?.id || "",
          name: "",
          email: "",
          password: "",
          role: "staff",
        });
        notify("ok", "Staff login created and assigned to game center.");
        router.refresh();
      } catch (err: any) {
        notify("err", err?.message || "Failed to create staff login.");
      }
    });
  };

  const handleToggleStaffEnabled = (staff: OwnerOverviewData["staff"][number]) => {
    startTransition(async () => {
      try {
        await updateStaffAction(staff.id, { enabled: !staff.enabled });
        notify(
          "ok",
          `${staff.name} access ${staff.enabled ? "suspended" : "restored"}.`
        );
        router.refresh();
      } catch (err: any) {
        notify("err", err?.message || "Failed to update staff status.");
      }
    });
  };

  const handleReassignStaffVenue = (staffId: string, venueId: string) => {
    startTransition(async () => {
      try {
        await updateStaffAction(staffId, { venueId });
        notify("ok", "Staff branch assignment updated.");
        router.refresh();
      } catch (err: any) {
        notify("err", err?.message || "Failed to update branch assignment.");
      }
    });
  };

  const handleResetStaffPassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    if (newStaffPassword.length < 8) {
      notify("err", "Password must be at least 8 characters.");
      return;
    }
    startTransition(async () => {
      try {
        await updateStaffAction(resetTarget.id, { password: newStaffPassword });
        notify("ok", `Password updated for ${resetTarget.name}.`);
        setResetTarget(null);
        setNewStaffPassword("");
        router.refresh();
      } catch (err: any) {
        notify("err", err?.message || "Failed to reset password.");
      }
    });
  };

  return (
    <div className="min-h-screen bg-[#0c0c0c] text-zinc-100 flex flex-col">
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-[#141414]/95 backdrop-blur-md px-5 sm:px-8 py-3.5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 flex items-center justify-center font-black text-[#141a00] shadow-lg shadow-orange-500/20 shrink-0">
            P
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-bold text-base tracking-tight text-white">
                PlayLedger
              </span>
              <span className="inline-flex items-center rounded-full bg-orange-500/15 border border-orange-500/30 px-2.5 py-0.5 text-[10px] font-bold text-orange-400">
                {data.plan}
              </span>
              <span className="hidden sm:inline-flex items-center rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-400">
                {data.centers.length} / {data.maxCenters} Centers
              </span>
            </div>
            <p className="text-[11px] text-zinc-400 truncate">
              {data.organization.name} · Owner Console ({data.admin.email})
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {toast && (
            <span
              className={`hidden md:inline-block text-xs px-3 py-1 rounded-full border font-medium ${
                toast.type === "ok"
                  ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                  : "bg-red-500/10 text-red-400 border-red-500/30"
              }`}
            >
              {toast.text}
            </span>
          )}
          <form action={centerSignOut}>
            <button
              type="submit"
              className="rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 hover:border-zinc-700 px-3.5 py-2 text-xs font-semibold text-zinc-300 transition cursor-pointer"
            >
              Sign out
            </button>
          </form>
        </div>
      </header>

      <main className="flex-1 w-full max-w-7xl mx-auto px-5 sm:px-8 py-6 space-y-6">
        {toast && (
          <div
            className={`md:hidden text-xs px-3.5 py-2 rounded-xl border font-medium ${
              toast.type === "ok"
                ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                : "bg-red-500/10 text-red-400 border-red-500/30"
            }`}
          >
            {toast.text}
          </div>
        )}

        {/* Owner KPI Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
          <div className="rounded-2xl bg-[#171717] border border-zinc-800 p-4">
            <div className="text-[11px] text-zinc-400 font-medium">Game Centers</div>
            <div className="text-2xl font-extrabold text-white mt-1 tabular-nums">
              {data.centers.length}{" "}
              <span className="text-xs font-semibold text-zinc-500">/ {data.maxCenters}</span>
            </div>
          </div>
          <div className="rounded-2xl bg-[#171717] border border-zinc-800 p-4">
            <div className="text-[11px] text-zinc-400 font-medium">Total Stations</div>
            <div className="text-2xl font-extrabold text-white mt-1 tabular-nums">
              {totalStations}
            </div>
          </div>
          <div className="rounded-2xl bg-[#171717] border border-zinc-800 p-4">
            <div className="text-[11px] text-zinc-400 font-medium">Branch Staff Logins</div>
            <div className="text-2xl font-extrabold text-white mt-1 tabular-nums">
              {staffCount}
            </div>
          </div>
          <div className="rounded-2xl bg-[#171717] border border-zinc-800 p-4">
            <div className="text-[11px] text-zinc-400 font-medium">Live Sessions</div>
            <div className="text-2xl font-extrabold text-orange-400 mt-1 tabular-nums">
              {totalActiveSessions}
            </div>
          </div>
          <div className="col-span-2 lg:col-span-1 rounded-2xl bg-[#171717] border border-zinc-800 p-4">
            <div className="text-[11px] text-zinc-400 font-medium">Total Collected Revenue</div>
            <div className="text-2xl font-extrabold text-emerald-400 mt-1 tabular-nums">
              ₹{totalRevenueInr.toLocaleString("en-IN")}
            </div>
          </div>
        </section>

        {/* Navigation Tabs + Primary Action */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab("centers")}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                tab === "centers"
                  ? "bg-orange-500 text-[#141a00] shadow-sm"
                  : "bg-zinc-900 text-zinc-400 hover:text-white border border-zinc-800"
              }`}
            >
              Game Centers ({data.centers.length}/{data.maxCenters})
            </button>
            <button
              type="button"
              onClick={() => setTab("staff")}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                tab === "staff"
                  ? "bg-orange-500 text-[#141a00] shadow-sm"
                  : "bg-zinc-900 text-zinc-400 hover:text-white border border-zinc-800"
              }`}
            >
              Staff &amp; Access ({data.staff.length})
            </button>
          </div>

          <div className="flex items-center gap-2">
            {tab === "centers" ? (
              <button
                type="button"
                disabled={data.centers.length >= data.maxCenters}
                onClick={() => setIsCreateCenterOpen(true)}
                className="px-4 py-2 rounded-lg bg-[#c8f031] hover:bg-[#c8f031] text-zinc-950 font-bold text-xs transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                + Create Game Center
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setStaffForm((prev) => ({
                    ...prev,
                    venueId: prev.venueId || data.centers[0]?.id || "",
                  }));
                  setIsCreateStaffOpen(true);
                }}
                className="px-4 py-2 rounded-lg bg-[#c8f031] hover:bg-[#c8f031] text-zinc-950 font-bold text-xs transition cursor-pointer"
              >
                + Create Staff Login
              </button>
            )}
          </div>
        </div>

        {/* TAB 1: GAME CENTERS */}
        {tab === "centers" && (
          <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data.centers.map((c, idx) => (
              <article
                key={c.id}
                className="rounded-2xl bg-[#171717] border border-zinc-800 hover:border-orange-500/40 p-5 flex flex-col justify-between gap-4 transition"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-orange-400">
                        Branch #{idx + 1}
                      </span>
                      <h2 className="text-lg font-bold text-white mt-0.5">{c.name}</h2>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        {[c.district, c.state, c.country].filter(Boolean).join(", ")}
                      </p>
                    </div>
                    <span className="inline-flex items-center rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-400 uppercase">
                      {c.status}
                    </span>
                  </div>

                  {c.address && (
                    <p className="text-[11px] text-zinc-500 mt-2 line-clamp-1">
                      Address: {c.address}
                    </p>
                  )}

                  <div className="grid grid-cols-4 gap-2 mt-4 rounded-xl bg-zinc-900/70 border border-zinc-800/80 p-3 text-center">
                    <div>
                      <div className="text-[10px] text-zinc-500">Stations</div>
                      <div className="text-sm font-bold text-white mt-0.5">{c.stationCount}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-zinc-500">Live</div>
                      <div className="text-sm font-bold text-orange-400 mt-0.5">
                        {c.activeSessionCount}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-zinc-500">Staff</div>
                      <div className="text-sm font-bold text-white mt-0.5">{c.staffCount}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-zinc-500">Revenue</div>
                      <div className="text-sm font-bold text-emerald-400 mt-0.5 tabular-nums">
                        ₹{c.revenueInr.toLocaleString("en-IN")}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 mt-3 text-[11px] text-zinc-400">
                    <span>Hours: {c.openingTime} – {c.closingTime}</span>
                    <span>·</span>
                    <span>Billing: {c.billingRule === "pro_rata" ? "Pro-rata" : "30m Slab"}</span>
                    {c.phone && (
                      <>
                        <span>·</span>
                        <span>{c.phone}</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-zinc-800">
                  <button
                    type="button"
                    onClick={() => {
                      setStaffForm((prev) => ({ ...prev, venueId: c.id }));
                      setIsCreateStaffOpen(true);
                    }}
                    className="px-3 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 text-xs font-semibold transition cursor-pointer"
                  >
                    + Assign Staff
                  </button>
                  <button
                    type="button"
                    disabled={isPending && enteringId === c.id}
                    onClick={() => handleEnterCenter(c.id)}
                    className="px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-600 text-[#141a00] text-xs font-bold transition cursor-pointer disabled:opacity-60"
                  >
                    {enteringId === c.id ? "Entering Center…" : "Enter Game Center →"}
                  </button>
                </div>
              </article>
            ))}
          </section>
        )}

        {/* TAB 2: STAFF & ACCESS */}
        {tab === "staff" && (
          <section className="rounded-2xl bg-[#171717] border border-zinc-800 overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-white">Staff Accounts &amp; Branch Access</h2>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Staff members log in at <span className="font-mono text-zinc-300">/center-admin/login</span> and are taken directly to their assigned center&apos;s Staff Desk.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-zinc-900/70 text-[10px] uppercase tracking-wider text-zinc-400 border-b border-zinc-800">
                  <tr>
                    <th className="px-5 py-3">Staff Name</th>
                    <th className="px-4 py-3">Login ID (Email)</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Assigned Game Center</th>
                    <th className="px-4 py-3">Access Status</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/80">
                  {data.staff.map((member) => {
                    const isOwnerRow = member.role === "center_admin";
                    return (
                      <tr key={member.id} className="hover:bg-zinc-900/40">
                        <td className="px-5 py-3.5 font-semibold text-white">
                          {member.name}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-zinc-300">
                          {member.email}
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                              isOwnerRow
                                ? "bg-orange-500/15 text-orange-400 border border-orange-500/30"
                                : member.role === "manager"
                                ? "bg-sky-500/15 text-sky-400 border border-sky-500/30"
                                : "bg-zinc-800 text-zinc-300 border border-zinc-700"
                            }`}
                          >
                            {isOwnerRow
                              ? "Owner"
                              : member.role === "manager"
                              ? "Branch Manager"
                              : "Desk Staff"}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          {isOwnerRow ? (
                            <span className="text-zinc-400">All Branches ({data.maxCenters} max)</span>
                          ) : (
                            <select
                              aria-label={`Assign branch for ${member.name}`}
                              value={member.venueId}
                              disabled={isPending}
                              onChange={(e) => handleReassignStaffVenue(member.id, e.target.value)}
                              className="rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-1 text-xs text-white outline-none focus:border-orange-500"
                            >
                              {data.centers.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                              member.enabled
                                ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                                : "bg-red-500/15 text-red-400 border border-red-500/30"
                            }`}
                          >
                            {member.enabled ? "Active" : "Suspended"}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          {!isOwnerRow && (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() =>
                                  setResetTarget({
                                    id: member.id,
                                    name: member.name,
                                    email: member.email,
                                  })
                                }
                                className="px-2.5 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-medium cursor-pointer"
                              >
                                Reset Password
                              </button>
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => handleToggleStaffEnabled(member)}
                                className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                                  member.enabled
                                    ? "bg-red-500/15 hover:bg-red-500/25 text-red-400 border border-red-500/30"
                                    : "bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/30"
                                }`}
                              >
                                {member.enabled ? "Suspend" : "Activate"}
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>

      {/* MODAL: CREATE GAME CENTER */}
      {isCreateCenterOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-[#171717] border border-zinc-800 rounded-2xl p-6 text-white shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-bold text-white">Create New Game Center</h3>
                <p className="text-[11px] text-zinc-400">
                  Arena Owner Pass: {data.centers.length} of {data.maxCenters} branches used
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateCenterOpen(false)}
                className="text-zinc-400 hover:text-white px-2 py-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateCenter} className="space-y-3 text-xs">
              <div>
                <label className="block text-zinc-400 mb-1 font-medium">Game Center Name *</label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={centerForm.name}
                  onChange={(e) => setCenterForm({ ...centerForm, name: e.target.value })}
                  placeholder="e.g. PlayArena Indiranagar"
                  className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-3 py-2 text-white outline-none focus:border-orange-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-zinc-900">
                <div>
                  <label className="block text-zinc-400 mb-1 font-medium">Country *</label>
                  <SearchableSelect
                    value={centerForm.country}
                    onChange={(nextCountry) => {
                      const code = PHONE_COUNTRY_CODES.find(
                        (c) => c.country === nextCountry
                      )?.code;
                      setCenterForm((prev) => ({
                        ...prev,
                        country: nextCountry,
                        state: "",
                        district: "",
                        ...(code ? { countryCode: code } : {}),
                      }));
                    }}
                    options={countryOptions}
                    searchPlaceholder="Search country…"
                    menuMinWidth={200}
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1 font-medium">State *</label>
                  <SearchableSelect
                    value={centerForm.state}
                    onChange={(nextState) =>
                      setCenterForm((prev) => ({ ...prev, state: nextState, district: "" }))
                    }
                    options={stateOptions}
                    placeholder="Select State"
                    searchPlaceholder="Search state…"
                    menuMinWidth={210}
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1 font-medium">District *</label>
                  <SearchableSelect
                    disabled={!centerForm.state}
                    value={centerForm.district}
                    onChange={(nextDistrict) =>
                      setCenterForm((prev) => ({ ...prev, district: nextDistrict }))
                    }
                    options={districtOptions}
                    placeholder={centerForm.state ? "Select District" : "District"}
                    searchPlaceholder="Search district…"
                    menuMinWidth={210}
                  />
                </div>
              </div>

              <div>
                <label className="block text-zinc-400 mb-1 font-medium">Full Street Address</label>
                <input
                  type="text"
                  value={centerForm.address}
                  onChange={(e) => setCenterForm({ ...centerForm, address: e.target.value })}
                  placeholder="Building, floor, street landmark…"
                  className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-3 py-2 text-white outline-none focus:border-orange-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-zinc-400 mb-1 font-medium">
                    Center Phone (10 digits)
                  </label>
                  <div className="flex items-center rounded-full bg-white text-zinc-900 overflow-hidden border border-zinc-700">
                    <SearchableSelect
                      variant="phone-prefix"
                      value={selectedPhoneOptionValue}
                      onChange={(val) =>
                        setCenterForm((prev) => ({
                          ...prev,
                          countryCode: val.split("|")[0] || "+91",
                        }))
                      }
                      options={phoneCodeOptions}
                      searchPlaceholder="Search code…"
                      menuMinWidth={220}
                    />
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      value={centerForm.phone}
                      onChange={(e) =>
                        setCenterForm({
                          ...centerForm,
                          phone: e.target.value.replace(/\D/g, "").slice(0, 10),
                        })
                      }
                      placeholder="10-digit number"
                      className="w-full px-3 py-1.5 text-xs text-zinc-900 outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1 font-medium">Branch Contact Email</label>
                  <input
                    type="email"
                    value={centerForm.email}
                    onChange={(e) => setCenterForm({ ...centerForm, email: e.target.value })}
                    className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-3 py-2 text-white outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-zinc-400 mb-1 font-medium">Opens</label>
                  <input
                    type="time"
                    value={centerForm.openingTime}
                    onChange={(e) =>
                      setCenterForm({ ...centerForm, openingTime: e.target.value })
                    }
                    className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1 font-medium">Closes</label>
                  <input
                    type="time"
                    value={centerForm.closingTime}
                    onChange={(e) =>
                      setCenterForm({ ...centerForm, closingTime: e.target.value })
                    }
                    className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1 font-medium">Billing Rule</label>
                  <select
                    value={centerForm.billingRule}
                    onChange={(e) =>
                      setCenterForm({ ...centerForm, billingRule: e.target.value })
                    }
                    className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white outline-none"
                  >
                    <option value="slab_30m">30m Slab</option>
                    <option value="pro_rata">Pro-rata</option>
                  </select>
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1 font-medium">Tax %</label>
                  <input
                    type="number"
                    min={0}
                    max={28}
                    value={centerForm.taxRatePercent}
                    onChange={(e) =>
                      setCenterForm({
                        ...centerForm,
                        taxRatePercent: Number(e.target.value) || 0,
                      })
                    }
                    className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-2.5 py-2 text-white outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => setIsCreateCenterOpen(false)}
                  className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="px-5 py-2 rounded-lg bg-[#c8f031] hover:bg-[#c8f031] text-zinc-950 font-bold disabled:opacity-60 cursor-pointer"
                >
                  {isPending ? "Creating…" : "Create Game Center"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CREATE STAFF LOGIN */}
      {isCreateStaffOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#171717] border border-zinc-800 rounded-2xl p-6 text-white shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-bold text-white">Create Staff Login</h3>
                <p className="text-[11px] text-zinc-400">
                  Assign a dedicated login ID and password for a specific game center
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateStaffOpen(false)}
                className="text-zinc-400 hover:text-white px-2 py-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateStaff} className="space-y-3 text-xs">
              <div>
                <label className="block text-zinc-400 mb-1 font-medium">Assigned Game Center *</label>
                <select
                  required
                  value={staffForm.venueId}
                  onChange={(e) => setStaffForm({ ...staffForm, venueId: e.target.value })}
                  className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-3 py-2 text-white outline-none focus:border-orange-500"
                >
                  {data.centers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.district || c.state || "Branch"})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-zinc-400 mb-1 font-medium">Staff Name *</label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={staffForm.name}
                    onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })}
                    placeholder="e.g. Rahul Sharma"
                    className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-3 py-2 text-white outline-none focus:border-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1 font-medium">Access Role *</label>
                  <select
                    value={staffForm.role}
                    onChange={(e) =>
                      setStaffForm({
                        ...staffForm,
                        role: e.target.value === "manager" ? "manager" : "staff",
                      })
                    }
                    className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-3 py-2 text-white outline-none focus:border-orange-500"
                  >
                    <option value="staff">Desk Staff</option>
                    <option value="manager">Branch Manager</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-zinc-400 mb-1 font-medium">
                  Staff Login ID (Email) *
                </label>
                <input
                  type="email"
                  required
                  maxLength={254}
                  value={staffForm.email}
                  onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
                  placeholder="rahul@yourcenter.in"
                  className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-3 py-2 text-white outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-zinc-400 mb-1 font-medium">
                  Staff Password (8+ characters) *
                </label>
                <div className="relative">
                  <input
                    type={showStaffPass ? "text" : "password"}
                    required
                    minLength={8}
                    maxLength={128}
                    value={staffForm.password}
                    onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })}
                    placeholder="Set login password"
                    className="w-full rounded-lg bg-zinc-900 border border-zinc-700 pl-3 pr-14 py-2 text-white outline-none focus:border-orange-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowStaffPass((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-zinc-400 hover:text-white"
                  >
                    {showStaffPass ? "Hide" : "Show"}
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => setIsCreateStaffOpen(false)}
                  className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="px-5 py-2 rounded-lg bg-[#c8f031] hover:bg-[#c8f031] text-zinc-950 font-bold disabled:opacity-60 cursor-pointer"
                >
                  {isPending ? "Creating…" : "Create Staff Account"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: RESET STAFF PASSWORD */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#171717] border border-zinc-800 rounded-2xl p-5 text-white shadow-2xl">
            <h3 className="text-sm font-bold text-white">Reset Password for {resetTarget.name}</h3>
            <p className="text-[11px] text-zinc-400 mt-0.5 mb-3">{resetTarget.email}</p>

            <form onSubmit={handleResetStaffPassword} className="space-y-3 text-xs">
              <div className="relative">
                <input
                  type={showResetPass ? "text" : "password"}
                  required
                  minLength={8}
                  maxLength={128}
                  value={newStaffPassword}
                  onChange={(e) => setNewStaffPassword(e.target.value)}
                  placeholder="New password (8+ chars)"
                  className="w-full rounded-lg bg-zinc-900 border border-zinc-700 pl-3 pr-14 py-2 text-white outline-none focus:border-orange-500"
                />
                <button
                  type="button"
                  onClick={() => setShowResetPass((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-zinc-400 hover:text-white"
                >
                  {showResetPass ? "Hide" : "Show"}
                </button>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setResetTarget(null);
                    setNewStaffPassword("");
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="px-4 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-[#141a00] font-bold cursor-pointer"
                >
                  Update Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
