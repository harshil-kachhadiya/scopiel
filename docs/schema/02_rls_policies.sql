-- ═══════════════════════════════════════════════════════════════════
-- Startnook — Row Level Security (RLS) Policies
-- Enable RLS on every table, then define granular per-operation policies.
-- All SELECT policies exclude soft-deleted rows (deleted_at IS NULL).
-- ═══════════════════════════════════════════════════════════════════

-- ─── Helper: is current user admin? ─────────────────────────────────────────
-- Used in admin-only policies

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = auth.uid() AND is_admin = TRUE
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- ════════════════════════════════════════════════════
-- users
-- ════════════════════════════════════════════════════
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "users_select"    ON public.users;
DROP POLICY IF EXISTS "users_update"    ON public.users;
DROP POLICY IF EXISTS "users_admin_all" ON public.users;

-- Own row only (exclude soft-deleted)
CREATE POLICY "users_select" ON public.users
  FOR SELECT USING (auth.uid() = id AND deleted_at IS NULL);

CREATE POLICY "users_update" ON public.users
  FOR UPDATE USING (auth.uid() = id);

-- Admin can read all users
CREATE POLICY "users_admin_select" ON public.users
  FOR SELECT USING (public.is_admin());

-- ════════════════════════════════════════════════════
-- auth_settings
-- ════════════════════════════════════════════════════
ALTER TABLE public.auth_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "auth_settings_read"         ON public.auth_settings;
DROP POLICY IF EXISTS "auth_settings_admin_update" ON public.auth_settings;

-- Anyone (even unauthenticated) can read to check which methods are enabled
CREATE POLICY "auth_settings_read" ON public.auth_settings
  FOR SELECT USING (true);

-- Only admin can update
CREATE POLICY "auth_settings_admin_update" ON public.auth_settings
  FOR UPDATE USING (public.is_admin());

-- ════════════════════════════════════════════════════
-- subscriptions
-- ════════════════════════════════════════════════════
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "subscriptions_select" ON public.subscriptions;
DROP POLICY IF EXISTS "subscriptions_admin"  ON public.subscriptions;

-- User can only see own active (non-deleted) subscription
CREATE POLICY "subscriptions_select" ON public.subscriptions
  FOR SELECT USING (auth.uid() = user_id AND deleted_at IS NULL);

-- INSERT / UPDATE / DELETE: service role only (via Edge Functions / webhooks)
-- Admin can do everything
CREATE POLICY "subscriptions_admin_all" ON public.subscriptions
  FOR ALL USING (public.is_admin());

-- ════════════════════════════════════════════════════
-- payments
-- ════════════════════════════════════════════════════
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "payments_select" ON public.payments;
DROP POLICY IF EXISTS "payments_admin"  ON public.payments;

CREATE POLICY "payments_select" ON public.payments
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "payments_admin_all" ON public.payments
  FOR ALL USING (public.is_admin());

-- ════════════════════════════════════════════════════
-- user_settings
-- ════════════════════════════════════════════════════
ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "settings_select" ON public.user_settings;
DROP POLICY IF EXISTS "settings_insert" ON public.user_settings;
DROP POLICY IF EXISTS "settings_update" ON public.user_settings;
DROP POLICY IF EXISTS "settings_delete" ON public.user_settings;

CREATE POLICY "settings_select" ON public.user_settings
  FOR SELECT USING (auth.uid() = user_id AND deleted_at IS NULL);

CREATE POLICY "settings_insert" ON public.user_settings
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "settings_update" ON public.user_settings
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "settings_delete" ON public.user_settings
  FOR DELETE USING (auth.uid() = user_id);

-- ════════════════════════════════════════════════════
-- todos
-- ════════════════════════════════════════════════════
ALTER TABLE public.todos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "todos_select" ON public.todos;
DROP POLICY IF EXISTS "todos_insert" ON public.todos;
DROP POLICY IF EXISTS "todos_update" ON public.todos;
DROP POLICY IF EXISTS "todos_delete" ON public.todos;

-- SELECT excludes soft-deleted
CREATE POLICY "todos_select" ON public.todos
  FOR SELECT USING (auth.uid() = user_id AND deleted_at IS NULL);

CREATE POLICY "todos_insert" ON public.todos
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "todos_update" ON public.todos
  FOR UPDATE USING (auth.uid() = user_id);

-- Physical delete allowed but we prefer soft delete in application code
CREATE POLICY "todos_delete" ON public.todos
  FOR DELETE USING (auth.uid() = user_id);

-- ════════════════════════════════════════════════════
-- notes
-- ════════════════════════════════════════════════════
ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notes_select" ON public.notes;
DROP POLICY IF EXISTS "notes_insert" ON public.notes;
DROP POLICY IF EXISTS "notes_update" ON public.notes;
DROP POLICY IF EXISTS "notes_delete" ON public.notes;

CREATE POLICY "notes_select" ON public.notes
  FOR SELECT USING (auth.uid() = user_id AND deleted_at IS NULL);

CREATE POLICY "notes_insert" ON public.notes
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "notes_update" ON public.notes
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "notes_delete" ON public.notes
  FOR DELETE USING (auth.uid() = user_id);

-- ════════════════════════════════════════════════════
-- pomodoro_sessions
-- ════════════════════════════════════════════════════
ALTER TABLE public.pomodoro_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "pomodoro_select" ON public.pomodoro_sessions;
DROP POLICY IF EXISTS "pomodoro_insert" ON public.pomodoro_sessions;
DROP POLICY IF EXISTS "pomodoro_delete" ON public.pomodoro_sessions;
DROP POLICY IF EXISTS "pomodoro_admin"  ON public.pomodoro_sessions;

CREATE POLICY "pomodoro_select" ON public.pomodoro_sessions
  FOR SELECT USING (auth.uid() = user_id AND deleted_at IS NULL);

CREATE POLICY "pomodoro_insert" ON public.pomodoro_sessions
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "pomodoro_delete" ON public.pomodoro_sessions
  FOR DELETE USING (auth.uid() = user_id);

CREATE POLICY "pomodoro_admin_all" ON public.pomodoro_sessions
  FOR ALL USING (public.is_admin());

-- ════════════════════════════════════════════════════
-- app_settings
-- ════════════════════════════════════════════════════
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "app_settings_read"         ON public.app_settings;
DROP POLICY IF EXISTS "app_settings_admin_update" ON public.app_settings;

-- Any authenticated user can read (they need the limits)
CREATE POLICY "app_settings_read" ON public.app_settings
  FOR SELECT USING (auth.uid() IS NOT NULL);

-- Only admin can update
CREATE POLICY "app_settings_admin_update" ON public.app_settings
  FOR UPDATE USING (public.is_admin());

-- ════════════════════════════════════════════════════
-- custom_search_engines
-- ════════════════════════════════════════════════════
ALTER TABLE public.custom_search_engines ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cse_select" ON public.custom_search_engines;
DROP POLICY IF EXISTS "cse_insert" ON public.custom_search_engines;
DROP POLICY IF EXISTS "cse_delete" ON public.custom_search_engines;

CREATE POLICY "cse_select" ON public.custom_search_engines
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "cse_insert" ON public.custom_search_engines
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "cse_delete" ON public.custom_search_engines
  FOR DELETE USING (auth.uid() = user_id);

-- ════════════════════════════════════════════════════
-- error_logs
-- ════════════════════════════════════════════════════
ALTER TABLE public.error_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "error_logs_insert"      ON public.error_logs;
DROP POLICY IF EXISTS "error_logs_admin_select" ON public.error_logs;

-- Any authenticated user can insert their own errors
CREATE POLICY "error_logs_insert" ON public.error_logs
  FOR INSERT WITH CHECK (auth.uid() = user_id OR user_id IS NULL);

-- Only admin can read logs
CREATE POLICY "error_logs_admin_select" ON public.error_logs
  FOR SELECT USING (public.is_admin());

CREATE POLICY "error_logs_admin_delete" ON public.error_logs
  FOR DELETE USING (public.is_admin());
