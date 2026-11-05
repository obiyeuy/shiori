-- Preserve existing series and history; allow independent group memberships.
ALTER TABLE tags ADD COLUMN deleted_at timestamptz;
ALTER TABLE tags DROP CONSTRAINT tags_name_key;
CREATE UNIQUE INDEX tags_active_name ON tags(name) WHERE deleted_at IS NULL;
ALTER TABLE series ADD COLUMN kind text NOT NULL DEFAULT 'series' CHECK (kind IN ('series','collection'));
ALTER TABLE series ADD COLUMN sort_order text NOT NULL DEFAULT 'manual' CHECK (sort_order IN ('manual','newest'));
ALTER TABLE series DROP CONSTRAINT series_name_key;
ALTER TABLE series ADD CONSTRAINT series_kind_name_key UNIQUE(kind,name);
ALTER TABLE series_members DROP CONSTRAINT series_members_pkey;
ALTER TABLE series_members ADD PRIMARY KEY(series_id,content_id);
CREATE INDEX series_members_content ON series_members(content_id);
