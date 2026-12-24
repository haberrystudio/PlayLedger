"use client";

/** − 2 +  : take one off or add one more. */
export function Stepper({ name, count, min = 0, canAdd = true, disabled, onChange }: { name: string; count: number; min?: number; canAdd?: boolean; disabled?: boolean; onChange: (by: 1 | -1) => void }) {
  return (
    <div className="stp" role="group" aria-label={name} data-on={count > 0 || undefined}>
      <button type="button" disabled={disabled || count <= min} aria-label={`Take off one ${name}`} onClick={() => onChange(-1)}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 10h10" /></svg>
      </button>
      <output aria-live="polite" aria-label={`${count} ${name}`}>{count}</output>
      <button type="button" className="stp-add" disabled={disabled || !canAdd} aria-label={`Add one ${name}`} onClick={() => onChange(1)}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 10h10M10 5v10" /></svg>
      </button>
    </div>
  );
}
