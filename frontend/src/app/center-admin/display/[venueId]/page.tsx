import { fetchPublicLobbyDisplay } from "@/services";

export const instant = false;

function formatTimer(startedAt: string, totalPausedSeconds: number, durationMinutes: number) {
  const elapsed = Math.max(0, Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000) - totalPausedSeconds);
  if (durationMinutes > 0) {
    const rem = Math.max(0, durationMinutes * 60 - elapsed);
    const m = Math.floor(rem / 60);
    const s = rem % 60;
    return `${m}m ${String(s).padStart(2, "0")}s left`;
  }
  const m = Math.floor(elapsed / 60);
  const s = elapsed % 60;
  return `${m}m ${String(s).padStart(2, "0")}s`;
}

export default async function CustomerLobbyDisplayPage({
  params,
}: {
  params: Promise<{ venueId: string }>;
}) {
  const { venueId } = await params;
  const data = await fetchPublicLobbyDisplay(venueId);

  if (!data) {
    return (
      <main className="min-h-screen bg-[#0b0d12] text-white flex items-center justify-center p-6">
        <p className="text-sm text-zinc-400">Lobby display unavailable for this center.</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#0b0d12] text-white p-6 sm:p-10 space-y-8">
      <header className="flex items-center justify-between border-b border-zinc-800 pb-4">
        <div className="flex items-center gap-3">
          <span className="w-9 h-9 rounded-xl bg-[#a2e54b] text-zinc-950 font-black flex items-center justify-center">
            P
          </span>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight">{data.centerName}</h1>
            <p className="text-xs text-zinc-400">Live Station Status &amp; Walk-in Queue (Contact-Protected Display)</p>
          </div>
        </div>
        <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-3 py-1 text-xs font-bold text-emerald-400">
          LIVE LOBBY BOARD
        </span>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-3 gap-4">
          {data.stations.map((st: any) => {
            const live = st.sessions?.[0];
            return (
              <div
                key={st.id}
                className={`rounded-2xl border p-4 ${
                  st.status === "ready"
                    ? "bg-emerald-950/20 border-emerald-500/40"
                    : st.status === "occupied"
                    ? "bg-orange-950/20 border-orange-500/40"
                    : "bg-zinc-900 border-zinc-800"
                }`}
              >
                <div className="text-[10px] font-bold uppercase text-orange-400">{st.stationType}</div>
                <div className="text-lg font-bold text-white">{st.name}</div>
                <div className="mt-2 text-xs font-semibold uppercase">
                  {st.status === "ready" ? (
                    <span className="text-emerald-400">Available</span>
                  ) : live ? (
                    <span className="text-orange-300">
                      {live.status === "paused" ? "Paused" : formatTimer(live.startedAt, live.totalPausedSeconds, live.durationMinutes)}
                    </span>
                  ) : (
                    <span className="text-zinc-400">{st.status}</span>
                  )}
                </div>
              </div>
            );
          })}
        </section>

        <aside className="lg:col-span-4 rounded-2xl bg-[#16171d] border border-zinc-800 p-5 space-y-3">
          <h2 className="text-base font-bold text-white">Walk-in Queue ({data.queue.length})</h2>
          {data.queue.length === 0 ? (
            <p className="text-xs text-zinc-500">No groups currently waiting.</p>
          ) : (
            <div className="space-y-2">
              {data.queue.map((q: any, i: number) => (
                <div key={q.id} className="rounded-xl bg-zinc-900 border border-zinc-800 p-3 text-xs flex justify-between items-center">
                  <div>
                    <div className="font-bold text-white">#{i + 1} · {q.customerName}</div>
                    <div className="text-zinc-400">
                      Party of {q.partySize} · {q.preferredType || "Any Station"} · {q.maskedPhone || "Walk-in"}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
