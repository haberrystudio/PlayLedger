"use client";

import { useLayoutEffect, useRef } from "react";

/** A money figure that runs quickly to its new value. Screen readers and reduced-motion users get the final value at once. */
export function CountUp({ value, format }: { value: number; format: (n: number) => string }) {
  const node = useRef<HTMLSpanElement>(null);
  const shown = useRef(0);
  const write = useRef(format);

  useLayoutEffect(() => {
    write.current = format;
  });

  useLayoutEffect(() => {
    const el = node.current;
    if (!el) return;
    const from = shown.current;
    const settle = () => {
      shown.current = value;
      el.textContent = write.current(value);
    };
    if (from === value || document.hidden || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      settle();
      return;
    }
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / 500));
      if (t === 1) return settle();
      shown.current = from + (value - from) * (1 - Math.pow(1 - t, 3));
      el.textContent = write.current(shown.current);
      frame = requestAnimationFrame(step);
    };
    step(start);
    // If frames stop (tab in the background), the true figure must still end up on screen.
    const fallback = window.setTimeout(() => {
      cancelAnimationFrame(frame);
      settle();
    }, 700);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(fallback);
    };
  }, [value]);

  return (
    <>
      <span ref={node} aria-hidden="true">
        {format(value)}
      </span>
      <span className="sr-only">{format(value)}</span>
    </>
  );
}
