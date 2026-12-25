"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CountUp } from "./count-up";
import "./sidebar.css";

/** One station as the sidebar shows it: a small light with the station's state. */
export type StationLight = { id: string; name: string; state: string; word: string };

interface CenterSidebarProps {
  activeNav: string;
  onNavSelect: (nav: string) => void;
  centerName: string;
  lights: StationLight[];
  todayInr: number;
  unpaidCount: number;
  unpaidInr: number;
  /** A cashier's login: fewer screens and no takings. */
  staff?: boolean;
}

const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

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
  bookings: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  stations: "M3 5h18v11H3zM8 20h8M12 16v4",
  equipment: "M14.5 6.5a4 4 0 0 1 5-1l-2.6 2.6 1 2 2 1 2.1-2.6a4 4 0 0 1-5.5 5L8 22l-4-4 8.5-8.5a4 4 0 0 1 2-3Z",
  cash: "M3 7h18v11H3zM12 15.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM6 10v5M18 10v5",
  reports: "M6 3h9l4 4v14H6zM14 3v5h5M9 17v-3M12.5 17v-6M16 17v-2",
};

type Item = { id: string; label: string; icon: string };

// The daily screens are one tap away. `phone` items also sit in the phone's bottom bar.
const MAIN: (Item & { phone?: boolean })[][] = [
  [
    { id: "Live Floor", label: "Floor", icon: "floor", phone: true },
    { id: "Billing", label: "Billing", icon: "bills", phone: true },
    { id: "Finance", label: "Dashboard", icon: "money", phone: true },
  ],
  [
    { id: "Expenses", label: "Expenses", icon: "expenses" },
    { id: "Session Log", label: "Session log", icon: "log" },
    { id: "Inventory", label: "Products", icon: "products" },
    { id: "Players & Passes", label: "Members", icon: "members" },
    { id: "Center Settings", label: "Settings", icon: "settings" },
  ],
];

const MORE: Item[] = [
  { id: "Bookings & Queue", label: "Bookings and queue", icon: "bookings" },
  { id: "Stations & Rates", label: "Stations and rates", icon: "stations" },
  { id: "Equipment", label: "Equipment", icon: "equipment" },
  { id: "Shifts & Cash", label: "Cash drawer", icon: "cash" },
  { id: "Reports & More", label: "Reports", icon: "reports" },
];

/** Screens a cashier's login can use. Money totals, prices, stock and settings are for managers. */
const STAFF = ["Live Floor", "Billing", "Session Log", "Players & Passes", "Bookings & Queue", "Equipment", "Shifts & Cash", "Expenses"];

const ALL: (Item & { phone?: boolean })[] = [...MAIN.flat(), ...MORE];

/** The name a person sees for a screen, so the top bar and the menu always agree. */
export function navLabel(id: string) {
  return ALL.find((m) => m.id === id)?.label ?? id;
}

function Icon({ name }: { name: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

/** "3 playing, 8 free": the same facts as the lights, in words. */
function summary(lights: StationLight[]) {
  const count = (...states: string[]) => lights.filter((l) => states.includes(l.state)).length;
  const parts: [number, string][] = [
    [count("occupied", "over"), "playing"],
    [count("ready"), "free"],
    [count("over"), "time up"],
    [count("paused"), "paused"],
  ];
  return parts.filter(([n], i) => n > 0 || i < 2).map(([n, word]) => ({ n, word }));
}

export function CenterSidebar({ activeNav, onNavSelect, centerName, lights, todayInr, unpaidCount, unpaidInr, staff = false }: CenterSidebarProps) {
  const [open, setOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const nav = useRef<HTMLElement>(null);
  const pill = useRef<HTMLElement>(null);
  const can = (m: Item) => !staff || STAFF.includes(m.id);
  const inMore = MORE.some((m) => m.id === activeNav);
  const showMore = moreOpen || inMore;
  const onPhoneBar = ALL.some((m) => m.phone && m.id === activeNav);

  // One highlight slides to the open screen. It is measured, so it fits every width, text size and layout.
  useLayoutEffect(() => {
    const place = () => {
      const target = [...(nav.current?.querySelectorAll<HTMLElement>("[data-active='true']") ?? [])].find((el) => el.offsetParent);
      const el = pill.current;
      if (!el) return;
      el.style.opacity = target ? "1" : "0";
      if (!target) return;
      el.style.width = `${target.offsetWidth}px`;
      el.style.height = `${target.offsetHeight}px`;
      el.style.transform = `translate(${target.offsetLeft}px, ${target.offsetTop}px)`;
    };
    place();
    const watch = new ResizeObserver(place);
    if (nav.current) watch.observe(nav.current);
    return () => watch.disconnect();
  }, [activeNav, showMore, open]);

  // On a short screen the opened "More" list sits below the fold, so bring it into view.
  useEffect(() => {
    if (moreOpen) nav.current?.scrollTo({ top: nav.current.scrollHeight, behavior: "smooth" });
  }, [moreOpen]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const go = (id: string) => {
    setOpen(false);
    onNavSelect(id);
  };
  const item = (m: Item & { phone?: boolean }, cls = "") => (
    <button key={m.id} type="button" onClick={() => go(m.id)} className={`sb-item ${m.phone ? "" : "sb-wide"} ${cls}`} data-active={activeNav === m.id} aria-current={activeNav === m.id ? "page" : undefined}>
      <Icon name={m.icon} />
      <span>{m.label}</span>
      {m.id === "Billing" && unpaidCount > 0 && (
        <em aria-label={`${unpaidCount} unpaid, ${rupees(unpaidInr)} to collect`}>
          <b className="sb-wide">{rupees(unpaidInr)}</b>
          <b className="sb-narrow">{unpaidCount}</b>
        </em>
      )}
    </button>
  );

  return (
    <aside className="sb" aria-label={`${centerName} menu`}>
      <button type="button" className="sb-live sb-wide" onClick={() => go("Live Floor")} aria-label={`${centerName}. ${staff ? "" : `${rupees(todayInr)} today. `}${summary(lights).map((p) => `${p.n} ${p.word}`).join(", ")}. Open the floor`}>
        <span className="sb-name">{centerName}</span>
        {!staff && (
          <>
            <span className="sb-money">
              <CountUp value={todayInr} format={rupees} />
            </span>
            <span className="sb-today">received today</span>
          </>
        )}
        <span className="sb-lights" data-many={lights.length > 24}>
          {lights.map((l) => (
            <i key={l.id} data-state={l.state} title={`${l.name}: ${l.word}`} />
          ))}
        </span>
        <span className="sb-sum">
          {summary(lights).map((p) => (
            <span key={p.word} data-word={p.word}>
              <b>{p.n}</b> {p.word}
            </span>
          ))}
        </span>
      </button>

      <nav ref={nav}>
        <i ref={pill} className="sb-pill" aria-hidden="true" />
        {MAIN[0].filter(can).map((m) => item(m))}
        <hr className="sb-wide" />
        {MAIN[1].filter(can).map((m) => item(m))}
        <button type="button" className="sb-item sb-wide" onClick={() => setMoreOpen((v) => !v)} aria-expanded={showMore}>
          <Icon name="more" />
          <span>More</span>
        </button>
        {showMore && MORE.filter(can).map((m) => item(m, "sb-sub"))}
        <button type="button" onClick={() => setOpen((v) => !v)} className="sb-item sb-narrow" data-active={!onPhoneBar} aria-expanded={open}>
          <Icon name="more" />
          <span>{onPhoneBar ? "More" : navLabel(activeNav).split(" ")[0]}</span>
        </button>
      </nav>

      {open && (
        <>
          <button type="button" className="sb-scrim" aria-label="Close menu" onClick={() => setOpen(false)} />
          <div className="sb-sheet">
            {ALL.filter((m) => !m.phone && can(m)).map((m) => (
              <button key={m.id} type="button" onClick={() => go(m.id)} aria-current={activeNav === m.id ? "page" : undefined}>
                <Icon name={m.icon} />
                {m.label}
              </button>
            ))}
          </div>
        </>
      )}
    </aside>
  );
}
