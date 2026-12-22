"use client";

import { useState } from "react";

interface CenterSidebarProps {
  activeNav: string;
  onNavSelect: (nav: string) => void;
  centerName: string;
  activeSessionsCount: number;
  unpaidSlipsCount: number;
}

const ICONS: Record<string, string> = {
  floor: "M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z",
  money: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  bills: "M6 3h12v18l-3-2-3 2-3-2-3 2V3ZM9 8h6M9 12h6",
  log: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  products: "M4 8 12 4l8 4v8l-8 4-8-4V8ZM4 8l8 4 8-4M12 12v8",
  members: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM2.5 21a6.5 6.5 0 0 1 13 0M17 11a3 3 0 1 0 0-6M18 15a5.5 5.5 0 0 1 3.5 6",
  settings: "M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4",
  expenses: "M4 7h16v12H4zM4 7l2-3h12l2 3M15 13h2",
  more: "M4 12h2M11 12h2M18 12h2",
};

type Item = { id: string; label: string; icon: string };

// The daily screens are one tap away. `phone` items also sit in the phone's bottom bar.
const GROUPS: { title: string; items: (Item & { phone?: boolean })[] }[] = [
  {
    title: "Floor",
    items: [
      { id: "Live Floor", label: "Floor", icon: "floor", phone: true },
      { id: "Billing", label: "Billing", icon: "bills", phone: true },
    ],
  },
  {
    title: "Money",
    items: [
      { id: "Finance", label: "Dashboard", icon: "money", phone: true },
      { id: "Expenses", label: "Expenses", icon: "expenses" },
      { id: "Session Log", label: "Session log", icon: "log" },
      { id: "Inventory", label: "Products", icon: "products" },
      { id: "Players & Passes", label: "Members", icon: "members" },
    ],
  },
];

const MORE: [string, string][] = [
  ["Bookings & Queue", "Bookings and queue"],
  ["Stations & Rates", "Stations and rates"],
  ["Equipment", "Equipment"],
  ["Shifts & Cash", "Cash drawer"],
  ["Reports & More", "Reports"],
];

const SETTINGS: Item = { id: "Center Settings", label: "Settings", icon: "settings" };

/** The name a person sees for a screen, so the top bar and the menu always agree. */
export function navLabel(id: string) {
  return [...GROUPS.flatMap((g) => g.items), SETTINGS].find((m) => m.id === id)?.label ?? MORE.find(([more]) => more === id)?.[1] ?? id;
}

function Icon({ name }: { name: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

export function CenterSidebar({ activeNav, onNavSelect, centerName, activeSessionsCount, unpaidSlipsCount }: CenterSidebarProps) {
  const [open, setOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const inMore = MORE.some(([id]) => id === activeNav);
  const badges: Record<string, number> = { "Live Floor": activeSessionsCount, Billing: unpaidSlipsCount };
  const go = (id: string) => {
    setOpen(false);
    onNavSelect(id);
  };
  const item = (m: Item, cls = "") => (
    <button key={m.id} type="button" onClick={() => go(m.id)} className={`lx-item ${cls}`} aria-current={activeNav === m.id ? "page" : undefined}>
      <Icon name={m.icon} />
      <span>{m.label}</span>
      {badges[m.id] > 0 && <em>{badges[m.id]}</em>}
    </button>
  );

  return (
    <aside className="lx-rail" data-pinned="true" aria-label={`${centerName} menu`}>
      <div className="lx-brand">
        <div className="lx-mark" aria-hidden="true">P</div>
        <strong>{centerName}</strong>
      </div>
      <nav>
        {GROUPS.map((g) => (
          <div className="lx-group" key={g.title}>
            <h2>{g.title}</h2>
            {g.items.map((m) => item(m, m.phone ? "is-phone" : "is-wide"))}
          </div>
        ))}
        <div className="lx-group is-wide">
          <button type="button" className="lx-item is-wide" onClick={() => setMoreOpen((v) => !v)} aria-expanded={moreOpen || inMore}>
            <Icon name="more" />
            <span>More</span>
          </button>
          {(moreOpen || inMore) &&
            MORE.map(([id, label]) => (
              <button key={id} type="button" onClick={() => go(id)} className="lx-item lx-sub is-wide" aria-current={activeNav === id ? "page" : undefined}>
                <span>{label}</span>
              </button>
            ))}
          {item(SETTINGS, "is-wide")}
        </div>
        <button type="button" onClick={() => setOpen((v) => !v)} className="lx-item lx-phone-more" aria-expanded={open}>
          <Icon name="more" />
          <span>More</span>
        </button>
      </nav>
      {open && (
        <>
          <button type="button" className="lx-scrim" aria-label="Close menu" onClick={() => setOpen(false)} />
          <div className="lx-sheet">
            {[
              ...GROUPS.flatMap((g) => g.items.filter((m) => !m.phone).map((m) => [m.id, m.label] as [string, string])),
              ...MORE,
              [SETTINGS.id, SETTINGS.label] as [string, string],
            ].map(([id, label]) => (
              <button key={id} type="button" onClick={() => go(id)} aria-current={activeNav === id ? "page" : undefined}>
                {label}
              </button>
            ))}
          </div>
        </>
      )}
    </aside>
  );
}
