"use client";

// Drinks, snacks and extras as picture tiles. A tile with nothing on it has one Add button;
// once something is on the bill it shows − 2 + in the same place.

import { useState } from "react";
import type { SnackLine } from "../use-snacks";
import { SnackArt } from "./snack-art";
import { Stepper } from "./stepper";
import "./snack-tiles.css";

type TileProduct = { id: string; name: string; pricePaise: number; stockQty?: number; category?: string; active?: boolean };

const GROUPS: [string, string][] = [
  ["drink", "Drinks"],
  ["snack", "Snacks"],
  ["other", "Extras"],
];
const groupOf = (p: TileProduct) => (p.category === "drink" || p.category === "snack" ? p.category : "other");
const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`;

export function SnackTiles({
  products,
  items,
  controller,
  disabled,
  small,
  onChange,
}: {
  products: TileProduct[];
  items: SnackLine[];
  controller?: { id: string; count: number; rateInr: number };
  disabled?: boolean;
  /** One row that slides sideways, for the phone sheet. */
  small?: boolean;
  onChange: (id: string, by: 1 | -1) => void;
}) {
  const [group, setGroup] = useState("all");
  const tiles = [
    ...products.filter((p) => p.active !== false).map((p) => ({
      id: p.id,
      name: p.name,
      group: groupOf(p),
      price: rupees(p.pricePaise),
      note: p.stockQty === 0 ? "None left" : p.stockQty !== undefined && p.stockQty <= 5 ? `${p.stockQty} left` : "",
      count: items.reduce((sum, i) => sum + (i.productId === p.id ? i.quantity : 0), 0),
      canAdd: p.stockQty !== 0,
      art: `${p.name} ${p.category ?? ""}`,
    })),
    ...(controller
      ? [{ id: controller.id, name: "Extra controller", group: "other", price: `${rupees(controller.rateInr * 100)} an hour`, note: "", count: controller.count, canAdd: controller.count < 8, art: "controller" }]
      : []),
  ].sort((a, b) => GROUPS.findIndex(([g]) => g === a.group) - GROUPS.findIndex(([g]) => g === b.group));
  const groups = GROUPS.filter(([g]) => tiles.some((t) => t.group === g));
  const shown = group === "all" ? tiles : tiles.filter((t) => t.group === group);

  return (
    <div className="snk" data-small={small || undefined}>
      {!small && groups.length > 1 && tiles.length > 6 && (
        <div className="snk-tabs" role="group" aria-label="Show">
          {[["all", "All"], ...groups].map(([id, label]) => (
            <button key={id} type="button" aria-pressed={group === id} onClick={() => setGroup(id)}>
              {label}
            </button>
          ))}
        </div>
      )}
      <ul>
        {shown.map((t) => (
          <li key={t.id} data-on={t.count > 0 || undefined} data-out={(!t.canAdd && t.count === 0) || undefined}>
            <SnackArt name={t.art} />
            <b title={t.name}>{t.name}</b>
            <span>
              {t.price}
              {t.note && <em>{t.note}</em>}
            </span>
            {t.count > 0 ? (
              <Stepper name={t.name} count={t.count} canAdd={t.canAdd} disabled={disabled} onChange={(by) => onChange(t.id, by)} />
            ) : (
              <button type="button" className="snk-add" disabled={disabled || !t.canAdd} aria-label={`Add ${t.name}`} onClick={() => onChange(t.id, 1)}>
                {t.canAdd ? "Add" : "Sold out"}
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
