-- Money spent by a center (rent, salary, bills). New table only; nothing existing changes.
CREATE TABLE IF NOT EXISTS "expenses" (
  "id" TEXT NOT NULL,
  "venue_id" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "amount_paise" INTEGER NOT NULL,
  "note" TEXT,
  "paid_by" TEXT NOT NULL DEFAULT 'cash',
  "spent_on" DATE NOT NULL,
  "actor_email" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deleted_at" TIMESTAMPTZ(6),
  CONSTRAINT "expenses_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "expenses_venue_id_fkey" FOREIGN KEY ("venue_id") REFERENCES "venues"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "expenses_venue_day_idx" ON "expenses"("venue_id", "spent_on");
