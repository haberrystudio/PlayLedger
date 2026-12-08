"use client";

interface SidebarProps {
  activeNav: string;
  onNavSelect: (nav: string) => void;
  syncAlertCount?: number;
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
}

export function Sidebar({
  activeNav,
  onNavSelect,
  syncAlertCount = 0,
  searchQuery = "",
  onSearchChange,
}: SidebarProps) {
  return (
    <aside className="dashboard-sidebar-fixed">
      {/* Brand */}
      <div className="sidebar-brand">
        <div className="brand-logo-glow">
          <svg viewBox="0 0 24 24" fill="none" className="w-5 h-5 text-white" stroke="currentColor" strokeWidth="2.5">
            <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
          </svg>
        </div>
        <span className="brand-title">PlayLedger</span>
      </div>

      {/* Search */}
      <div className="sidebar-search">
        <svg className="w-3.5 h-3.5 text-zinc-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
        <input
          type="text"
          placeholder="Filter portal..."
          value={searchQuery}
          onChange={(e) => onSearchChange?.(e.target.value)}
          className="sidebar-search-input"
        />
        <kbd className="sidebar-kbd">⌘K</kbd>
      </div>

      {/* Main Nav — 7 Core Platform Pillars */}
      <nav className="sidebar-nav">
        {/* 1. Dashboard */}
        <button
          type="button"
          onClick={() => onNavSelect("Dashboard")}
          className={`nav-item ${activeNav === "Dashboard" ? "nav-item-active" : ""}`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
          </svg>
          <span>Dashboard</span>
        </button>

        {/* 2. Organizations */}
        <button
          type="button"
          onClick={() => onNavSelect("Organizations")}
          className={`nav-item ${activeNav === "Organizations" ? "nav-item-active" : ""}`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
          </svg>
          <span>Organizations</span>
        </button>

        {/* 3. Subscriptions */}
        <button
          type="button"
          onClick={() => onNavSelect("Subscriptions")}
          className={`nav-item ${activeNav === "Subscriptions" ? "nav-item-active" : ""}`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
          </svg>
          <span>Subscriptions</span>
        </button>

        {/* 4. Venue Operations */}
        <button
          type="button"
          onClick={() => onNavSelect("Venue Operations")}
          className={`nav-item ${activeNav === "Venue Operations" ? "nav-item-active" : ""}`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
          </svg>
          <span>Venue Operations</span>
        </button>

        {/* Section: INFRA & CONTROL */}
        <div className="sidebar-section-label">INFRA &amp; AUDIT</div>

        {/* 5. Devices & Sync */}
        <button
          type="button"
          onClick={() => onNavSelect("Devices & Sync")}
          className={`nav-item ${activeNav === "Devices & Sync" ? "nav-item-active" : ""}`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 3v2m6-2v2M9 19v2m6-2v2M5 9H3m2 6H3m18-6h-2m2 6h-2M7 19h10a2 2 0 002-2V7a2 2 0 00-2-2H7a2 2 0 00-2 2v10a2 2 0 002 2zM9 9h6v6H9V9z" />
          </svg>
          <span>Devices &amp; Sync</span>
          {syncAlertCount > 0 && (
            <span className="nav-badge bg-orange-500/20 text-orange-400 border border-orange-500/30">
              {syncAlertCount}
            </span>
          )}
        </button>

        {/* 6. Support & Audit */}
        <button
          type="button"
          onClick={() => onNavSelect("Support & Audit")}
          className={`nav-item ${activeNav === "Support & Audit" ? "nav-item-active" : ""}`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
          <span>Support &amp; Audit</span>
        </button>

        {/* 7. Releases */}
        <button
          type="button"
          onClick={() => onNavSelect("Releases")}
          className={`nav-item ${activeNav === "Releases" ? "nav-item-active" : ""}`}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
          <span>Releases</span>
        </button>
      </nav>

      {/* Bottom Portal Switcher */}
      <div className="upgrade-card">
        <div className="flex items-center gap-1.5 font-semibold text-white text-xs">
          <span>PlayLedger Platform</span>
          <span>⚡</span>
        </div>
        <p className="text-[11px] text-zinc-400 mt-1 leading-snug">
          Live SaaS telemetry &amp; center management
        </p>
        <div className="flex items-center justify-between gap-2 mt-2.5">
          <span className="text-[10px] text-emerald-400 font-medium">● System Healthy</span>
          <a href="/center-admin" className="text-[10px] text-orange-400 hover:underline font-medium">
            Center Portal →
          </a>
        </div>
      </div>
    </aside>
  );
}
