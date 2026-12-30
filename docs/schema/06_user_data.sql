-- ═══════════════════════════════════════════════════════════════════
-- Startnook — user_data: one row per setting that follows the user across devices
-- (shortcuts, preferences, wallpaper choice, pinned notes, ...). Notes, folders, tasks and
-- search engines keep their own tables. Run once in the Supabase SQL editor.
-- ═══════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.user_data (
  user_id    UUID        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  key        TEXT        NOT NULL CHECK (char_length(key) <= 64),
  value      JSONB,                                           -- null = the user cleared it
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, key),
  CONSTRAINT user_data_size CHECK (pg_column_size(value) < 262144)
);

ALTER TABLE public.user_data ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_data_select" ON public.user_data;
DROP POLICY IF EXISTS "user_data_insert" ON public.user_data;
DROP POLICY IF EXISTS "user_data_update" ON public.user_data;
DROP POLICY IF EXISTS "user_data_delete" ON public.user_data;

CREATE POLICY "user_data_select" ON public.user_data FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "user_data_insert" ON public.user_data FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "user_data_update" ON public.user_data FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "user_data_delete" ON public.user_data FOR DELETE USING (auth.uid() = user_id);

-- Folders: the app now also updates and pulls them
DROP POLICY IF EXISTS "folders_updaters_update_e_own" ON public.note_folders;
CREATE POLICY "foldown" ON public.note_folders FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Custom search engines: the app can now edit them
DROP POLICY IF EXISTS "cse_update" ON public.custom_search_engines;
CREATE POLICY "cse_update" ON public.custom_search_engines FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS idx_user_data_user ON public.user_data (user_id);
