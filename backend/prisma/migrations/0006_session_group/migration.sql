-- Players on several stations who pay together. One optional column; existing rows stay as they are.
ALTER TABLE "sessions" ADD COLUMN IF NOT EXISTS "group_name" TEXT;
