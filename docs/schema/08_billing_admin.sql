-- ═══════════════════════════════════════════════════════════════════════════════
-- Startnook — admin settings, lifetime-free emails, free trial, payments and the Admin page's functions.
-- Run in the Supabase SQL editor AFTER 00_fresh_start.sql. Safe to run again (it also upgrades the older
-- "one wide row" admin_settings / app_settings into the key / value layout below).
-- !! Run 10_notes_sync_renewal.sql and 11_premium_switch.sql again after it: 10 replaces some of the functions below with safer ones. !!
--
-- You manage everything from Supabase -> Table Editor, or from the Admin page inside the extension:
--
--   admin_settings        key | value | description   one row per setting (trial, prices, OTP bypass switch + key)
--   app_settings          key | value | description   limits the app reads (max custom / pinned engines)
--   free_access_emails    Emails that get Startnook free for life.
--   subscriptions         Each user's trial / paid period (created automatically at sign-up).
--   payments              Every Razorpay payment (written only by the payment functions).
--
-- admin_settings and free_access_emails can never be read by the app directly: the app only calls the small
-- functions at the bottom. So the bypass key stays secret.
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─── 0. Move the older one-row tables out of the way (their values are copied below) ────────
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'admin_settings' AND column_name = 'trial_days') THEN
    ALTER TABLE public.admin_settings RENAME TO admin_settings_old;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'app_settings' AND column_name = 'max_custom_engines') THEN
    ALTER TABLE public.app_settings RENAME TO app_settings_old;
  END IF;
END $$;

-- ─── 1. Settings as key / value rows ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.admin_settings (
  key         TEXT        PRIMARY KEY,
  value       TEXT        NOT NULL DEFAULT '',
  description TEXT,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO public.admin_settings (key, value, description) VALUES
  ('trial_days',          '30',    'Length of the free trial for NEW accounts, in days'),
  ('trial_notice_days',   '5',     'Show the "trial ending" notice this many days before the end'),
  ('price_monthly_inr',   '449',   'Monthly plan price in rupees'),
  ('price_annual_inr',    '1799',  'Yearly plan price in rupees'),
  ('otp_bypass_enabled',  'false', 'true = the "Have an access code?" box appears on the sign-in screen'),
  ('otp_bypass_code',     '',      'THE KEY for the access code. Set it yourself (long and random). Never shown to the app. Works only for emails in free_access_emails.')
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.app_settings (
  key         TEXT        PRIMARY KEY,
  value       TEXT        NOT NULL DEFAULT '',
  description TEXT,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO public.app_settings (key, value, description) VALUES
  ('max_custom_engines', '10', 'How many search engines a user can add'),
  ('max_pinned_engines', '3',  'How many engines a user can pin under the search bar'),
  ('max_top_links',      '10', 'How many shortcuts a user can add to the top bar')
ON CONFLICT (key) DO NOTHING;

-- Copy what was set in the old wide tables, then remove them
DO $$
BEGIN
  IF to_regclass('public.admin_settings_old') IS NOT NULL THEN
    UPDATE public.admin_settings s SET value = o.v FROM (
      SELECT 'trial_days' AS k, trial_days::text AS v FROM public.admin_settings_old WHERE id = 1
      UNION ALL SELECT 'trial_notice_days', trial_notice_days::text FROM public.admin_settings_old WHERE id = 1
      UNION ALL SELECT 'price_monthly_inr', price_monthly_inr::text FROM public.admin_settings_old WHERE id = 1
      UNION ALL SELECT 'price_annual_inr', price_annual_inr::text FROM public.admin_settings_old WHERE id = 1
      UNION ALL SELECT 'otp_bypass_enabled', otp_bypass_enabled::text FROM public.admin_settings_old WHERE id = 1
      UNION ALL SELECT 'otp_bypass_code', otp_bypass_code FROM public.admin_settings_old WHERE id = 1
    ) o WHERE s.key = o.k;
    DROP TABLE public.admin_settings_old;
  END IF;
  IF to_regclass('public.app_settings_old') IS NOT NULL THEN
    UPDATE public.app_settings s SET value = o.v FROM (
      SELECT 'max_custom_engines' AS k, max_custom_engines::text AS v FROM public.app_settings_old WHERE id = 1
      UNION ALL SELECT 'max_pinned_engines', max_pinned_engines::text FROM public.app_settings_old WHERE id = 1
    ) o WHERE s.key = o.k;
    DROP TABLE public.app_settings_old;
  END IF;
END $$;

ALTER TABLE public.admin_settings ENABLE ROW LEVEL SECURITY;      -- no policies: the app can never read it
ALTER TABLE public.app_settings   ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS app_settings_read ON public.app_settings;
CREATE POLICY app_settings_read ON public.app_settings FOR SELECT USING (TRUE);

-- ─── 2. free_access_emails: lifetime free ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.free_access_emails (
  email       TEXT        PRIMARY KEY CHECK (email = lower(email)),   -- always lower case
  note        TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.free_access_emails ENABLE ROW LEVEL SECURITY;    -- no policies
-- Example:  INSERT INTO public.free_access_emails (email, note) VALUES ('friend@example.com', 'family');

-- ─── 3. subscriptions + payments ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.subscriptions (
  user_id        UUID        PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  plan           TEXT        NOT NULL DEFAULT 'trial' CHECK (plan IN ('trial', 'monthly', 'annual')),
  trial_ends_at  TIMESTAMPTZ NOT NULL,
  paid_until     TIMESTAMPTZ,
  gateway        TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.payments (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  gateway       TEXT        NOT NULL DEFAULT 'razorpay',
  gateway_ref   TEXT        NOT NULL UNIQUE,
  plan          TEXT        NOT NULL CHECK (plan IN ('monthly', 'annual')),
  amount_paise  INTEGER     NOT NULL,
  currency      TEXT        NOT NULL DEFAULT 'INR',
  status        TEXT        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  paid_at       TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_payments_user ON public.payments (user_id, created_at DESC);

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments      ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS subscriptions_select_own ON public.subscriptions;
DROP POLICY IF EXISTS payments_select_own      ON public.payments;
CREATE POLICY subscriptions_select_own ON public.subscriptions FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY payments_select_own      ON public.payments      FOR SELECT USING (auth.uid() = user_id);

-- ─── 4. Small helpers ───────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_setting(k TEXT) RETURNS TEXT AS $$
  SELECT value FROM public.admin_settings WHERE key = k;
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_admin() RETURNS BOOLEAN AS $$
  SELECT COALESCE((SELECT is_admin FROM public.users WHERE id = auth.uid()), FALSE);
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

-- ─── 5. A trial starts the moment a profile is created ──────────────────────────────────────
CREATE OR REPLACE FUNCTION public.start_trial() RETURNS TRIGGER AS $$
DECLARE days INTEGER;
BEGIN
  days := COALESCE(NULLIF(public.admin_setting('trial_days'), '')::INTEGER, 30);
  INSERT INTO public.subscriptions (user_id, trial_ends_at) VALUES (NEW.id, NOW() + make_interval(days => days))
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS on_user_created_start_trial ON public.users;
CREATE TRIGGER on_user_created_start_trial AFTER INSERT ON public.users FOR EACH ROW EXECUTE FUNCTION public.start_trial();

INSERT INTO public.subscriptions (user_id, trial_ends_at)
SELECT u.id, NOW() + make_interval(days => COALESCE(NULLIF(public.admin_setting('trial_days'), '')::INTEGER, 30))
FROM public.users u ON CONFLICT (user_id) DO NOTHING;

-- ─── 6. The access decision: lifetime | paid | trial | expired ───────────────────────────────
CREATE OR REPLACE FUNCTION public.access_for(uid UUID) RETURNS JSONB AS $$
DECLARE
  mail TEXT; s public.subscriptions%ROWTYPE; st TEXT; ends TIMESTAMPTZ;
BEGIN
  SELECT lower(email) INTO mail FROM public.users WHERE id = uid;
  SELECT * INTO s FROM public.subscriptions WHERE user_id = uid;
  IF mail IS NOT NULL AND EXISTS (SELECT 1 FROM public.free_access_emails WHERE email = mail) THEN st := 'lifetime'; ends := NULL;
  ELSIF s.paid_until IS NOT NULL AND s.paid_until > NOW() THEN st := 'paid'; ends := s.paid_until;
  ELSIF s.trial_ends_at IS NOT NULL AND s.trial_ends_at > NOW() THEN st := 'trial'; ends := s.trial_ends_at;
  ELSE st := 'expired'; ends := COALESCE(s.paid_until, s.trial_ends_at);
  END IF;
  RETURN jsonb_build_object('status', st, 'ends_at', ends, 'plan', s.plan,
    'days_left', CASE WHEN ends IS NULL THEN NULL ELSE GREATEST(0, CEIL(EXTRACT(EPOCH FROM (ends - NOW())) / 86400)) END);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.get_access() RETURNS JSONB AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN jsonb_build_object('status', 'signed_out'); END IF;
  RETURN public.access_for(auth.uid()) || jsonb_build_object(
    'notice_days',       COALESCE(NULLIF(public.admin_setting('trial_notice_days'), '')::INTEGER, 5),
    'price_monthly_inr', COALESCE(NULLIF(public.admin_setting('price_monthly_inr'), '')::INTEGER, 449),
    'price_annual_inr',  COALESCE(NULLIF(public.admin_setting('price_annual_inr'), '')::INTEGER, 1799));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.has_access() RETURNS BOOLEAN AS $$
  SELECT (public.get_access() ->> 'status') IN ('lifetime', 'paid', 'trial');
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.bypass_available() RETURNS BOOLEAN AS $$
  SELECT COALESCE(public.admin_setting('otp_bypass_enabled') = 'true' AND COALESCE(public.admin_setting('otp_bypass_code'), '') <> '', FALSE);
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

REVOKE ALL ON FUNCTION public.get_access(), public.has_access(), public.bypass_available(), public.access_for(UUID), public.admin_setting(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_access()       TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_access()       TO authenticated;
GRANT EXECUTE ON FUNCTION public.bypass_available() TO anon, authenticated;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- ─── 7. Without access, nothing new can be saved to the cloud (deleting is always allowed) ──────
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['notes', 'note_folders', 'todos', 'custom_search_engines', 'user_data'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_insert', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_update', t);
  END LOOP;
END $$;
DROP POLICY IF EXISTS folders_insert ON public.note_folders; DROP POLICY IF EXISTS folders_update ON public.note_folders;
DROP POLICY IF EXISTS engines_insert ON public.custom_search_engines; DROP POLICY IF EXISTS engines_update ON public.custom_search_engines;

CREATE POLICY folders_insert ON public.note_folders FOR INSERT WITH CHECK (auth.uid() = user_id AND public.has_access());
CREATE POLICY folders_update ON public.note_folders FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id AND public.has_access());
CREATE POLICY notes_insert   ON public.notes         FOR INSERT WITH CHECK (auth.uid() = user_id AND public.has_access());
CREATE POLICY notes_update   ON public.notes         FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id AND public.has_access());
CREATE POLICY todos_insert   ON public.todos         FOR INSERT WITH CHECK (auth.uid() = user_id AND public.has_access());
CREATE POLICY todos_update   ON public.todos         FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id AND public.has_access());
CREATE POLICY engines_insert ON public.custom_search_engines FOR INSERT WITH CHECK (auth.uid() = user_id AND public.has_access());
CREATE POLICY engines_update ON public.custom_search_engines FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id AND public.has_access());
CREATE POLICY user_data_insert ON public.user_data   FOR INSERT WITH CHECK (auth.uid() = user_id AND public.has_access());
CREATE POLICY user_data_update ON public.user_data   FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id AND public.has_access());

-- ─── 8. Functions behind the Admin page (each refuses anyone who is not an admin) ────────────────
-- Make yourself admin once:   UPDATE public.users SET is_admin = TRUE WHERE email = 'you@example.com';

CREATE OR REPLACE FUNCTION public.admin_get_settings() RETURNS TABLE (scope TEXT, key TEXT, value TEXT, description TEXT) AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'not allowed'; END IF;
  RETURN QUERY
    SELECT 'admin'::TEXT, a.key, a.value, a.description FROM public.admin_settings a
    UNION ALL SELECT 'app'::TEXT, p.key, p.value, p.description FROM public.app_settings p
    ORDER BY 1, 2;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.admin_set_setting(p_scope TEXT, p_key TEXT, p_value TEXT) RETURNS VOID AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'not allowed'; END IF;
  IF p_key IN ('trial_days', 'trial_notice_days', 'price_monthly_inr', 'price_annual_inr', 'max_custom_engines', 'max_pinned_engines', 'max_top_links')
     AND p_value !~ '^[0-9]{1,6}$' THEN RAISE EXCEPTION 'that setting must be a whole number'; END IF;
  IF p_key = 'otp_bypass_enabled' AND p_value NOT IN ('true', 'false') THEN RAISE EXCEPTION 'must be true or false'; END IF;
  IF p_scope = 'admin' THEN UPDATE public.admin_settings SET value = p_value, updated_at = NOW() WHERE key = p_key;
  ELSIF p_scope = 'app' THEN UPDATE public.app_settings SET value = p_value, updated_at = NOW() WHERE key = p_key;
  ELSE RAISE EXCEPTION 'unknown scope'; END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.admin_list_free_emails() RETURNS TABLE (email TEXT, note TEXT, created_at TIMESTAMPTZ) AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'not allowed'; END IF;
  RETURN QUERY SELECT f.email, f.note, f.created_at FROM public.free_access_emails f ORDER BY f.created_at DESC;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.admin_add_free_email(p_email TEXT, p_note TEXT) RETURNS VOID AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'not allowed'; END IF;
  IF p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'that is not an email address'; END IF;
  INSERT INTO public.free_access_emails (email, note) VALUES (lower(trim(p_email)), NULLIF(trim(COALESCE(p_note, '')), ''))
  ON CONFLICT (email) DO UPDATE SET note = EXCLUDED.note;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.admin_remove_free_email(p_email TEXT) RETURNS VOID AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'not allowed'; END IF;
  DELETE FROM public.free_access_emails WHERE email = lower(trim(p_email));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.admin_list_users(p_search TEXT DEFAULT '') RETURNS TABLE (
  id UUID, email TEXT, display_name TEXT, created_at TIMESTAMPTZ, status TEXT, days_left NUMERIC,
  plan TEXT, trial_ends_at TIMESTAMPTZ, paid_until TIMESTAMPTZ, paid_count BIGINT, is_admin BOOLEAN
) AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'not allowed'; END IF;
  RETURN QUERY
    SELECT u.id, u.email, u.display_name, u.created_at,
           a.v ->> 'status', (a.v ->> 'days_left')::NUMERIC, s.plan, s.trial_ends_at, s.paid_until,
           (SELECT COUNT(*) FROM public.payments p WHERE p.user_id = u.id AND p.status = 'paid'), u.is_admin
    FROM public.users u
    LEFT JOIN public.subscriptions s ON s.user_id = u.id
    CROSS JOIN LATERAL (SELECT public.access_for(u.id) AS v) a
    WHERE COALESCE(p_search, '') = '' OR u.email ILIKE '%' || p_search || '%' OR u.display_name ILIKE '%' || p_search || '%'
    ORDER BY u.created_at DESC LIMIT 300;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Give someone more time: p_kind 'trial' extends the trial, 'paid' extends the paid period (from today, or from its end if still running)
CREATE OR REPLACE FUNCTION public.admin_extend_access(p_user UUID, p_days INTEGER, p_kind TEXT) RETURNS VOID AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'not allowed'; END IF;
  IF p_days < -3650 OR p_days > 3650 THEN RAISE EXCEPTION 'days out of range'; END IF;
  IF p_kind = 'trial' THEN
    UPDATE public.subscriptions SET trial_ends_at = GREATEST(NOW(), trial_ends_at) + make_interval(days => p_days), updated_at = NOW() WHERE user_id = p_user;
  ELSIF p_kind = 'paid' THEN
    UPDATE public.subscriptions SET paid_until = GREATEST(NOW(), COALESCE(paid_until, NOW())) + make_interval(days => p_days), updated_at = NOW() WHERE user_id = p_user;
  ELSE RAISE EXCEPTION 'kind must be trial or paid'; END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.admin_list_payments() RETURNS TABLE (
  id UUID, email TEXT, plan TEXT, amount_paise INTEGER, currency TEXT, status TEXT, created_at TIMESTAMPTZ, paid_at TIMESTAMPTZ
) AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'not allowed'; END IF;
  RETURN QUERY
    SELECT p.id, u.email, p.plan, p.amount_paise, p.currency, p.status, p.created_at, p.paid_at
    FROM public.payments p JOIN public.users u ON u.id = p.user_id ORDER BY p.created_at DESC LIMIT 200;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.admin_get_settings(), public.admin_set_setting(TEXT, TEXT, TEXT), public.admin_list_free_emails(),
  public.admin_add_free_email(TEXT, TEXT), public.admin_remove_free_email(TEXT), public.admin_list_users(TEXT),
  public.admin_extend_access(UUID, INTEGER, TEXT), public.admin_list_payments() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_get_settings(), public.admin_set_setting(TEXT, TEXT, TEXT), public.admin_list_free_emails(),
  public.admin_add_free_email(TEXT, TEXT), public.admin_remove_free_email(TEXT), public.admin_list_users(TEXT),
  public.admin_extend_access(UUID, INTEGER, TEXT), public.admin_list_payments() TO authenticated;

NOTIFY pgrst, 'reload schema';

-- Check
SELECT (SELECT COUNT(*) FROM public.admin_settings) AS admin_settings_rows,
       (SELECT COUNT(*) FROM public.app_settings)   AS app_settings_rows,
       (SELECT COUNT(*) FROM public.users)          AS users,
       (SELECT COUNT(*) FROM public.subscriptions)  AS subscriptions;
