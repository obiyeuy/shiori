-- Indexes for the hottest public read paths. Additive only; no data is changed.
-- Card update timestamps and the updates feed filter publication events per content and kind.
CREATE INDEX IF NOT EXISTS publication_events_content_kind ON publication_events(content_id, kind, created_at DESC);
-- Detail pages look up public content by (type, slug); listings and neighbours filter by type.
CREATE INDEX IF NOT EXISTS public_content_type_slug ON public_content(type, slug);
-- The primary key is (version_id, tag_id), which cannot serve tag-first lookups (tag pages, related items).
CREATE INDEX IF NOT EXISTS version_tags_tag ON version_tags(tag_id, version_id);
