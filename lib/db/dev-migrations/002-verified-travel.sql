-- Development post-merge additions only; production schema remains owned by Publish.
BEGIN;
CREATE TABLE IF NOT EXISTS travel_routes (
  id serial PRIMARY KEY,
  institution_id integer NOT NULL REFERENCES institutions(id),
  creator_id integer NOT NULL,
  origin text NOT NULL,
  destination text NOT NULL,
  destination_key text NOT NULL,
  travel_date date NOT NULL,
  travel_time text NOT NULL,
  type text NOT NULL,
  seats_available integer NOT NULL,
  budget_paise integer NOT NULL,
  event_id integer,
  external_event_key text,
  external_event_name text,
  external_event_date date,
  external_event_link text,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT travel_route_id_tenant_unique UNIQUE(id, institution_id),
  CONSTRAINT travel_route_creator_tenant_fk FOREIGN KEY(creator_id,institution_id) REFERENCES members(id,institution_id),
  CONSTRAINT travel_route_event_tenant_fk FOREIGN KEY(event_id,institution_id) REFERENCES events(id,institution_id),
  CONSTRAINT travel_route_kind_valid CHECK(type IN ('ride_needed','ride_offered')),
  CONSTRAINT travel_route_seats_valid CHECK(seats_available BETWEEN 1 AND 100),
  CONSTRAINT travel_route_budget_valid CHECK(budget_paise BETWEEN 0 AND 100000000),
  CONSTRAINT travel_route_time_valid CHECK(travel_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  CONSTRAINT travel_route_version_valid CHECK(version > 0),
  CONSTRAINT travel_route_places_valid CHECK(length(trim(origin)) BETWEEN 2 AND 200 AND length(trim(destination)) BETWEEN 2 AND 200 AND length(destination_key) > 0),
  CONSTRAINT travel_route_event_valid CHECK (
    (external_event_key IS NULL AND external_event_name IS NULL AND external_event_date IS NULL AND external_event_link IS NULL)
    OR (event_id IS NULL AND external_event_key IS NOT NULL AND external_event_name IS NOT NULL AND external_event_date IS NOT NULL AND external_event_link IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS travel_route_tenant_match_idx ON travel_routes(institution_id,destination_key,travel_date,travel_time);
-- Older development databases may have teams.id as the only unique key. The
-- composite key is still unique because id is a primary key, and is required
-- by the tenant-scoped foreign key below.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'teams'::regclass AND conname = 'team_id_institution_unique'
  ) THEN
    ALTER TABLE teams
      ADD CONSTRAINT team_id_institution_unique UNIQUE (id, institution_id);
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS travel_team_links (
  institution_id integer NOT NULL REFERENCES institutions(id),
  route_id integer NOT NULL,
  team_id integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT travel_team_link_pk PRIMARY KEY(institution_id,route_id,team_id),
  CONSTRAINT travel_link_route_tenant_fk FOREIGN KEY(route_id,institution_id) REFERENCES travel_routes(id,institution_id) ON DELETE CASCADE,
  CONSTRAINT travel_link_team_tenant_fk FOREIGN KEY(team_id,institution_id) REFERENCES teams(id,institution_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS travel_team_link_tenant_team_idx ON travel_team_links(institution_id,team_id);
COMMIT;
