"use client";

// A running station: time and money first, one tap for the common things.

import { CONTROLLER, groupLines, type SnackLine } from "../use-snacks";
import { SnackTiles } from "./snack-tiles";
import { formatDuration } from "./billing-slip-modal";

export function SessionPanel({
  stationName,
  customerName,
  groupName,
  startedAt,
  state,
  seconds,
  timeLabel,
  playInr,
  controllers,
  controllerInr,
  items,
  advanceInr = 0,
  products,
  freeStations,
  canExtend,
  isPending,
  onClose,
  onExtend,
  controllerRateInr,
  onChangeItem,
  onPause,
  onResume,
  onMove,
  onEnd,
  onGroup,
}: {
  stationName: string;
  customerName: string;
  groupName?: string | null;
  startedAt: string | Date;
  state: string;
  seconds: number;
  timeLabel: string;
  playInr: number;
  controllers: number;
  controllerInr: number;
  items: SnackLine[];
  advanceInr?: number;
  products: { id: string; name: string; pricePaise: number; stockQty?: number; category?: string }[];
  freeStations: { id: string; name: string; hourlyRateInr: number }[];
  canExtend: boolean;
  isPending: boolean;
  onClose: () => void;
  onExtend: () => void;
  controllerRateInr: number;
  onChangeItem: (productId: string, by: 1 | -1) => void;
  onPause: () => void;
  onResume: () => void;
  onMove: (stationId: string) => void;
  onEnd: () => void;
  onGroup: () => void;
}) {
  const words: Record<string, string> = { over: "Time up", occupied: "Playing", paused: "Paused" };
  const itemsInr = items.reduce((sum, i) => sum + i.totalPaise, 0) / 100;
  const total = playInr + controllerInr + itemsInr;
  const lines = groupLines(items);
  const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return (
    <div className="lx-run-back" onClick={onClose} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div className="lx-run" data-state={state} role="dialog" aria-modal="true" aria-label={stationName} onClick={(e) => e.stopPropagation()}>
        <header>
          <div>
            <h2>
              {stationName} <em>{words[state] ?? state}</em>
            </h2>
            <p>
              {groupName ? `Group: ${groupName} · ` : ""}{customerName} · started {new Date(startedAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}
            </p>
          </div>
          <button type="button" className="lx-run-x" onClick={onClose} aria-label="Close" autoFocus>
            ✕
          </button>
        </header>

        <div className="lx-run-big">
          <div>
            <span>{timeLabel}</span>
            <b>{state === "over" ? "+" : ""}{formatDuration(seconds)}</b>
          </div>
          <div>
            <span>Bill so far</span>
            <b>{rupees(total)}</b>
          </div>
        </div>

        {(items.length > 0 || controllers > 0 || advanceInr > 0) && (
          <ul className="lx-run-lines">
            <li><span>Play time</span><span>{rupees(playInr)}</span></li>
            {controllers > 0 && <li><span>{controllers} extra controller{controllers > 1 ? "s" : ""}</span><span>{rupees(controllerInr)}</span></li>}
            {lines.map((i) => (
              <li key={i.id}>
                <span>
                  {i.description}
                  {i.quantity > 1 && <em key={i.quantity} className="lx-run-count">× {i.quantity}</em>}
                </span>
                <span>{rupees(i.totalPaise / 100)}</span>
              </li>
            ))}
            {advanceInr > 0 && <li><span>Advance paid</span><span>−{rupees(advanceInr)}</span></li>}
          </ul>
        )}

        <div className="lx-run-row">
          {canExtend && <button type="button" disabled={isPending} onClick={onExtend}>+30 min</button>}
          {state === "paused" ? (
            <button type="button" disabled={isPending} onClick={onResume}>Resume</button>
          ) : (
            <button type="button" disabled={isPending} onClick={onPause}>Pause</button>
          )}
        </div>

        <section>
          <h3>Drinks, snacks and extras</h3>
          <SnackTiles
            products={products}
            items={items}
            disabled={isPending}
            onChange={onChangeItem}
            controller={{ id: CONTROLLER.id, count: controllers, rateInr: controllerRateInr }}
          />
        </section>

        {freeStations.length > 0 && (
          <label className="lx-run-move">
            Move to
            <select value="" disabled={isPending} onChange={(e) => e.target.value && onMove(e.target.value)}>
              <option value="">Choose a free station</option>
              {freeStations.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({rupees(s.hourlyRateInr)} an hour)
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="lx-run-foot">
        <button type="button" className="lx-run-end" disabled={isPending} onClick={onEnd}>
          {advanceInr > total ? <>End &amp; give back {rupees(advanceInr - total)}</> : <>End &amp; collect {rupees(total - advanceInr)}</>}
        </button>
        <button type="button" className="lx-group-link" disabled={isPending} onClick={onGroup}>
          Paying with others? Make a group bill
        </button>
        </div>
      </div>
    </div>
  );
}
