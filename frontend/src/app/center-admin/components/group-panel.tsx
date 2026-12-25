"use client";

// Several stations, one payer: pick them, end the running ones, collect one total.

import { useState } from "react";

export interface GroupRow {
  id: string;
  kind: "running" | "waiting";
  station: string;
  who: string;
  group: string;
  amountInr: number;
}

export function GroupPanel({
  rows,
  picked,
  isPending,
  onClose,
  onConfirm,
}: {
  rows: GroupRow[];
  picked: string[];
  isPending: boolean;
  onClose: () => void;
  onConfirm: (ids: string[], payer: string) => void;
}) {
  const [ids, setIds] = useState<string[]>(picked);
  const groups = [...new Set(rows.map((r) => r.group).filter(Boolean))];
  // opened from a grouped station: the group is already ticked, so use its name
  const [payer, setPayer] = useState(() => rows.find((r) => picked.includes(r.id) && r.group)?.group ?? "");
  const tickGroup = (g: string) => {
    setIds(rows.filter((r) => r.group === g).map((r) => r.id));
    setPayer(g);
  };
  const chosen = rows.filter((r) => ids.includes(r.id));
  const total = chosen.reduce((sum, r) => sum + r.amountInr, 0);
  const ending = chosen.filter((r) => r.kind === "running").length;
  const rupees = (n: number) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const toggle = (id: string) => setIds((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));

  return (
    <div className="lx-run-back" onClick={onClose} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div className="lx-run" role="dialog" aria-modal="true" aria-label="Group bill" onClick={(e) => e.stopPropagation()}>
        <header>
          <div>
            <h2>Group bill</h2>
            <p>Tick everyone who is paying together.</p>
          </div>
          <button type="button" className="lx-run-x" onClick={onClose} aria-label="Close" autoFocus>
            ✕
          </button>
        </header>

        {groups.length > 0 && (
          <div className="lx-group-chips">
            {groups.map((g) => (
              <button key={g} type="button" onClick={() => tickGroup(g)}>
                Tick {g}
              </button>
            ))}
          </div>
        )}

        <ul className="lx-group-list">
          {rows.map((r) => (
            <li key={r.id}>
              <label>
                <input type="checkbox" checked={ids.includes(r.id)} onChange={() => toggle(r.id)} />
                <span>
                  <b>{r.station}</b>
                  <small>{r.group ? `${r.group} · ` : ""}{r.who} · {r.kind === "running" ? "playing now" : "finished, not paid"}</small>
                </span>
                <em>{rupees(r.amountInr)}</em>
              </label>
            </li>
          ))}
        </ul>

        <label className="lx-run-move">
          Who pays
          <input value={payer} maxLength={60} placeholder="Name (optional)" onChange={(e) => setPayer(e.target.value)} />
        </label>

        {ending > 0 && <p className="lx-group-note">This ends {ending} running session{ending > 1 ? "s" : ""}.</p>}
        <button type="button" className="lx-run-end" disabled={isPending || chosen.length < 2} onClick={() => onConfirm(ids, payer.trim())}>
          {chosen.length < 2 ? "Tick at least 2" : ending > 0 ? `End & collect ${rupees(total)}` : `Collect ${rupees(total)}`}
        </button>
      </div>
    </div>
  );
}
