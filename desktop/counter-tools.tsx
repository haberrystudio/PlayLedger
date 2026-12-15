"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { FloorStation } from "./components/floor-plan-editor";

interface Props {
  stations: FloorStation[];
  busy: boolean;
  blocked: boolean;
  starting: boolean;
  slip: { id: string; paymentStatus: string; totalPaise: number; paidPaise: number; stationName: string } | null;
  start: (station: FloorStation) => void;
  cancelStart: () => void;
  closeSlip: () => void;
  pause: (id: string) => void;
  resume: (id: string) => void;
  stop: (id: string) => void;
  cash: (id: string, method: string) => void;
  floor: () => void;
  bills: () => void;
}

declare global {
  interface Window {
    counterStatus?: {
      watch: (listener: (message: string) => void) => () => void;
      print: () => void;
      history: () => Promise<{id:string;path:string;at:string;state:string;reason:string}[]>;
      reconnect: () => void;
    };
  }
}

const keys = [
  ["F7", "Sync history"], ["F1", "Keyboard guide"], ["F2", "Find a station"],
  ["F3", "Live floor"], ["F4", "Bills"],
  ["↑ ↓", "Move through station results"], ["Enter", "Open start form for a free station"],
  ["Ctrl + Enter", "Submit the start form"], ["F6", "Pause or resume the highlighted station"],
  ["F8", "End highlighted session and review bill"], ["F9", "Confirm cash on an open unpaid slip"],
  ["Ctrl + P", "Print the current view"], ["Ctrl + R", "Reload and retry sync"],
  ["Esc", "Close guide, search, start form or slip"], ["Tab", "Move between controls"],
];

function Key({ children }: { children: string }) {
  return <kbd className="inline-block rounded-md border border-zinc-600 border-b-2 bg-zinc-800 px-2 py-1 text-xs font-semibold text-white">{children}</kbd>;
}

export function CounterTools(p: Props) {
  const [page, setPage] = useState<"guide" | "stations" | "sync" | null>(null);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const [status, setStatus] = useState("Connecting");
  const [events,setEvents]=useState<{id:string;path:string;at:string;state:string;reason:string}[]>([]);
  const [filter,setFilter]=useState("All");
  useEffect(()=>{
    if(page!=="sync")return;
    let active=true;
    window.counterStatus?.history?.().then(rows=>{if(active)setEvents(rows);});
    return ()=>{active=false;};
  },[page,status]);

  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const selected = useRef<HTMLButtonElement>(null);
  const results = p.stations.filter(s => [s.name, s.stationType, s.sessions?.[0]?.customerName]
    .join(" ").toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a,b) => a.name.localeCompare(b.name, undefined, {numeric:true}));
  const choice = results[index];
  const session = choice?.sessions?.[0];
  const free = choice?.status === "ready" && !session;
  const live = session && (session.status === "active" || session.status === "paused");
  const toggle = session?.status === "paused" ? "Resume" : "Pause";

  useEffect(() => {
    const bridge = window.counterStatus;
    if (!bridge) return;
    const off = bridge.watch(setStatus);
    const retry = () => bridge.reconnect();
    window.addEventListener("online", retry);
    return () => { off(); window.removeEventListener("online", retry); };
  }, []);
  useEffect(() => {
    if (page) {
      if (!dialog.current?.open) dialog.current?.showModal();
      if (page === "stations") input.current?.focus();
    }
  }, [page]);
  useEffect(() => {
    selected.current?.scrollIntoView({block:"nearest"});
  }, [index, query, page]);
  useEffect(() => {
    if (p.starting) document.querySelector<HTMLElement>("[data-counter-start] input:not([disabled])")?.focus();
  }, [p.starting]);

  function open(next: "guide" | "stations" | "sync") {
    setQuery("");
    setIndex(0);
    setPage(next);
  }
  function run(action: "start" | "toggle" | "bill") {
    if (!choice || p.busy || p.blocked || p.starting || p.slip) return;
    if (action === "start" && free) {
      setPage(null);
      p.start(choice);
    } else if (live && action === "toggle") {
      setPage(null);
      (session.status === "paused" ? p.resume : p.pause)(session.id);
    } else if (live && action === "bill" && window.confirm("End play on " + choice.name + " and issue a bill?")) {
      setPage(null);
      p.stop(session.id);
    }
  }

  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing || e.altKey || e.metaKey || e.shiftKey || p.busy || p.blocked) return;
      const k = e.key;
      if (e.ctrlKey && !(p.starting && k === "Enter")) return;
      const target = e.target as HTMLElement;
      const editing = target.isContentEditable || target.closest?.("input,select,textarea,[role=textbox]");
      let act: (() => void) | undefined;
      if (p.slip) {
        const slip = p.slip;
        if (k === "Escape") act = p.closeSlip;
        if (k === "F9" && ["unpaid","awaiting_payment"].includes(slip.paymentStatus) && !slip.paidPaise && slip.totalPaise > 0) {
          act = () => {
            if (window.confirm("Received ₹" + (slip.totalPaise / 100).toFixed(2) + " in cash for " + slip.stationName + "?"))
              p.cash(slip.id, "cash");
          };
        }
      } else if (p.starting) {
        if (k === "Escape") act = p.cancelStart;
        if (k === "Enter" && e.ctrlKey) act = () => document.querySelector<HTMLFormElement>("[data-counter-start]")?.requestSubmit();
      } else if (page) {
        if (k === "Escape" || (page === "guide" && k === "F1")) act = () => setPage(null);
        else if (k === "F2") act = () => open("stations");
        else if (page === "stations") {
          if (k === "ArrowDown" || k === "ArrowUp") act = () => {
            input.current?.focus();
            setIndex(Math.max(0, Math.min(results.length - 1, index + (k === "ArrowDown" ? 1 : -1))));
          };
          if (k === "Enter" && target === input.current) act = () => run("start");
          if (k === "F6") act = () => run("toggle");
          if (k === "F8") act = () => run("bill");
        }
      } else if (!editing && !document.querySelector('dialog[open], [aria-modal="true"], .fixed.inset-0')) {
        if (k === "F1") act = () => open("guide");
        if (k === "F2") act = () => open("stations");
        if (k === "F7") act = () => open("sync");
        if (k === "F3") act = p.floor;
        if (k === "F4") act = p.bills;
      }
      if (act) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) act();
      }
    }
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  });

  const disabled = p.busy || p.blocked || p.starting || !!p.slip;
  const button = "inline-flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-100 hover:border-orange-400 disabled:opacity-40";
  const color = status.startsWith("Online · synced") ? "text-emerald-400" : "text-amber-400";
  return <>
    <div className="flex flex-wrap items-center gap-2 border-b border-zinc-800 bg-[#161514] px-5 py-2 print:hidden">
      <button disabled={disabled} type="button" className={button} onClick={() => open("guide")}><Key>F1</Key> Keyboard guide</button>
      <button disabled={disabled} type="button" className={button} onClick={() => open("stations")}><Key>F2</Key> Find station</button>
      <button type="button" disabled={disabled} className={button} onClick={()=>open("sync")}><Key>F7</Key> Sync history</button>
      <button type="button" className={"ml-auto text-xs font-semibold " + color} title="Check connection and retry sync" onClick={() => window.counterStatus?.reconnect()}>
        <span role="status">● {status}</span> ↻
      </button>
    </div>
    {page && createPortal(
      <dialog ref={dialog} aria-labelledby="counter-title" onCancel={() => setPage(null)}
        className="m-auto max-h-[88vh] w-[min(760px,92vw)] overflow-y-auto rounded-2xl border border-zinc-700 bg-[#161514] p-6 text-zinc-100 shadow-2xl backdrop:bg-black/80">
        <header className="mb-5 flex items-center justify-between">
          <div>
            <p className="mb-1 text-xs font-bold uppercase tracking-widest text-orange-400">PlayLedger · Counter</p>
            <h2 id="counter-title" className="text-2xl font-bold">{page === "guide" ? "Keyboard guide" : page==="sync"?"Sync history":"Find a station"}</h2>
          </div>
          <button type="button" className={button} onClick={() => setPage(null)}>Close <Key>Esc</Key></button>
        </header>
        {page==="sync" ? <>
          <p role="status" className={color}>{status}</p>
          <p className="my-3 text-sm text-zinc-400">This operator and center · All pending actions and the last 250 results. For a conflict, check the bill or station, then request a retry in Devices &amp; Sync as an administrator.</p>
          <div className="flex flex-wrap gap-2">{["All","Pending","Failed","Completed"].map(f=><button key={f} className={button} aria-pressed={filter===f} onClick={()=>setFilter(f)}>{filter===f?"✓ ":""}{f} ({events.filter(x=>f==="All"||x.state===f).length})</button>)}</div>
          <ol className="mt-4 max-h-[46vh] overflow-auto">{events.filter(x=>filter==="All"||filter===x.state).map((x,i)=>
            <li key={x.id+i} className="border-t border-zinc-800 py-3 text-sm"><strong className={x.state==="Failed"?"text-red-400":"text-orange-400"}>{x.state}</strong> · {x.path} · {new Date(x.at).toLocaleString("en-IN")}<p className="text-xs text-zinc-400">{x.id} {x.reason}</p></li>)}</ol>
          {!events.length && <p>No saved activity for this counter.</p>}
          <button className={button} onClick={()=>window.counterStatus?.reconnect()}>Check connection</button>
        </> : page === "guide" ? <>
          <p className="mb-4 text-sm text-zinc-300">Press F2, type a station name, then use the arrow keys to select it. Check the highlighted name before using F6 or F8.</p>
          <div className="grid grid-cols-2 gap-x-6">
            {keys.map(([k,label]) => <div key={k} className="flex items-center justify-between gap-2 border-t border-zinc-800 py-3 text-sm"><span>{label}</span><span className="shrink-0"><Key>{k}</Key></span></div>)}
          </div>
          <footer className="mt-4 rounded-xl bg-zinc-900 p-4 text-sm text-zinc-300">
            <strong className={color}>{status}</strong>
            <p className="mt-2">Offline, you can run walk-ins, issue bills, collect full cash payments, adjust stock and record cash expenses. Keep this counter signed in to sync automatically. Cards, UPI and bookings need a connection.</p>
          </footer>
          <button type="button" className={button + " mt-4"} onClick={() => open("stations")}>Find station <Key>F2</Key></button>
        </> : <>
          <input ref={input} value={query} onChange={e => { setQuery(e.target.value); setIndex(0); }}
            role="combobox" aria-expanded="true" aria-controls="counter-stations" aria-activedescendant={choice ? "pick-" + index : undefined}
            aria-label="Find a station" placeholder="Search by station, game or customer"
            className="w-full rounded-xl border border-zinc-600 bg-zinc-950 p-3 text-sm outline-orange-500"/>
          <div role="listbox" id="counter-stations" aria-label="Stations" className="my-4 max-h-[38vh] overflow-y-auto">
            {results.map((s,i) => <button key={s.id} id={"pick-" + i} ref={index === i ? selected : null} type="button"
              role="option" aria-selected={i === index} tabIndex={-1} onClick={() => { setIndex(i); input.current?.focus(); }}
              className={"flex w-full items-center justify-between rounded-lg border p-3 text-sm " + (i === index ? "border-orange-400 bg-orange-500/10" : "border-transparent hover:bg-zinc-800")}>
              <strong>{s.name} · {s.stationType}</strong><span>{s.sessions?.[0]?.customerName} · {s.status}</span>
            </button>)}
            {!results.length && <p className="p-4 text-center text-sm text-zinc-400">No stations found</p>}
          </div>
          <div className="flex items-center gap-3">
            <strong className="mr-auto">{choice?.name}</strong>
            {free && <button type="button" className={button} onClick={() => run("start")}>Start session <Key>Enter</Key></button>}
            {live && <>
              <button type="button" className={button} onClick={() => run("toggle")}>{toggle} <Key>F6</Key></button>
              <button type="button" className={button} onClick={() => run("bill")}>End &amp; bill <Key>F8</Key></button>
            </>}
            {choice && !free && !live && <span>Station unavailable</span>}
          </div>
        </>}
      </dialog>, document.body)}
  </>;
}
