"use client";

interface CenterSidebarProps {
  activeNav: string;
  onNavSelect: (nav: string) => void;
  centerName: string;
  activeSessionsCount: number;
  unpaidSlipsCount: number;
  waitingQueueCount?: number;
  lowStockCount?: number;
  openIssuesCount?: number;
}

export function CenterSidebar({
  activeNav,
  onNavSelect,
  centerName,
  activeSessionsCount,
  unpaidSlipsCount,
  waitingQueueCount = 0,
  lowStockCount = 0,
  openIssuesCount = 0,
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

      <nav className="sidebar-nav mt-2 overflow-y-auto pr-1">
        <div className="sidebar-section-label pt-1">COUNTER &amp; FLOOR</div>

        <button
          type="button"
          onClick={() => onNavSelect("Live Floor")}
          className={`nav-item ${activeNav === "Live Floor" ? "nav-item-active" : ""}`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <span>Live Floor</span>
          {activeSessionsCount > 0 && (
            <span className="nav-badge bg-orange-500/20 text-orange-400 border border-orange-500/30">
              {activeSessionsCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onNavSelect("Counter POS")}
          className={`nav-item ${activeNav === "Counter POS" ? "nav-item-active" : ""}`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 14l6-6m-5.5.5h.01m4.99 5h.01M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16l3.5-2 3.5 2 3.5-2 3.5 2z" />
          </svg>
          <span>Counter POS &amp; Bills</span>
          {unpaidSlipsCount > 0 && (
            <span className="nav-badge bg-amber-500/20 text-amber-400 border border-amber-500/30">
              {unpaidSlipsCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onNavSelect("Bookings & Queue")}
          className={`nav-item ${activeNav === "Bookings & Queue" ? "nav-item-active" : ""}`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
          <span>Bookings &amp; Queue</span>
          {waitingQueueCount > 0 && (
            <span className="nav-badge bg-sky-500/20 text-sky-400 border border-sky-500/30">
              {waitingQueueCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onNavSelect("Floor Editor")}
          className={`nav-item ${activeNav === "Floor Editor" ? "nav-item-active" : ""}`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
          </svg>
          <span>2D Floor Editor</span>
        </button>

        <div className="sidebar-section-label">OPERATIONS &amp; SETUP</div>

        <button
          type="button"
          onClick={() => onNavSelect("Stations & Rates")}
          className={`nav-item ${activeNav === "Stations & Rates" ? "nav-item-active" : ""}`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
          </svg>
          <span>Stations &amp; Rates</span>
        </button>

        <button
          type="button"
          onClick={() => onNavSelect("Players & Passes")}
          className={`nav-item ${activeNav === "Players & Passes" ? "nav-item-active" : ""}`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0" />
          </svg>
          <span>Players &amp; Passes</span>
        </button>

        <button
          type="button"
          onClick={() => onNavSelect("Inventory")}
          className={`nav-item ${activeNav === "Inventory" ? "nav-item-active" : ""}`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
          </svg>
          <span>Inventory</span>
          {lowStockCount > 0 && (
            <span className="nav-badge bg-red-500/20 text-red-400 border border-red-500/30">
              {lowStockCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onNavSelect("Equipment")}
          className={`nav-item ${activeNav === "Equipment" ? "nav-item-active" : ""}`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z" />
          </svg>
          <span>Equipment</span>
          {openIssuesCount > 0 && (
            <span className="nav-badge bg-amber-500/20 text-amber-400 border border-amber-500/30">
              {openIssuesCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onNavSelect("Shifts & Cash")}
          className={`nav-item ${activeNav === "Shifts & Cash" ? "nav-item-active" : ""}`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2z" />
          </svg>
          <span>Shifts &amp; Cash</span>
        </button>

        <button
          type="button"
          onClick={() => onNavSelect("Reports & More")}
          className={`nav-item ${activeNav === "Reports & More" ? "nav-item-active" : ""}`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
          </svg>
          <span>Reports &amp; More</span>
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
          End play releases station immediately; bills queue under Awaiting Payment.
        </p>
        <div className="flex items-center justify-between gap-2 mt-2">
          <span className="text-[10px] text-emerald-400 font-medium">● Center Scoped</span>
        </div>
      </div>
    </aside>
  );
}
