-- ═══════════════════════════════════════════════════════════════════════════════
-- Startnook 1.92 — who uses Startnook, and who stopped. Shown on the Admin page.
-- Run in the Supabase SQL editor AFTER 00, 08, 09, 10 and 11. Safe to run again.
-- If you ever run 10 again, run 11 and this one again after it (10 brings back the old sync_state).
-- Nothing is deleted.
--
-- It keeps one thing per account: when it was last used, at most once an hour. Not what people do, and not how often.
-- Every version since 1.75 already asks sync_state() when a tab is opened, so this works without a new version of the app.
-- ═══════════════════════════════════════════════════════════════════════════════

-- A table of its own, that nobody can read or write directly: people may change their own row in `users`, but not this.
CREATE TABLE IF NOT EXISTS public.user_activity (
  user_id      UUID        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.user_activity ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_activity FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS idx_user_activity_seen ON public.user_activity (last_seen_at);

-- ─── 1. Until today: the last sign of life that is already known ────────────────────────────
INSERT INTO public.user_activity AS a (user_id, last_seen_at)
SELECT x.id, x.seen FROM (
  SELECT u.id, GREATEST(u.last_sign_in_at,
           (SELECT MAX(d.updated_at) FROM public.user_data d WHERE d.user_id = u.id),
           (SELECT MAX(n.updated_at) FROM public.notes     n WHERE n.user_id = u.id)) AS seen
  FROM auth.users u) x
WHERE x.seen IS NOT NULL
ON CONFLICT (user_id) DO UPDATE SET last_seen_at = GREATEST(a.last_seen_at, EXCLUDED.last_seen_at);

-- Supabase also notes when a sign-in was last renewed, which happens while Startnook is in use. Left out if this project does not have it.
DO $$ BEGIN
  INSERT INTO public.user_activity AS a (user_id, last_seen_at)
  SELECT s.user_id, MAX(s.refreshed_at AT TIME ZONE 'UTC') FROM auth.sessions s WHERE s.refreshed_at IS NOT NULL GROUP BY s.user_id
  ON CONFLICT (user_id) DO UPDATE SET last_seen_at = GREATEST(a.last_seen_at, EXCLUDED.last_seen_at);
EXCEPTION WHEN undefined_table OR undefined_column OR undefined_function OR insufficient_privilege THEN
  RAISE NOTICE 'auth.sessions could not be read: the last sign-in is used instead';
END $$;

-- ─── 2. From now on: noted when a tab asks for its state ────────────────────────────────────
CREATE OR REPLACE FUNCTION public.note_use(uid UUID) RETURNS VOID AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.user_activity WHERE user_id = uid AND last_seen_at > NOW() - INTERVAL '1 hour') THEN RETURN; END IF;
  INSERT INTO public.user_activity (user_id, last_seen_at) VALUES (uid, NOW())
  ON CONFLICT (user_id) DO UPDATE SET last_seen_at = EXCLUDED.last_seen_at;
EXCEPTION WHEN OTHERS THEN NULL;                                           -- never a reason for the app not to load
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.note_use(UUID) FROM PUBLIC, anon, authenticated;

-- As in 10, with one line more. No longer STABLE, because it writes now.
CREATE OR REPLACE FUNCTION public.sync_state() RETURNS JSONB AS $$
DECLARE me UUID := auth.uid();
BEGIN
  IF me IS NULL THEN RETURN jsonb_build_object('now', NOW(), 'access', public.get_access()); END IF;
  PERFORM public.note_use(me);
  RETURN jsonb_build_object(
    'now',    NOW(),
    'access', public.get_access(),
    'limits', (SELECT COALESCE(jsonb_object_agg(key, value), '{}') FROM public.app_settings),
    'user',   (SELECT to_jsonb(u) FROM public.users u WHERE u.id = me),
    'marks',  jsonb_build_object(
      'notes',    (SELECT COALESCE(md5(string_agg(id::TEXT || EXTRACT(EPOCH FROM updated_at), ',' ORDER BY id)), '')  FROM public.notes WHERE user_id = me),
      'folders',  (SELECT COALESCE(md5(string_agg(id::TEXT || EXTRACT(EPOCH FROM updated_at), ',' ORDER BY id)), '')  FROM public.note_folders WHERE user_id = me),
      'todos',    (SELECT COALESCE(md5(string_agg(id::TEXT || EXTRACT(EPOCH FROM updated_at), ',' ORDER BY id)), '')  FROM public.todos WHERE user_id = me),
      'engines',  (SELECT COALESCE(md5(string_agg(id::TEXT || EXTRACT(EPOCH FROM updated_at), ',' ORDER BY id)), '')  FROM public.custom_search_engines WHERE user_id = me),
      'settings', (SELECT COALESCE(md5(string_agg(key      || EXTRACT(EPOCH FROM updated_at), ',' ORDER BY key)), '') FROM public.user_data WHERE user_id = me)));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path = public;
REVOKE ALL ON FUNCTION public.sync_state() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_state() TO authenticated;

-- ─── 3. Admin page ──────────────────────────────────────────────────────────────────────────
-- active: used in the last 7 days · quiet: 8 to 30 days ago · away: longer ago, or never
CREATE OR REPLACE FUNCTION public.use_of(seen TIMESTAMPTZ) RETURNS TEXT AS $$
  SELECT CASE WHEN seen > NOW() - INTERVAL '7 days' THEN 'active' WHEN seen > NOW() - INTERVAL '30 days' THEN 'quiet' ELSE 'away' END;
$$ LANGUAGE sql STABLE SET search_path = public;
REVOKE ALL ON FUNCTION public.use_of(TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;

-- Like admin_list_users, with the last use. That one stays for older versions of the app.
CREATE OR REPLACE FUNCTION public.admin_list_people(p_search TEXT DEFAULT '', p_use TEXT DEFAULT 'all') RETURNS TABLE (
  id UUID, email TEXT, display_name TEXT, created_at TIMESTAMPTZ, status TEXT, days_left NUMERIC,
  plan TEXT, trial_ends_at TIMESTAMPTZ, paid_until TIMESTAMPTZ, paid_count BIGINT, is_admin BOOLEAN, last_seen_at TIMESTAMPTZ
) AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'not allowed'; END IF;
  RETURN QUERY
    SELECT u.id, u.email, u.display_name, u.created_at,
           a.v ->> 'status', (a.v ->> 'days_left')::NUMERIC, s.plan, s.trial_ends_at, s.paid_until,
           (SELECT COUNT(*) FROM public.payments p WHERE p.user_id = u.id AND p.status = 'paid'), u.is_admin, u.seen
    FROM (SELECT x.*, l.last_seen_at AS seen FROM public.users x LEFT JOIN public.user_activity l ON l.user_id = x.id
          WHERE (COALESCE(p_search, '') = '' OR x.email ILIKE '%' || p_search || '%' OR x.display_name ILIKE '%' || p_search || '%')
            AND (COALESCE(p_use, 'all') = 'all' OR public.use_of(l.last_seen_at) = p_use)
          ORDER BY x.created_at DESC LIMIT 300) u
    LEFT JOIN public.subscriptions s ON s.user_id = u.id
    CROSS JOIN LATERAL (SELECT public.access_for(u.id) AS v) a
    ORDER BY u.created_at DESC;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- Counted over everyone, also when there are more accounts than the list shows.
CREATE OR REPLACE FUNCTION public.admin_activity() RETURNS JSONB AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'not allowed'; END IF;
  RETURN (SELECT jsonb_build_object('active', COUNT(*) FILTER (WHERE x.use = 'active'), 'quiet', COUNT(*) FILTER (WHERE x.use = 'quiet'), 'away', COUNT(*) FILTER (WHERE x.use = 'away'))
          FROM (SELECT public.use_of(l.last_seen_at) AS use FROM public.users u LEFT JOIN public.user_activity l ON l.user_id = u.id) x);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;
REVOKE ALL ON FUNCTION public.admin_list_people(TEXT, TEXT), public.admin_activity() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_people(TEXT, TEXT), public.admin_activity() TO authenticated;

NOTIFY pgrst, 'reload schema';

-- Check: the three numbers together are all accounts, and the last column says true
SELECT COUNT(*) FILTER (WHERE public.use_of(l.last_seen_at) = 'active') AS used_in_the_last_7_days,
       COUNT(*) FILTER (WHERE public.use_of(l.last_seen_at) = 'quiet')  AS used_8_to_30_days_ago,
       COUNT(*) FILTER (WHERE public.use_of(l.last_seen_at) = 'away')   AS not_used_for_over_30_days,
       NOT has_table_privilege('authenticated', 'public.user_activity', 'SELECT') AS nobody_else_can_read_it
FROM public.users u LEFT JOIN public.user_activity l ON l.user_id = u.id;
