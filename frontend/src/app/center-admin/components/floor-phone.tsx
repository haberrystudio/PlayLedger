"use client";

// The floor on a phone, drawn like the phone screen on the getplayledger landing page: today's total,
// three pills, two columns of station cards, and a bottom sheet with a timer ring, the bill so far,
// quick-add chips (chai, samosa) and Start / Stop. The sheet drives the same actions as the desktop floor.
// The screen is drawn at its 258 px design size and scaled to the real width, so it looks the same.

import "./floor-view.css";
import { useEffect, useRef, useState } from "react";
import { KindIcon, PhoneArt, kindOf } from "./floor-art";
import type { FloorPanelInfo, MapCard } from "./floor-map";
import { SnackTiles } from "./snack-tiles";
import type { FloorStation } from "./floor-plan-editor";

const DESIGN_W = 258; // width of the landing page phone screen, in px
const RING = 226.2; // circumference of the timer ring

export interface PhoneProduct {
  id: string;
  name: string;
  pricePaise: number;
  stockQty?: number;
  category?: string;
}

const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function FloorPhone({
  stations,
  card,
  panel,
  products,
  busy,
  onStart,
  onStop,
  onPause,
  onResume,
  onMore,
  onChangeItem,
  onCollect,
}: {
  stations: FloorStation[];
  card: (station: FloorStation) => MapCard;
  panel: FloorPanelInfo;
  products: PhoneProduct[];
  busy: boolean;
  onStart: (station: FloorStation) => void;
  onStop: (sessionId: string) => void;
  onPause: (sessionId: string) => void;
  onResume: (sessionId: string) => void;
  /** Opens the full panel: more time, move, group bill. */
  onMore: (station: FloorStation) => void;
  onChangeItem: (sessionId: string, productId: string, by: 1 | -1) => void;
  onCollect: (station: FloorStation) => void;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({ zoom: 1, height: 560, screen: 540 });
  const [openId, setOpenId] = useState<string | null>(null);

  // Scale the design to the real width and use the height that is left above the bottom bar.
  useEffect(() => {
    const measure = () => {
      const el = wrap.current;
      if (!el || el.clientWidth === 0) return; // hidden on wide screens
      const zoom = el.clientWidth / DESIGN_W;
      // tall enough for the sheet, short enough to sit between the top bar and the bottom bar
      const height = Math.max(520, window.innerHeight - 260);
      setFit({ zoom, height, screen: height / zoom });
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (wrap.current) ro.observe(wrap.current);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  const pick = (id: string) => {
    setOpenId(id);
    wrap.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  const open = stations.find((s) => String(s.id) === openId) ?? null;
  const openInfo = open ? card(open) : null;
  const sess = open?.sessions?.[0];
  const demo = Boolean(sess?.demo); // sample sessions only exist in the browser, so they can't be changed

  const ringOffset = (() => {
    if (!sess || !openInfo) return RING;
    const limited = sess.sessionMode !== "open" && sess.durationMinutes > 0;
    const share = openInfo.progress ?? (limited ? 0 : 0.5);
    return RING * (1 - Math.min(1, Math.max(0, share)));
  })();

  const pillLabel = openInfo ? (openInfo.tone === "free" ? "Free" : openInfo.paused ? "Paused" : openInfo.over ? "Time up" : openInfo.tone === "run" ? "Playing" : "To pay") : "";
  const isFree = openInfo?.tone === "free";
  const kind = open ? kindOf(open.stationType, open.name) : null;

  return (
    <div className="lf lf-phone">
      <div className="phv" ref={wrap} style={{ height: fit.height }}>
        <div className="ph-screen" style={{ zoom: fit.zoom, height: fit.screen }} suppressHydrationWarning>
          <div className="ph-hd">
            <div>
              <small>PlayLedger</small>
              <b>{panel.title}</b>
            </div>
            {panel.today && (
              <div className="ph-today">
                <small>Today</small>
                <b className="num">{panel.today}</b>
              </div>
            )}
          </div>
          <div className="ph-pills">
            <span><i style={{ background: "var(--yellow)" }} />{panel.run} playing</span>
            <span><i style={{ background: "#8c8c8c" }} />{panel.free} free</span>
            <span><i style={{ background: "var(--red)" }} />{panel.pay} to pay</span>
          </div>
          <div className="ph-grid">
            {stations.map((st) => {
              const info = card(st);
              const { kind: k, scene, brand } = kindOf(st.stationType, st.name);
              return (
                <div
                  key={st.id}
                  role="button"
                  tabIndex={0}
                  className={`pc${brand ? ` b-${brand}` : ""} ${info.tone}${info.paused ? " paused" : ""}${info.over ? " over" : ""}${info.due ? " due" : ""}`}
                  onClick={() => pick(String(st.id))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      pick(String(st.id));
                    }
                  }}
                  aria-label={`${st.name}, ${info.word}${info.tt ? `, ${info.tt}` : ""}`}
                  suppressHydrationWarning
                >
                  <div className="pc-art">
                    <PhoneArt kind={k} scene={scene} stationType={st.stationType} />
                  </div>
                  <div className="pc-n">
                    <KindIcon kind={k} />
                    {st.name}
                  </div>
                  <div className="pc-t num" suppressHydrationWarning>
                    {info.tone === "pay" && !info.paused ? (
                      <>
                        {info.tt}
                        <small>to pay</small>
                      </>
                    ) : (
                      info.tt
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className={`ph-sheet${open ? " on" : ""}`} aria-hidden={!open}>
            {open && openInfo && kind && (
              <>
                <div className="sh-hd">
                  <b>
                    <KindIcon kind={kind.kind} />
                    {open.name}
                  </b>
                  <span className={`ph-state ${openInfo.tone}`}>{pillLabel}</span>
                </div>
                <div className={`sh-scr ${openInfo.tone}${openInfo.paused ? " paused" : ""}`}>
                  <PhoneArt kind={kind.kind} scene={kind.scene} stationType={open.stationType} />
                </div>
                <div className="sh-mid">
                  <div className="ring">
                    <svg viewBox="0 0 80 80" aria-hidden="true">
                      <circle className="bg" cx="40" cy="40" r="36" />
                      <circle className="fg" cx="40" cy="40" r="36" style={{ strokeDashoffset: ringOffset }} />
                    </svg>
                    <span className="num" suppressHydrationWarning>{isFree ? "0:00:00" : openInfo.time ?? openInfo.tt}</span>
                  </div>
                  <div className="sh-amt">
                    <small>{isFree ? "Rate" : "So far"}</small>
                    <b className="num" suppressHydrationWarning>{isFree ? rupees(open.hourlyRateInr) : openInfo.amount ?? openInfo.tt}</b>
                    <small>{isFree ? "an hour" : sess?.customerName ?? ""}</small>
                  </div>
                </div>
                {sess && products.length > 0 && (
                  <SnackTiles
                    small
                    products={products}
                    items={sess.billingSlip?.items ?? []}
                    disabled={busy || demo}
                    onChange={(id, by) => onChangeItem(sess.id, id, by)}
                  />
                )}
                <div className="ph-btns">
                  {isFree ? (
                    <button type="button" className="ph-btn go" disabled={busy} onClick={() => onStart(open)}>
                      Start
                    </button>
                  ) : openInfo.paused && sess ? (
                    <button type="button" className="ph-btn go" disabled={busy || demo} onClick={() => onResume(sess.id)}>
                      Resume
                    </button>
                  ) : (
                    <button type="button" className="ph-btn go" disabled={busy || demo || !sess} onClick={() => sess && onPause(sess.id)}>
                      Pause
                    </button>
                  )}
                  {isFree && openInfo.due ? (
                    <button type="button" className="ph-btn stop" disabled={busy} onClick={() => onCollect(open)}>
                      Collect {openInfo.amount}
                    </button>
                  ) : (
                    <button type="button" className="ph-btn stop" disabled={busy || demo || !sess} onClick={() => sess && onStop(sess.id)}>
                      Stop
                    </button>
                  )}
                </div>
                {sess && !demo && (
                  <button type="button" className="ph-more" onClick={() => onMore(open)}>
                    More time, move station or group bill
                  </button>
                )}
              </>
            )}
          </div>
          {open && <button type="button" aria-label="Close station" className="lf-scrim" onClick={() => setOpenId(null)} />}
        </div>
      </div>
    </div>
  );
}
