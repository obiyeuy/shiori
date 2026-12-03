CREATE TABLE clippings (
  id uuid PRIMARY KEY,
  canonical_url text NOT NULL UNIQUE,
  source_url text NOT NULL,
  source_host text NOT NULL,
  title text NOT NULL,
  author text NOT NULL DEFAULT '',
  mode text NOT NULL DEFAULT 'author' CHECK (mode IN ('author','main','selected','all')),
  selection jsonb NOT NULL DEFAULT '[]',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','capturing','saved','partial','failed')),
  collection text NOT NULL DEFAULT '',
  tags jsonb NOT NULL DEFAULT '[]',
  notes text NOT NULL DEFAULT '',
  archived boolean NOT NULL DEFAULT false,
  current_version_id uuid,
  capture_token uuid,
  capture_started_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE clipping_versions (
  id uuid PRIMARY KEY,
  clipping_id uuid NOT NULL REFERENCES clippings(id),
  title text NOT NULL,
  author text NOT NULL,
  body_markdown text NOT NULL,
  body_text text NOT NULL,
  raw_snapshot jsonb NOT NULL,
  manifest jsonb NOT NULL,
  content_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (clipping_id,id)
);
ALTER TABLE clippings ADD CONSTRAINT clipping_current_version
  FOREIGN KEY(id,current_version_id) REFERENCES clipping_versions(clipping_id,id) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX clippings_updated ON clippings(updated_at DESC,id);
CREATE INDEX clipping_version_history ON clipping_versions(clipping_id,created_at DESC,id);
CREATE FUNCTION protect_clipping_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'clipping versions are immutable';
END;
$$;
CREATE TRIGGER clipping_versions_immutable BEFORE UPDATE OR DELETE ON clipping_versions
  FOR EACH ROW EXECUTE FUNCTION protect_clipping_version();
