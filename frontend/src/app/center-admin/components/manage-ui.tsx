// Shared building blocks for the Manage screens.
import type { ReactNode } from "react";

export function PageHead({ title, hint, children }: { title: string; hint: string; children?: ReactNode }) {
  return (
    <header className="mg-head">
      <div>
        <h1>{title}</h1>
        <p>{hint}</p>
      </div>
      {children}
    </header>
  );
}

export function Card({ title, hint, action, className = "", children }: { title: string; hint?: string; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={`mg-card ${className}`}>
      <div className="mg-card-head">
        <div>
          <h2>{title}</h2>
          {hint && <p>{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Field({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <label className={wide ? "mg-field is-wide" : "mg-field"}>
      <span>{label}</span>
      {children}
    </label>
  );
}

export function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: "good" | "warn" | "bad" }) {
  return (
    <div className="mg-stat" data-tone={tone}>
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="mg-empty">{children}</p>;
}
