"use client";

import { useEffect, useState, useTransition } from "react";
import { getReportsSummaryAction } from "../actions";
import { Card, Empty, PageHead } from "./manage-ui";

const rs = (paise: number) => `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;
const PERIODS = [
  { id: "today", label: "Today" },
  { id: "7d", label: "7 days" },
  { id: "30d", label: "30 days" },
  { id: "month", label: "This month" },
] as const;
type PeriodId = (typeof PERIODS)[number]["id"];

function rangeFor(period: PeriodId) {
  const now = new Date();
  const from = new Date(now);
  from.setHours(0, 0, 0, 0);
  if (period === "7d") from.setDate(from.getDate() - 6);
  if (period === "30d") from.setDate(from.getDate() - 29);
  if (period === "month") from.setDate(1);
  return { from: from.toISOString(), to: now.toISOString() };
}

const METHODS: Array<{ key: "cash" | "upi" | "card" | "pass_credit"; label: string; color: string }> = [
  { key: "cash", label: "Cash", color: "#ff7a1a" },
  { key: "upi", label: "UPI", color: "#2dd4bf" },
  { key: "card", label: "Card", color: "#60a5fa" },
  { key: "pass_credit", label: "Pass credit", color: "#a3a4ff" },
];

function dayLabel(date: string) {
  const d = new Date(`${date}T00:00:00`);
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export function FinanceView({
  report,
  period,
  onPeriod,
  loading,
  extra,
}: {
  report: any | null;
  period: PeriodId;
  onPeriod: (p: PeriodId) => void;
  loading: boolean;
  extra?: React.ReactNode;
}) {
  const net = report?.netCollectionsPaise ?? 0;
  const prev = report?.previousNetCollectionsPaise ?? 0;
  const delta = prev > 0 ? Math.round(((net - prev) / prev) * 100) : null;
  const daily: Array<{ date: string; collectedPaise: number; salesPaise: number }> = report?.daily ?? [];
  const maxDay = Math.max(1, ...daily.map((d) => Math.max(0, d.collectedPaise)));
  const methodTotal = METHODS.reduce((s, m) => s + (report?.methodBreakdown?.[m.key] ?? 0), 0);
  const games: Array<{ stationType: string; salesPaise: number; bills: number }> = report?.byGame ?? [];
  const maxGame = Math.max(1, ...games.map((g) => g.salesPaise));
  const hours: Array<{ hour: number; sessions: number }> = report?.peakHours ?? [];
  const hourMap = new Map(hours.map((h) => [h.hour, h.sessions]));
  const maxHour = Math.max(1, ...hours.map((h) => h.sessions));
  const peak = hours.length ? hours.reduce((a, b) => (b.sessions > a.sessions ? b : a)) : null;
  const periodName = PERIODS.find((p) => p.id === period)?.label.toLowerCase() ?? "";

  return (
    <div className="fin" aria-busy={loading}>
      <PageHead title="Money" hint="What came in, from where, and when. Sales count on the day played; money counts on the day paid.">
        <div className="fin-periods" role="tablist" aria-label="Time period">
          {PERIODS.map((p) => (
            <button key={p.id} type="button" role="tab" aria-selected={period === p.id} className={period === p.id ? "is-on" : ""} onClick={() => onPeriod(p.id)}>
              {p.label}
            </button>
          ))}
        </div>
      </PageHead>
      {extra}

      {!report ? (
        <Empty>{loading ? "Loading your numbers…" : "No numbers yet."}</Empty>
      ) : (
        <div className="mg-grid">
          <section className="mg-card mg-12 fin-hero">
            <div className="fin-hero-main">
              <span className="fin-kicker">Money received {periodName === "today" ? "today" : `in ${periodName}`}</span>
              <b className="fin-big">{rs(net)}</b>
              <span className={`fin-delta ${delta === null ? "" : delta >= 0 ? "is-up" : "is-down"}`}>
                {delta === null ? "No earlier days to compare" : `${delta >= 0 ? "Up" : "Down"} ${Math.abs(delta)}% from the days before`}
              </span>
            </div>
            <dl className="fin-minis">
              <div>
                <dt>Sales</dt>
                <dd>{rs(report.totalSalesPaise)}</dd>
              </div>
              <div data-tone={report.unpaidBalancePaise > 0 ? "warn" : undefined}>
                <dt>Still to collect</dt>
                <dd>{rs(report.unpaidBalancePaise)}</dd>
              </div>
              <div>
                <dt>Refunds</dt>
                <dd>{rs(report.refundsPaise)}</dd>
              </div>
              <div data-tone={report.cashOutTotalPaise > 0 ? "bad" : undefined}>
                <dt>Cash taken out</dt>
                <dd>{rs(report.cashOutTotalPaise ?? 0)}</dd>
              </div>
              <div>
                <dt>Expenses</dt>
                <dd>{rs(report.expensesPaise ?? 0)}</dd>
              </div>
              <div data-tone={net - (report.expensesPaise ?? 0) < 0 ? "bad" : "good"}>
                <dt>Profit (received minus expenses)</dt>
                <dd>{rs(net - (report.expensesPaise ?? 0))}</dd>
              </div>
            </dl>
          </section>

          <Card title="Money by day" hint={`Highest day: ${rs(maxDay === 1 ? 0 : maxDay)}`} className="mg-8">
            {daily.length === 0 ? (
              <Empty>No days to show.</Empty>
            ) : (
              <>
                <div className="fin-bars" role="img" aria-label="Money received each day">
                  {daily.map((d) => (
                    <div key={d.date} className="fin-bar" title={`${dayLabel(d.date)}: ${rs(d.collectedPaise)}`}>
                      <i style={{ height: `${Math.max(2, (Math.max(0, d.collectedPaise) / maxDay) * 100)}%` }} data-zero={d.collectedPaise <= 0} />
                    </div>
                  ))}
                </div>
                <div className="fin-axis">
                  <span>{dayLabel(daily[0].date)}</span>
                  {daily.length > 2 && <span>{dayLabel(daily[Math.floor(daily.length / 2)].date)}</span>}
                  <span>{dayLabel(daily[daily.length - 1].date)}</span>
                </div>
              </>
            )}
          </Card>

          <Card title="How people paid" className="mg-4">
            {methodTotal === 0 ? (
              <Empty>No payments in this time.</Empty>
            ) : (
              <>
                <div className="fin-split" role="img" aria-label="Payment methods">
                  {METHODS.map((m) => {
                    const v = report.methodBreakdown?.[m.key] ?? 0;
                    return v > 0 ? <i key={m.key} style={{ width: `${(v / methodTotal) * 100}%`, background: m.color }} /> : null;
                  })}
                </div>
                <ul className="fin-rows">
                  {METHODS.map((m) => {
                    const v = report.methodBreakdown?.[m.key] ?? 0;
                    if (v <= 0) return null;
                    return (
                      <li key={m.key}>
                        <span className="fin-dot" style={{ background: m.color }} />
                        <span className="fin-grow">{m.label}</span>
                        <b>{rs(v)}</b>
                        <em>{Math.round((v / methodTotal) * 100)}%</em>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </Card>

          <Card
            title="Which games earn"
            hint={`Games ${rs(report.playSalesPaise ?? 0)} · Shop ${rs(report.shopSalesPaise ?? 0)}`}
            className="mg-6"
          >
            {games.length === 0 ? (
              <Empty>No sales in this time.</Empty>
            ) : (
              <ul className="fin-hbars">
                {games.slice(0, 8).map((g) => (
                  <li key={g.stationType}>
                    <span>{g.stationType}</span>
                    <div>
                      <i style={{ width: `${Math.max(3, (g.salesPaise / maxGame) * 100)}%` }} />
                    </div>
                    <b>{rs(g.salesPaise)}</b>
                    <em>{g.bills} bill{g.bills === 1 ? "" : "s"}</em>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="Busy hours" hint={peak ? `Busiest: ${peak.hour % 12 || 12}${peak.hour < 12 ? " am" : " pm"} (${peak.sessions} bills)` : "Bills by hour of the day"} className="mg-6">
            {hours.length === 0 ? (
              <Empty>No bills in this time.</Empty>
            ) : (
              <>
                <div className="fin-bars is-hours" role="img" aria-label="Bills by hour">
                  {Array.from({ length: 24 }, (_, h) => (
                    <div key={h} className="fin-bar" title={`${h % 12 || 12}${h < 12 ? " am" : " pm"}: ${hourMap.get(h) ?? 0} bills`}>
                      <i style={{ height: `${Math.max(2, ((hourMap.get(h) ?? 0) / maxHour) * 100)}%` }} data-zero={!hourMap.get(h)} />
                    </div>
                  ))}
                </div>
                <div className="fin-axis">
                  <span>12 am</span>
                  <span>6 am</span>
                  <span>12 pm</span>
                  <span>6 pm</span>
                </div>
              </>
            )}
          </Card>

          <Card title="Cash taken out" hint="Money removed from the drawer, with the reason." className="mg-6">
            {(report.cashOuts ?? []).length === 0 ? (
              <Empty>No cash was taken out in this time.</Empty>
            ) : (
              <ul className="fin-rows">
                {report.cashOuts.map((m: any, i: number) => (
                  <li key={i}>
                    <span className="fin-grow">{m.reason || "No reason written"}</span>
                    <em>{new Date(m.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</em>
                    <b>{rs(m.amountPaise)}</b>
                  </li>
                ))}
              </ul>
            )}
            {report.cashDifferencePaise !== 0 && (
              <p className="fin-note">Cash count was off by {rs(Math.abs(report.cashDifferencePaise))} when shifts closed.</p>
            )}
          </Card>

          <Card title="Shop sellers" hint="Snacks and drinks sold." className="mg-6">
            {(report.topShopProducts ?? []).length === 0 ? (
              <Empty>No shop sales in this time.</Empty>
            ) : (
              <ul className="fin-rows">
                {report.topShopProducts.slice(0, 6).map((p: any) => (
                  <li key={p.name}>
                    <span className="fin-grow">{p.name}</span>
                    <em>{p.qty} sold</em>
                    <b>{rs(p.revenuePaise)}</b>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}

export function FinancePanel({ center, centers, maxCenters, onNotify }: { center: any; centers: any[]; maxCenters: number; onNotify: (t: "ok" | "err", m: string) => void }) {
  const [period, setPeriod] = useState<PeriodId>("7d");
  const [venueFilter, setVenueFilter] = useState<string>(maxCenters > 1 ? "all" : center.id);
  const [report, setReport] = useState<any>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    startTransition(async () => {
      try {
        setReport(await getReportsSummaryAction({ venueId: venueFilter, ...rangeFor(period) }));
      } catch (err: any) {
        onNotify("err", err?.message || "Could not load the money numbers.");
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period, venueFilter]);

  return (
    <FinanceView
      report={report}
      period={period}
      onPeriod={setPeriod}
      loading={isPending}
      extra={
        maxCenters > 1 ? (
          <div className="fin-center">
            <select aria-label="Center" value={venueFilter} onChange={(e) => setVenueFilter(e.target.value)}>
              <option value="all">All centers ({centers.length})</option>
              {centers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        ) : null
      }
    />
  );
}
