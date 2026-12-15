CREATE TABLE "membership_entries" (
  "id" TEXT PRIMARY KEY,
  "subscriptionId" TEXT NOT NULL,
  "requestId" TEXT NOT NULL UNIQUE,
  "kind" TEXT NOT NULL CHECK ("kind" IN ('charge','offer','payment','reverse')),
  "amount" INTEGER NOT NULL CHECK ("amount" > 0),
  "reference" TEXT UNIQUE,
  "target" TEXT UNIQUE REFERENCES "membership_entries"("id"),
  "reason" TEXT NOT NULL,
  "actor" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (("kind" = 'reverse') = ("target" IS NOT NULL)),
  CHECK (("kind" = 'payment') = ("reference" IS NOT NULL))
);
CREATE INDEX "membership_entries_subscriptionId_createdAt_idx"
  ON "membership_entries" ("subscriptionId", "createdAt");
