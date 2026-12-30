-- ═══════════════════════════════════════════════════════════════════════════════
-- Startnook — fresh database.  ONE script: wipes the old Startnook tables and builds the new ones.
--
--   !! THIS DELETES EVERY ROW IN THE OLD Startnook TABLES (notes, tasks, users profile, payments...). !!
--   Sign-in accounts themselves (Supabase Auth) are kept. Export anything you want to keep first.
--
-- How: Supabase dashboard -> SQL Editor -> paste this whole file -> Run.
-- After it: run 08, 09 and 10 from this folder, deploy the functions and enable the Google provider. See ../ADMIN.md.
--
-- What the app stores (everything is tied to the signed-in user and deleted with them):
--   users                   profile of each account (email, name, picture)
--   notes / note_folders    notes (full formatted text) and their folders
--   todos                   tasks and subtasks
--   custom_search_engines   the user's own search engines
--   user_data               one row per setting that follows the user: shortcuts + groups, preferences,
--                           wallpaper choice, pinned notes, timer lengths and log, ...
--   app_settings            2 numbers you control (limits); read-only for the app
-- Rules everywhere: row-level security (a user sees and changes only their own rows), real deletes only
-- (no deleted_at columns), and NO "updated_at" triggers - the app stamps updated_at itself so the newest
-- edit wins when two devices sync.
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─── 1. Remove the old Startnook tables, functions and triggers ─────────────────────
DROP TRIGGER  IF EXISTS on_auth_user_created ON auth.users;
DROP TABLE IF EXISTS public.user_data, public.custom_search_engines, public.notes, public.note_folders, public.todos,
                     public.pomodoro_sessions, public.user_settings, public.payments, public.subscriptions,
                     public.error_logs, public.auth_settings, public.app_settings, public.users CASCADE;
DROP FUNCTION IF EXISTS public.handle_new_user() CASCADE;
DROP FUNCTION IF EXISTS public.is_admin() CASCADE;
DROP FUNCTION IF EXISTS public.soft_delete(TEXT, UUID) CASCADE;
DROP FUNCTION IF EXISTS public.restore_deleted(TEXT, UUID) CASCADE;
DROP FUNCTION IF EXISTS public.purge_soft_deleted(TEXT, INT) CASCADE;
DROP FUNCTION IF EXISTS public.set_updated_at() CASCADE;

-- ─── 2. users: one profile row per account ────────────────────────────────────────
CREATE TABLE public.users (
  id           UUID        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email        TEXT        NOT NULL,
  display_name TEXT,
  avatar_url   TEXT,
  is_admin     BOOLEAN     NOT NULL DEFAULT FALSE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Every new sign-up gets a profile automatically
CREATE FUNCTION public.handle_new_user() RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.users (id, email, display_name, avatar_url)
  VALUES (NEW.id, COALESCE(NEW.email, ''), COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name'), NEW.raw_user_meta_data->>'avatar_url')
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Accounts that already exist get their profile now
INSERT INTO public.users (id, email, display_name, avatar_url)
SELECT id, COALESCE(email, ''), COALESCE(raw_user_meta_data->>'full_name', raw_user_meta_data->>'name'), raw_user_meta_data->>'avatar_url'
FROM auth.users ON CONFLICT (id) DO NOTHING;

-- ─── 3. note_folders, notes ───────────────────────────────────────────────────────
CREATE TABLE public.note_folders (
  id         UUID        PRIMARY KEY,
  user_id    UUID        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name       TEXT        NOT NULL DEFAULT 'New Folder',
  icon       TEXT        NOT NULL DEFAULT 'folder',
  position   INTEGER     NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.notes (
  id           UUID        PRIMARY KEY,
  user_id      UUID        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  folder_id    UUID        REFERENCES public.note_folders(id) ON DELETE SET NULL,
  title        TEXT        NOT NULL DEFAULT 'Untitled',
  content_html TEXT        NOT NULL DEFAULT '' CHECK (char_length(content_html) <= 2000000),
  position     INTEGER     NOT NULL DEFAULT 0,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── 4. todos (tasks + subtasks) ──────────────────────────────────────────────────
CREATE TABLE public.todos (
  id         UUID        PRIMARY KEY,
  user_id    UUID        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  parent_id  UUID        REFERENCES public.todos(id) ON DELETE CASCADE,
  title      TEXT        NOT NULL,
  is_done    BOOLEAN     NOT NULL DEFAULT FALSE,
  priority   INTEGER     NOT NULL DEFAULT 0,
  tag_name   TEXT,
  tag_color  TEXT,
  due_date   TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── 5. custom_search_engines ─────────────────────────────────────────────────────
CREATE TABLE public.custom_search_engines (
  id         UUID        PRIMARY KEY,
  user_id    UUID        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name       TEXT        NOT NULL,
  search_url TEXT        NOT NULL,
  icon       TEXT        NOT NULL DEFAULT '',
  position   INTEGER     NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── 6. user_data: settings that follow the user ──────────────────────────────────
CREATE TABLE public.user_data (
  user_id    UUID        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  key        TEXT        NOT NULL CHECK (char_length(key) <= 64),
  value      JSONB,                                   -- null = the user cleared it
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, key),
  CONSTRAINT user_data_size CHECK (pg_column_size(value) < 262144)
);

-- ─── 7. app_settings: the limits you control, one row each (key / value) ──────────
CREATE TABLE public.app_settings (
  key         TEXT        PRIMARY KEY,
  value       TEXT        NOT NULL DEFAULT '',
  description TEXT,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO public.app_settings (key, value, description) VALUES
  ('max_custom_engines', '10', 'How many search engines a user can add'),
  ('max_pinned_engines', '3',  'How many engines a user can pin under the search bar'),
  ('max_top_links',      '10', 'How many shortcuts a user can add to the top bar');

-- ─── 8. Row-level security: each user reaches only their own rows ─────────────────
ALTER TABLE public.users                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.note_folders          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notes                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.todos                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_search_engines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_data             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings          ENABLE ROW LEVEL SECURITY;

-- users: read and edit your own profile (cannot make yourself admin)
CREATE POLICY users_select ON public.users FOR SELECT USING (auth.uid() = id);
CREATE POLICY users_update ON public.users FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id AND is_admin = FALSE);

-- the five data tables: select / insert / update / delete own rows
CREATE POLICY folders_select ON public.note_folders FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY folders_insert ON public.note_folders FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY folders_update ON public.note_folders FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY folders_delete ON public.note_folders FOR DELETE USING (auth.uid() = user_id);

CREATE POLICY notes_select ON public.notes FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY notes_insert ON public.notes FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY notes_update ON public.notes FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY notes_delete ON public.notes FOR DELETE USING (auth.uid() = user_id);

CREATE POLICY todos_select ON public.todos FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY todos_insert ON public.todos FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY todos_update ON public.todos FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY todos_delete ON public.todos FOR DELETE USING (auth.uid() = user_id);

CREATE POLICY engines_select ON public.custom_search_engines FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY engines_insert ON public.custom_search_engines FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY engines_update ON public.custom_search_engines FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY engines_delete ON public.custom_search_engines FOR DELETE USING (auth.uid() = user_id);

CREATE POLICY user_data_select ON public.user_data FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY user_data_insert ON public.user_data FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY user_data_update ON public.user_data FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY user_data_delete ON public.user_data FOR DELETE USING (auth.uid() = user_id);

-- app_settings: everyone signed in can read; only you (dashboard / service role) can change it
CREATE POLICY app_settings_read ON public.app_settings FOR SELECT USING (TRUE);

-- ─── 9. Indexes ───────────────────────────────────────────────────────────────────
CREATE INDEX idx_notes_user          ON public.notes (user_id, position);
CREATE INDEX idx_notes_folder        ON public.notes (folder_id);
CREATE INDEX idx_folders_user        ON public.note_folders (user_id, position);
CREATE INDEX idx_todos_user          ON public.todos (user_id, created_at);
CREATE INDEX idx_todos_parent        ON public.todos (parent_id);
CREATE INDEX idx_engines_user        ON public.custom_search_engines (user_id, position);

-- Make the API notice the new tables right away (otherwise it can answer 'table not found' for a minute or two)
NOTIFY pgrst, 'reload schema';

-- Done. Row counts to check everything exists:
SELECT 'users' AS "table", COUNT(*) FROM public.users
UNION ALL SELECT 'notes', COUNT(*) FROM public.notes
UNION ALL SELECT 'note_folders', COUNT(*) FROM public.note_folders
UNION ALL SELECT 'todos', COUNT(*) FROM public.todos
UNION ALL SELECT 'custom_search_engines', COUNT(*) FROM public.custom_search_engines
UNION ALL SELECT 'user_data', COUNT(*) FROM public.user_data
UNION ALL SELECT 'app_settings', COUNT(*) FROM public.app_settings;
