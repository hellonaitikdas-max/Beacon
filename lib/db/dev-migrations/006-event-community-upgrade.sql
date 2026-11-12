BEGIN;
CREATE TABLE IF NOT EXISTS venues (
  id serial PRIMARY KEY, institution_id integer NOT NULL REFERENCES institutions(id),
  name text NOT NULL, name_key text NOT NULL, active boolean NOT NULL DEFAULT true,
  CONSTRAINT venue_id_tenant_unique UNIQUE(id,institution_id),
  CONSTRAINT venue_name_tenant_unique UNIQUE(institution_id,name_key),
  CONSTRAINT venue_name_valid CHECK(length(trim(name)) BETWEEN 2 AND 120)
);
ALTER TABLE events ADD COLUMN IF NOT EXISTS venue_id integer;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='events'::regclass AND conname='event_venue_tenant_fk') THEN
    ALTER TABLE events ADD CONSTRAINT event_venue_tenant_fk FOREIGN KEY(venue_id,institution_id) REFERENCES venues(id,institution_id);
  END IF;
END $$;
-- Exact normalized legacy text is preserved as its own managed venue, never
-- guessed to be a different room. Existing overlaps are deliberately not deleted.
INSERT INTO venues(institution_id,name,name_key)
SELECT institution_id, min(trim(venue)), lower(regexp_replace(trim(venue), '\s+', ' ', 'g'))
FROM events WHERE length(trim(venue)) BETWEEN 2 AND 120
GROUP BY institution_id,lower(regexp_replace(trim(venue), '\s+', ' ', 'g'))
ON CONFLICT DO NOTHING;
UPDATE events e SET venue_id=v.id FROM venues v
WHERE e.venue_id IS NULL AND v.institution_id=e.institution_id
AND v.name_key=lower(regexp_replace(trim(e.venue), '\s+', ' ', 'g'));
INSERT INTO venues(institution_id,name,name_key)
SELECT i.id, x.name, lower(x.name) FROM institutions i CROSS JOIN (
  SELECT block||floor::text||lpad(room::text,2,'0') AS name
  FROM unnest(ARRAY['A','B','C']) block CROSS JOIN generate_series(1,5) floor CROSS JOIN generate_series(1,5) room
  UNION ALL SELECT unnest(ARRAY['Auditorium','Mini Auditorium','Bosch Room','Robotics Lab','Atrium'])
) x ON CONFLICT DO NOTHING;
ALTER TABLE events DROP CONSTRAINT IF EXISTS event_team_size_valid;
ALTER TABLE events ADD CONSTRAINT event_team_size_valid CHECK(
 (participation_type IN ('individual','volunteer') AND max_team_size IS NULL)
 OR (participation_type='team' AND max_team_size BETWEEN 2 AND 100 AND max_team_size IS NOT NULL));
ALTER TABLE events DROP CONSTRAINT IF EXISTS event_min_team_size_valid;
ALTER TABLE events ADD CONSTRAINT event_min_team_size_valid CHECK(
 (participation_type IN ('individual','volunteer') AND min_team_size IS NULL)
 OR (participation_type='team' AND min_team_size BETWEEN 1 AND max_team_size AND min_team_size IS NOT NULL));
CREATE TABLE IF NOT EXISTS directory_sections (
 id serial PRIMARY KEY, institution_id integer NOT NULL REFERENCES institutions(id),
 name text NOT NULL, parent_id integer,
 CONSTRAINT section_id_tenant_unique UNIQUE(id,institution_id),
 CONSTRAINT section_parent_tenant_fk FOREIGN KEY(parent_id,institution_id) REFERENCES directory_sections(id,institution_id)
);
ALTER TABLE campus_groups ADD COLUMN IF NOT EXISTS section_id integer;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='campus_groups'::regclass AND conname='group_section_tenant_fk') THEN
  ALTER TABLE campus_groups ADD CONSTRAINT group_section_tenant_fk FOREIGN KEY(section_id,institution_id) REFERENCES directory_sections(id,institution_id);
 END IF;
END $$;
CREATE TABLE IF NOT EXISTS event_contacts (
 id serial PRIMARY KEY, institution_id integer NOT NULL REFERENCES institutions(id),
 event_id integer NOT NULL, member_id integer NOT NULL, status text NOT NULL DEFAULT 'pending',
 CONSTRAINT contact_event_member_unique UNIQUE(institution_id,event_id,member_id),
 CONSTRAINT contact_event_tenant_fk FOREIGN KEY(event_id,institution_id) REFERENCES events(id,institution_id) ON DELETE CASCADE,
 CONSTRAINT contact_member_tenant_fk FOREIGN KEY(member_id,institution_id) REFERENCES members(id,institution_id),
 CONSTRAINT contact_status_valid CHECK(status IN ('pending','accepted','declined'))
);
ALTER TABLE external_events ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '';
ALTER TABLE external_events ADD COLUMN IF NOT EXISTS location text NOT NULL DEFAULT '';
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notification_kind_valid;
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notification_kind_supported;
-- Keep the complete supported set on repeat reconciliation. The new constraint
-- name also makes the expanded rule visible to the publish-time schema diff.
ALTER TABLE notifications ADD CONSTRAINT notification_kind_supported CHECK(kind IN (
 'event_status','team_join_request','team_application_accepted','external_team_created','poc_invitation','poc_response',
 'travel_match','travel_link_request'));
CREATE TABLE IF NOT EXISTS sample_records (
 id serial PRIMARY KEY, institution_id integer NOT NULL REFERENCES institutions(id),
 table_name text NOT NULL, record_id integer NOT NULL, snapshot jsonb NOT NULL,
 CONSTRAINT sample_record_unique UNIQUE(institution_id,table_name,record_id)
);
COMMIT;
