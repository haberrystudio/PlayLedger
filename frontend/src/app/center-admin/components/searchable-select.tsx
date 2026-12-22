"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

export interface SearchableOption {
  value: string;
  label: string;
  searchText?: string;
  badge?: string;
  meta?: string;
}

interface SearchableSelectProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: SearchableOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  ariaLabel?: string;
  variant?: "pill" | "phone-prefix";
  menuMinWidth?: number;
  emptyText?: string;
}

interface MenuCoords {
  top: number;
  left: number;
  width: number;
  openUpward: boolean;
}

export function SearchableSelect({
  id,
  value,
  onChange,
  options,
  placeholder = "Select…",
  searchPlaceholder = "Search…",
  disabled = false,
  ariaLabel,
  variant = "pill",
  menuMinWidth = 210,
  emptyText = "No matches found",
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlightIndex, setHighlightIndex] = useState(0);
  const [coords, setCoords] = useState<MenuCoords | null>(null);

  const listboxId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => {
      const hay = `${opt.label} ${opt.value} ${opt.meta ?? ""} ${opt.searchText ?? ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [options, query]);

  const computeCoords = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const width = Math.max(rect.width, menuMinWidth);
    const spaceBelow = window.innerHeight - rect.bottom;
    const estimatedMenuHeight = 264;
    const openUpward = spaceBelow < estimatedMenuHeight && rect.top > estimatedMenuHeight;

    let left = rect.left;
    if (left + width > window.innerWidth - 12) {
      left = Math.max(12, rect.right - width);
    }
    if (left < 12) left = 12;

    const top = openUpward ? rect.top - 6 : rect.bottom + 6;
    setCoords({ top, left, width, openUpward });
  };

  useEffect(() => {
    if (!open) return;
    computeCoords();

    const idx = Math.max(
      0,
      filteredOptions.findIndex((o) => o.value === value)
    );
    setHighlightIndex(idx);

    const frame = requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });

    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    const handleReposition = () => computeCoords();

    document.addEventListener("mousedown", handleOutsideClick);
    window.addEventListener("resize", handleReposition);
    window.addEventListener("scroll", handleReposition, true);

    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("mousedown", handleOutsideClick);
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) {
      setQuery("");
    }
  }, [open]);

  useEffect(() => {
    setHighlightIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    optionRefs.current[highlightIndex]?.scrollIntoView({
      block: "nearest",
    });
  }, [highlightIndex, open]);

  const handleSelect = (val: string) => {
    onChange(val);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightIndex((i) =>
        filteredOptions.length === 0 ? 0 : (i + 1) % filteredOptions.length
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightIndex((i) =>
        filteredOptions.length === 0
          ? 0
          : (i - 1 + filteredOptions.length) % filteredOptions.length
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = filteredOptions[highlightIndex];
      if (target) {
        handleSelect(target.value);
      }
    }
  };

  const triggerContent =
    variant === "phone-prefix" ? (
      <span className="flex items-center gap-1 whitespace-nowrap">
        {selectedOption?.badge && (
          <span className="text-sm leading-none">{selectedOption.badge}</span>
        )}
        <span className="font-semibold text-zinc-100 tabular-nums">
          {selectedOption?.meta || selectedOption?.value || value}
        </span>
      </span>
    ) : (
      <span
        className={`truncate ${
          selectedOption ? "text-zinc-50 font-medium" : "text-zinc-400"
        }`}
      >
        {selectedOption ? (
          <span className="inline-flex items-center gap-1.5 truncate">
            {selectedOption.badge && (
              <span className="text-sm leading-none shrink-0">
                {selectedOption.badge}
              </span>
            )}
            <span className="truncate">{selectedOption.label}</span>
          </span>
        ) : (
          placeholder
        )}
      </span>
    );

  const triggerClass =
    variant === "phone-prefix"
      ? `flex items-center justify-between gap-1 bg-zinc-800 hover:bg-[#161616] border-r border-zinc-800 pl-3 pr-2 py-2 text-xs outline-none shrink-0 cursor-pointer transition ${
          open ? "bg-[#161616] text-[#d2f55a]" : ""
        }`
      : `w-full flex items-center justify-between gap-1.5 rounded-full border bg-zinc-900 px-3 py-2 text-xs sm:text-sm outline-none transition ${
          disabled
            ? "border-zinc-800 bg-zinc-800 text-zinc-400 cursor-not-allowed"
            : open
            ? "border-[#c8f031] ring-2 ring-[#c8f031]/35 cursor-pointer"
            : "border-zinc-800 hover:border-zinc-700 cursor-pointer"
        }`;

  const menu =
    open && coords && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={menuRef}
            onKeyDown={handleKeyDown}
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              width: coords.width,
              transform: coords.openUpward ? "translateY(-100%)" : undefined,
              zIndex: 9999,
            }}
            className="rounded-2xl border border-zinc-800/90 bg-zinc-900/95 backdrop-blur-md shadow-[0_20px_50px_-12px_rgba(19,19,19,0.22)] ring-1 ring-black/5 overflow-hidden animate-in fade-in duration-100"
          >
            {/* Search Box */}
            <div className="p-2 border-b border-zinc-800 bg-zinc-800/70">
              <div className="relative flex items-center">
                <svg
                  className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 pointer-events-none"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M21 21l-4.35-4.35M10.5 18a7.5 7.5 0 100-15 7.5 7.5 0 000 15z"
                  />
                </svg>
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900 pl-8 pr-7 py-1.5 text-xs text-zinc-50 placeholder:text-zinc-400 outline-none focus:border-[#c8f031] focus:ring-2 focus:ring-[#c8f031]/25 transition"
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      searchInputRef.current?.focus();
                    }}
                    aria-label="Clear search"
                    className="absolute right-2 text-zinc-400 hover:text-zinc-200 p-0.5 cursor-pointer"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                ) : (
                  <span className="absolute right-2 text-[10px] font-medium text-zinc-400 tabular-nums pointer-events-none">
                    {filteredOptions.length}
                  </span>
                )}
              </div>
            </div>

            {/* Options List */}
            <div
              id={listboxId}
              role="listbox"
              aria-label={ariaLabel}
              className="max-h-52 overflow-y-auto p-1.5 space-y-0.5 [scrollbar-width:thin] [scrollbar-color:#d4d4d8_transparent]"
            >
              {filteredOptions.length === 0 ? (
                <div className="px-3 py-5 text-center text-xs text-zinc-400">
                  {emptyText}
                </div>
              ) : (
                filteredOptions.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isHighlighted = idx === highlightIndex;

                  return (
                    <button
                      key={`${opt.value}-${opt.label}`}
                      ref={(el) => {
                        optionRefs.current[idx] = el;
                      }}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setHighlightIndex(idx)}
                      onClick={() => handleSelect(opt.value)}
                      className={`w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs transition cursor-pointer ${
                        isSelected
                          ? "bg-[#161616] text-[#d2f55a] font-semibold"
                          : isHighlighted
                          ? "bg-zinc-800 text-zinc-50"
                          : "text-zinc-200 hover:bg-zinc-800"
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        {opt.badge && (
                          <span className="text-sm leading-none shrink-0">
                            {opt.badge}
                          </span>
                        )}
                        <span className="truncate">{opt.label}</span>
                      </span>

                      <span className="flex items-center gap-1.5 shrink-0">
                        {opt.meta && (
                          <span
                            className={`font-mono text-[11px] px-1.5 py-0.5 rounded-md tabular-nums ${
                              isSelected
                                ? "bg-[#272727] text-[#d2f55a]"
                                : "bg-zinc-800 text-zinc-500"
                            }`}
                          >
                            {opt.meta}
                          </span>
                        )}
                        {isSelected && (
                          <svg
                            className="w-3.5 h-3.5 text-[#d2f55a]"
                            fill="none"
                            stroke="currentColor"
                            viewBox="0 0 24 24"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth="2.4"
                              d="M5 13l4 4L19 7"
                            />
                          </svg>
                        )}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        onClick={() => {
          if (!disabled) setOpen((v) => !v);
        }}
        onKeyDown={handleKeyDown}
        className={triggerClass}
      >
        {triggerContent}
        <svg
          className={`w-3.5 h-3.5 shrink-0 text-zinc-400 transition-transform duration-150 ${
            open ? "rotate-180 text-[#e3f98a]" : ""
          }`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            d="M19 9l-7 7-7-7"
          />
        </svg>
      </button>
      {menu}
    </>
  );
}
