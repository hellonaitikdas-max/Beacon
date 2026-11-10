BEGIN;
CREATE TABLE IF NOT EXISTS chat_messages (
  id serial PRIMARY KEY,
  institution_id integer NOT NULL REFERENCES institutions(id),
  author_id integer NOT NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chat_author_tenant_fk FOREIGN KEY (author_id, institution_id) REFERENCES members(id, institution_id),
  CONSTRAINT chat_body_valid CHECK (length(trim(body)) BETWEEN 1 AND 2000)
);
CREATE INDEX IF NOT EXISTS chat_messages_tenant_id_idx ON chat_messages(institution_id, id);
CREATE TABLE IF NOT EXISTS campus_groups (
  id serial PRIMARY KEY,
  institution_id integer NOT NULL REFERENCES institutions(id),
  submitted_by integer NOT NULL,
  name text NOT NULL,
  category text NOT NULL,
  description text NOT NULL,
  invite_url text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  reviewed_by integer,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT campus_group_submitter_tenant_fk FOREIGN KEY (submitted_by, institution_id) REFERENCES members(id, institution_id),
  CONSTRAINT campus_group_reviewer_tenant_fk FOREIGN KEY (reviewed_by, institution_id) REFERENCES members(id, institution_id),
  CONSTRAINT campus_group_category_valid CHECK (category IN ('club', 'hostel', 'academic', 'other')),
  CONSTRAINT campus_group_status_valid CHECK (status IN ('pending', 'approved', 'rejected')),
  CONSTRAINT campus_group_text_valid CHECK (length(trim(name)) BETWEEN 2 AND 120 AND length(description) <= 500),
  CONSTRAINT campus_group_link_valid CHECK (invite_url ~ '^https://chat[.]whatsapp[.]com/[A-Za-z0-9]{22}$'),
  CONSTRAINT campus_group_review_valid CHECK (
    (status = 'pending' AND reviewed_by IS NULL AND reviewed_at IS NULL) OR
    (status <> 'pending' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS campus_groups_tenant_status_idx ON campus_groups(institution_id, status);
COMMIT;
