-- Optional price table by player count (paise). Empty for existing stations, so current prices and old bills are unchanged.
ALTER TABLE "stations" ADD COLUMN IF NOT EXISTS "player_price_table" JSONB;
