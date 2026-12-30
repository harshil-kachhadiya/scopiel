-- ═══════════════════════════════════════════════════════════════════
-- Startnook — Triggers & PostgreSQL Functions
-- Run after 01_tables.sql and 02_rls_policies.sql
-- ═══════════════════════════════════════════════════════════════════

-- ─── 1. Auto-create user row on signup ───────────────────────────────────────
-- Fires after Supabase Auth creates a new user in auth.users

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.users (id, email, display_name, avatar_url)
  VALUES (
    NEW.id,
    NEW.email,
    NEW.raw_user_meta_data->>'full_name',
    NEW.raw_user_meta_data->>'avatar_url'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ─── 2. Auto-create free trial subscription on first user creation ───────────
-- Fires after a new row is inserted into public.users

CREATE OR REPLACE FUNCTION public.create_free_trial()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.subscriptions (
    user_id,
    plan,
    status,
    trial_start,
    trial_end
  )
  VALUES (
    NEW.id,
    'free_trial',
    'active',
    NOW(),
    NOW() + INTERVAL '30 days'
  )
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_user_created_trial ON public.users;

CREATE TRIGGER on_user_created_trial
  AFTER INSERT ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.create_free_trial();

-- ─── 3. Auto-update updated_at on row change ─────────────────────────────────
-- Generic trigger function — applied to tables that need auto-timestamp

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply to users
DROP TRIGGER IF EXISTS set_users_updated_at ON public.users;
CREATE TRIGGER set_users_updated_at
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Apply to todos
DROP TRIGGER IF EXISTS set_todos_updated_at ON public.todos;
CREATE TRIGGER set_todos_updated_at
  BEFORE UPDATE ON public.todos
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Apply to notes
DROP TRIGGER IF EXISTS set_notes_updated_at ON public.notes;
CREATE TRIGGER set_notes_updated_at
  BEFORE UPDATE ON public.notes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Apply to user_settings
DROP TRIGGER IF EXISTS set_settings_updated_at ON public.user_settings;
CREATE TRIGGER set_settings_updated_at
  BEFORE UPDATE ON public.user_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Apply to subscriptions
DROP TRIGGER IF EXISTS set_subscriptions_updated_at ON public.subscriptions;
CREATE TRIGGER set_subscriptions_updated_at
  BEFORE UPDATE ON public.subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ─── 4. Soft delete helper function ──────────────────────────────────────────
-- Callable from admin panel: SELECT public.soft_delete('todos', 'uuid-here');

CREATE OR REPLACE FUNCTION public.soft_delete(p_table TEXT, p_id UUID)
RETURNS VOID AS $$
BEGIN
  EXECUTE format(
    'UPDATE public.%I SET deleted_at = NOW(), updated_at = NOW() WHERE id = $1',
    p_table
  ) USING p_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ─── 5. Restore soft-deleted row ─────────────────────────────────────────────
-- SELECT public.restore_deleted('todos', 'uuid-here');

CREATE OR REPLACE FUNCTION public.restore_deleted(p_table TEXT, p_id UUID)
RETURNS VOID AS $$
BEGIN
  EXECUTE format(
    'UPDATE public.%I SET deleted_at = NULL, updated_at = NOW() WHERE id = $1',
    p_table
  ) USING p_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ─── 6. Purge old soft-deleted rows ──────────────────────────────────────────
-- Admin cron / manual: SELECT public.purge_soft_deleted('todos', 30);
-- Returns number of permanently deleted rows.

CREATE OR REPLACE FUNCTION public.purge_soft_deleted(p_table TEXT, p_days INT DEFAULT 30)
RETURNS INT AS $$
DECLARE
  deleted_count INT;
BEGIN
  EXECUTE format(
    'DELETE FROM public.%I WHERE deleted_at IS NOT NULL AND deleted_at < NOW() - ($1 * INTERVAL ''1 day'')',
    p_table
  ) USING p_days;
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ─── 7. Admin stats function ──────────────────────────────────────────────────
-- Returns dashboard stats for admin panel

CREATE OR REPLACE FUNCTION public.admin_stats()
RETURNS JSON AS $$
DECLARE
  result JSON;
BEGIN
  SELECT json_build_object(
    'total_users',    (SELECT COUNT(*) FROM public.users WHERE deleted_at IS NULL),
    'premium_users',  (SELECT COUNT(*) FROM public.subscriptions
                       WHERE status = 'active' AND plan IN ('monthly','annual','lifetime')
                         AND deleted_at IS NULL),
    'trial_users',    (SELECT COUNT(*) FROM public.subscriptions
                       WHERE plan = 'free_trial' AND status = 'active'
                         AND trial_end > NOW() AND deleted_at IS NULL),
    'expired_users',  (SELECT COUNT(*) FROM public.subscriptions
                       WHERE status = 'expired' OR trial_end < NOW()),
    'total_revenue',  (SELECT COALESCE(SUM(amount_cents), 0) FROM public.payments
                       WHERE status = 'success'),
    'total_todos',    (SELECT COUNT(*) FROM public.todos WHERE deleted_at IS NULL),
    'error_count_24h',(SELECT COUNT(*) FROM public.error_logs
                       WHERE created_at > NOW() - INTERVAL '24 hours')
  ) INTO result;
  RETURN result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
