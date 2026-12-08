"use client";

interface CenterSidebarProps {
  activeNav: string;
  onNavSelect: (nav: string) => void;
  centerName: string;
  activeSessionsCount: number;
  unpaidSlipsCount: number;
}

export function CenterSidebar({
  activeNav,
  onNavSelect,
  centerName,
  activeSessionsCount,
  unpaidSlipsCount,
}: CenterSidebarProps) {
  return (
    <aside className="dashboard-sidebar-fixed">
      <div className="sidebar-brand">
        <div className="brand-logo-glow">
          <svg viewBox="0 0 24 24" fill="none" className="w-5 h-5 text-white" stroke="currentColor" strokeWidth="2.5">
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 5v2m0 4v2m0 4v2M5 5a2 2 0 00-2 2v3a2 2 0 110 4v3a2 2 0 002 2h14a2 2 0 002-2v-3a2 2 0 110-4V7a2 2 0 00-2-2H5z" />
          </svg>
        </div>
        <div className="min-w-0">
          <span className="brand-title block truncate">PlayLedger</span>
          <span className="text-[10px] text-orange-400 font-semibold block truncate">{centerName}</span>
        </div>
      </div>

      <nav className="sidebar-nav mt-2">
        <div className="sidebar-section-label pt-1">OPERATIONS</div>

        <button
          type="button"
          onClick={() => onNavSelect("Live Desk")}
          className={`nav-item ${activeNav === "Live Desk" ? "nav-item-active" : ""}`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <span>Live Desk &amp; Timers</span>
          {activeSessionsCount > 0 && (
            <span className="nav-badge bg-orange-500/20 text-orange-400 border border-orange-500/30">
              {activeSessionsCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onNavSelect("Floor Plan")}
          className={`nav-item ${activeNav === "Floor Plan" ? "nav-item-active" : ""}`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
          </svg>
          <span>2D Floor Plan</span>
        </button>

        <button
          type="button"
          onClick={() => onNavSelect("Billing Slips")}
          className={`nav-item ${activeNav === "Billing Slips" ? "nav-item-active" : ""}`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 14l6-6m-5.5.5h.01m4.99 5h.01M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16l3.5-2 3.5 2 3.5-2 3.5 2z" />
          </svg>
          <span>Sessions &amp; Slips</span>
          {unpaidSlipsCount > 0 && (
            <span className="nav-badge bg-amber-500/20 text-amber-400 border border-amber-500/30">
              {unpaidSlipsCount}
            </span>
          )}
        </button>

        <div className="sidebar-section-label">CONFIGURATION</div>

        <button
          type="button"
          onClick={() => onNavSelect("Stations & Pricing")}
          className={`nav-item ${activeNav === "Stations & Pricing" ? "nav-item-active" : ""}`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
          </svg>
          <span>Stations &amp; Pricing</span>
        </button>

        <button
          type="button"
          onClick={() => onNavSelect("Center Settings")}
          className={`nav-item ${activeNav === "Center Settings" ? "nav-item-active" : ""}`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
          <span>Center Settings</span>
        </button>
      </nav>

      <div className="upgrade-card">
        <div className="flex items-center gap-1.5 font-semibold text-white text-xs">
          <span>INR Billing Active</span>
          <span>₹</span>
        </div>
        <p className="text-[11px] text-zinc-400 mt-1 leading-snug">
          Paused time is automatically excluded from all customer slips.
        </p>
        <div className="flex items-center justify-between gap-2 mt-2.5">
          <span className="text-[10px] text-emerald-400 font-medium">● Center Scoped</span>
          <a href="/super-admin" className="text-[10px] text-zinc-400 hover:text-orange-400">
            Platform ↗
          </a>
        </div>
      </div>
    </aside>
  );
}
