-- ═══════════════════════════════════════════════════════════════════════════════
-- Startnook 1.75 — Markdown notes, one small request per new tab, safe payments, automatic renewal.
-- Run in the Supabase SQL editor AFTER 00, 08 and 09, and BEFORE people get version 1.75 of the extension.
-- Safe to run again. If you ever run 08 again, run this one again after it (it replaces some of its functions).
-- After this one, always run 11_premium_switch.sql.
-- Nothing is deleted.
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─── 1. Notes are kept as Markdown ──────────────────────────────────────────────────────────
-- content_html (how notes were stored before) stays as it was. The app turns it into Markdown and fills content_md.
ALTER TABLE public.notes ADD COLUMN IF NOT EXISTS content_md TEXT;
ALTER TABLE public.notes DROP CONSTRAINT IF EXISTS notes_content_md_size;
ALTER TABLE public.notes ADD CONSTRAINT notes_content_md_size CHECK (char_length(content_md) <= 5000000);

-- A computer that still has the older version writes content_html only. Then the Markdown is out of date: clear it, and the app makes it again.
CREATE OR REPLACE FUNCTION public.notes_from_older_app() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.content_html IS DISTINCT FROM OLD.content_html AND NEW.content_md IS NOT DISTINCT FROM OLD.content_md THEN NEW.content_md := NULL; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;
DROP TRIGGER IF EXISTS notes_from_older_app ON public.notes;
CREATE TRIGGER notes_from_older_app BEFORE UPDATE ON public.notes FOR EACH ROW EXECUTE FUNCTION public.notes_from_older_app();

-- ─── 2. Search engines follow the account like notes do ─────────────────────────────────────
ALTER TABLE public.custom_search_engines ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- ─── 3. New limit: words per note ───────────────────────────────────────────────────────────
INSERT INTO public.app_settings (key, value, description) VALUES
  ('max_note_words', '10000', 'How many words one note can have')
ON CONFLICT (key) DO NOTHING;

-- ─── 4. Everything a new tab needs, in one small request ────────────────────────────────────
-- marks: one short text per list. It changes when any row of that list is added, changed or deleted, so the app only downloads a list then.
CREATE OR REPLACE FUNCTION public.sync_state() RETURNS JSONB AS $$
DECLARE me UUID := auth.uid();
BEGIN
  IF me IS NULL THEN RETURN jsonb_build_object('now', NOW(), 'access', public.get_access()); END IF;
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
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;
REVOKE ALL ON FUNCTION public.sync_state() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sync_state() TO authenticated;


-- ─── 5. Close two holes ─────────────────────────────────────────────────────────────────────
-- Supabase gives anon and authenticated their own right to every new function, so "FROM PUBLIC" (in 08) was not enough:
-- anyone could read the admin settings, the access code among them. If you ever used an access code, change it after running this.
REVOKE ALL ON FUNCTION public.admin_setting(TEXT), public.access_for(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_setting(TEXT), public.access_for(UUID) TO service_role;
REVOKE ALL ON FUNCTION public.get_access(), public.has_access(), public.is_admin(), public.sync_state(),
  public.admin_get_settings(), public.admin_set_setting(TEXT, TEXT, TEXT), public.admin_list_free_emails(),
  public.admin_add_free_email(TEXT, TEXT), public.admin_remove_free_email(TEXT), public.admin_list_users(TEXT),
  public.admin_extend_access(UUID, INTEGER, TEXT), public.admin_list_payments() FROM anon;

-- People could change the email in their own profile to one from the free-access list. Now they can change only their name and picture.
REVOKE INSERT, UPDATE ON public.users FROM anon, authenticated;
GRANT UPDATE (display_name, avatar_url) ON public.users TO authenticated;
DROP POLICY IF EXISTS users_update ON public.users;
CREATE POLICY users_update ON public.users FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- ─── 6. Payments ────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS url        TEXT;      -- the payment page, so it can be opened again
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS renewal_id TEXT;      -- set when it was an automatic payment

-- One row per automatic renewal ("subscription" at Razorpay). Written only by the payment functions.
CREATE TABLE IF NOT EXISTS public.renewals (
  id             TEXT        PRIMARY KEY,                                  -- sub_... at Razorpay
  user_id        UUID        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  plan           TEXT        NOT NULL CHECK (plan IN ('monthly', 'annual')),
  amount_paise   INTEGER     NOT NULL,
  status         TEXT        NOT NULL DEFAULT 'created',                   -- as Razorpay calls it: created, authenticated, active, pending, halted, cancelled, completed, expired...
  url            TEXT,
  next_charge_at TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_renewals_user    ON public.renewals (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_renewal ON public.payments (renewal_id) WHERE renewal_id IS NOT NULL;

-- Razorpay needs a "plan" for each price. The payment functions make it once and find it here again.
CREATE TABLE IF NOT EXISTS public.razorpay_plans (
  key_id       TEXT    NOT NULL,                                           -- test and live have their own plans
  plan         TEXT    NOT NULL,
  amount_paise INTEGER NOT NULL,
  plan_id      TEXT    NOT NULL,
  PRIMARY KEY (key_id, plan, amount_paise)
);
ALTER TABLE public.renewals       ENABLE ROW LEVEL SECURITY;               -- no policies: only the payment functions
ALTER TABLE public.razorpay_plans ENABLE ROW LEVEL SECURITY;

-- A payment arrived: note it and add the time, both or neither, and only once however often Razorpay tells us.
--   one-time payment    apply_payment('plink_...')
--   automatic payment   apply_payment('pay_...', 'sub_...', amount in paise)
-- The new month or year starts after the time (trial or paid) that is still left.
CREATE OR REPLACE FUNCTION public.apply_payment(p_ref TEXT, p_renewal TEXT DEFAULT NULL, p_amount INTEGER DEFAULT NULL) RETURNS BOOLEAN AS $$
DECLARE who UUID; what TEXT;
BEGIN
  IF p_renewal IS NULL THEN
    UPDATE public.payments SET status = 'paid', paid_at = NOW() WHERE gateway_ref = p_ref AND status <> 'paid' RETURNING user_id, plan INTO who, what;
  ELSE
    INSERT INTO public.payments (user_id, gateway_ref, plan, amount_paise, status, paid_at, renewal_id)
    SELECT r.user_id, p_ref, r.plan, COALESCE(p_amount, r.amount_paise), 'paid', NOW(), r.id FROM public.renewals r WHERE r.id = p_renewal
    ON CONFLICT (gateway_ref) DO NOTHING RETURNING user_id, plan INTO who, what;
  END IF;
  IF who IS NULL THEN RETURN FALSE; END IF;                                -- applied before, or not a payment of ours
  INSERT INTO public.subscriptions (user_id, trial_ends_at) VALUES (who, NOW()) ON CONFLICT (user_id) DO NOTHING;
  UPDATE public.subscriptions SET plan = what, gateway = 'razorpay', updated_at = NOW(),
    paid_until = GREATEST(NOW(), paid_until, trial_ends_at) + CASE what WHEN 'monthly' THEN INTERVAL '1 month' ELSE INTERVAL '1 year' END
  WHERE user_id = who;
  RETURN TRUE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.apply_payment(TEXT, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_payment(TEXT, TEXT, INTEGER) TO service_role;

-- Before this version a payment was marked as paid, but the time was not added (the account stayed locked). Give those people what they paid for.
UPDATE public.subscriptions s SET plan = p.plan, gateway = 'razorpay', updated_at = NOW(),
  paid_until = GREATEST(NOW(), s.trial_ends_at) + p.months * INTERVAL '1 month'
FROM (SELECT user_id, SUM(CASE plan WHEN 'monthly' THEN 1 ELSE 12 END) AS months, (ARRAY_AGG(plan ORDER BY paid_at DESC))[1] AS plan
      FROM public.payments WHERE status = 'paid' GROUP BY user_id) p
WHERE p.user_id = s.user_id AND s.paid_until IS NULL;

-- ─── 7. The access decision, now with automatic renewal ─────────────────────────────────────
INSERT INTO public.admin_settings (key, value, description) VALUES
  ('renewal_enabled', 'true', 'true = people can choose automatic renewal when they pay (needs Subscriptions switched on at Razorpay)')
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.access_for(uid UUID) RETURNS JSONB AS $$
DECLARE
  mail TEXT; s public.subscriptions%ROWTYPE; r public.renewals%ROWTYPE; st TEXT; ends TIMESTAMPTZ;
BEGIN
  SELECT lower(email) INTO mail FROM auth.users WHERE id = uid;            -- the address they signed in with
  SELECT * INTO s FROM public.subscriptions WHERE user_id = uid;
  SELECT * INTO r FROM public.renewals WHERE user_id = uid AND status IN ('authenticated', 'active', 'pending') ORDER BY created_at DESC LIMIT 1;
  IF mail IS NOT NULL AND EXISTS (SELECT 1 FROM public.free_access_emails WHERE email = mail) THEN st := 'lifetime'; ends := NULL;
  ELSIF r.id IS NOT NULL AND s.paid_until + INTERVAL '4 days' > NOW() THEN  -- Razorpay tries a failed automatic payment again for three days: do not lock people out meanwhile
    st := 'paid'; ends := s.paid_until + INTERVAL '4 days';
  ELSIF s.paid_until IS NOT NULL AND s.paid_until > NOW() THEN st := 'paid'; ends := s.paid_until;
  ELSIF s.trial_ends_at IS NOT NULL AND s.trial_ends_at > NOW() THEN st := 'trial'; ends := s.trial_ends_at;
  ELSE st := 'expired'; ends := COALESCE(s.paid_until, s.trial_ends_at);
  END IF;
  RETURN jsonb_build_object('status', st, 'ends_at', ends, 'plan', s.plan,
    'days_left', CASE WHEN ends IS NULL THEN NULL ELSE GREATEST(0, CEIL(EXTRACT(EPOCH FROM (ends - NOW())) / 86400)) END,
    'renewal', CASE WHEN r.id IS NULL THEN NULL WHEN r.status = 'pending' THEN 'failing' ELSE 'on' END,
    'renews_at', CASE WHEN r.id IS NOT NULL THEN COALESCE(r.next_charge_at, s.paid_until) END);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.get_access() RETURNS JSONB AS $$
DECLARE me UUID := auth.uid();
BEGIN
  IF me IS NULL THEN RETURN jsonb_build_object('status', 'signed_out'); END IF;
  RETURN public.access_for(me) || jsonb_build_object(
    'notice_days',       COALESCE(NULLIF(public.admin_setting('trial_notice_days'), '')::INTEGER, 5),
    'price_monthly_inr', COALESCE(NULLIF(public.admin_setting('price_monthly_inr'), '')::INTEGER, 449),
    'price_annual_inr',  COALESCE(NULLIF(public.admin_setting('price_annual_inr'), '')::INTEGER, 1799),
    'renewal_offered',   COALESCE(public.admin_setting('renewal_enabled') = 'true', FALSE),
    -- a payment was started, or an automatic one is due: the app asks Razorpay (verify-payment) whether it arrived
    'paying', EXISTS (SELECT 1 FROM public.payments WHERE user_id = me AND status = 'pending' AND created_at > NOW() - INTERVAL '2 days')
           OR EXISTS (SELECT 1 FROM public.renewals WHERE user_id = me AND ((status = 'created' AND created_at > NOW() - INTERVAL '2 days')
                      OR (status IN ('authenticated', 'active', 'pending') AND next_charge_at < NOW()))));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- ─── 8. Admin page ──────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_set_setting(p_scope TEXT, p_key TEXT, p_value TEXT) RETURNS VOID AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'not allowed'; END IF;
  IF p_key IN ('trial_days', 'trial_notice_days', 'price_monthly_inr', 'price_annual_inr', 'max_custom_engines', 'max_pinned_engines', 'max_top_links', 'max_note_words')
     AND p_value !~ '^[0-9]{1,6}$' THEN RAISE EXCEPTION 'that setting must be a whole number'; END IF;
  IF p_key IN ('price_monthly_inr', 'price_annual_inr', 'max_note_words') AND p_value::INTEGER < 1 THEN RAISE EXCEPTION 'that setting must be at least 1'; END IF;
  IF p_key IN ('otp_bypass_enabled', 'renewal_enabled') AND p_value NOT IN ('true', 'false') THEN RAISE EXCEPTION 'must be true or false'; END IF;
  IF p_scope = 'admin' THEN UPDATE public.admin_settings SET value = p_value, updated_at = NOW() WHERE key = p_key;
  ELSIF p_scope = 'app' THEN UPDATE public.app_settings SET value = p_value, updated_at = NOW() WHERE key = p_key;
  ELSE RAISE EXCEPTION 'unknown scope'; END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.admin_list_payments() RETURNS TABLE (
  id UUID, email TEXT, plan TEXT, amount_paise INTEGER, currency TEXT, status TEXT, created_at TIMESTAMPTZ, paid_at TIMESTAMPTZ
) AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'not allowed'; END IF;
  RETURN QUERY
    SELECT p.id, u.email, p.plan || CASE WHEN p.renewal_id IS NULL THEN '' ELSE ' (automatic)' END, p.amount_paise, p.currency, p.status, p.created_at, p.paid_at
    FROM public.payments p JOIN public.users u ON u.id = p.user_id ORDER BY p.created_at DESC LIMIT 200;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- ─── 9. Access code: count the try before looking at the code ─────────────────
-- Many guesses sent at the same moment could all pass the old "5 tries" check. This counts each one in a single step.
CREATE TABLE IF NOT EXISTS public.bypass_attempts (email text PRIMARY KEY, n integer NOT NULL DEFAULT 0, until timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.bypass_attempts ENABLE ROW LEVEL SECURITY;    -- no policies
CREATE OR REPLACE FUNCTION public.bypass_try(p_email text) RETURNS integer AS $$
  INSERT INTO public.bypass_attempts AS b (email, n, until) VALUES (p_email, 1, NOW() + INTERVAL '15 minutes')
  ON CONFLICT (email) DO UPDATE SET
    n     = CASE WHEN b.until < NOW() THEN 1 ELSE b.n + 1 END,
    until = CASE WHEN b.until < NOW() OR b.n < 5 THEN NOW() + INTERVAL '15 minutes' ELSE b.until END
  RETURNING n;
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public;
REVOKE EXECUTE ON FUNCTION public.bypass_try(text) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.bypass_try(text) TO service_role;

NOTIFY pgrst, 'reload schema';

-- Check: "secret_is_safe" must be true
SELECT (SELECT COUNT(*) FROM public.notes WHERE content_md IS NULL)                AS notes_still_to_convert,
       (SELECT COUNT(*) FROM public.payments WHERE status = 'paid')                AS paid_payments,
       (SELECT COUNT(*) FROM public.subscriptions WHERE paid_until > NOW())        AS paid_accounts,
       NOT has_function_privilege('anon', 'public.admin_setting(text)', 'EXECUTE') AS secret_is_safe;
