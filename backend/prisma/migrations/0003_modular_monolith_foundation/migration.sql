-- Backward-compatible modular monolith foundation migration
BEGIN;

ALTER TABLE "organizations"
  ADD COLUMN IF NOT EXISTS "ownership_status" TEXT NOT NULL DEFAULT 'verified',
  ADD COLUMN IF NOT EXISTS "ownership_notes" TEXT;

ALTER TABLE "center_admins"
  ADD COLUMN IF NOT EXISTS "canonical_role" TEXT;

ALTER TABLE "subscriptions"
  ADD COLUMN IF NOT EXISTS "max_centers" INTEGER;

ALTER TABLE "audit_events"
  ADD COLUMN IF NOT EXISTS "org_id" TEXT,
  ADD COLUMN IF NOT EXISTS "venue_id" TEXT,
  ADD COLUMN IF NOT EXISTS "request_id" TEXT;

CREATE INDEX IF NOT EXISTS "audit_events_scope_idx"
  ON "audit_events" ("org_id", "venue_id", "created_at");

-- Enforce one active or paused session per station at the database layer
CREATE UNIQUE INDEX IF NOT EXISTS "one_active_session_per_station"
  ON "sessions" ("station_id")
  WHERE "status" IN ('active', 'paused');

-- Scoped operation idempotency records for retry-safe station & payment commands
CREATE TABLE IF NOT EXISTS "idempotency_records" (
  "id" TEXT NOT NULL,
  "scope_key" TEXT NOT NULL,
  "operation_id" TEXT NOT NULL,
  "request_hash" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'in_progress',
  "response_status" INTEGER NOT NULL DEFAULT 200,
  "response_body" JSONB,
  "actor_email" TEXT NOT NULL,
  "venue_id" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "idempotency_records_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "idempotency_scope_op_uniq"
  ON "idempotency_records" ("scope_key", "operation_id");

CREATE INDEX IF NOT EXISTS "idempotency_expiry_idx"
  ON "idempotency_records" ("expires_at");

-- Transactional outbox for reliable background processing & failure replay
CREATE TABLE IF NOT EXISTS "outbox_events" (
  "id" TEXT NOT NULL,
  "org_id" TEXT,
  "venue_id" TEXT,
  "event_type" TEXT NOT NULL,
  "aggregate_type" TEXT NOT NULL,
  "aggregate_id" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "max_attempts" INTEGER NOT NULL DEFAULT 5,
  "next_attempt_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "last_error" TEXT,
  "processed_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "outbox_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "outbox_events_poll_idx"
  ON "outbox_events" ("status", "next_attempt_at");

CREATE INDEX IF NOT EXISTS "outbox_events_scope_idx"
  ON "outbox_events" ("org_id", "venue_id", "status");

-- Backfill canonical roles non-destructively while keeping legacy wire roles intact
UPDATE "center_admins" ca
SET "canonical_role" = CASE
  WHEN ca."role" IN ('OWNER', 'CENTER_ADMIN', 'STAFF') THEN ca."role"
  WHEN ca."role" = 'manager' THEN 'CENTER_ADMIN'
  WHEN ca."role" = 'staff' THEN 'STAFF'
  WHEN ca."role" = 'center_admin' AND EXISTS (
    SELECT 1 FROM "organizations" o WHERE o."id" = ca."org_id" AND lower(o."owner_email") = lower(ca."email")
  ) THEN 'OWNER'
  ELSE 'CENTER_ADMIN'
END
WHERE ca."canonical_role" IS NULL;

-- Backfill max_centers from existing plan entitlement metadata
UPDATE "subscriptions"
SET "max_centers" = CASE
  WHEN lower("plan") LIKE '%owner%' OR lower("plan") LIKE '%enterprise%' THEN 4
  ELSE 1
END
WHERE "max_centers" IS NULL;

-- Flag ambiguous ownership records for review without breaking existing access
UPDATE "organizations" o
SET
  "ownership_status" = 'ambiguous_review',
  "ownership_notes" = 'owner_email does not match any assigned center account with OWNER/center_admin role'
WHERE NOT EXISTS (
  SELECT 1 FROM "center_admins" ca
  WHERE ca."org_id" = o."id"
    AND lower(ca."email") = lower(o."owner_email")
);

COMMIT;
