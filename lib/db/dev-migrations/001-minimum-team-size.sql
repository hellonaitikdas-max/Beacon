-- Development task-merge reconciliation only. Never run from app startup or a
-- production build. Replit's Publish flow owns managed production schema changes.
BEGIN;
ALTER TABLE events ADD COLUMN IF NOT EXISTS min_team_size integer;

-- Preserve pre-feature team registrations. Individual events retain NULL.
UPDATE events SET min_team_size = 1
WHERE participation_type = 'team' AND min_team_size IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'events'::regclass AND conname = 'event_min_team_size_valid'
  ) THEN
    ALTER TABLE events ADD CONSTRAINT event_min_team_size_valid CHECK (
      (participation_type = 'individual' AND min_team_size IS NULL)
      OR (participation_type = 'team' AND min_team_size IS NOT NULL
          AND min_team_size BETWEEN 1 AND max_team_size)
    );
  END IF;
END $$;
COMMIT;
