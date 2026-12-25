"use client";

import { Card, Empty, PageHead } from "./manage-ui";

const time = (v: string | Date) =>
  new Date(v).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "numeric", minute: "2-digit" });

const WORDS: Record<string, string> = { active: "Playing", paused: "Paused", completed: "Finished", cancelled: "Cancelled" };

export function SessionLog({ sessions }: { sessions: any[] }) {
  return (
    <>
      <PageHead title="Session log" hint="The last 30 sessions, newest first." />
      <Card title="Sessions">
        {sessions.length === 0 ? (
          <Empty>No sessions yet. Start one from the Floor.</Empty>
        ) : (
          <div className="lx-log">
            <table>
              <thead>
                <tr><th>Station</th><th>Started</th><th>Ended</th><th>Players</th><th>Status</th><th>Amount</th></tr>
              </thead>
              <tbody>
                {sessions.map((s) => (
                  <tr key={s.id}>
                    <td><b>{s.station?.name ?? "-"}</b></td>
                    <td>{time(s.startedAt)}</td>
                    <td>{s.endedAt ? time(s.endedAt) : "-"}</td>
                    <td>{s.playerCount ?? 1}</td>
                    <td><span className="lx-state" data-state={s.status}>{WORDS[s.status] ?? s.status}</span></td>
                    <td>{s.billingSlip ? `₹${(s.billingSlip.totalPaise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}` : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
