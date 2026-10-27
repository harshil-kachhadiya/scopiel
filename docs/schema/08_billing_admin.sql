-- ═══════════════════════════════════════════════════════════════════════════════
-- SCOPIEL — admin settings, lifetime-free emails, free trial and payments.
-- Run ONCE in the Supabase SQL editor, AFTER 00_fresh_start.sql. Safe to run again.
--
-- You manage everything here from  Supabase -> Table Editor  (no admin page needed):
--
--   admin_settings        ONE row. Trial length, prices, the OTP bypass switch and its secret key.
--   free_access_emails    Emails that get SCOPIEL free for life. Add a row = that person never pays.
--   subscriptions         Each user's trial / paid period (created automatically at sign-up).
--   payments              Every Razorpay payment (written only by the payment functions).
--
-- Nothing in these four tables can be read or changed by the app directly: the app only calls the
-- small functions at the bottom (get_access, bypass_available). So the bypass key stays secret.
-- ═══════════════════════════════════════════════════════════════════════════════

-- ─── 1. admin_settings: one row of switches ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.admin_settings (
  id                  INTEGER     PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  trial_days          INTEGER     NOT NULL DEFAULT 30  CHECK (trial_days BETWEEN 0 AND 3650),
  trial_notice_days   INTEGER     NOT NULL DEFAULT 5   CHECK (trial_notice_days BETWEEN 0 AND 60),  -- show the "trial ending" bar this many days before
  price_monthly_inr   INTEGER     NOT NULL DEFAULT 349,
  price_annual_inr    INTEGER     NOT NULL DEFAULT 2499,
  otp_bypass_enabled  BOOLEAN     NOT NULL DEFAULT FALSE,   -- master switch for the access code
  otp_bypass_code     TEXT        NOT NULL DEFAULT '',      -- THE KEY. Set it yourself; keep it long. Never shown to the app.
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO public.admin_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- ─── 2. free_access_emails: lifetime free ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.free_access_emails (
  email       TEXT        PRIMARY KEY CHECK (email = lower(email)),   -- always lower case
  note        TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Example:  INSERT INTO public.free_access_emails (email, note) VALUES ('friend@example.com', 'family');

-- ─── 3. subscriptions: trial and paid periods ───────────────────────────────────
CREATE TABLE IF NOT EXISTS public.subscriptions (
  user_id            UUID        PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  plan               TEXT        NOT NULL DEFAULT 'trial' CHECK (plan IN ('trial', 'monthly', 'annual')),
  trial_ends_at      TIMESTAMPTZ NOT NULL,
  paid_until         TIMESTAMPTZ,                                   -- end of the paid period (null = never paid)
  gateway            TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── 4. payments ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.payments (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  gateway       TEXT        NOT NULL DEFAULT 'razorpay',
  gateway_ref   TEXT        NOT NULL UNIQUE,                       -- Razorpay payment-link id
  plan          TEXT        NOT NULL CHECK (plan IN ('monthly', 'annual')),
  amount_paise  INTEGER     NOT NULL,
  currency      TEXT        NOT NULL DEFAULT 'INR',
  status        TEXT        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  paid_at       TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_payments_user ON public.payments (user_id, created_at DESC);

-- ─── 5. Access rules ───────────────────────────────────────────────────────────
ALTER TABLE public.admin_settings      ENABLE ROW LEVEL SECURITY;   -- no policies: the app can never read these
ALTER TABLE public.free_access_emails  ENABLE ROW LEVEL SECURITY;   -- no policies
ALTER TABLE public.subscriptions       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments            ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS subscriptions_select_own ON public.subscriptions;
DROP POLICY IF EXISTS payments_select_own      ON public.payments;
CREATE POLICY subscriptions_select_own ON public.subscriptions FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY payments_select_own      ON public.payments      FOR SELECT USING (auth.uid() = user_id);
-- (inserts / updates happen only through the server functions, which use the service role)

-- ─── 6. A trial starts the moment a profile is created ──────────────────────────
CREATE OR REPLACE FUNCTION public.start_trial() RETURNS TRIGGER AS $$
DECLARE days INTEGER;
BEGIN
  SELECT trial_days INTO days FROM public.admin_settings WHERE id = 1;
  INSERT INTO public.subscriptions (user_id, trial_ends_at)
  VALUES (NEW.id, NOW() + make_interval(days => COALESCE(days, 30)))
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS on_user_created_start_trial ON public.users;
CREATE TRIGGER on_user_created_start_trial AFTER INSERT ON public.users FOR EACH ROW EXECUTE FUNCTION public.start_trial();

-- People who already have an account get their trial now
INSERT INTO public.subscriptions (user_id, trial_ends_at)
SELECT u.id, NOW() + make_interval(days => (SELECT trial_days FROM public.admin_settings WHERE id = 1))
FROM public.users u ON CONFLICT (user_id) DO NOTHING;

-- ─── 7. get_access(): the one question the app asks — "may this person use SCOPIEL?" ──
-- status: lifetime | paid | trial | expired
CREATE OR REPLACE FUNCTION public.get_access() RETURNS JSONB AS $$
DECLARE
  uid UUID := auth.uid();
  mail TEXT;
  s public.subscriptions%ROWTYPE;
  cfg public.admin_settings%ROWTYPE;
  result_status TEXT;
  ends TIMESTAMPTZ;
BEGIN
  IF uid IS NULL THEN RETURN jsonb_build_object('status', 'signed_out'); END IF;
  SELECT * INTO cfg FROM public.admin_settings WHERE id = 1;
  SELECT lower(email) INTO mail FROM public.users WHERE id = uid;
  SELECT * INTO s FROM public.subscriptions WHERE user_id = uid;

  IF mail IS NOT NULL AND EXISTS (SELECT 1 FROM public.free_access_emails WHERE email = mail) THEN
    result_status := 'lifetime'; ends := NULL;
  ELSIF s.paid_until IS NOT NULL AND s.paid_until > NOW() THEN
    result_status := 'paid'; ends := s.paid_until;
  ELSIF s.trial_ends_at IS NOT NULL AND s.trial_ends_at > NOW() THEN
    result_status := 'trial'; ends := s.trial_ends_at;
  ELSE
    result_status := 'expired'; ends := COALESCE(s.paid_until, s.trial_ends_at);
  END IF;

  RETURN jsonb_build_object(
    'status', result_status,
    'ends_at', ends,
    'days_left', CASE WHEN ends IS NULL THEN NULL ELSE GREATEST(0, CEIL(EXTRACT(EPOCH FROM (ends - NOW())) / 86400)) END,
    'plan', s.plan,
    'notice_days', cfg.trial_notice_days,
    'price_monthly_inr', cfg.price_monthly_inr,
    'price_annual_inr', cfg.price_annual_inr
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;

-- Same decision as a plain true/false, used by the data tables below
CREATE OR REPLACE FUNCTION public.has_access() RETURNS BOOLEAN AS $$
  SELECT (public.get_access() ->> 'status') IN ('lifetime', 'paid', 'trial');
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

-- Does the sign-in screen offer the access-code box? (just yes/no; the code itself never leaves the server)
CREATE OR REPLACE FUNCTION public.bypass_available() RETURNS BOOLEAN AS $$
  SELECT COALESCE((SELECT otp_bypass_enabled AND otp_bypass_code <> '' FROM public.admin_settings WHERE id = 1), FALSE);
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

REVOKE ALL ON FUNCTION public.get_access(), public.has_access(), public.bypass_available() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_access()         TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_access()         TO authenticated;
GRANT EXECUTE ON FUNCTION public.bypass_available()   TO anon, authenticated;

-- ─── 8. Without access, nothing new can be saved to the cloud (deleting is always allowed) ────────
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

NOTIFY pgrst, 'reload schema';

-- Check: one settings row, and every account has a subscription row
SELECT (SELECT COUNT(*) FROM public.admin_settings) AS admin_settings_rows,
       (SELECT COUNT(*) FROM public.users)          AS users,
       (SELECT COUNT(*) FROM public.subscriptions)  AS subscriptions;
