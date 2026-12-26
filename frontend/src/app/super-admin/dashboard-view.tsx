"use client";

import { useState, useTransition } from "react";
import { signOut } from "./sign-out";
import { MembershipBilling } from "./membership-billing";
import { Sidebar } from "./components/sidebar";
import {
  createOrganizationAction,
  updateOrganizationAction,
  createVenueAction,
  updateVenueAction,
  createCenterAdminAction,
  updateCenterAdminAction,
  setSubscriptionStatusAction,
  updateSubscriptionAction,
  registerDeviceAction,
  resolveDeviceSyncAction, deviceAccessAction, metricsAction,
  createPlatformAdminAction,
  updatePlatformAdminAction,
  createReleaseAction,
  toggleReleasePauseAction,
} from "./actions";

interface DashboardProps {
  overview: any;
  organizations: any[];
  subscriptions: any[];
  venues: any[];
  devices: any[];
  auditEvents: any[];
  releases: any[];
  platformAdmins: any[];
  centerAdmins: any[];
}

export function DashboardView({
  overview,
  organizations,
  subscriptions,
  venues,
  devices,
  auditEvents,
  releases,
  platformAdmins,
  centerAdmins,
}: DashboardProps) {
  const [activeNav, setActiveNav] = useState("Dashboard");
  const [selectedPeriod, setSelectedPeriod] = useState<"Monthly" | "Yearly">("Yearly");
  const [activeMonthIndex, setActiveMonthIndex] = useState<number>(6);
  const [searchQuery, setSearchQuery] = useState("");
  const [portalFilter, setPortalFilter] = useState("");
  const [timeFilter, setTimeFilter] = useState("This Month");
  const [selectedVenueId, setSelectedVenueId] = useState<string>(venues[0]?.id || "");
  const [expandedOrgId, setExpandedOrgId] = useState<string>(organizations[0]?.id || "");
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  // Modals
  const [isCreateOrgOpen, setIsCreateOrgOpen] = useState(false);
  const [addVenueOrgId, setAddVenueOrgId] = useState<string | null>(null);
  const [addCenterAdminVenue, setAddCenterAdminVenue] = useState<{ id: string; name: string } | null>(null);
  const [editingSub, setEditingSub] = useState<any | null>(null);
  const [isRegisterDeviceOpen, setIsRegisterDeviceOpen] = useState(false);
  const [isCreateStaffOpen, setIsCreateStaffOpen] = useState(false);
  const [isCreateReleaseOpen, setIsCreateReleaseOpen] = useState(false);
  const [health,setHealth] = useState<any>(null);
  const [auditFilter, setAuditFilter] = useState("");

  // Forms
  const [orgForm, setOrgForm] = useState({
    name: "",
    ownerName: "",
    ownerEmail: "",
    venueName: "",
    venueAddress: "",
    venuePhone: "",
    plan: "Pro Arcade",
    centerAdminName: "",
    centerAdminEmail: "",
    centerAdminPassword: "",
  });

  const [venueForm, setVenueForm] = useState({
    name: "",
    address: "",
    phone: "",
    email: "",
    timezone: "Asia/Kolkata",
    openingTime: "09:00",
    closingTime: "23:00",
    billingRule: "slab_30m",
    taxRatePercent: 0,
  });

  const [centerAdminForm, setCenterAdminForm] = useState({
    name: "",
    email: "",
    password: "",
    role: "center_admin",
  });

  const [deviceForm, setDeviceForm] = useState({
    venueId: venues[0]?.id || "",
    name: "",
    machineId: "",
    deviceType: "counter",
    appVersion: "v1.2.4",
  });

  const [staffForm, setStaffForm] = useState({
    name: "",
    email: "",
    password: "",
    role: "SUPPORT_L2",
  });

  const [releaseForm, setReleaseForm] = useState({
    channel: "pilot",
    version: "",
    releaseNotes: "",
    downloadUrl: "", checksumSha256: "",
  });

  const navOrder = [
    "Dashboard",
    "Organizations",
    "Subscriptions",
    "Venue Operations",
    "Devices & Sync",
    "Support & Audit",
    "Releases",
  ];

  const notify = (type: "ok" | "err", text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4500);
  };

  const handlePrevNav = () => {
    const idx = navOrder.indexOf(activeNav);
    if (idx > 0) setActiveNav(navOrder[idx - 1]);
  };

  const handleNextNav = () => {
    const idx = navOrder.indexOf(activeNav);
    if (idx < navOrder.length - 1) setActiveNav(navOrder[idx + 1]);
  };

  const selectedVenue = venues.find((v) => v.id === selectedVenueId) || venues[0];

  const kpis = overview.kpis || {
    activeBusinesses: 0,
    suspendedBusinesses: 0,
    trialBusinesses: 0,
    venuesWithOpenShifts: 0,
    totalVenues: venues.length,
    totalStations: 0,
    totalCenterAdmins: centerAdmins.length,
    sessionsInProgress: 0,
    offlineCounters: 0,
    totalDevices: devices.length,
    unresolvedSyncIssues: 0,
  };

  const chartSeries =
    selectedPeriod === "Monthly"
      ? overview.cashFlow?.monthlyChartData || overview.cashFlow?.chartData || []
      : overview.cashFlow?.yearlyChartData || overview.cashFlow?.chartData || [];
  const safeMonthIdx = Math.min(activeMonthIndex, Math.max(0, chartSeries.length - 1));
  const activePoint = chartSeries[safeMonthIdx];

  const formatSyncFreshness = (lastSyncAt?: string | null) => {
    if (!lastSyncAt) return { label: "Never synced", tone: "amber" };
    const mins = Math.max(0, Math.round((Date.now() - new Date(lastSyncAt).getTime()) / 60000));
    if (mins <= 5) return { label: mins === 0 ? "Synced just now" : `Synced ${mins}m ago`, tone: "emerald" };
    if (mins <= 15) return { label: `Synced ${mins}m ago`, tone: "amber" };
    return { label: `Stale • ${mins}m ago`, tone: "red" };
  };

  const handleCreateOrg = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      try {
        await createOrganizationAction(orgForm);
        setIsCreateOrgOpen(false);
        setOrgForm({
          name: "",
          ownerName: "",
          ownerEmail: "",
          venueName: "",
          venueAddress: "",
          venuePhone: "",
          plan: "Pro Arcade",
          centerAdminName: "",
          centerAdminEmail: "",
          centerAdminPassword: "",
        });
        notify("ok", "Organization provisioned successfully.");
      } catch (err: any) {
        notify("err", err.message || "Failed to create organization");
      }
    });
  };

  const handleToggleOrgStatus = (org: any) => {
    const next = org.status === "suspended" ? "active" : "suspended";
    startTransition(async () => {
      try {
        await updateOrganizationAction(org.id, { status: next });
        notify("ok", `${org.name} is now ${next}.`);
      } catch (err: any) {
        notify("err", err.message);
      }
    });
  };

  const handleCreateVenue = (e: React.FormEvent) => {
    e.preventDefault();
    if (!addVenueOrgId) return;
    startTransition(async () => {
      try {
        await createVenueAction(addVenueOrgId, venueForm);
        setAddVenueOrgId(null);
        setVenueForm({
          name: "",
          address: "",
          phone: "",
          email: "",
          timezone: "Asia/Kolkata",
          openingTime: "09:00",
          closingTime: "23:00",
          billingRule: "slab_30m",
          taxRatePercent: 0,
        });
        notify("ok", "Center added to organization.");
      } catch (err: any) {
        notify("err", err.message);
      }
    });
  };

  const handleToggleVenueStatus = (venue: any) => {
    const next = venue.status === "suspended" ? "active" : "suspended";
    startTransition(async () => {
      try {
        await updateVenueAction(venue.id, { status: next });
        notify("ok", `Center "${venue.name}" marked ${next}.`);
      } catch (err: any) {
        notify("err", err.message);
      }
    });
  };

  const handleCreateCenterAdmin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!addCenterAdminVenue) return;
    startTransition(async () => {
      try {
        await createCenterAdminAction(addCenterAdminVenue.id, centerAdminForm);
        setAddCenterAdminVenue(null);
        setCenterAdminForm({ name: "", email: "", password: "", role: "center_admin" });
        notify("ok", "Center admin account created.");
      } catch (err: any) {
        notify("err", err.message);
      }
    });
  };

  const handleToggleCenterAdmin = (admin: any) => {
    startTransition(async () => {
      try {
        await updateCenterAdminAction(admin.id, { enabled: !admin.enabled });
        notify("ok", `Center admin ${admin.email} ${!admin.enabled ? "enabled" : "disabled"}.`);
      } catch (err: any) {
        notify("err", err.message);
      }
    });
  };

  const handleToggleSub = (subId: string, currentStatus: string) => {
    const nextStatus = currentStatus === "active" ? "suspended" : "active";
    startTransition(async () => {
      try {
        await setSubscriptionStatusAction(subId, nextStatus);
        notify("ok", `Subscription ${nextStatus === "active" ? "restored" : "suspended"}.`);
      } catch (err: any) {
        notify("err", err.message);
      }
    });
  };

  const handleSaveSub = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSub) return;
    startTransition(async () => {
      try {
        await updateSubscriptionAction(editingSub.id, {
          plan: editingSub.plan,
          status: editingSub.status,
          maxStations: Number(editingSub.maxStations),
          priceInr: Number(editingSub.priceInr),
          features: editingSub.featuresText
            .split(",")
            .map((s: string) => s.trim())
            .filter(Boolean),
        });
        setEditingSub(null);
        notify("ok", "Subscription plan & entitlements updated.");
      } catch (err: any) {
        notify("err", err.message);
      }
    });
  };

  const handleRegisterDevice = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      try {
        await registerDeviceAction(deviceForm);
        setIsRegisterDeviceOpen(false);
        setDeviceForm({ venueId: venues[0]?.id || "", name: "", machineId: "", deviceType: "counter", appVersion: "v1.2.4" });
        notify("ok", "Counter device paired.");
      } catch (err: any) {
        notify("err", err.message);
      }
    });
  };

  const handleResolveSync = (deviceId: string) => {
    startTransition(async () => {
      try {
        if (!window.confirm("Have you checked the counter history and corrected the conflict? Retry will revalidate the original transaction.")) return;
        await resolveDeviceSyncAction(deviceId);
        notify("ok", "Retry requested. Check again after the next heartbeat.");
      } catch (err: any) {
        notify("err", err.message);
      }
    });
  };

  const handleCreatePlatformAdmin = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      try {
        await createPlatformAdminAction(staffForm);
        setIsCreateStaffOpen(false);
        setStaffForm({ name: "", email: "", password: "", role: "SUPPORT_L2" });
        notify("ok", "Platform admin staff account created.");
      } catch (err: any) {
        notify("err", err.message);
      }
    });
  };

  const handleTogglePlatformAdmin = (admin: any) => {
    startTransition(async () => {
      try {
        await updatePlatformAdminAction(admin.id, { enabled: !admin.enabled });
        notify("ok", `Staff account ${admin.email} ${!admin.enabled ? "enabled" : "disabled"}.`);
      } catch (err: any) {
        notify("err", err.message);
      }
    });
  };

  const handleCreateRelease = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      try {
        await createReleaseAction(releaseForm);
        setIsCreateReleaseOpen(false);
        setReleaseForm({ channel: "pilot", version: "", releaseNotes: "", downloadUrl: "", checksumSha256: "" });
        notify("ok", "New Windows Counter release published.");
      } catch (err: any) {
        notify("err", err.message);
      }
    });
  };

  const handleToggleReleasePause = (releaseId: string) => {
    startTransition(async () => {
      try {
        await toggleReleasePauseAction(releaseId);
        notify("ok", "Release rollout state updated.");
      } catch (err: any) {
        notify("err", err.message);
      }
    });
  };

  const effectiveSearch = (searchQuery || portalFilter).toLowerCase();
  const filteredActivities = (overview.recentActivities || []).filter(
    (act: any) =>
      act.activity.toLowerCase().includes(effectiveSearch) ||
      act.orderId.toLowerCase().includes(effectiveSearch)
  );

  const filteredOrgs = organizations.filter(
    (o: any) =>
      !portalFilter ||
      o.name.toLowerCase().includes(portalFilter.toLowerCase()) ||
      o.ownerEmail.toLowerCase().includes(portalFilter.toLowerCase()) ||
      (o.venues || []).some((v: any) => v.name.toLowerCase().includes(portalFilter.toLowerCase()))
  );

  const filteredDevices = devices.filter(
    (d: any) =>
      !portalFilter ||
      d.name.toLowerCase().includes(portalFilter.toLowerCase()) ||
      d.machineId.toLowerCase().includes(portalFilter.toLowerCase()) ||
      (d.venue?.name || "").toLowerCase().includes(portalFilter.toLowerCase())
  );

  const filteredAudits = auditEvents.filter(
    (evt: any) =>
      (!auditFilter && !portalFilter) ||
      evt.action.toLowerCase().includes((auditFilter || portalFilter).toLowerCase()) ||
      evt.actorEmail.toLowerCase().includes((auditFilter || portalFilter).toLowerCase()) ||
      evt.details.toLowerCase().includes((auditFilter || portalFilter).toLowerCase())
  );

  const erroredDevices = devices.filter((d: any) => d.lastSyncStatus === "unresolved_error");
  const venueActiveShift = selectedVenue?.shifts?.find((s: any) => s.status === "open") || selectedVenue?.shifts?.[0];
  const venueFreshness = formatSyncFreshness(selectedVenue?.lastSyncAt);

  return (
    <div className="dashboard-container">
      {/* 1. FIXED LEFT SIDEBAR */}
      <Sidebar
        activeNav={activeNav}
        onNavSelect={setActiveNav}
        syncAlertCount={kpis.unresolvedSyncIssues}
        searchQuery={portalFilter}
        onSearchChange={setPortalFilter}
      />

      {/* 2. RIGHT SIDE CONTENT AREA */}
      <div className="dashboard-main">
        {/* STICKY TOPBAR */}
        <header className="dashboard-topbar">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handlePrevNav}
                title="Previous tab"
                disabled={activeNav === navOrder[0]}
                className="topbar-icon-btn disabled:opacity-30 disabled:cursor-not-allowed"
              >
                <svg className="w-3.5 h-3.5 text-zinc-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M15 19l-7-7 7-7" />
                </svg>
              </button>
              <button
                type="button"
                onClick={handleNextNav}
                title="Next tab"
                disabled={activeNav === navOrder[navOrder.length - 1]}
                className="topbar-icon-btn disabled:opacity-30 disabled:cursor-not-allowed"
              >
                <svg className="w-3.5 h-3.5 text-zinc-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 5l7 7-7 7" />
                </svg>
              </button>
            </div>
            <div className="text-xs text-zinc-400 flex items-center gap-1.5">
              <span>PlayLedger</span>
              <span className="text-zinc-600">&gt;</span>
              <span className="text-zinc-200 font-medium">{activeNav}</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {toast && (
              <span
                className={`text-[11px] px-2.5 py-1 rounded-md border font-medium ${
                  toast.type === "ok"
                    ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                    : "bg-red-500/10 text-red-400 border-red-500/30"
                }`}
              >
                {toast.text}
              </span>
            )}
            {isPending && (
              <span className="text-[11px] text-orange-400 font-medium animate-pulse flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-orange-400" />
                Syncing...
              </span>
            )}

            <a
              href="/center-admin"
              className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 text-[11px] font-semibold text-zinc-300 hover:border-orange-500/50 hover:text-white transition"
            >
              Center Admin App ↗
            </a>

            <button
              type="button"
              onClick={() => setActiveNav("Support & Audit")}
              title="Audit & Support"
              className="topbar-circle-btn"
            >
              <svg className="w-4 h-4 text-zinc-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => setActiveNav("Devices & Sync")}
              title="Device Sync Alerts"
              className="topbar-circle-btn relative"
            >
              <svg className="w-4 h-4 text-zinc-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
              </svg>
              {kpis.unresolvedSyncIssues > 0 && (
                <span className="w-2 h-2 rounded-full bg-orange-500 absolute top-2 right-2 border-2 border-zinc-900" />
              )}
            </button>

            <div className="flex items-center gap-2 pl-1">
              <div className="relative" title={overview.email}>
                <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-amber-600 to-orange-500 flex items-center justify-center text-xs font-bold text-white shadow-md">
                  {overview.email?.charAt(0).toUpperCase()}
                </div>
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 absolute bottom-0 right-0 border-2 border-zinc-900" />
              </div>
            </div>

            <a className="text-xs text-zinc-300 hover:text-white" href="/super-admin/security">Security</a>
            <form action={signOut}>
              <button
                type="submit"
                title="Sign out"
                className="topbar-circle-btn hover:text-red-400 hover:border-red-500/30 transition"
              >
                <svg className="w-4 h-4 text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                </svg>
              </button>
            </form>
          </div>
        </header>

        {/* CONTENT VIEW ROUTING */}
        <main className="dashboard-content">
          {/* ========================================================= */}
          {/* 1. DASHBOARD OVERVIEW */}
          {/* ========================================================= */}
          {activeNav === "Dashboard" && (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
                <div>
                  <h1 className="text-2xl font-bold text-white tracking-tight">Platform Overview</h1>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Real-time telemetry from {kpis.totalVenues} centers, {kpis.totalStations} stations, and {kpis.totalCenterAdmins} center admins
                  </p>
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setTimeFilter(timeFilter === "This Month" ? "All Time" : "This Month")}
                    className="dropdown-pill"
                  >
                    <span>{timeFilter}</span>
                    <svg className="w-3.5 h-3.5 text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveMonthIndex(Math.max(0, chartSeries.length - 1));
                      setSearchQuery("");
                      setPortalFilter("");
                    }}
                    className="reset-btn"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                    </svg>
                    <span>Reset Filters</span>
                  </button>
                </div>
              </div>

              {/* CORE OPERATIONAL HEALTH KPI ROW */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-6">
                <div className="panel-card p-3 border-zinc-800/80">
                  <span className="text-[11px] text-zinc-400 font-medium">Businesses</span>
                  <div className="text-xl font-bold text-white mt-1">
                    {kpis.activeBusinesses} <span className="text-xs font-normal text-emerald-400">Live</span>
                    {kpis.trialBusinesses > 0 && <span className="text-xs font-normal text-amber-400 ml-1">/ {kpis.trialBusinesses} Trial</span>}
                  </div>
                  <span className="text-[10px] text-zinc-500 mt-0.5 block">{kpis.suspendedBusinesses} suspended</span>
                </div>

                <div className="panel-card p-3 border-zinc-800/80">
                  <span className="text-[11px] text-zinc-400 font-medium">Open Shifts</span>
                  <div className="text-xl font-bold text-white mt-1">{kpis.venuesWithOpenShifts} / {kpis.totalVenues} Venues</div>
                  <span className="text-[10px] text-emerald-400 mt-0.5 block">{kpis.totalStations} stations configured</span>
                </div>

                <div className="panel-card p-3 border-zinc-800/80">
                  <span className="text-[11px] text-zinc-400 font-medium">Active Sessions</span>
                  <div className="text-xl font-bold text-orange-400 mt-1">{kpis.sessionsInProgress} In Progress</div>
                  <span className="text-[10px] text-zinc-400 mt-0.5 block">Live gaming timers</span>
                </div>

                <div className="panel-card p-3 border-zinc-800/80">
                  <span className="text-[11px] text-zinc-400 font-medium">Offline Counters</span>
                  <div className={`text-xl font-bold mt-1 ${kpis.offlineCounters > 0 ? "text-amber-400" : "text-emerald-400"}`}>
                    {kpis.offlineCounters} / {kpis.totalDevices}
                  </div>
                  <span className="text-[10px] text-zinc-500 mt-0.5 block">90s stale threshold</span>
                </div>

                <div className="panel-card p-3 border-zinc-800/80">
                  <span className="text-[11px] text-zinc-400 font-medium">Unresolved Syncs</span>
                  <div className={`text-xl font-bold mt-1 ${kpis.unresolvedSyncIssues > 0 ? "text-red-400" : "text-emerald-400"}`}>
                    {kpis.unresolvedSyncIssues} {kpis.unresolvedSyncIssues === 1 ? "Alert" : "Alerts"}
                  </div>
                  <span className="text-[10px] text-zinc-500 mt-0.5 block">Outbox replay queue</span>
                </div>
              </div>

              {/* TOP 3 STAT CARDS */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                <div className="stat-card-orange cursor-pointer" onClick={() => setActiveNav("Subscriptions")}>
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div className="stat-icon-wrapper-orange">
                        <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                        </svg>
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold text-white">{overview.metrics.balance.title}</h3>
                        <p className="text-[11px] text-orange-100/80">{overview.metrics.balance.subtitle}</p>
                      </div>
                    </div>
                  </div>
                  <div className="mt-5 flex items-baseline gap-2.5">
                    <span className="text-2xl lg:text-3xl font-extrabold text-white tracking-tight">
                      {overview.metrics.balance.amount}
                    </span>
                    <span className="stat-pill-orange">{overview.metrics.balance.change}</span>
                  </div>
                  <div className="mt-5 pt-3 border-t border-white/15 flex items-center justify-between text-xs text-white/90 font-medium">
                    <span>Manage subscriptions</span>
                    <span>→</span>
                  </div>
                </div>

                <div className="stat-card-dark cursor-pointer" onClick={() => setActiveNav("Venue Operations")}>
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div className="stat-icon-wrapper-dark">
                        <svg className="w-5 h-5 text-zinc-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                        </svg>
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold text-white">{overview.metrics.savings.title}</h3>
                        <p className="text-[11px] text-zinc-400">{overview.metrics.savings.subtitle}</p>
                      </div>
                    </div>
                  </div>
                  <div className="mt-5 flex items-baseline gap-2.5">
                    <span className="text-2xl lg:text-3xl font-extrabold text-white tracking-tight">
                      {overview.metrics.savings.amount}
                    </span>
                    <span className="stat-pill-dark text-amber-400">{overview.metrics.savings.change}</span>
                  </div>
                  <div className="mt-5 pt-3 border-t border-zinc-800/80 flex items-center justify-between text-xs text-zinc-400 hover:text-zinc-200 transition font-medium">
                    <span>Inspect live venues</span>
                    <span>→</span>
                  </div>
                </div>

                <div className="stat-card-dark cursor-pointer" onClick={() => setActiveNav("Devices & Sync")}>
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div className="stat-icon-wrapper-dark">
                        <svg className="w-5 h-5 text-zinc-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
                        </svg>
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold text-white">{overview.metrics.investments.title}</h3>
                        <p className="text-[11px] text-zinc-400">{overview.metrics.investments.subtitle}</p>
                      </div>
                    </div>
                  </div>
                  <div className="mt-5 flex items-baseline gap-2.5">
                    <span className="text-2xl lg:text-3xl font-extrabold text-white tracking-tight">
                      {overview.metrics.investments.amount}
                    </span>
                    <span className={`stat-pill-dark ${kpis.unresolvedSyncIssues > 0 ? "text-orange-400" : "text-emerald-400"}`}>
                      {overview.metrics.investments.change}
                    </span>
                  </div>
                  <div className="mt-5 pt-3 border-t border-zinc-800/80 flex items-center justify-between text-xs text-zinc-400 hover:text-zinc-200 transition font-medium">
                    <span>Analyze devices</span>
                    <span>→</span>
                  </div>
                </div>
              </div>

              {/* MIDDLE SECTION: 2 COLUMNS (Revenue Pools & Cash Flow) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mb-6">
                <div className="lg:col-span-5 panel-card">
                  <div className="flex items-center justify-between mb-2">
                    <div>
                      <h2 className="text-base font-bold text-white">Revenue Pools (INR)</h2>
                      <p className="text-[11px] text-zinc-400 mt-0.5">Live DB breakdown • SaaS &amp; Venue Tenders (₹)</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveNav("Organizations")}
                      className="add-wallet-btn"
                    >
                      <span>+ Add Client</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-3 mt-4">
                    {(overview.wallets || []).map((wallet: any) => (
                      <div key={wallet.id} className="wallet-mini-card">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm">🇮🇳</span>
                            <span className="text-xs font-semibold text-zinc-200">{wallet.currency}</span>
                          </div>
                        </div>
                        <div className="mt-3">
                          <div className="text-sm font-bold text-white tracking-tight">{wallet.amount}</div>
                          <div className="text-[10px] text-zinc-500 mt-0.5">{wallet.limit}</div>
                        </div>
                        <div className="mt-3 pt-2 border-t border-zinc-800/80 flex items-center justify-between">
                          <span className={`text-[10px] font-medium ${wallet.status === "Active" ? "text-orange-400" : "text-zinc-500"}`}>
                            {wallet.status}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="lg:col-span-7 panel-card flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="text-xs font-medium text-zinc-400">Cash Flow (Real SaaS + Slips)</h2>
                        <div className="text-2xl font-extrabold text-white mt-1 tracking-tight">
                          {selectedPeriod === "Monthly" ? overview.cashFlow.slipsTotal || overview.cashFlow.total : overview.cashFlow.total}
                        </div>
                      </div>
                      <div className="period-toggle">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPeriod("Monthly");
                            setActiveMonthIndex(6);
                          }}
                          className={`period-toggle-btn ${selectedPeriod === "Monthly" ? "period-toggle-active" : ""}`}
                        >
                          7 Days
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPeriod("Yearly");
                            setActiveMonthIndex(6);
                          }}
                          className={`period-toggle-btn ${selectedPeriod === "Yearly" ? "period-toggle-active" : ""}`}
                        >
                          • 7 Months
                        </button>
                      </div>
                    </div>

                    <div className="relative mt-8 pt-4 pb-2">
                      <div className="flex items-end gap-2">
                        <div className="h-44 flex flex-col justify-between text-[10px] text-zinc-500 font-medium pb-6 select-none shrink-0 text-right w-10">
                          <span>100%</span>
                          <span>75%</span>
                          <span>50%</span>
                          <span>25%</span>
                          <span>₹0</span>
                        </div>

                        <div className="relative flex-1 h-44 flex items-end justify-between px-2 gap-3">
                          {activePoint && (
                            <div
                              className="chart-tooltip"
                              style={{
                                left: `${(safeMonthIdx / Math.max(1, chartSeries.length - 1)) * 82 + 9}%`,
                              }}
                            >
                              <div className="text-[10px] font-semibold text-zinc-400">{activePoint.dateLabel || activePoint.month}</div>
                              <div className="text-xs font-bold text-white mt-0.5">
                                Flow <span className="text-orange-400">₹{Number(activePoint.value || 0).toLocaleString("en-IN")}</span>
                              </div>
                            </div>
                          )}

                          {chartSeries.map((item: any, idx: number) => {
                            const isCurrent = idx === safeMonthIdx;
                            return (
                              <div
                                key={item.month + idx}
                                onClick={() => setActiveMonthIndex(idx)}
                                className="flex-1 flex flex-col items-center h-full justify-end cursor-pointer group"
                              >
                                <div
                                  style={{ height: `${item.height}%` }}
                                  className={`w-full max-w-[44px] rounded-t-xl transition-all duration-300 relative ${
                                    isCurrent
                                      ? "bg-gradient-to-t from-orange-600 via-orange-500 to-amber-400 shadow-lg shadow-orange-500/30"
                                      : "bg-zinc-800/80 group-hover:bg-zinc-700/80"
                                  }`}
                                >
                                  {isCurrent && (
                                    <div className="w-3.5 h-3.5 rounded-full bg-white border-2 border-orange-500 absolute -top-1.5 left-1/2 -translate-x-1/2 shadow" />
                                  )}
                                </div>
                                <span
                                  className={`text-[11px] mt-2.5 font-medium transition ${
                                    isCurrent ? "text-orange-400 font-semibold" : "text-zinc-500 group-hover:text-zinc-300"
                                  }`}
                                >
                                  {item.month}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* RECENT ACTIVITIES TABLE (REAL BILLING SLIPS & AUDIT EVENTS) */}
              <div className="panel-card">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                  <h2 className="text-base font-bold text-white">Recent Platform &amp; Billing Activity</h2>
                  <div className="flex items-center gap-2">
                    <div className="table-search">
                      <svg className="w-3.5 h-3.5 text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                      </svg>
                      <input
                        type="text"
                        placeholder="Search slips or logs"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="table-search-input"
                      />
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-zinc-800 text-zinc-400 font-medium">
                        <th className="py-2.5 px-3">Activity</th>
                        <th className="py-2.5 px-3">Reference</th>
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3">Time</th>
                        <th className="py-2.5 px-3">Amount / Actor</th>
                        <th className="py-2.5 px-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/60">
                      {filteredActivities.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-6 text-center text-zinc-500">
                            No matching activity records found.
                          </td>
                        </tr>
                      ) : (
                        filteredActivities.map((row: any) => (
                          <tr key={row.id} className="hover:bg-zinc-800/30 transition">
                            <td className="py-3 px-3 font-semibold text-white">
                              <div className="flex items-center gap-2.5">
                                <div className="activity-icon-badge">
                                  <span className="font-bold text-orange-400 text-[10px]">
                                    {row.icon === "monitor" ? "₹" : "⚡"}
                                  </span>
                                </div>
                                <span>{row.activity}</span>
                              </div>
                            </td>
                            <td className="py-3 px-3 text-zinc-400 font-mono">{row.orderId}</td>
                            <td className="py-3 px-3 text-zinc-300">{row.date}</td>
                            <td className="py-3 px-3 text-zinc-400">{row.time}</td>
                            <td className="py-3 px-3 font-semibold text-white">{row.price}</td>
                            <td className="py-3 px-3">
                              <span
                                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                                  row.status === "Completed"
                                    ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                                    : row.status === "Audited"
                                      ? "bg-blue-500/10 text-blue-400 border-blue-500/20"
                                      : "bg-amber-500/10 text-amber-400 border-amber-500/20"
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    row.status === "Completed"
                                      ? "bg-emerald-400"
                                      : row.status === "Audited"
                                        ? "bg-blue-400"
                                        : "bg-amber-400"
                                  }`}
                                />
                                {row.status}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* ========================================================= */}
          {/* 2. ORGANIZATIONS, CENTERS & CENTER ADMIN ACCOUNTS */}
          {/* ========================================================= */}
          {activeNav === "Organizations" && (
            <div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
                <div>
                  <h1 className="text-2xl font-bold text-white tracking-tight">Organizations, Centers &amp; Admins</h1>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Onboard organizations, add gaming centers, and provision Center Admin credentials for isolated venue operations
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCreateOrgOpen(true)}
                  className="share-btn"
                >
                  <span>+ Onboard Organization</span>
                </button>
              </div>

              {/* ORGANIZATIONS LIST WITH EXPANDABLE CENTERS & ADMIN ACCOUNTS */}
              <div className="space-y-4 mb-6">
                {filteredOrgs.map((org: any) => {
                  const isExpanded = expandedOrgId === org.id;
                  return (
                    <div key={org.id} className="panel-card border-zinc-800">
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div>
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <h2 className="text-base font-bold text-white">{org.name}</h2>
                            <span className="text-[10px] font-mono text-zinc-500 bg-zinc-900 px-2 py-0.5 rounded border border-zinc-800">
                              {org.slug}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                org.status === "active"
                                  ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                                  : org.status === "trial"
                                    ? "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                                    : "bg-red-500/10 text-red-400 border border-red-500/20"
                              }`}
                            >
                              ● {org.status.toUpperCase()}
                            </span>
                          </div>
                          <p className="text-xs text-zinc-400 mt-1">
                            Owner: <strong className="text-zinc-200">{org.ownerName}</strong> ({org.ownerEmail}) • Plan:{" "}
                            <span className="text-orange-400 font-semibold">{org.subscription?.plan || "Standard"}</span> •{" "}
                            {(org.venues || []).length} Centers
                          </p>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => setAddVenueOrgId(org.id)}
                            className="px-3 py-1.5 rounded-lg bg-orange-500/15 text-orange-400 border border-orange-500/30 hover:bg-orange-500/25 text-xs font-semibold transition"
                          >
                            + Add Center
                          </button>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleToggleOrgStatus(org)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                              org.status === "suspended"
                                ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                                : "bg-red-500/15 text-red-400 border-red-500/30"
                            }`}
                          >
                            {org.status === "suspended" ? "Activate Org" : "Suspend Org"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setExpandedOrgId(isExpanded ? "" : org.id)}
                            className="px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-200 text-xs font-medium hover:bg-zinc-800"
                          >
                            {isExpanded ? "Hide Centers ▲" : `Manage Centers (${(org.venues || []).length}) ▼`}
                          </button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="mt-4 pt-4 border-t border-zinc-800 grid grid-cols-1 lg:grid-cols-2 gap-3">
                          {(org.venues || []).length === 0 ? (
                            <p className="text-xs text-zinc-500 col-span-2">No centers added yet. Click &ldquo;+ Add Center&rdquo; to create one.</p>
                          ) : (
                            (org.venues || []).map((v: any) => (
                              <div key={v.id} className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-4">
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <div className="flex items-center gap-2">
                                      <h3 className="text-sm font-bold text-white">{v.name}</h3>
                                      <span
                                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                                          v.status === "active"
                                            ? "bg-emerald-500/15 text-emerald-400"
                                            : "bg-red-500/15 text-red-400"
                                        }`}
                                      >
                                        {v.status}
                                      </span>
                                    </div>
                                    <p className="text-[11px] text-zinc-400 mt-0.5">{v.address || "No address"} • {v.timezone}</p>
                                    <p className="text-[10px] text-zinc-500 mt-0.5">
                                      Stations: {v._count?.stations ?? v.stationCount ?? 0} • Billing: {v.billingRule || "slab_30m"} • Slips: {v._count?.billingSlips ?? 0}
                                    </p>
                                  </div>
                                  <div className="flex gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedVenueId(v.id);
                                        setActiveNav("Venue Operations");
                                      }}
                                      className="px-2 py-1 rounded bg-zinc-800 text-zinc-200 hover:bg-zinc-700 text-[10px] font-semibold"
                                    >
                                      Ops →
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isPending}
                                      onClick={() => handleToggleVenueStatus(v)}
                                      className="px-2 py-1 rounded bg-zinc-800 text-amber-400 hover:bg-zinc-700 text-[10px] font-semibold"
                                    >
                                      {v.status === "active" ? "Suspend" : "Activate"}
                                    </button>
                                  </div>
                                </div>

                                {/* Center Admin Accounts for this Venue */}
                                <div className="mt-3 pt-3 border-t border-zinc-800/80">
                                  <div className="flex items-center justify-between mb-2">
                                    <span className="text-[10px] uppercase tracking-wider font-bold text-zinc-400">
                                      Center Admin Accounts ({(v.centerAdmins || []).length})
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => setAddCenterAdminVenue({ id: v.id, name: v.name })}
                                      className="text-[11px] text-orange-400 hover:text-orange-300 font-semibold"
                                    >
                                      + Add Center Admin
                                    </button>
                                  </div>
                                  {(v.centerAdmins || []).length === 0 ? (
                                    <p className="text-[11px] text-zinc-500">No center admin provisioned for this center.</p>
                                  ) : (
                                    <div className="space-y-1.5">
                                      {(v.centerAdmins || []).map((ca: any) => (
                                        <div key={ca.id} className="flex items-center justify-between bg-zinc-950/70 px-2.5 py-1.5 rounded-lg border border-zinc-800/70 text-[11px]">
                                          <div>
                                            <span className="font-semibold text-white">{ca.name}</span>
                                            <span className="text-zinc-400 ml-2">{ca.email}</span>
                                          </div>
                                          <button
                                            type="button"
                                            disabled={isPending}
                                            onClick={() => handleToggleCenterAdmin(ca)}
                                            className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                                              ca.enabled
                                                ? "bg-emerald-500/15 text-emerald-400"
                                                : "bg-red-500/15 text-red-400"
                                            }`}
                                          >
                                            {ca.enabled ? "Enabled" : "Disabled"}
                                          </button>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* ALL CENTER ADMIN ACCOUNTS DIRECTORY */}
              <div className="panel-card">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h2 className="text-base font-bold text-white">Center Admin Accounts Directory</h2>
                    <p className="text-[11px] text-zinc-400">Each center admin signs in at /center-admin/login and is isolated to their assigned center</p>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-zinc-800 text-zinc-400 font-medium">
                        <th className="py-2.5 px-3">Admin Name</th>
                        <th className="py-2.5 px-3">Login Email</th>
                        <th className="py-2.5 px-3">Organization</th>
                        <th className="py-2.5 px-3">Assigned Center</th>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-3 text-right">Control</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/60">
                      {centerAdmins.map((ca: any) => (
                        <tr key={ca.id} className="hover:bg-zinc-800/30 transition">
                          <td className="py-3 px-3 font-semibold text-white">{ca.name}</td>
                          <td className="py-3 px-3 text-zinc-300 font-mono">{ca.email}</td>
                          <td className="py-3 px-3 text-zinc-400">{ca.organization?.name}</td>
                          <td className="py-3 px-3 text-orange-400 font-medium">{ca.venue?.name}</td>
                          <td className="py-3 px-3">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${ca.enabled ? "bg-emerald-500/10 text-emerald-400" : "bg-red-500/10 text-red-400"}`}>
                              {ca.enabled ? "ACTIVE" : "DISABLED"}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right">
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => handleToggleCenterAdmin(ca)}
                              className="text-xs font-semibold text-zinc-300 hover:text-orange-400 underline"
                            >
                              {ca.enabled ? "Disable" : "Enable"}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* 3. SUBSCRIPTIONS & ENTITLEMENTS */}
          {/* ========================================================= */}
          {activeNav === "Subscriptions" && (
            <div>
              <div className="mb-6">
                <h1 className="text-2xl font-bold text-white tracking-tight">SaaS Subscriptions &amp; Entitlements</h1>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Configure trial or paid plans, manage station caps &amp; features, and suspend or restore center access
                </p>
              </div>

              {["SYSTEM_ADMIN", "BILLING_OPS"].includes(overview.role) && (
                <MembershipBilling accounts={subscriptions} venues={venues} role={overview.role} />
              )}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                {subscriptions.map((sub: any) => (
                  <div
                    key={sub.id}
                    className={`panel-card flex flex-col justify-between border ${
                      sub.status === "active"
                        ? "border-zinc-800"
                        : sub.status === "trial"
                          ? "border-amber-500/30"
                          : "border-red-500/30 bg-red-950/10"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] uppercase font-bold tracking-wider text-orange-400">
                          {sub.plan}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            sub.status === "active"
                              ? "bg-emerald-500/10 text-emerald-400"
                              : sub.status === "trial"
                                ? "bg-amber-500/10 text-amber-400"
                                : "bg-red-500/10 text-red-400"
                          }`}
                        >
                          {sub.status.toUpperCase()}
                        </span>
                      </div>

                      <h3 className="text-base font-bold text-white mt-2">{sub.organization?.name}</h3>
                      <p className="text-xs font-semibold text-zinc-200 mt-1">₹{Number(sub.priceInr).toLocaleString("en-IN")} / mo</p>
                      <p className="text-[11px] text-zinc-400 mt-1">Station Cap: <strong>{sub.maxStations} Seats</strong></p>

                      <div className="mt-4 pt-3 border-t border-zinc-800">
                        <span className="text-[10px] text-zinc-500 font-semibold uppercase tracking-wider block mb-2">
                          Enabled Entitlements:
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {(sub.features || []).map((feat: string) => (
                            <span key={feat} className="text-[10px] bg-zinc-900 border border-zinc-800 text-zinc-300 px-2 py-0.5 rounded-md">
                              ✓ {feat}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="mt-5 pt-3 border-t border-zinc-800 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setEditingSub({
                            ...sub,
                            featuresText: (sub.features || []).join(", "),
                          })
                        }
                        className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-zinc-800 text-zinc-200 hover:bg-zinc-700"
                      >
                        Edit Plan
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleToggleSub(sub.id, sub.status)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition ${
                          sub.status === "active"
                            ? "bg-red-500/20 text-red-400 hover:bg-red-500/30 border border-red-500/30"
                            : "bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30 border border-emerald-500/30"
                        }`}
                      >
                        {sub.status === "active" ? "Suspend Access" : "Restore Access"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* 4. VENUE OPERATIONS */}
          {/* ========================================================= */}
          {activeNav === "Venue Operations" && (
            <div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
                <div>
                  <h1 className="text-2xl font-bold text-white tracking-tight">Venue Live Operations</h1>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Real-time gaming stations, active/paused sessions, cashier shifts, tender totals, and billing receipts
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs text-zinc-400 font-medium">Selected Center:</span>
                  <select
                    value={selectedVenue?.id || ""}
                    onChange={(e) => setSelectedVenueId(e.target.value)}
                    className="dropdown-pill text-xs"
                  >
                    {venues.map((v: any) => (
                      <option key={v.id} value={v.id}>
                        {v.name} ({v.organization?.name})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {selectedVenue ? (
                <>
                  {/* VENUE STATUS BANNER */}
                  <div className="panel-card mb-6 border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-lg font-bold text-white">{selectedVenue.name}</h2>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                            selectedVenue.openShift
                              ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                              : "bg-zinc-800 text-zinc-400 border-zinc-700"
                          }`}
                        >
                          {selectedVenue.openShift ? "● OPEN SHIFT" : "NO OPEN SHIFT"}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-400 mt-1">
                        {selectedVenue.address || "Address unset"} • {selectedVenue.timezone} • Billing: {selectedVenue.billingRule}
                      </p>
                    </div>

                    <div className="flex items-center gap-4 bg-zinc-900/80 px-4 py-2.5 rounded-xl border border-zinc-800">
                      <div>
                        <span className="text-[10px] text-zinc-500 uppercase tracking-wider block font-semibold">
                          Counter Sync Freshness
                        </span>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span
                            className={`w-2 h-2 rounded-full ${
                              venueFreshness.tone === "emerald"
                                ? "bg-emerald-400"
                                : venueFreshness.tone === "amber"
                                  ? "bg-amber-400"
                                  : "bg-red-400"
                            }`}
                          />
                          <span className="text-xs font-bold text-white">{venueFreshness.label}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* SHIFT & TENDER SUMMARY (REAL DB NUMBERS) */}
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
                    <div className="stat-card-dark">
                      <span className="text-xs text-zinc-400 font-medium">Cashier On Duty</span>
                      <div className="text-lg font-bold text-white mt-1">
                        {venueActiveShift?.cashierName || "No Shift Opened"}
                      </div>
                      <span className="text-[11px] text-emerald-400 mt-1 inline-block">
                        {venueActiveShift ? `Status: ${venueActiveShift.status.toUpperCase()}` : "Awaiting shift open"}
                      </span>
                    </div>

                    <div className="stat-card-dark">
                      <span className="text-xs text-zinc-400 font-medium">Cash Collected</span>
                      <div className="text-lg font-bold text-white mt-1">
                        ₹{Number(venueActiveShift?.currentCash ?? 0).toLocaleString("en-IN")}
                      </div>
                      <span className="text-[11px] text-zinc-500 mt-1 inline-block">Till drawer balance</span>
                    </div>

                    <div className="stat-card-dark">
                      <span className="text-xs text-zinc-400 font-medium">UPI Settlements</span>
                      <div className="text-lg font-bold text-orange-400 mt-1">
                        ₹{Number(venueActiveShift?.totalUpi ?? 0).toLocaleString("en-IN")}
                      </div>
                      <span className="text-[11px] text-zinc-400 mt-1 inline-block">Instant QR Tender</span>
                    </div>

                    <div className="stat-card-dark">
                      <span className="text-xs text-zinc-400 font-medium">Card Tender</span>
                      <div className="text-lg font-bold text-white mt-1">
                        ₹{Number(venueActiveShift?.totalCard ?? 0).toLocaleString("en-IN")}
                      </div>
                      <span className="text-[11px] text-zinc-500 mt-1 inline-block">POS Terminal</span>
                    </div>
                  </div>

                  {/* REAL STATIONS BOARD */}
                  <div className="panel-card mb-6">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-sm font-bold text-white">
                        Live Stations ({(selectedVenue.stations || []).length})
                      </h3>
                      <div className="flex items-center gap-3 text-xs">
                        <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-orange-500" /> Occupied</span>
                        <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-amber-400" /> Paused</span>
                        <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-emerald-500" /> Ready</span>
                      </div>
                    </div>

                    {(selectedVenue.stations || []).length === 0 ? (
                      <p className="text-xs text-zinc-500 py-6 text-center">No stations configured for this center yet.</p>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                        {(selectedVenue.stations || []).map((st: any) => {
                          const liveSess = st.sessions?.[0];
                          return (
                            <div
                              key={st.id}
                              className={`p-3 rounded-xl border transition ${
                                st.status === "occupied"
                                  ? "bg-orange-500/10 border-orange-500/30"
                                  : st.status === "paused"
                                    ? "bg-amber-500/10 border-amber-500/30"
                                    : "bg-zinc-900 border-zinc-800"
                              }`}
                            >
                              <div className="flex justify-between items-center mb-1">
                                <span className="text-xs font-bold text-white truncate">{st.name}</span>
                                <span className="text-[10px] uppercase font-bold text-orange-400">{st.stationType}</span>
                              </div>
                              <div className="text-[10px] text-zinc-400 mb-1">
                                ₹{st.halfHourRateInr}/30m • ₹{st.hourlyRateInr}/hr
                              </div>
                              <span
                                className={`text-[10px] font-semibold block ${
                                  st.status === "occupied"
                                    ? "text-orange-400"
                                    : st.status === "paused"
                                      ? "text-amber-400"
                                      : "text-emerald-400"
                                }`}
                              >
                                ● {st.status.toUpperCase()}
                                {liveSess ? ` • ${liveSess.customerName}` : ""}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* REAL BILLING SLIPS / RECEIPTS */}
                  <div className="panel-card">
                    <h3 className="text-sm font-bold text-white mb-3">Recent Sales &amp; Billing Slips</h3>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-zinc-800 text-zinc-400">
                            <th className="py-2 px-3">Slip #</th>
                            <th className="py-2 px-3">Station</th>
                            <th className="py-2 px-3">Customer</th>
                            <th className="py-2 px-3">Active / Paused</th>
                            <th className="py-2 px-3">Total (₹)</th>
                            <th className="py-2 px-3">Method &amp; Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-800/60">
                          {(selectedVenue.billingSlips || []).length === 0 ? (
                            <tr>
                              <td colSpan={6} className="py-5 text-center text-zinc-500">No billing slips issued at this center yet.</td>
                            </tr>
                          ) : (
                            (selectedVenue.billingSlips || []).map((slip: any) => (
                              <tr key={slip.id} className="hover:bg-zinc-800/30">
                                <td className="py-2.5 px-3 font-mono text-zinc-300">{slip.slipNumber}</td>
                                <td className="py-2.5 px-3 text-white font-semibold">{slip.stationName} ({slip.stationType})</td>
                                <td className="py-2.5 px-3 text-zinc-300">{slip.customerName}</td>
                                <td className="py-2.5 px-3 text-zinc-400">
                                  {Math.floor(slip.activeSeconds / 60)}m active / {Math.floor(slip.pausedSeconds / 60)}m paused
                                </td>
                                <td className="py-2.5 px-3 font-bold text-white">₹{slip.totalInr.toLocaleString("en-IN")}</td>
                                <td className="py-2.5 px-3">
                                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${slip.paymentStatus === "paid" ? "bg-emerald-500/10 text-emerald-400" : "bg-amber-500/10 text-amber-400"}`}>
                                    {slip.paymentMethod.toUpperCase()} • {slip.paymentStatus.toUpperCase()}
                                  </span>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              ) : (
                <div className="panel-card text-center py-8 text-zinc-400 text-xs">No centers available.</div>
              )}
            </div>
          )}

          {/* ========================================================= */}
          {/* 5. DEVICES & SYNC */}
          {/* ========================================================= */}
          {activeNav === "Devices & Sync" && (
            <div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
                <div>
                  <h1 className="text-2xl font-bold text-white tracking-tight">Windows Counters &amp; Sync Outbox</h1>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Monitor paired desktop counter machines, heartbeat latency, installed versions, and resolve sync conflicts
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsRegisterDeviceOpen(true)}
                  className="share-btn"
                >
                  <span>+ Pair Counter Device</span>
                </button>
              </div>

              <section className="my-4 rounded-xl border border-zinc-800 p-4 text-xs">
                <button className="text-orange-400" onClick={()=>startTransition(async()=>{
                  try{setHealth(await metricsAction());}catch{notify("err","Metrics unavailable");}
                })}>Refresh API performance and failures</button>
                {health && <div className="mt-3 max-h-56 overflow-auto"><p>Database failures {health.databasePool.failedQueries} · Failed onboarding payments {health.failedOnboardingPayments}</p>
                  {health.api.failures?.map((f:any,i:number)=><p key={i} className="py-1 text-amber-400">{new Date(f.at).toLocaleString()} · {f.route} · HTTP {f.status} · {f.durationMs} ms</p>)}
                  {Object.entries(health.api.routes).map(([k,v]:[string,any])=><p key={k} className="py-1">{k} · {v.count} requests · {v.errorCount} server errors · p95 {v.p95Ms} ms</p>)}</div>}
              </section>
              {erroredDevices.length > 0 && (
                <div className="mb-6 p-4 rounded-xl bg-red-950/20 border border-red-500/30 flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-red-500/20 text-red-400 flex items-center justify-center shrink-0">
                    ⚠
                  </div>
                  <div className="flex-1">
                    <h3 className="text-sm font-bold text-red-400">
                      {erroredDevices.length} Unresolved Counter Sync {erroredDevices.length === 1 ? "Conflict" : "Conflicts"}
                    </h3>
                    <p className="text-xs text-zinc-300 mt-0.5">
                      Affected counters: {erroredDevices.map((d: any) => `${d.machineId} (${d.venue?.name})`).join(", ")}
                    </p>
                  </div>
                </div>
              )}

              <div className="panel-card">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-zinc-800 text-zinc-400 font-medium">
                        <th className="py-2.5 px-3">Device &amp; Machine ID</th>
                        <th className="py-2.5 px-3">Assigned Venue</th>
                        <th className="py-2.5 px-3">Installed Version</th>
                        <th className="py-2.5 px-3">Heartbeat</th>
                        <th className="py-2.5 px-3">Sync Status</th>
                        <th className="py-2.5 px-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/60">
                      {filteredDevices.map((dev: any) => (
                        <tr key={dev.id} className="hover:bg-zinc-800/30 transition">
                          <td className="py-3 px-3 font-semibold text-white">
                            <div>
                              <span>{dev.name}</span>
                              <span className="block text-[10px] text-zinc-500 font-mono">{dev.machineId}</span>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-zinc-300">
                            {dev.venue?.name || "Unassigned"}
                          </td>
                          <td className="py-3 px-3">
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-zinc-800 text-zinc-300 border border-zinc-700">
                              {dev.appVersion} · {new Date(dev.lastHeartbeatAt).toLocaleString("en-IN")}
                            </span>
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                dev.status === "healthy"
                                  ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                                  : "bg-red-500/10 text-red-400 border border-red-500/20"
                              }`}
                            >
                              ● {dev.status.toUpperCase()}
                            </span>
                          </td>
                          <td className="py-3 px-3">
                            {dev.lastSyncStatus === "ok" ? (
                              <span className="text-[11px] text-emerald-400 font-medium">✓ In Sync</span>
                            ) : (
                              <div>
                                <span className="text-[11px] text-red-400 font-bold block">{dev.lastSyncStatus.replaceAll("_"," ")}</span>
                                <span className="text-[10px] text-zinc-400 block max-w-xs">{dev.syncErrorMsg}</span>
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right">
                            <button type="button" disabled={isPending} className="mr-2 rounded border border-zinc-600 p-2" onClick={()=>{
                              const active=dev.status==="revoked";
                              if(!window.confirm((active?"Activate ":"Revoke ")+dev.name+" on its next connection?"))return;
                              startTransition(async()=>{try{await deviceAccessAction(dev.id,active);notify("ok","Device access updated.");}
                                catch{notify("err","Device update failed. Check admin access.");}});
                            }}>{dev.status==="revoked"?"Activate":"Revoke"}</button>
                            {dev.status!=="revoked" && dev.lastSyncStatus === "unresolved_error" && (
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => handleResolveSync(dev.id)}
                                className="px-2.5 py-1 rounded-md bg-orange-500 text-white font-semibold hover:bg-orange-600 text-[10px]"
                              >
                                Request retry
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* 6. SUPPORT, AUDIT & PLATFORM STAFF ACCOUNTS */}
          {/* ========================================================= */}
          {activeNav === "Support & Audit" && (
            <div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
                <div>
                  <h1 className="text-2xl font-bold text-white tracking-tight">Support, Access Control &amp; Audit</h1>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Control PlayLedger platform staff accounts and inspect privileged administrative audit events
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCreateStaffOpen(true)}
                  className="share-btn"
                >
                  <span>+ Add Platform Staff</span>
                </button>
              </div>

              {/* PLATFORM STAFF ACCOUNTS TABLE (REAL DB) */}
              <div className="panel-card mb-6">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h2 className="text-sm font-bold text-white">PlayLedger Staff &amp; Platform Admins ({platformAdmins.length})</h2>
                    <p className="text-[11px] text-zinc-400">Manage staff roles (`SYSTEM_ADMIN`, `SUPPORT_L2`, `BILLING_OPS`) and portal access</p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-semibold text-[10px]">
                    🛡 RBAC ENFORCED
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-zinc-800 text-zinc-400 font-medium">
                        <th className="py-2 px-3">Name</th>
                        <th className="py-2 px-3">Email</th>
                        <th className="py-2 px-3">Role</th>
                        <th className="py-2 px-3">Status</th>
                        <th className="py-2 px-3 text-right">Access</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/60">
                      {platformAdmins.map((pa: any) => (
                        <tr key={pa.id} className="hover:bg-zinc-800/30">
                          <td className="py-2.5 px-3 font-semibold text-white">{pa.name}</td>
                          <td className="py-2.5 px-3 text-zinc-300 font-mono">{pa.email}</td>
                          <td className="py-2.5 px-3">
                            <span className="px-2 py-0.5 rounded bg-zinc-800 text-orange-400 font-mono text-[10px] font-semibold">
                              {pa.role}
                            </span>
                          </td>
                          <td className="py-2.5 px-3">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${pa.enabled ? "bg-emerald-500/10 text-emerald-400" : "bg-red-500/10 text-red-400"}`}>
                              {pa.enabled ? "ENABLED" : "REVOKED"}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              disabled={isPending || pa.email === overview.email}
                              onClick={() => handleTogglePlatformAdmin(pa)}
                              className="text-xs font-semibold text-zinc-300 hover:text-orange-400 underline disabled:opacity-40"
                            >
                              {pa.email === overview.email ? "Current Session" : pa.enabled ? "Revoke Access" : "Enable Access"}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* AUDIT LOG TABLE */}
              <div className="panel-card">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                  <h2 className="text-sm font-bold text-white">Privileged Action Audit Trail</h2>
                  <div className="table-search">
                    <input
                      type="text"
                      placeholder="Filter audit events..."
                      value={auditFilter}
                      onChange={(e) => setAuditFilter(e.target.value)}
                      className="table-search-input"
                    />
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-zinc-800 text-zinc-400 font-medium">
                        <th className="py-2.5 px-3">Actor &amp; Role</th>
                        <th className="py-2.5 px-3">Action</th>
                        <th className="py-2.5 px-3">Target &amp; Details</th>
                        <th className="py-2.5 px-3">Reason</th>
                        <th className="py-2.5 px-3 text-right">Timestamp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/60">
                      {filteredAudits.map((evt: any) => (
                        <tr key={evt.id} className="hover:bg-zinc-800/30 transition">
                          <td className="py-3 px-3 font-semibold text-white">
                            <div>
                              <span>{evt.actorEmail}</span>
                              <span className="block text-[10px] text-orange-400 font-normal">{evt.actorRole}</span>
                            </div>
                          </td>
                          <td className="py-3 px-3 font-mono text-zinc-300 font-semibold">{evt.action}</td>
                          <td className="py-3 px-3 text-zinc-300">
                            <div>
                              <span>{evt.entityType}</span>
                              <span className="block text-[10px] text-zinc-500">{evt.details}</span>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-zinc-300 italic">{evt.reason || "Audited administrative task"}</td>
                          <td className="py-3 px-3 text-zinc-500 text-right">
                            {new Date(evt.createdAt).toLocaleString("en-IN")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* 7. RELEASES MANAGEMENT */}
          {/* ========================================================= */}
          {activeNav === "Releases" && (
            <div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
                <div>
                  <h1 className="text-2xl font-bold text-white tracking-tight">Windows Counter Releases</h1>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Manage deployment channels (pilot &amp; stable), track device adoption, publish builds, and pause rollouts
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCreateReleaseOpen(true)}
                  className="share-btn"
                >
                  <span>+ Publish Release</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-6">
                {releases.map((rel: any) => (
                  <div key={rel.id} className="panel-card flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                          rel.channel === "stable" ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20" : "bg-purple-500/10 text-purple-400 border border-purple-500/20"
                        }`}>
                          {rel.channel} CHANNEL
                        </span>
                        {rel.isPaused ? (
                          <span className="text-[10px] font-bold text-amber-400 px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30">
                            ⏸ ROLLOUT PAUSED
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold text-emerald-400 px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30">
                            ▶ ACTIVE ROLLOUT
                          </span>
                        )}
                      </div>

                      <h3 className="text-lg font-bold text-white mt-1">{rel.version}</h3>
                      <p className="text-xs text-zinc-400 mt-1">{rel.releaseNotes}</p>

                      <div className="mt-4 pt-3 border-t border-zinc-800">
                        <div className="flex justify-between text-xs mb-1">
                          <span className="text-zinc-400 font-medium">Adoption Progress</span>
                          <span className="text-white font-bold">
                            {rel.updatedCount} / {rel.eligibleCount} Devices ({Math.round((rel.updatedCount / (rel.eligibleCount || 1)) * 100)}%)
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-zinc-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${rel.channel === "stable" ? "bg-emerald-500" : "bg-purple-500"}`}
                            style={{ width: `${Math.round((rel.updatedCount / (rel.eligibleCount || 1)) * 100)}%` }}
                          />
                        </div>
                      </div>

                      <div className="mt-3 text-[10px] font-mono text-zinc-500 break-all">
                        SHA-256: {rel.checksumSha256}
                      </div>
                    </div>

                    <div className="mt-5 pt-3 border-t border-zinc-800 flex items-center justify-between">
                      <a
                        href={rel.downloadUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs text-orange-400 font-semibold hover:underline"
                      >
                        Download Installer (.exe) ↗
                      </a>

                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleToggleReleasePause(rel.id)}
                        className={`px-3 py-1 rounded-md text-xs font-semibold transition ${
                          rel.isPaused
                            ? "bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30 border border-emerald-500/30"
                            : "bg-amber-500/20 text-amber-400 hover:bg-amber-500/30 border border-amber-500/30"
                        }`}
                      >
                        {rel.isPaused ? "Resume Rollout" : "Pause Rollout"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* ========================================================= */}
      {/* MODALS */}
      {/* ========================================================= */}

      {/* MODAL: CREATE ORGANIZATION (+ FIRST CENTER + OPTIONAL CENTER ADMIN) */}
      {isCreateOrgOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#141312] border border-zinc-800 rounded-2xl w-full max-w-lg p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-zinc-800">
              <h2 className="text-base font-bold text-white">Onboard Customer Organization</h2>
              <button type="button" onClick={() => setIsCreateOrgOpen(false)} className="text-zinc-400 hover:text-white text-sm">✕</button>
            </div>
            <form onSubmit={handleCreateOrg} className="space-y-3 text-xs">
              <div>
                <label className="text-zinc-300 font-medium block mb-1">Organization Name *</label>
                <input
                  type="text"
                  required
                  value={orgForm.name}
                  onChange={(e) => setOrgForm({ ...orgForm, name: e.target.value })}
                  placeholder="e.g. Velocity Esports & Gaming"
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white outline-none focus:border-orange-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-zinc-300 font-medium block mb-1">Owner Name *</label>
                  <input
                    type="text"
                    required
                    value={orgForm.ownerName}
                    onChange={(e) => setOrgForm({ ...orgForm, ownerName: e.target.value })}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white outline-none focus:border-orange-500"
                  />
                </div>
                <div>
                  <label className="text-zinc-300 font-medium block mb-1">Owner Email *</label>
                  <input
                    type="email"
                    required
                    value={orgForm.ownerEmail}
                    onChange={(e) => setOrgForm({ ...orgForm, ownerEmail: e.target.value })}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white outline-none focus:border-orange-500"
                  />
                </div>
              </div>
              <div className="pt-2 border-t border-zinc-800 space-y-2">
                <label className="text-zinc-300 font-medium block">First Gaming Center</label>
                <input
                  type="text"
                  value={orgForm.venueName}
                  onChange={(e) => setOrgForm({ ...orgForm, venueName: e.target.value })}
                  placeholder="Center Name (e.g. Koramangala Hub)"
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white outline-none focus:border-orange-500"
                />
                <input
                  type="text"
                  value={orgForm.venueAddress}
                  onChange={(e) => setOrgForm({ ...orgForm, venueAddress: e.target.value })}
                  placeholder="Address, City, State"
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white outline-none focus:border-orange-500"
                />
              </div>
              {orgForm.venueName && (
                <div className="pt-2 border-t border-zinc-800 space-y-2">
                  <label className="text-zinc-300 font-medium block">Initial Center Admin Login (Optional)</label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="email"
                      value={orgForm.centerAdminEmail}
                      onChange={(e) => setOrgForm({ ...orgForm, centerAdminEmail: e.target.value })}
                      placeholder="admin@center.in"
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2 text-white outline-none focus:border-orange-500"
                    />
                    <input
                      type="password"
                      value={orgForm.centerAdminPassword}
                      onChange={(e) => setOrgForm({ ...orgForm, centerAdminPassword: e.target.value })}
                      placeholder="Password (min 8 chars)"
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2 text-white outline-none focus:border-orange-500"
                    />
                  </div>
                </div>
              )}
              <div>
                <label className="text-zinc-300 font-medium block mb-1">Subscription Plan</label>
                <select
                  value={orgForm.plan}
                  onChange={(e) => setOrgForm({ ...orgForm, plan: e.target.value })}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white outline-none focus:border-orange-500"
                >
                  <option value="Pilot">Pilot Tier (Up to 15 stations - ₹15,000 / mo)</option>
                  <option value="Pro Arcade">Pro Arcade (Up to 30 stations - ₹45,000 / mo)</option>
                  <option value="Enterprise">Enterprise Franchise (100 stations - ₹95,000 / mo)</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-zinc-800">
                <button type="button" onClick={() => setIsCreateOrgOpen(false)} className="px-3 py-1.5 rounded-lg border border-zinc-700 text-zinc-300">Cancel</button>
                <button type="submit" disabled={isPending} className="px-4 py-1.5 rounded-lg bg-orange-500 text-white font-semibold hover:bg-orange-600">
                  {isPending ? "Saving..." : "Save Organization"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ADD CENTER TO ORGANIZATION */}
      {addVenueOrgId && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#141312] border border-zinc-800 rounded-2xl w-full max-w-md p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-zinc-800">
              <h2 className="text-base font-bold text-white">Add Gaming Center</h2>
              <button type="button" onClick={() => setAddVenueOrgId(null)} className="text-zinc-400 hover:text-white text-sm">✕</button>
            </div>
            <form onSubmit={handleCreateVenue} className="space-y-3 text-xs">
              <div>
                <label className="text-zinc-300 font-medium block mb-1">Center Name *</label>
                <input
                  type="text"
                  required
                  value={venueForm.name}
                  onChange={(e) => setVenueForm({ ...venueForm, name: e.target.value })}
                  placeholder="e.g. Pune Koregaon Park Arena"
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white outline-none focus:border-orange-500"
                />
              </div>
              <div>
                <label className="text-zinc-300 font-medium block mb-1">Address</label>
                <input
                  type="text"
                  value={venueForm.address}
                  onChange={(e) => setVenueForm({ ...venueForm, address: e.target.value })}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white outline-none focus:border-orange-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-zinc-300 font-medium block mb-1">Phone</label>
                  <input
                    type="text"
                    value={venueForm.phone}
                    onChange={(e) => setVenueForm({ ...venueForm, phone: e.target.value })}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white outline-none focus:border-orange-500"
                  />
                </div>
                <div>
                  <label className="text-zinc-300 font-medium block mb-1">Billing Rule</label>
                  <select
                    value={venueForm.billingRule}
                    onChange={(e) => setVenueForm({ ...venueForm, billingRule: e.target.value })}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white outline-none focus:border-orange-500"
                  >
                    <option value="slab_30m">30-min / Hourly Slabs</option>
                    <option value="pro_rata">Pro-Rata Per Second</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-zinc-800">
                <button type="button" onClick={() => setAddVenueOrgId(null)} className="px-3 py-1.5 rounded-lg border border-zinc-700 text-zinc-300">Cancel</button>
                <button type="submit" disabled={isPending} className="px-4 py-1.5 rounded-lg bg-orange-500 text-white font-semibold">Create Center</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CREATE CENTER ADMIN */}
      {addCenterAdminVenue && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#141312] border border-zinc-800 rounded-2xl w-full max-w-md p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-zinc-800">
              <div>
                <h2 className="text-base font-bold text-white">Create Center Admin</h2>
                <p className="text-[11px] text-orange-400">{addCenterAdminVenue.name}</p>
              </div>
              <button type="button" onClick={() => setAddCenterAdminVenue(null)} className="text-zinc-400 hover:text-white text-sm">✕</button>
            </div>
            <form onSubmit={handleCreateCenterAdmin} className="space-y-3 text-xs">
              <div>
                <label className="text-zinc-300 font-medium block mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={centerAdminForm.name}
                  onChange={(e) => setCenterAdminForm({ ...centerAdminForm, name: e.target.value })}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white outline-none focus:border-orange-500"
                />
              </div>
              <div>
                <label className="text-zinc-300 font-medium block mb-1">Login Email *</label>
                <input
                  type="email"
                  required
                  value={centerAdminForm.email}
                  onChange={(e) => setCenterAdminForm({ ...centerAdminForm, email: e.target.value })}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white outline-none focus:border-orange-500"
                />
              </div>
              <div>
                <label className="text-zinc-300 font-medium block mb-1">Password (8+ chars) *</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={centerAdminForm.password}
                  onChange={(e) => setCenterAdminForm({ ...centerAdminForm, password: e.target.value })}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white outline-none focus:border-orange-500"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-zinc-800">
                <button type="button" onClick={() => setAddCenterAdminVenue(null)} className="px-3 py-1.5 rounded-lg border border-zinc-700 text-zinc-300">Cancel</button>
                <button type="submit" disabled={isPending} className="px-4 py-1.5 rounded-lg bg-orange-500 text-white font-semibold">Provision Admin</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: EDIT SUBSCRIPTION PLAN */}
      {editingSub && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#141312] border border-zinc-800 rounded-2xl w-full max-w-md p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-zinc-800">
              <h2 className="text-base font-bold text-white">Edit Plan: {editingSub.organization?.name}</h2>
              <button type="button" onClick={() => setEditingSub(null)} className="text-zinc-400 hover:text-white text-sm">✕</button>
            </div>
            <form onSubmit={handleSaveSub} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-zinc-300 font-medium block mb-1">Plan Tier</label>
                  <select
                    value={editingSub.plan}
                    onChange={(e) => setEditingSub({ ...editingSub, plan: e.target.value })}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white"
                  >
                    <option value="Pilot">Pilot</option>
                    <option value="Pro Arcade">Pro Arcade</option>
                    <option value="Enterprise">Enterprise</option>
                  </select>
                </div>
                <div>
                  <label className="text-zinc-300 font-medium block mb-1">Status</label>
                  <select
                    value={editingSub.status}
                    onChange={(e) => setEditingSub({ ...editingSub, status: e.target.value })}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white"
                  >
                    <option value="active">Active</option>
                    <option value="trial">Trial</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-zinc-300 font-medium block mb-1">Monthly Price (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={editingSub.priceInr}
                    onChange={(e) => setEditingSub({ ...editingSub, priceInr: Number(e.target.value) })}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white"
                  />
                </div>
                <div>
                  <label className="text-zinc-300 font-medium block mb-1">Max Stations</label>
                  <input
                    type="number"
                    min={1}
                    value={editingSub.maxStations}
                    onChange={(e) => setEditingSub({ ...editingSub, maxStations: Number(e.target.value) })}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white"
                  />
                </div>
              </div>
              <div>
                <label className="text-zinc-300 font-medium block mb-1">Entitlements (comma separated)</label>
                <textarea
                  rows={2}
                  value={editingSub.featuresText}
                  onChange={(e) => setEditingSub({ ...editingSub, featuresText: e.target.value })}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-zinc-800">
                <button type="button" onClick={() => setEditingSub(null)} className="px-3 py-1.5 rounded-lg border border-zinc-700 text-zinc-300">Cancel</button>
                <button type="submit" disabled={isPending} className="px-4 py-1.5 rounded-lg bg-orange-500 text-white font-semibold">Save Changes</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: REGISTER DEVICE */}
      {isRegisterDeviceOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#141312] border border-zinc-800 rounded-2xl w-full max-w-md p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-zinc-800">
              <h2 className="text-base font-bold text-white">Pair Counter Device</h2>
              <button type="button" onClick={() => setIsRegisterDeviceOpen(false)} className="text-zinc-400 hover:text-white text-sm">✕</button>
            </div>
            <form onSubmit={handleRegisterDevice} className="space-y-3 text-xs">
              <div>
                <label className="text-zinc-300 font-medium block mb-1">Assigned Center *</label>
                <select
                  required
                  value={deviceForm.venueId}
                  onChange={(e) => setDeviceForm({ ...deviceForm, venueId: e.target.value })}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white"
                >
                  {venues.map((v: any) => (
                    <option key={v.id} value={v.id}>{v.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-zinc-300 font-medium block mb-1">Device Label *</label>
                <input
                  type="text"
                  required
                  value={deviceForm.name}
                  onChange={(e) => setDeviceForm({ ...deviceForm, name: e.target.value })}
                  placeholder="e.g. Reception Counter #2"
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white"
                />
              </div>
              <div>
                <label className="text-zinc-300 font-medium block mb-1">Machine ID *</label>
                <input
                  type="text"
                  required
                  value={deviceForm.machineId}
                  onChange={(e) => setDeviceForm({ ...deviceForm, machineId: e.target.value })}
                  placeholder="WIN-BLR-CTR-02"
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white font-mono"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-zinc-800">
                <button type="button" onClick={() => setIsRegisterDeviceOpen(false)} className="px-3 py-1.5 rounded-lg border border-zinc-700 text-zinc-300">Cancel</button>
                <button type="submit" disabled={isPending} className="px-4 py-1.5 rounded-lg bg-orange-500 text-white font-semibold">Pair Device</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CREATE PLATFORM STAFF ADMIN */}
      {isCreateStaffOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#141312] border border-zinc-800 rounded-2xl w-full max-w-md p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-zinc-800">
              <h2 className="text-base font-bold text-white">Add Platform Staff Admin</h2>
              <button type="button" onClick={() => setIsCreateStaffOpen(false)} className="text-zinc-400 hover:text-white text-sm">✕</button>
            </div>
            <form onSubmit={handleCreatePlatformAdmin} className="space-y-3 text-xs">
              <div>
                <label className="text-zinc-300 font-medium block mb-1">Staff Name *</label>
                <input
                  type="text"
                  required
                  value={staffForm.name}
                  onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white"
                />
              </div>
              <div>
                <label className="text-zinc-300 font-medium block mb-1">Work Email *</label>
                <input
                  type="email"
                  required
                  value={staffForm.email}
                  onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white"
                />
              </div>
              <div>
                <label className="text-zinc-300 font-medium block mb-1">Role *</label>
                <select
                  value={staffForm.role}
                  onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value })}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white"
                >
                  <option value="SYSTEM_ADMIN">SYSTEM_ADMIN</option>
                  <option value="SUPPORT_L2">SUPPORT_L2</option>
                  <option value="BILLING_OPS">BILLING_OPS</option>
                </select>
              </div>
              <div>
                <label className="text-zinc-300 font-medium block mb-1">Password (8+ chars) *</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={staffForm.password}
                  onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-zinc-800">
                <button type="button" onClick={() => setIsCreateStaffOpen(false)} className="px-3 py-1.5 rounded-lg border border-zinc-700 text-zinc-300">Cancel</button>
                <button type="submit" disabled={isPending} className="px-4 py-1.5 rounded-lg bg-orange-500 text-white font-semibold">Create Staff</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: PUBLISH RELEASE */}
      {isCreateReleaseOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#141312] border border-zinc-800 rounded-2xl w-full max-w-md p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-zinc-800">
              <h2 className="text-base font-bold text-white">Publish Windows Counter Release</h2>
              <button type="button" onClick={() => setIsCreateReleaseOpen(false)} className="text-zinc-400 hover:text-white text-sm">✕</button>
            </div>
            <form onSubmit={handleCreateRelease} className="space-y-3 text-xs">
              <label>Signed installer URL<input required className="block w-full bg-zinc-900 p-2" type="url" placeholder="https://" value={releaseForm.downloadUrl} onChange={e=>setReleaseForm({...releaseForm,downloadUrl:e.target.value})}/></label>
              <label>SHA-256<input required className="block w-full bg-zinc-900 p-2" pattern="[a-fA-F0-9]{64}" value={releaseForm.checksumSha256} onChange={e=>setReleaseForm({...releaseForm,checksumSha256:e.target.value})}/></label>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-zinc-300 font-medium block mb-1">Channel *</label>
                  <select
                    value={releaseForm.channel}
                    onChange={(e) => setReleaseForm({ ...releaseForm, channel: e.target.value })}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white"
                  >
                    <option value="pilot">Pilot</option>
                    <option value="stable">Stable</option>
                  </select>
                </div>
                <div>
                  <label className="text-zinc-300 font-medium block mb-1">Version *</label>
                  <input
                    type="text"
                    required
                    value={releaseForm.version}
                    onChange={(e) => setReleaseForm({ ...releaseForm, version: e.target.value })}
                    placeholder="v1.3.1"
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white"
                  />
                </div>
              </div>
              <div>
                <label className="text-zinc-300 font-medium block mb-1">Release Notes *</label>
                <textarea
                  rows={3}
                  required
                  value={releaseForm.releaseNotes}
                  onChange={(e) => setReleaseForm({ ...releaseForm, releaseNotes: e.target.value })}
                  placeholder="Describe improvements and fixes..."
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2.5 text-white"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-zinc-800">
                <button type="button" onClick={() => setIsCreateReleaseOpen(false)} className="px-3 py-1.5 rounded-lg border border-zinc-700 text-zinc-300">Cancel</button>
                <button type="submit" disabled={isPending} className="px-4 py-1.5 rounded-lg bg-orange-500 text-white font-semibold">Publish Build</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
