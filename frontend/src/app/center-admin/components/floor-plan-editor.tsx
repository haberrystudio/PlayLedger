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
  playerPriceTable?: Record<string, { half: number; hour: number }> | null;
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
  room: { label: "Gaming Hall", color: "#191817" },
  zone: { label: "Gaming Zone", color: "#ff5a1f" },
  wall: { label: "Wall", color: "#525150" },
  desk: { label: "Reception Desk", color: "#f59e0b" },
  door: { label: "Entrance Door", color: "#a3a29d" },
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
    <div className="mg-editor">
      {/* TOP TOOLBAR */}
      <div className="mg-card mg-bar-top">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="period-toggle">
            <button
              type="button"
              onClick={() => setMode("edit")}
              className={`period-toggle-btn ${mode === "edit" ? "period-toggle-active" : ""}`}
            >
              Edit the plan
            </button>
            <button
              type="button"
              onClick={() => setMode("live")}
              className={`period-toggle-btn ${mode === "live" ? "period-toggle-active" : ""}`}
            >
              See live
            </button>
          </div>

          {mode === "edit" && (
            <div className="flex items-center gap-1.5 ml-2 flex-wrap">
              {(
                [
                  { id: "select", label: "Move" },
                  { id: "room", label: "Room" },
                  { id: "zone", label: "Area" },
                  { id: "wall", label: "Wall" },
                  { id: "desk", label: "Counter" },
                  { id: "door", label: "Door" },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTool(t.id)}
                  className="mg-tool"
                  aria-pressed={tool === t.id}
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
            className="mg-btn is-main"
          >
            {isPending ? "Saving..." : "Save plan"}
          </button>
        </div>
      </div>

      <div className="mg-editor-split">
        {/* MAIN 2D SVG CANVAS */}
        <div className="mg-card mg-canvas">
          <div className="mg-card-head mg-tip">
            <span>
              {mode === "edit"
                ? tool === "select"
                  ? "Drag a station or shape to move it. Pull its orange corner to resize."
                  : "Press on the grid and drag to draw."
                : "Tap a station to start, pause or end its session."}
            </span>
          </div>

          <div className="w-full overflow-x-auto rounded-xl border border-zinc-800 bg-[#0b0a09]">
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
                    stroke="#1d1c1b"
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
                      stroke={isSelected ? "#fffffa" : el.type === "room" ? "#3f3e3d" : el.color}
                      strokeWidth={isSelected ? 2 : el.type === "zone" ? 1.5 : 2}
                      strokeDasharray={el.type === "zone" ? "6 4" : undefined}
                    />
                    {el.label && el.type !== "wall" && (
                      <text
                        x={el.x + 10}
                        y={el.y + 18}
                        fill={el.type === "room" ? "#a3a29d" : "#f5f4ef"}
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
                        fill="#ff5a1f"
                        stroke="#fffffa"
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
                  fill="#ff5a1f"
                  fillOpacity={0.22}
                  stroke="#ff5a1f"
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
                    ? { bg: "#431807", border: "#ff5a1f", dot: "#ff5a1f", text: "#fb923c" }
                    : st.status === "paused"
                      ? { bg: "#422006", border: "#f59e0b", dot: "#f59e0b", text: "#fbbf24" }
                      : st.status === "maintenance"
                        ? { bg: "#171615", border: "#525150", dot: "#737271", text: "#a3a29d" }
                        : { bg: "#201f1e", border: "#10b981", dot: "#10b981", text: "#34d399" };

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
                      stroke={isSelected ? "#fffffa" : statusColors.border}
                      strokeWidth={isSelected ? 2.5 : 1.75}
                    />
                    <circle cx={sx + 13} cy={sy + 15} r={4} fill={statusColors.dot} />
                    <text x={sx + 22} y={sy + 18} fill="#fffffa" fontSize="11" fontWeight="700">
                      {st.name.length > 14 ? st.name.slice(0, 13) + "…" : st.name}
                    </text>
                    <text x={sx + 10} y={sy + 35} fill={statusColors.text} fontSize="10" fontWeight="700">
                      {st.stationType.toUpperCase()} • ₹{st.halfHourRateInr}/30m
                    </text>
                    <text x={sx + 10} y={sy + 52} fill="#d5d4cf" fontSize="9.5" fontWeight="600">
                      {liveSession ? `▶ ${liveSession.customerName}` : st.status.toUpperCase()}
                    </text>
                    <text x={sx + 10} y={sy + 66} fill="#737271" fontSize="9">
                      ₹{st.hourlyRateInr}/hr
                    </text>
                    {isSelected && (
                      <rect
                        x={sx + sw - 8}
                        y={sy + sh - 8}
                        width={12}
                        height={12}
                        rx={2}
                        fill="#ff5a1f"
                        stroke="#fffffa"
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
        <div className="mg-stack">
          {/* SELECTED ITEM INSPECTOR */}
          {mode === "edit" && (selectedElement || selectedStation) && (
            <div className="mg-card is-picked">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-orange-400">
                  {selectedElement ? `Edit ${selectedElement.type}` : "Placed Station"}
                </h3>
                <button
                  type="button"
                  onClick={deleteSelectedElement}
                  className="mg-btn is-bad"
                >
                  {selectedElement ? "Delete shape" : "Take off the plan"}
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
                      {["#ff5a1f", "#3b82f6", "#10b981", "#f59e0b", "#a855f7", "#191817", "#525150"].map((c) => (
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
                    className="mg-btn"
                  >
                    Turn it ({selectedStation.floorRotation || 0}°)
                  </button>
                </div>
              )}
            </div>
          )}

          {/* STATIONS PALETTE */}
          <div className="mg-card">
            {unplacedStations.length > 0 && (
              <>
                <div className="mg-card-head">
                  <div>
                    <h2>Not on the plan: {unplacedStations.length}</h2>
                    <p>Press Add to put one on the grid.</p>
                  </div>
                </div>
                <ul className="mg-list is-short">
                  {unplacedStations.map((st) => (
                    <li key={st.id}>
                      <div className="mg-grow">
                        <b>{st.name}</b>
                        <span>{st.stationType}</span>
                      </div>
                      <button type="button" className="mg-btn is-main" onClick={() => placeStation(st.id)}>
                        Add
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}

            <div className="mg-card-head mg-placed">
              <div>
                <h2>On the plan: {placedStations.length}</h2>
              </div>
            </div>
            {placedStations.length === 0 ? (
              <p className="mg-empty">Nothing yet.</p>
            ) : (
              <ul className="mg-list is-short">
                {placedStations.map((st) => (
                  <li key={st.id} data-picked={selectedId === st.id ? "" : undefined}>
                    <button
                      type="button"
                      className="mg-grow mg-pick"
                      onClick={() => {
                        setSelectedId(st.id);
                        setSelectedKind("station");
                      }}
                    >
                      <b>{st.name}</b>
                      <span>{st.stationType}</span>
                    </button>
                    {mode === "edit" && (
                      <button type="button" className="mg-btn is-bad" onClick={() => unplaceStation(st.id)}>
                        Remove
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
