-- Track exact timestamp when kitchen member clicks "Start Prep" (PREPARING)
ALTER TABLE kitchen_tickets ADD COLUMN prep_started_at TEXT;

-- Backfill any tickets already actively preparing so existing countdowns remain accurate
UPDATE kitchen_tickets
SET prep_started_at = datetime('now', '-' || elapsed_minutes || ' minutes')
WHERE status = 'PREPARING' AND prep_started_at IS NULL;
