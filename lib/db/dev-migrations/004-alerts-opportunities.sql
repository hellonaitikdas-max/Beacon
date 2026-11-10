BEGIN;

ALTER TABLE members
  ADD COLUMN IF NOT EXISTS skills text NOT NULL DEFAULT '';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'member_skills_length_valid' AND conrelid = 'members'::regclass
  ) THEN
    ALTER TABLE members ADD CONSTRAINT member_skills_length_valid
      CHECK (length(skills) <= 1000);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS notifications (
  id serial PRIMARY KEY,
  institution_id integer NOT NULL REFERENCES institutions(id),
  recipient_id integer NOT NULL,
  kind text NOT NULL,
  source_key text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  href text NOT NULL,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notification_recipient_tenant_fk
    FOREIGN KEY (recipient_id, institution_id)
    REFERENCES members(id, institution_id) ON DELETE CASCADE,
  CONSTRAINT notification_source_unique UNIQUE (institution_id, recipient_id, source_key),
  CONSTRAINT notification_kind_valid
    CHECK (kind IN ('event_status','team_join_request','team_application_accepted')),
  CONSTRAINT notification_text_valid
    CHECK (
      length(trim(title)) BETWEEN 1 AND 180 AND
      length(trim(body)) BETWEEN 1 AND 500 AND
      href LIKE '/workspace/%'
    )
);

CREATE INDEX IF NOT EXISTS notification_inbox_idx
  ON notifications(institution_id, recipient_id, created_at DESC);
COMMIT;
