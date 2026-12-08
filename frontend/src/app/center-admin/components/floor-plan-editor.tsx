"use client";

import { useEffect, useRef, useState } from "react";

export interface FloorElement {
  id: string;
  type: "room" | "zone" | "wall" | "desk" | "door";
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  color: string;
}

export interface FloorStation {
  id: string;
  name: string;
  stationType: string;
  hourlyRateInr: number;
  halfHourRateInr: number;
  specs?: string | null;
  status: string;
  floorX: number | null;
  floorY: number | null;
  floorW: number;
  floorH: number;
  floorRotation: number;
  isPlacedOnFloor: boolean;
  sessions?: any[];
}

interface FloorPlanEditorProps {
  initialFloorPlan: { width?: number; height?: number; gridSize?: number; elements?: FloorElement[] } | null;
  stations: FloorStation[];
  isPending: boolean;
  onSave: (payload: {
    floorPlan: { width: number; height: number; gridSize: number; elements: FloorElement[] };
    stationPlacements: Array<{
      stationId: string;
      floorX: number | null;
      floorY: number | null;
      floorW: number;
      floorH: number;
      floorRotation: number;
      isPlacedOnFloor: boolean;
    }>;
  }) => Promise<void>;
  onStationClickLive?: (station: FloorStation) => void;
}

type ToolType = "select" | "room" | "zone" | "wall" | "desk" | "door";

const TOOL_DEFAULTS: Record<Exclude<ToolType, "select">, { label: string; color: string }> = {
  room: { label: "Gaming Hall", color: "#171923" },
  zone: { label: "Gaming Zone", color: "#ff5500" },
  wall: { label: "Wall", color: "#52525b" },
  desk: { label: "Reception Desk", color: "#f59e0b" },
  door: { label: "Entrance Door", color: "#a1a1aa" },
};

const CANVAS_W = 960;
const CANVAS_H = 580;
const GRID = 20;

const snap = (v: number) => Math.round(v / GRID) * GRID;

export function FloorPlanEditor({
  initialFloorPlan,
  stations,
  isPending,
  onSave,
  onStationClickLive,
}: FloorPlanEditorProps) {
  const [mode, setMode] = useState<"edit" | "live">("edit");
  const [tool, setTool] = useState<ToolType>("select");
  const [elements, setElements] = useState<FloorElement[]>(() => initialFloorPlan?.elements || []);
  const [localStations, setLocalStations] = useState<FloorStation[]>(() => stations);

  // Sync incoming DB stations & floorPlan when props refresh
  useEffect(() => {
    setLocalStations(stations);
  }, [stations]);

  useEffect(() => {
    if (initialFloorPlan?.elements) {
      setElements(initialFloorPlan.elements);
    }
  }, [initialFloorPlan]);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedKind, setSelectedKind] = useState<"element" | "station" | null>(null);
  const [saveMessage, setSaveMessage] = useState<string>("");

  // Drawing / dragging state
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [drawDraft, setDrawDraft] = useState<{ x: number; y: number; w: number; h: number; startX: number; startY: number } | null>(null);
  const [dragState, setDragState] = useState<{
    kind: "element" | "station" | "resize-element" | "resize-station";
    id: string;
    offsetX: number;
    offsetY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);

  const getSvgCoords = (e: React.PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const scaleX = CANVAS_W / rect.width;
    const scaleY = CANVAS_H / rect.height;
    return {
      x: Math.max(0, Math.min(CANVAS_W, (e.clientX - rect.left) * scaleX)),
      y: Math.max(0, Math.min(CANVAS_H, (e.clientY - rect.top) * scaleY)),
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (mode !== "edit") return;
    const pt = getSvgCoords(e);
    if (tool === "select") {
      if (e.target === svgRef.current || (e.target as HTMLElement).dataset?.bg === "true") {
        setSelectedId(null);
        setSelectedKind(null);
      }
      return;
    }

    const sx = snap(pt.x);
    const sy = snap(pt.y);
    setDrawDraft({ startX: sx, startY: sy, x: sx, y: sy, w: GRID, h: GRID });
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (mode !== "edit") return;
    const pt = getSvgCoords(e);

    if (drawDraft) {
      const cx = snap(pt.x);
      const cy = snap(pt.y);
      const x = Math.min(drawDraft.startX, cx);
      const y = Math.min(drawDraft.startY, cy);
      const w = Math.max(GRID, Math.abs(cx - drawDraft.startX));
      const h = Math.max(tool === "wall" || tool === "door" ? 12 : GRID, Math.abs(cy - drawDraft.startY));
      setDrawDraft({ ...drawDraft, x, y, w, h });
      return;
    }

    if (dragState) {
      const dx = pt.x - dragState.offsetX;
      const dy = pt.y - dragState.offsetY;
      if (dragState.kind === "element") {
        setElements((prev) =>
          prev.map((el) =>
            el.id === dragState.id
              ? {
                  ...el,
                  x: Math.max(0, Math.min(CANVAS_W - el.w, snap(dragState.origX + dx))),
                  y: Math.max(0, Math.min(CANVAS_H - el.h, snap(dragState.origY + dy))),
                }
              : el,
          ),
        );
      } else if (dragState.kind === "resize-element") {
        setElements((prev) =>
          prev.map((el) =>
            el.id === dragState.id
              ? {
                  ...el,
                  w: Math.max(20, snap(dragState.origW + dx)),
                  h: Math.max(12, snap(dragState.origH + dy)),
                }
              : el,
          ),
        );
      } else if (dragState.kind === "station") {
        setLocalStations((prev) =>
          prev.map((st) =>
            st.id === dragState.id
              ? {
                  ...st,
                  floorX: Math.max(0, Math.min(CANVAS_W - st.floorW, snap(dragState.origX + dx))),
                  floorY: Math.max(0, Math.min(CANVAS_H - st.floorH, snap(dragState.origY + dy))),
                }
              : st,
          ),
        );
      } else if (dragState.kind === "resize-station") {
        setLocalStations((prev) =>
          prev.map((st) =>
            st.id === dragState.id
              ? {
                  ...st,
                  floorW: Math.max(80, snap(dragState.origW + dx)),
                  floorH: Math.max(60, snap(dragState.origH + dy)),
                }
              : st,
          ),
        );
      }
    }
  };

  const handleCanvasPointerUp = () => {
    if (drawDraft && tool !== "select") {
      const def = TOOL_DEFAULTS[tool];
      const newEl: FloorElement = {
        id: `${tool}-${Date.now()}`,
        type: tool,
        x: drawDraft.x,
        y: drawDraft.y,
        w: drawDraft.w,
        h: drawDraft.h,
        label: def.label,
        color: def.color,
      };
      setElements((prev) => [...prev, newEl]);
      setSelectedId(newEl.id);
      setSelectedKind("element");
      setDrawDraft(null);
      setTool("select");
    }
    if (dragState) {
      setDragState(null);
    }
  };

  const startDragElement = (
    e: React.PointerEvent,
    el: FloorElement,
    kind: "element" | "resize-element",
  ) => {
    if (mode !== "edit" || tool !== "select") return;
    e.stopPropagation();
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const ptX = (e.clientX - rect.left) * (CANVAS_W / rect.width);
    const ptY = (e.clientY - rect.top) * (CANVAS_H / rect.height);
    setSelectedId(el.id);
    setSelectedKind("element");
    setDragState({
      kind,
      id: el.id,
      offsetX: ptX,
      offsetY: ptY,
      origX: el.x,
      origY: el.y,
      origW: el.w,
      origH: el.h,
    });
  };

  const startDragStation = (
    e: React.PointerEvent,
    st: FloorStation,
    kind: "station" | "resize-station",
  ) => {
    e.stopPropagation();
    if (mode === "live") {
      onStationClickLive?.(st);
      return;
    }
    if (tool !== "select") return;
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const ptX = (e.clientX - rect.left) * (CANVAS_W / rect.width);
    const ptY = (e.clientY - rect.top) * (CANVAS_H / rect.height);
    setSelectedId(st.id);
    setSelectedKind("station");
    setDragState({
      kind,
      id: st.id,
      offsetX: ptX,
      offsetY: ptY,
      origX: st.floorX ?? 60,
      origY: st.floorY ?? 60,
      origW: st.floorW || 110,
      origH: st.floorH || 76,
    });
  };

  const placeStation = (stationId: string) => {
    const placedCount = localStations.filter((s) => s.isPlacedOnFloor).length;
    const x = 60 + (placedCount % 6) * 140;
    const y = 80 + Math.floor(placedCount / 6) * 100;
    setLocalStations((prev) =>
      prev.map((s) =>
        s.id === stationId
          ? {
              ...s,
              isPlacedOnFloor: true,
              floorX: s.floorX ?? x,
              floorY: s.floorY ?? y,
              floorW: s.floorW || 110,
              floorH: s.floorH || 76,
            }
          : s,
      ),
    );
    setSelectedId(stationId);
    setSelectedKind("station");
    setMode("edit");
    setTool("select");
  };

  const unplaceStation = (stationId: string) => {
    setLocalStations((prev) =>
      prev.map((s) =>
        s.id === stationId ? { ...s, isPlacedOnFloor: false } : s,
      ),
    );
    if (selectedId === stationId) {
      setSelectedId(null);
      setSelectedKind(null);
    }
  };

  const rotateSelectedStation = () => {
    if (selectedKind !== "station" || !selectedId) return;
    setLocalStations((prev) =>
      prev.map((s) =>
        s.id === selectedId
          ? { ...s, floorRotation: ((s.floorRotation || 0) + 90) % 360 }
          : s,
      ),
    );
  };

  const deleteSelectedElement = () => {
    if (selectedKind === "element" && selectedId) {
      setElements((prev) => prev.filter((e) => e.id !== selectedId));
      setSelectedId(null);
      setSelectedKind(null);
    } else if (selectedKind === "station" && selectedId) {
      unplaceStation(selectedId);
    }
  };

  const selectedElement = selectedKind === "element" ? elements.find((e) => e.id === selectedId) : null;
  const selectedStation = selectedKind === "station" ? localStations.find((s) => s.id === selectedId) : null;

  const handleSave = async () => {
    setSaveMessage("");
    await onSave({
      floorPlan: {
        width: CANVAS_W,
        height: CANVAS_H,
        gridSize: GRID,
        elements,
      },
      stationPlacements: localStations.map((s) => ({
        stationId: s.id,
        floorX: s.floorX,
        floorY: s.floorY,
        floorW: s.floorW || 110,
        floorH: s.floorH || 76,
        floorRotation: s.floorRotation || 0,
        isPlacedOnFloor: Boolean(s.isPlacedOnFloor),
      })),
    });
    setSaveMessage("Floor plan & station coordinates saved!");
    setTimeout(() => setSaveMessage(""), 4000);
  };

  const placedStations = localStations.filter((s) => s.isPlacedOnFloor);
  const unplacedStations = localStations.filter((s) => !s.isPlacedOnFloor);

  return (
    <div className="space-y-4">
      {/* TOP TOOLBAR */}
      <div className="panel-card p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="period-toggle">
            <button
              type="button"
              onClick={() => setMode("edit")}
              className={`period-toggle-btn ${mode === "edit" ? "period-toggle-active" : ""}`}
            >
              ✎ Edit Layout
            </button>
            <button
              type="button"
              onClick={() => setMode("live")}
              className={`period-toggle-btn ${mode === "live" ? "period-toggle-active" : ""}`}
            >
              ● Live Floor Status
            </button>
          </div>

          {mode === "edit" && (
            <div className="flex items-center gap-1.5 ml-2 flex-wrap">
              {(
                [
                  { id: "select", label: "↖ Select / Drag" },
                  { id: "room", label: "▭ Draw Room" },
                  { id: "zone", label: "⬚ Draw Zone" },
                  { id: "wall", label: "▬ Wall" },
                  { id: "desk", label: "▣ Counter Desk" },
                  { id: "door", label: "▯ Door" },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTool(t.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition ${
                    tool === t.id
                      ? "bg-orange-500 text-white border-orange-500"
                      : "bg-zinc-900 text-zinc-300 border-zinc-800 hover:bg-zinc-800"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          {saveMessage && (
            <span className="text-[11px] text-emerald-400 font-semibold">{saveMessage}</span>
          )}
          <button
            type="button"
            disabled={isPending}
            onClick={handleSave}
            className="share-btn"
          >
            {isPending ? "Saving..." : "💾 Save Floor Plan"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* MAIN 2D SVG CANVAS */}
        <div className="xl:col-span-9 panel-card p-3">
          <div className="flex items-center justify-between mb-2 text-[11px] text-zinc-400">
            <span>
              {mode === "edit"
                ? tool === "select"
                  ? "Drag shapes or stations to reposition (20px grid snap). Drag bottom-right corner handle to resize."
                  : `Click and drag on the grid to draw a ${tool}.`
                : "Live View: Click any placed station to Start, Pause, Resume, or Stop its session."}
            </span>
            <span className="font-mono text-zinc-500">960×580px • 20px grid</span>
          </div>

          <div className="w-full overflow-x-auto rounded-xl border border-zinc-800 bg-[#0b0c10]">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
              className={`w-full h-auto select-none ${tool !== "select" && mode === "edit" ? "cursor-crosshair" : "cursor-default"}`}
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp}
            >
              <defs>
                <pattern id="haberry-grid" width={GRID} height={GRID} patternUnits="userSpaceOnUse">
                  <path
                    d={`M ${GRID} 0 L 0 0 0 ${GRID}`}
                    fill="none"
                    stroke="#1b1d28"
                    strokeWidth="1"
                  />
                </pattern>
              </defs>
              <rect width={CANVAS_W} height={CANVAS_H} fill="url(#haberry-grid)" data-bg="true" />

              {/* DRAWN FLOOR ELEMENTS */}
              {elements.map((el) => {
                const isSelected = mode === "edit" && selectedKind === "element" && selectedId === el.id;
                const fillOpacity =
                  el.type === "room"
                    ? 0.55
                    : el.type === "zone"
                      ? 0.14
                      : el.type === "desk"
                        ? 0.25
                        : 0.85;
                return (
                  <g
                    key={el.id}
                    onPointerDown={(e) => startDragElement(e, el, "element")}
                    style={{ cursor: mode === "edit" && tool === "select" ? "move" : "default" }}
                  >
                    <rect
                      x={el.x}
                      y={el.y}
                      width={el.w}
                      height={el.h}
                      rx={el.type === "wall" || el.type === "door" ? 2 : 8}
                      fill={el.color}
                      fillOpacity={fillOpacity}
                      stroke={isSelected ? "#ffffff" : el.type === "room" ? "#3b3f54" : el.color}
                      strokeWidth={isSelected ? 2 : el.type === "zone" ? 1.5 : 2}
                      strokeDasharray={el.type === "zone" ? "6 4" : undefined}
                    />
                    {el.label && el.type !== "wall" && (
                      <text
                        x={el.x + 10}
                        y={el.y + 18}
                        fill={el.type === "room" ? "#9ca3af" : "#f4f4f5"}
                        fontSize="11"
                        fontWeight="700"
                        style={{ pointerEvents: "none" }}
                      >
                        {el.label}
                      </text>
                    )}
                    {isSelected && (
                      <rect
                        x={el.x + el.w - 8}
                        y={el.y + el.h - 8}
                        width={12}
                        height={12}
                        rx={2}
                        fill="#ff5500"
                        stroke="#ffffff"
                        strokeWidth={1.5}
                        style={{ cursor: "nwse-resize" }}
                        onPointerDown={(e) => startDragElement(e, el, "resize-element")}
                      />
                    )}
                  </g>
                );
              })}

              {/* DRAFT ELEMENT WHILE DRAWING */}
              {drawDraft && (
                <rect
                  x={drawDraft.x}
                  y={drawDraft.y}
                  width={drawDraft.w}
                  height={drawDraft.h}
                  fill="#ff5500"
                  fillOpacity={0.22}
                  stroke="#ff5500"
                  strokeWidth={2}
                  strokeDasharray="4 3"
                />
              )}

              {/* PLACED STATIONS */}
              {placedStations.map((st) => {
                const sx = st.floorX ?? 60;
                const sy = st.floorY ?? 60;
                const sw = st.floorW || 110;
                const sh = st.floorH || 76;
                const isSelected = mode === "edit" && selectedKind === "station" && selectedId === st.id;
                const liveSession = st.sessions?.[0];

                const statusColors =
                  st.status === "occupied"
                    ? { bg: "#431807", border: "#ff5500", dot: "#ff5500", text: "#fb923c" }
                    : st.status === "paused"
                      ? { bg: "#422006", border: "#f59e0b", dot: "#f59e0b", text: "#fbbf24" }
                      : st.status === "maintenance"
                        ? { bg: "#18181b", border: "#52525b", dot: "#71717a", text: "#a1a1aa" }
                        : { bg: "#062e22", border: "#10b981", dot: "#10b981", text: "#34d399" };

                const cx = sx + sw / 2;
                const cy = sy + sh / 2;

                return (
                  <g
                    key={st.id}
                    transform={`rotate(${st.floorRotation || 0} ${cx} ${cy})`}
                    onPointerDown={(e) => startDragStation(e, st, "station")}
                    style={{ cursor: mode === "edit" ? "move" : "pointer" }}
                  >
                    <rect
                      x={sx}
                      y={sy}
                      width={sw}
                      height={sh}
                      rx={10}
                      fill={statusColors.bg}
                      stroke={isSelected ? "#ffffff" : statusColors.border}
                      strokeWidth={isSelected ? 2.5 : 1.75}
                    />
                    <circle cx={sx + 13} cy={sy + 15} r={4} fill={statusColors.dot} />
                    <text x={sx + 22} y={sy + 18} fill="#ffffff" fontSize="11" fontWeight="700">
                      {st.name.length > 14 ? st.name.slice(0, 13) + "…" : st.name}
                    </text>
                    <text x={sx + 10} y={sy + 35} fill={statusColors.text} fontSize="10" fontWeight="700">
                      {st.stationType.toUpperCase()} • ₹{st.halfHourRateInr}/30m
                    </text>
                    <text x={sx + 10} y={sy + 52} fill="#d4d4d8" fontSize="9.5" fontWeight="600">
                      {liveSession ? `▶ ${liveSession.customerName}` : st.status.toUpperCase()}
                    </text>
                    <text x={sx + 10} y={sy + 66} fill="#71717a" fontSize="9">
                      ₹{st.hourlyRateInr}/hr
                    </text>
                    {isSelected && (
                      <rect
                        x={sx + sw - 8}
                        y={sy + sh - 8}
                        width={12}
                        height={12}
                        rx={2}
                        fill="#ff5500"
                        stroke="#ffffff"
                        strokeWidth={1.5}
                        style={{ cursor: "nwse-resize" }}
                        onPointerDown={(e) => startDragStation(e, st, "resize-station")}
                      />
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* RIGHT INSPECTOR & STATION PALETTE */}
        <div className="xl:col-span-3 space-y-4">
          {/* SELECTED ITEM INSPECTOR */}
          {mode === "edit" && (selectedElement || selectedStation) && (
            <div className="panel-card p-4 border-orange-500/30">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-orange-400">
                  {selectedElement ? `Edit ${selectedElement.type}` : "Placed Station"}
                </h3>
                <button
                  type="button"
                  onClick={deleteSelectedElement}
                  className="text-[11px] text-red-400 hover:underline font-semibold"
                >
                  {selectedElement ? "Delete Shape" : "Remove from Map"}
                </button>
              </div>

              {selectedElement && (
                <div className="space-y-2.5 text-xs">
                  <div>
                    <label className="text-zinc-400 block mb-1">Label</label>
                    <input
                      type="text"
                      value={selectedElement.label}
                      onChange={(e) =>
                        setElements((prev) =>
                          prev.map((el) => (el.id === selectedElement.id ? { ...el, label: e.target.value } : el)),
                        )
                      }
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-2 text-white outline-none focus:border-orange-500"
                    />
                  </div>
                  <div>
                    <label className="text-zinc-400 block mb-1">Accent Color</label>
                    <div className="flex gap-1.5">
                      {["#ff5500", "#3b82f6", "#10b981", "#f59e0b", "#a855f7", "#171923", "#52525b"].map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() =>
                            setElements((prev) =>
                              prev.map((el) => (el.id === selectedElement.id ? { ...el, color: c } : el)),
                            )
                          }
                          className={`w-6 h-6 rounded-md border ${selectedElement.color === c ? "border-white scale-110" : "border-zinc-700"}`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px] text-zinc-400 font-mono pt-1">
                    <div>X: {selectedElement.x} Y: {selectedElement.y}</div>
                    <div>W: {selectedElement.w} H: {selectedElement.h}</div>
                  </div>
                </div>
              )}

              {selectedStation && (
                <div className="space-y-2.5 text-xs">
                  <div className="font-bold text-white">{selectedStation.name}</div>
                  <div className="text-zinc-400 text-[11px]">
                    Type: <strong className="text-orange-400">{selectedStation.stationType}</strong> • Position: ({selectedStation.floorX}, {selectedStation.floorY})
                  </div>
                  <button
                    type="button"
                    onClick={rotateSelectedStation}
                    className="w-full py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white font-semibold"
                  >
                    ↻ Rotate 90° ({selectedStation.floorRotation || 0}°)
                  </button>
                </div>
              )}
            </div>
          )}

          {/* STATIONS PALETTE */}
          <div className="panel-card p-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-3">
              Center Stations ({localStations.length})
            </h3>

            {unplacedStations.length > 0 && (
              <div className="mb-4">
                <span className="text-[10px] font-semibold text-amber-400 block mb-1.5">
                  Unplaced Stations ({unplacedStations.length})
                </span>
                <div className="space-y-1.5 max-h-44 overflow-y-auto">
                  {unplacedStations.map((st) => (
                    <div key={st.id} className="flex items-center justify-between bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-white truncate">{st.name}</div>
                        <div className="text-[10px] text-zinc-400">{st.stationType} • ₹{st.hourlyRateInr}/hr</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => placeStation(st.id)}
                        className="px-2 py-1 rounded bg-orange-500 text-white font-semibold text-[10px] hover:bg-orange-600 shrink-0"
                      >
                        + Place
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <span className="text-[10px] font-semibold text-emerald-400 block mb-1.5">
                Placed on Floor ({placedStations.length})
              </span>
              <div className="space-y-1.5 max-h-60 overflow-y-auto">
                {placedStations.length === 0 ? (
                  <p className="text-[11px] text-zinc-500">Click &ldquo;+ Place&rdquo; above to drop stations onto your floor plan.</p>
                ) : (
                  placedStations.map((st) => (
                    <div
                      key={st.id}
                      onClick={() => {
                        setSelectedId(st.id);
                        setSelectedKind("station");
                      }}
                      className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer ${
                        selectedId === st.id
                          ? "bg-orange-500/15 border-orange-500/40 text-white"
                          : "bg-zinc-900/70 border-zinc-800 text-zinc-300"
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="font-semibold block truncate">{st.name}</span>
                        <span className="text-[10px] text-zinc-500">
                          {st.stationType} • ({st.floorX}, {st.floorY})
                        </span>
                      </div>
                      {mode === "edit" && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            unplaceStation(st.id);
                          }}
                          className="text-[10px] text-zinc-500 hover:text-red-400 ml-2"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
