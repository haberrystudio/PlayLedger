"use client";

// The floor as a list: a card for each station. Playing stations are bright, free ones are quiet and show their prices.

import GameArt from "./game-art";
import type { MapCard } from "./floor-map";
import { priceOptions, pricedPlayers } from "./session-quote";

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`;

export function StationList({
  stations,
  card,
  busy,
  onStart,
  onOpen,
  onEnd,
  onResume,
  onRestore,
}: {
  stations: any[];
  card: (st: any) => MapCard;
  busy: boolean;
  onStart: (st: any) => void;
  onOpen: (st: any) => void;
  onEnd: (sessionId: string) => void;
  onResume: (sessionId: string) => void;
  onRestore: (st: any) => void;
}) {
  return (
    <ul className="sl">
      {stations.map((st) => {
        const sess = st.sessions?.[0];
        const info = card(st);
        const table = st.playerPriceTable ?? {};
        const sizes = pricedPlayers(st);
        const first = table["1"] ?? { half: st.halfHourRatePaise || st.halfHourRateInr * 100, hour: st.hourlyRatePaise || st.hourlyRateInr * 100 };
        const more = [sizes.length > 1 ? `1 to ${sizes[sizes.length - 1]} players` : "", ...priceOptions(st)].filter(Boolean).join(" · ");
        const who = sess ? [sess.customerName, sess.playerCount > 1 ? `${sess.playerCount} players` : "", sess.rateSegments?.at?.(-1)?.priceOption].filter(Boolean).join(" · ") : "";
        return (
          <li key={st.id} data-state={info.state}>
            <div className="sl-top">
              <i aria-hidden="true">
                <GameArt type={st.stationType} />
              </i>
              <div>
                {sess ? (
                  <button type="button" className="sl-name min-w-0 max-w-full truncate" title={st.name} onClick={() => onOpen(st)}>
                    {st.name}
                  </button>
                ) : (
                  <b className="sl-name min-w-0 max-w-full truncate" title={st.name}>{st.name}</b>
                )}
                <span>{sess ? who : st.stationType}</span>
              </div>
              <em>{info.word}</em>
            </div>

            {sess ? (
              <div className="sl-live">
                <div>
                  <span>{info.timeLabel ?? "Played"}</span>
                  <b>{info.time ?? info.tt}</b>
                </div>
                <div>
                  <span>Bill so far</span>
                  <b>{info.amount}</b>
                </div>
                {info.progress !== undefined && <i className="sl-bar" style={{ ["--p" as string]: Math.min(1, info.progress) }} />}
              </div>
            ) : (
              <div className="sl-price">
                <p>
                  <b>{rupees(first.half)}</b> ½ hour
                </p>
                <p>
                  <b>{rupees(first.hour)}</b> 1 hour
                </p>
                <small data-due={info.due || undefined}>{info.due ? info.ta : more}</small>
              </div>
            )}

            {st.status === "ready" && (
              <button type="button" className="sl-act" onClick={() => onStart(st)}>
                Start
              </button>
            )}
            {st.status === "occupied" && sess && (
              <button type="button" className="sl-act is-main" disabled={busy} onClick={() => onEnd(sess.id)}>
                End &amp; bill
              </button>
            )}
            {st.status === "paused" && sess && (
              <button type="button" className="sl-act is-main" disabled={busy} onClick={() => onResume(sess.id)}>
                Resume
              </button>
            )}
            {st.status === "maintenance" && (
              <button type="button" className="sl-act" disabled={busy} onClick={() => onRestore(st)}>
                Use again
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
