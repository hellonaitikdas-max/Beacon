-- Development post-merge additions only; production schema remains owned by Publish.
-- Migration 002 adds teams(id, institution_id), the referenced tenant key.
BEGIN;

-- External-event teams do not reference an institution-owned event. Relax the
-- legacy requirement without changing any existing team or registration.
ALTER TABLE teams ALTER COLUMN event_id DROP NOT NULL;

CREATE TABLE IF NOT EXISTS team_positions (
  id serial PRIMARY KEY,
  institution_id integer NOT NULL REFERENCES institutions(id),
  team_id integer NOT NULL,
  role_title text NOT NULL,
  skills_required text NOT NULL DEFAULT '',
  spots_total integer NOT NULL,
  CONSTRAINT position_team_tenant_unique UNIQUE (id, team_id, institution_id),
  CONSTRAINT team_position_team_tenant_fk
    FOREIGN KEY (team_id, institution_id)
    REFERENCES teams(id, institution_id) ON DELETE CASCADE,
  CONSTRAINT position_capacity_valid CHECK (spots_total BETWEEN 1 AND 99)
);
CREATE INDEX IF NOT EXISTS team_position_institution_idx
  ON team_positions(institution_id);

CREATE TABLE IF NOT EXISTS team_join_requests (
  id serial PRIMARY KEY,
  institution_id integer NOT NULL REFERENCES institutions(id),
  team_id integer NOT NULL,
  position_id integer NOT NULL,
  applicant_id integer NOT NULL,
  message text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT team_applicant_unique UNIQUE (institution_id, team_id, applicant_id),
  CONSTRAINT team_request_position_tenant_fk
    FOREIGN KEY (position_id, team_id, institution_id)
    REFERENCES team_positions(id, team_id, institution_id) ON DELETE CASCADE,
  CONSTRAINT team_request_applicant_tenant_fk
    FOREIGN KEY (applicant_id, institution_id)
    REFERENCES members(id, institution_id),
  CONSTRAINT team_request_status_valid
    CHECK (status IN ('pending', 'accepted', 'declined'))
);
CREATE INDEX IF NOT EXISTS team_request_institution_idx
  ON team_join_requests(institution_id);

CREATE TABLE IF NOT EXISTS external_events (
  id serial PRIMARY KEY,
  institution_id integer NOT NULL REFERENCES institutions(id),
  posted_by_team_id integer NOT NULL,
  event_name text NOT NULL,
  event_date date NOT NULL,
  external_link text NOT NULL,
  is_external boolean NOT NULL DEFAULT true,
  CONSTRAINT external_team_unique UNIQUE (posted_by_team_id, institution_id),
  CONSTRAINT external_event_team_tenant_fk
    FOREIGN KEY (posted_by_team_id, institution_id)
    REFERENCES teams(id, institution_id) ON DELETE CASCADE,
  CONSTRAINT external_event_label_required CHECK (is_external = true)
);
CREATE INDEX IF NOT EXISTS external_event_institution_idx
  ON external_events(institution_id);

COMMIT;
