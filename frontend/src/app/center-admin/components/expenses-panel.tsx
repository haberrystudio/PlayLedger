"use client";

import { useEffect, useState, useTransition } from "react";
import { createExpenseAction, deleteExpenseAction, getExpensesAction } from "../client-actions";
import { Card, Empty, Field, PageHead } from "./manage-ui";

const CATEGORIES = ["Rent", "Salary", "Electricity", "Internet", "Stock", "Repair", "Other"];
const PAID_BY = [["cash", "Cash"], ["upi", "UPI"], ["card", "Card"], ["bank", "Bank"]];
const rs = (paise: number) => `${paise < 0 ? "-" : ""}₹${Math.abs((paise / 100)).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`;
const today = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
const day = (v: string) => new Date(v).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

export function ExpensesPanel({ onNotify }: { onNotify: (t: "ok" | "err", m: string) => void }) {
  const [list, setList] = useState<any[] | null>(null);
  const [form, setForm] = useState({ category: "Rent", amount: "", paidBy: "cash", spentOn: today(), note: "" });
  const [isPending, startTransition] = useTransition();

  const run = (job: () => Promise<unknown>, done?: string) =>
    startTransition(async () => {
      try {
        await job();
        setList(await getExpensesAction());
        if (done) onNotify("ok", done);
      } catch (err: any) {
        onNotify("err", err?.message || "That did not work. Try again.");
      }
    });

  useEffect(() => {
    run(async () => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const amountPaise = Math.round(Number(form.amount) * 100);
    if (!(amountPaise >= 100)) return onNotify("err", "Enter the amount.");
    run(async () => {
      await createExpenseAction({ ...form, amountPaise });
      setForm((f) => ({ ...f, amount: "", note: "" }));
    }, "Expense saved.");
  };

  const month = today().slice(0, 7);
  const monthTotal = (list ?? []).filter((x) => String(x.spentOn).startsWith(month)).reduce((s, x) => s + x.amountPaise, 0);

  return (
    <>
      <PageHead title="Expenses" hint="Money you spend to run the center. The Dashboard takes it away to show profit." />
      <div className="mg-grid">
        <Card title="Add an expense" className="mg-5">
          <form onSubmit={save} className="lx-exp-form">
            <Field label="What for">
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="Amount (₹)">
              <input type="number" inputMode="decimal" min="1" step="any" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
            </Field>
            <Field label="Paid by">
              <select value={form.paidBy} onChange={(e) => setForm({ ...form, paidBy: e.target.value })}>
                {PAID_BY.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </Field>
            <Field label="Date">
              <input type="date" required value={form.spentOn} onChange={(e) => setForm({ ...form, spentOn: e.target.value })} />
            </Field>
            <Field label="Note (optional)" wide>
              <input value={form.note} maxLength={200} onChange={(e) => setForm({ ...form, note: e.target.value })} />
            </Field>
            <button type="submit" className="lx-exp-save" disabled={isPending}>Save expense</button>
          </form>
        </Card>

        <Card title="Spent this month" hint={rs(monthTotal)} className="mg-7">
          {!list ? (
            <Empty>{isPending ? "Loading…" : "Could not load the list."}</Empty>
          ) : list.length === 0 ? (
            <Empty>No expenses yet. Add the first one here.</Empty>
          ) : (
            <ul className="fin-rows">
              {list.map((x) => (
                <li key={x.id}>
                  <span className="fin-grow">
                    {x.category}
                    {x.note ? `: ${x.note}` : ""}
                  </span>
                  <em>{day(x.spentOn)}</em>
                  <b>{rs(x.amountPaise)}</b>
                  <button
                    type="button"
                    className="lx-exp-remove"
                    disabled={isPending}
                    onClick={() => window.confirm(`Remove ${x.category} ${rs(x.amountPaise)}?`) && run(() => deleteExpenseAction(x.id), "Expense removed.")}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
