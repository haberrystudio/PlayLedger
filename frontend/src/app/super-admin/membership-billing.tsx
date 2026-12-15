"use client";

import { useState, type FormEvent } from "react";
import { membershipLedger } from "./actions";

type Account = { billing: { due: number; received: number; offers: number }; id: string; orgId: string; organization: { name: string; contactEmail: string }; plan: string; status: string; priceInr: number; renewsAt: string; updatedAt: string };
type Venue = { orgId: string; name: string };
type Entry = { id: string; createdAt: string; kind: string; reason: string; actor: string; amount: number; target: string | null; reference: string | null };
type Ledger = {
  sub: Account;
  entries: Entry[];
  due: number;
  events: { id: string; createdAt: string; details: string; actorEmail: string; reason: string }[];
};
const money = (paise: number) => (paise / 100).toLocaleString("en-IN", { style: "currency", currency: "INR" });
const date = (value: string) => new Date(value).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" });
const field = "w-full min-w-0 rounded-lg border border-zinc-700 bg-zinc-950 p-2.5 text-white";
const labels: Record<string, string> = {
  charge: "Add charge", payment: "Record payment", percent: "Percentage offer",
  offer: "Fixed offer", waive: "Waive balance", renew: "Change renewal date",
  logout: "Sign out all center users", reverse: "Reverse entry",
};

export function MembershipBilling({ accounts, venues, role }: {
  accounts: Account[]; venues: Venue[]; role: string;
}) {
  const [query, setQuery] = useState("");
  const [id, setId] = useState("");
  const [filter, setFilter] = useState("all");
  const [today] = useState(() => Date.now());
  const names = (a: Account) => venues.filter(v => v.orgId === a.orgId).map(v => v.name).join(", ");
  const matches = accounts.filter(a => [a.organization.name, a.organization.contactEmail, names(a), a.status]
    .join(" ").toLowerCase().includes(query.trim().toLowerCase())).filter(a => {
      const remaining = Date.parse(a.renewsAt) - today;
      if (filter === "due") return a.billing.due > 0;
      if (filter === "soon") return remaining >= 0 && remaining <= 30 * 86400000;
      if (filter === "past") return remaining < 0;
      if (filter === "offers") return a.billing.offers > 0;
      return filter === "all" || a.status === filter;
    }).sort((a, b) => b.billing.due - a.billing.due);
  const total = (key: keyof Account["billing"]) => money(matches.reduce((sum, a) => sum + a.billing[key], 0));
  function download() {
    const rows = [
      ["Organization", "Centers", "Plan", "Status", "Renewal IST", "Outstanding INR", "Received INR", "Offers INR"],
      ...matches.map(a => [a.organization.name, names(a), a.plan, a.status, date(a.renewsAt),
        ...[a.billing.due, a.billing.received, a.billing.offers].map(n => (n / 100).toFixed(2))]),
    ];
    const csv = rows.map(row => row.map(cell => {
      const safe = /^\s*[=+@-]/.test(cell) ? "'" + cell : cell;
      return '"' + safe.replaceAll('"', '""') + '"';
    }).join(",")).join("\r\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    link.download = "playledger-memberships.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  const account = accounts.find(a => a.id === id);
  return <section className="panel-card mb-6 p-5 text-xs text-zinc-300 space-y-4">
    <h2 className="text-base font-bold text-white">Membership payments</h2>
    <p>Each organization shares one balance across its centers. This manual ledger starts at zero. Razorpay history is shown separately. Entries do not change online checkout prices or transfer funds.</p>
    <div className="flex flex-wrap items-center gap-4">
      <strong className="text-orange-400">Due {total("due")}</strong>
      <span>Received {total("received")}</span><span>Offers & waivers {total("offers")}</span>
      <button type="button" disabled={!matches.length} className="ml-auto underline" onClick={download}>Export filtered CSV</button>
    </div>
    <div className="grid gap-3 md:grid-cols-3">
      <select className={field} aria-label="Filter accounts" value={filter}
        onChange={e => { setFilter(e.target.value); setId(""); }}>
        <option value="all">All accounts</option><option value="due">Outstanding balance</option>
        <option value="offers">Offers or waivers</option><option value="soon">Renews within 30 days</option>
        <option value="past">Renewal date passed</option><option value="trial">Trial</option>
        <option value="suspended">Suspended</option><option value="unpurchased">Unpurchased</option>
      </select>
      <input className={field} aria-label="Search accounts" placeholder="Search center, organization, email or status" value={query}
        onChange={e => { setQuery(e.target.value); setId(""); }} />
      <select className={field} aria-label="Billing account" value={id} onChange={e => setId(e.target.value)}>
        <option value="">Choose account ({matches.length})</option>
        {matches.map(a => <option key={a.id} value={a.id}>{a.organization.name} · {money(a.billing.due)} due · {a.organization.contactEmail} · {a.status}</option>)}
      </select>
    </div>
    {account && <AccountLedger key={id} account={account} centers={names(account)} system={role === "SYSTEM_ADMIN"} />}
  </section>;
}

function AccountLedger({ account, centers, system }: { account: Account; centers: string; system: boolean }) {
  const [ledger, setLedger] = useState<Ledger>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [kind, setKind] = useState("charge");
  const [amount, setAmount] = useState("");
  const [target, setTarget] = useState<Entry>();
  const [revision, setRevision] = useState(0);
  const needsAmount = ["charge", "payment", "offer", "percent"].includes(kind);
  const value = Math.round(Number(amount) * 100);
  const due = ledger?.due ?? 0;
  const delta = kind === "reverse" && target ? target.amount * (target.kind === "charge" ? -1 : 1)
    : kind === "waive" ? -due : kind === "percent" ? -Math.round(due * value / 10000)
    : kind === "charge" ? value : needsAmount ? -value : 0;
  const projected = due + delta;

  function select(next: string, entry?: Entry) {
    setKind(next);
    setTarget(entry);
    setAmount("");
    setMessage("");
    setRevision(r => r + 1);
  }

  async function load(change?: Record<string, unknown>) {
    setBusy(true);
    setMessage("");
    try {
      const result = await membershipLedger(account.id, change);
      if (result.error || !result.data) {
        setMessage(result.error || "Unable to load this account.");
        return;
      }
      setLedger(result.data);
      select("charge");
      setMessage(change ? "Saved to account history." : "");
    } catch {
      setMessage("Connection lost. Refresh and check history before retrying.");
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ledger || busy) return;
    const input = Object.fromEntries(new FormData(event.currentTarget));
    const summary = kind === "renew" ? String(input.date) + " IST" : kind === "logout"
      ? "All signed-in staff and owners" : money(Math.abs(delta)) + " • New balance " + money(projected);
    if (!window.confirm([account.organization.name, centers, labels[kind], summary, input.reason].join("\n"))) return;
    void load({ ...input, kind, value, target: target?.id, version: ledger.entries.length,
      updatedAt: ledger.sub.updatedAt, requestId: crypto.randomUUID() });
  }

  const reversed = new Set(ledger?.entries.map(e => e.target));
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><strong className="text-white">{account.organization.name}</strong><p>{centers || "No centers listed"}</p></div>
      <button type="button" disabled={busy} className="rounded-lg border border-orange-500 px-4 py-2 text-orange-400"
        onClick={() => load()}>{busy ? "Working…" : ledger ? "Refresh" : "Open ledger"}</button>
    </div>
    {message && <p role="status" className="text-orange-300">{message}</p>}
    {ledger && <>
      <div className="grid gap-2 sm:grid-cols-3 rounded-xl bg-zinc-950 p-4">
        <div>Outstanding<p className="text-xl font-bold text-orange-400">{money(due)}</p></div>
        <div>{ledger.sub.plan} · {ledger.sub.status}<p className="text-lg text-white">{money(ledger.sub.priceInr * 100)}</p></div>
        <div>Renewal (IST)<p className="text-lg text-white">{date(ledger.sub.renewsAt)}</p></div>
      </div>
      <form key={revision} onSubmit={submit}>
        <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
          <select className={field} aria-label="Action" value={kind} onChange={e => select(e.target.value)}>
            {Object.entries(labels).filter(([k]) => (system || k !== "logout") && (k !== "reverse" || target))
              .map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
          {needsAmount && <input className={field} type="number" required min="0.01" step="0.01"
            max={kind === "percent" ? 100 : kind === "charge" ? 1000000 : Math.min(1000000, due / 100)}
            placeholder={kind === "percent" ? "Discount %" : "Final amount in ₹"} aria-label="Amount or percentage"
            value={amount} onChange={e => setAmount(e.target.value)} />}
          {kind === "payment" && <input className={field} required name="reference" placeholder="Unique bank or receipt reference" aria-label="Receipt reference" />}
          {kind === "renew" && <input className={field} required type="date" name="date" aria-label="New renewal date" />}
          {target && <p>Reversing {target.kind} · {money(target.amount)} · {target.reference || target.reason}</p>}
          <input className={field} name="reason" required minLength={4} maxLength={250} placeholder="Reason for change" aria-label="Reason" />
          <button className="rounded-lg bg-orange-500 font-bold text-black py-3 disabled:opacity-50"
            disabled={projected < 0 || (kind === "waive" && !due)}>Review {labels[kind].toLowerCase()}</button>
          {kind !== "renew" && kind !== "logout" && <p>Balance after change · {money(projected)}</p>}
        </fieldset>
      </form>
      <h3 className="font-semibold text-white">Manual entries ({ledger.entries.length})</h3>
      <div className="max-h-72 overflow-auto divide-y divide-zinc-800">
        {ledger.entries.map(e => <div key={e.id} className="flex flex-wrap justify-between gap-2 py-3">
          <div className="break-all"><strong>{date(e.createdAt)} · {e.kind} · {money(e.amount)} {e.reference}</strong>
            <p>{e.reason} · {e.actor}</p><small>{e.id}{e.target && " → " + e.target}</small></div>
          {reversed.has(e.id) ? <span>Reversed</span> : e.kind !== "reverse" &&
            <button disabled={busy} className="text-orange-400" onClick={() => select("reverse", e)}>Reverse</button>}
        </div>)}
      </div>
      <details><summary className="cursor-pointer text-white">Razorpay and account activity · Latest 50</summary>
        {ledger.events.length === 0 && <p>No recorded activity.</p>}
        {ledger.events.map(e => <p key={e.id} className="py-2 break-words">{date(e.createdAt)} · {e.actorEmail} · {e.details} {e.reason}</p>)}
      </details>
    </>}
  </div>;
}
