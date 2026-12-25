"use client";

// Start a session: who, how long, and any money taken now. Times and cost sit beside the form and change as you press.

import { useEffect, useId, useRef, useState } from "react";
import { useNowMs } from "./live-timers";
import { priceOptions, pricedPlayers, quotePaise, sessionRates } from "./session-quote";
import "./start-session.css";

export interface StartDraft {
  customerId: string;
  customerName: string;
  customerPhone: string;
  groupName: string;
  length: "open" | "custom" | number;
  customMinutes: string;
  startedMinutesAgo: string;
  players: number;
  /** A named choice on this station, such as "With VR". Empty is the normal price. */
  option: string;
  extraControllers: number;
  advance: string;
  payBy: "cash" | "upi" | "split";
  splitCash: string;
}

export const EMPTY_DRAFT: StartDraft = {
  customerId: "",
  customerName: "",
  customerPhone: "",
  groupName: "",
  length: "open",
  customMinutes: "45",
  startedMinutesAgo: "",
  players: 1,
  option: "",
  extraControllers: 0,
  advance: "",
  payBy: "cash",
  splitCash: "",
};

const LENGTHS: [StartDraft["length"], string][] = [
  ["open", "Open"],
  [30, "30 min"],
  [60, "1 hour"],
  [90, "1.5 hours"],
  [120, "2 hours"],
  ["custom", "Custom"],
];

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const clock = (ms: number) => new Date(ms).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
const lengthText = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`);
const toPaise = (rs: string) => Math.round((Number(rs) || 0) * 100);

/** Minutes booked: 0 for an open session. */
export function draftMinutes(d: StartDraft) {
  return d.length === "open" ? 0 : d.length === "custom" ? Math.round(Number(d.customMinutes) || 0) : d.length;
}

/** The advance as the server wants it: one entry for each way it was paid. */
export function draftAdvance(d: StartDraft): { method: "cash" | "upi"; amountPaise: number }[] {
  const total = toPaise(d.advance);
  if (total <= 0) return [];
  if (d.payBy !== "split") return [{ method: d.payBy, amountPaise: total }];
  const cash = toPaise(d.splitCash);
  return [
    { method: "cash" as const, amountPaise: cash },
    { method: "upi" as const, amountPaise: total - cash },
  ].filter((p) => p.amountPaise > 0);
}

export function StartSession({
  station,
  center,
  members,
  groups,
  initial,
  onClose,
  onStart,
}: {
  station: any;
  center: any;
  members: { id: string; name: string; phone?: string | null }[];
  groups: string[];
  initial: StartDraft;
  onClose: () => void;
  onStart: (draft: StartDraft) => void;
}) {
  const [d, setD] = useState(initial);
  const [earlier, setEarlier] = useState(initial.startedMinutesAgo !== "");
  const [newGroup, setNewGroup] = useState(initial.groupName !== "" && !groups.includes(initial.groupName));
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const nowMs = useNowMs();
  const set = (patch: Partial<StartDraft>) => setD((old) => ({ ...old, ...patch }));

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
  }, []);

  // Close at once, without waiting for the browser's own close event.
  const close = () => {
    dialog.current?.close();
    onClose();
  };

  const search = d.customerName.trim().toLowerCase();
  const digits = search.replace(/\D/g, "");
  const matches =
    search && !d.customerId
      ? members.filter((m) => m.name.toLowerCase().includes(search) || (digits.length > 2 && m.phone?.replace(/\D/g, "").includes(digits))).slice(0, 4)
      : [];

  const minutes = draftMinutes(d);
  const open = d.length === "open";
  const ago = Math.round(Number(d.startedMinutesAgo) || 0);
  const startMs = nowMs - ago * 60_000;
  const options = priceOptions(station);
  const byPlayers = pricedPlayers(station).length > 1;
  const rate = sessionRates(station, center, d.players, startMs, d.option);
  const people = rate.perPlayer ? d.players : 1;
  const costPaise = open ? 0 : quotePaise(station, center, { minutes, players: d.players, extraControllers: d.extraControllers, at: startMs, option: d.option });
  const advancePaise = toPaise(d.advance);
  const splitCash = toPaise(d.splitCash);

  const problem =
    !open && (minutes < 15 || minutes > 720)
      ? "Choose between 15 minutes and 12 hours."
      : ago < 0 || ago > 720
        ? "The start can be at most 12 hours ago."
        : !open && ago >= minutes
          ? "This time would already be over. Choose a longer time or a later start."
          : advancePaise < 0 || advancePaise > 10_000_000
            ? "Check the advance amount."
            : advancePaise > 0 && d.payBy === "split" && (splitCash <= 0 || splitCash >= advancePaise)
              ? "For a split, type how much of the advance is cash."
              : "";

  return (
    <dialog ref={dialog} className="ss" aria-labelledby={`${id}-title`} onClose={onClose} onClick={(e) => e.target === dialog.current && close()}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!problem) onStart(d);
        }}
      >
        <header>
          <div>
            <h2 id={`${id}-title`}>Start {station.name}</h2>
            <p>
              {station.stationType} · {rupees(rate.half * people)} for 30 min · {rupees(rate.hour * people)} an hour
            </p>
          </div>
          <button type="button" className="ss-x" aria-label="Close" onClick={close}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>

        <div className="ss-body">
          <div className="ss-form">
            <div className="ss-field">
              <label htmlFor={`${id}-who`}>
                Customer <small>optional</small>
              </label>
              {d.customerId ? (
                <div className="ss-member">
                  <b>{d.customerName}</b>
                  <span>Member{d.customerPhone ? ` · ${d.customerPhone}` : ""}</span>
                  <button type="button" onClick={() => set({ customerId: "", customerName: "", customerPhone: "" })}>
                    Change
                  </button>
                </div>
              ) : (
                <input id={`${id}-who`} type="text" autoComplete="off" maxLength={80} value={d.customerName} onChange={(e) => set({ customerName: e.target.value })} placeholder="Search a member, or type a name" />
              )}
              {matches.length > 0 && (
                <ul className="ss-matches" aria-label="Matching members">
                  {matches.map((m) => (
                    <li key={m.id}>
                      <button type="button" onClick={() => set({ customerId: m.id, customerName: m.name, customerPhone: m.phone ?? "" })}>
                        <b>{m.name}</b>
                        <span>{m.phone || "Member"}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="ss-field">
              <label htmlFor={`${id}-group`}>
                Group <small>optional, to pay together</small>
              </label>
              <select
                id={`${id}-group`}
                value={newGroup ? "+" : d.groupName}
                onChange={(e) => {
                  setNewGroup(e.target.value === "+");
                  set({ groupName: e.target.value === "+" ? "" : e.target.value });
                }}
              >
                <option value="">No group</option>
                {groups.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
                <option value="+">New group…</option>
              </select>
              {newGroup && <input type="text" autoFocus aria-label="New group name" maxLength={60} value={d.groupName} onChange={(e) => set({ groupName: e.target.value })} placeholder="e.g. Rahul and friends" />}
            </div>

            <div className="ss-field" role="group" aria-labelledby={`${id}-time`}>
              <div className="ss-head">
              <span id={`${id}-time`}>Time</span>
              <button
                type="button"
                className="ss-link"
                aria-expanded={earlier}
                onClick={() => {
                  setEarlier(!earlier);
                  set({ startedMinutesAgo: "" });
                }}
              >
                {earlier ? "Start now instead" : "Started earlier?"}
              </button>
              </div>
              {earlier && (
                <div className="ss-ago">
                  {["5", "10", "15", "30"].map((m) => (
                    <button key={m} type="button" className="ss-pick" aria-pressed={d.startedMinutesAgo === m} onClick={() => set({ startedMinutesAgo: m })}>
                      {m}
                    </button>
                  ))}
                  <label>
                    <input type="number" inputMode="numeric" min={0} max={720} aria-label="Minutes ago" value={d.startedMinutesAgo} onChange={(e) => set({ startedMinutesAgo: e.target.value })} placeholder="0" />
                    min ago
                  </label>
                </div>
              )}
              <div className="ss-grid">
                {LENGTHS.map(([value, label]) => (
                  <button key={label} type="button" className="ss-pick" aria-pressed={d.length === value} onClick={() => set({ length: value })}>
                    {label}
                  </button>
                ))}
              </div>
              {d.length === "custom" && (
                <label className="ss-custom">
                  <input type="number" inputMode="numeric" autoFocus min={15} max={720} aria-label="Minutes to play" value={d.customMinutes} onChange={(e) => set({ customMinutes: e.target.value })} />
                  minutes
                </label>
              )}
            </div>

            {options.length > 0 && (
              <div className="ss-field" role="group" aria-labelledby={`${id}-option`}>
                <span className="ss-head" id={`${id}-option`}>Play</span>
                <div className="ss-grid">
                  {["", ...options].map((o) => (
                    <button key={o} type="button" className="ss-pick is-priced" aria-pressed={d.option === o} onClick={() => set({ option: o })}>
                      {o || "Normal"}
                      <small>{rupees(sessionRates(station, center, d.players, startMs, o).hour)} / hour</small>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="ss-field" role="group" aria-labelledby={`${id}-players`}>
              <span className="ss-head" id={`${id}-players`}>Players</span>
              <div className="ss-grid is-four">
                {[1, 2, 3, 4].map((n) => (
                  <button key={n} type="button" className={byPlayers ? "ss-pick is-priced" : "ss-pick"} aria-label={`${n} player${n > 1 ? "s" : ""}`} aria-pressed={d.players === n} onClick={() => set({ players: n })}>
                    {n}
                    {byPlayers && !d.option && <small>{rupees(sessionRates(station, center, n, startMs).hour)} / hour</small>}
                  </button>
                ))}
              </div>
            </div>

            <details>
              <summary>More options</summary>
              <div>
                <label>
                  Players
                  <input type="number" inputMode="numeric" min={1} max={12} value={d.players} onChange={(e) => set({ players: Math.max(1, Math.min(12, Math.round(Number(e.target.value) || 1))) })} />
                </label>
                <label>
                  Extra controllers
                  <input type="number" inputMode="numeric" min={0} max={8} value={d.extraControllers} onChange={(e) => set({ extraControllers: Math.max(0, Math.min(8, Math.round(Number(e.target.value) || 0))) })} />
                </label>
                {!d.customerId && (
                  <label>
                    Phone
                    <input type="tel" maxLength={20} value={d.customerPhone} onChange={(e) => set({ customerPhone: e.target.value })} />
                  </label>
                )}
              </div>
            </details>
          </div>

          <div className="ss-side">
            <div className="ss-slot">
              <div>
                <span>Starts</span>
                <b>{nowMs ? clock(startMs) : "–"}</b>
              </div>
              <div>
                <span>Ends</span>
                <b>{open ? "When you stop" : nowMs ? clock(startMs + minutes * 60_000) : "–"}</b>
              </div>
              <i data-open={open} />
              <p>{open ? "No time limit" : lengthText(minutes)}{ago > 0 ? `, ${lengthText(ago)} already played` : ""}</p>
            </div>

            <div className="ss-field">
              <label htmlFor={`${id}-adv`}>
                Advance paid <small>optional</small>
              </label>
              <div className="ss-rs">
                <input id={`${id}-adv`} type="number" inputMode="decimal" min={0} step="any" value={d.advance} onChange={(e) => set({ advance: e.target.value })} placeholder="0" />
              </div>
              <div className="ss-grid" role="group" aria-label="Advance paid by">
                {(["cash", "upi", "split"] as const).map((m) => (
                  <button key={m} type="button" className="ss-pick" disabled={advancePaise <= 0} aria-pressed={advancePaise > 0 && d.payBy === m} onClick={() => set({ payBy: m })}>
                    {m === "upi" ? "UPI" : m === "cash" ? "Cash" : "Split"}
                  </button>
                ))}
              </div>
              {advancePaise > 0 && d.payBy === "split" && (
                <div className="ss-split">
                  <label>
                    Cash
                    <span className="ss-rs">
                      <input type="number" inputMode="decimal" autoFocus min={0} step="any" value={d.splitCash} onChange={(e) => set({ splitCash: e.target.value })} placeholder="0" />
                    </span>
                  </label>
                  <p>
                    UPI <b>{rupees(Math.max(0, advancePaise - splitCash))}</b>
                  </p>
                </div>
              )}
            </div>

            <dl className="ss-cost">
              <div>
                <dt>Estimated cost</dt>
                <dd>{open ? "By time played" : rupees(costPaise)}</dd>
              </div>
              {!open && advancePaise > 0 && (
                <div className="is-small">
                  <dt>{advancePaise > costPaise ? "To give back" : "Left to collect"}</dt>
                  <dd>{rupees(Math.abs(costPaise - advancePaise))}</dd>
                </div>
              )}
            </dl>
          </div>
        </div>

        <footer>
          <p role="alert">{problem}</p>
          <button type="button" className="ss-cancel" onClick={close}>
            Cancel
          </button>
          <button type="submit" className="ss-go" disabled={Boolean(problem)}>
            Start session
          </button>
        </footer>
      </form>
    </dialog>
  );
}
