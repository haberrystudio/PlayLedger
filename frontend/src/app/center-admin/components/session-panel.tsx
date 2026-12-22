"use client";

// A running station: time and money first, one tap for the common things.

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
  onAddController,
  onAddProduct,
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
  items: { id: string; description: string; quantity: number; totalPaise: number }[];
  advanceInr?: number;
  products: { id: string; name: string; pricePaise: number; stockQty?: number }[];
  freeStations: { id: string; name: string; hourlyRateInr: number }[];
  canExtend: boolean;
  isPending: boolean;
  onClose: () => void;
  onExtend: () => void;
  onAddController: () => void;
  onAddProduct: (productId: string) => void;
  onPause: () => void;
  onResume: () => void;
  onMove: (stationId: string) => void;
  onEnd: () => void;
  onGroup: () => void;
}) {
  const words: Record<string, string> = { over: "Time up", occupied: "Playing", paused: "Paused" };
  const itemsInr = items.reduce((sum, i) => sum + i.totalPaise, 0) / 100;
  const total = Math.round(playInr + controllerInr + itemsInr);
  const rupees = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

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
            {items.map((i) => (
              <li key={i.id}><span>{i.description}{i.quantity > 1 ? ` × ${i.quantity}` : ""}</span><span>{rupees(i.totalPaise / 100)}</span></li>
            ))}
            {advanceInr > 0 && <li><span>Advance paid</span><span>−{rupees(advanceInr)}</span></li>}
          </ul>
        )}

        <div className="lx-run-row">
          {canExtend && <button type="button" disabled={isPending} onClick={onExtend}>+30 min</button>}
          <button type="button" disabled={isPending} onClick={onAddController}>+1 controller</button>
          {state === "paused" ? (
            <button type="button" disabled={isPending} onClick={onResume}>Resume</button>
          ) : (
            <button type="button" disabled={isPending} onClick={onPause}>Pause</button>
          )}
        </div>

        {products.length > 0 && (
          <section>
            <h3>Add snack or drink</h3>
            <div className="lx-run-shop">
              {products.map((p) => (
                <button key={p.id} type="button" disabled={isPending || p.stockQty === 0} onClick={() => onAddProduct(p.id)}>
                  {p.name} <span>{rupees(p.pricePaise / 100)}</span>
                </button>
              ))}
            </div>
          </section>
        )}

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

        <button type="button" className="lx-run-end" disabled={isPending} onClick={onEnd}>
          {advanceInr > total ? <>End &amp; give back {rupees(advanceInr - total)}</> : <>End &amp; collect {rupees(total - advanceInr)}</>}
        </button>
        <button type="button" className="lx-group-link" disabled={isPending} onClick={onGroup}>
          Paying with others? Make a group bill
        </button>
      </div>
    </div>
  );
}
