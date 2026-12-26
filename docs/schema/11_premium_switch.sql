-- ═══════════════════════════════════════════════════════════════════════════════
-- Startnook 1.77 — one switch for Premium. Off by default: everything is free for everyone.
-- Run in the Supabase SQL editor AFTER 00, 08, 09 and 10. Safe to run again: the switch stays as you set it.
-- If you ever run 08 or 10 again, run this one again after them (it replaces some of their functions).
-- Nothing is deleted.
--
--   off   no trial, no prices, no payment screen, for new and existing accounts. The app limits
--         (words per note, shortcuts, search engines) still apply.
--   on    as before: free trial, then a plan. Trial and paid time stood still while it was off.
-- ═══════════════════════════════════════════════════════════════════════════════

INSERT INTO public.admin_settings (key, value, description) VALUES
  ('premium_enabled', 'false', 'true = free trial, prices and the payment screen. Off: everything is free for everyone')
ON CONFLICT (key) DO NOTHING;

-- Also asked by the sign-in screen, before anyone is signed in. It says yes or no, nothing else.
CREATE OR REPLACE FUNCTION public.premium_on() RETURNS BOOLEAN AS $$
  SELECT COALESCE(public.admin_setting('premium_enabled') = 'true', FALSE);
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;
REVOKE ALL ON FUNCTION public.premium_on() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.premium_on() TO anon, authenticated, service_role;

-- ─── 1. The access decision ─────────────────────────────────────────────────────────────────
-- Off: everybody is answered 'lifetime'. Every version of the app that is already installed understands that, and so do
-- the rules that guard the notes and the payment functions (they refuse to take money then). "premium": false tells
-- version 1.77 and later to leave out everything about plans.
CREATE OR REPLACE FUNCTION public.access_for(uid UUID) RETURNS JSONB AS $$
DECLARE
  mail TEXT; s public.subscriptions%ROWTYPE; r public.renewals%ROWTYPE; st TEXT; ends TIMESTAMPTZ; premium BOOLEAN := public.premium_on();
BEGIN
  SELECT lower(email) INTO mail FROM auth.users WHERE id = uid;            -- the address they signed in with
  SELECT * INTO s FROM public.subscriptions WHERE user_id = uid;
  SELECT * INTO r FROM public.renewals WHERE user_id = uid AND status IN ('authenticated', 'active', 'pending') ORDER BY created_at DESC LIMIT 1;
  IF NOT premium THEN st := 'lifetime'; ends := NULL;
  ELSIF mail IS NOT NULL AND EXISTS (SELECT 1 FROM public.free_access_emails WHERE email = mail) THEN st := 'lifetime'; ends := NULL;
  ELSIF r.id IS NOT NULL AND s.paid_until + INTERVAL '4 days' > NOW() THEN  -- Razorpay tries a failed automatic payment again for three days: do not lock people out meanwhile
    st := 'paid'; ends := s.paid_until + INTERVAL '4 days';
  ELSIF s.paid_until IS NOT NULL AND s.paid_until > NOW() THEN st := 'paid'; ends := s.paid_until;
  ELSIF s.trial_ends_at IS NOT NULL AND s.trial_ends_at > NOW() THEN st := 'trial'; ends := s.trial_ends_at;
  ELSE st := 'expired'; ends := COALESCE(s.paid_until, s.trial_ends_at);
  END IF;
  RETURN jsonb_build_object('status', st, 'ends_at', ends, 'plan', s.plan, 'premium', premium,
    'days_left', CASE WHEN ends IS NULL THEN NULL ELSE GREATEST(0, CEIL(EXTRACT(EPOCH FROM (ends - NOW())) / 86400)) END,
    'renewal', CASE WHEN r.id IS NULL THEN NULL WHEN r.status = 'pending' THEN 'failing' ELSE 'on' END,
    'renews_at', CASE WHEN r.id IS NOT NULL THEN COALESCE(r.next_charge_at, s.paid_until) END);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;
REVOKE ALL ON FUNCTION public.access_for(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.access_for(UUID) TO service_role;

-- ─── 2. Trial and paid time stand still while Premium is off ────────────────────────────────
-- Without this, switching Premium on after some months would lock everyone out at once, also people who had paid
-- or who had joined only the day before. A trigger, so it also works when you edit the row in the Table Editor.
-- updated_at of this row = when the switch was last turned.
CREATE OR REPLACE FUNCTION public.premium_switched() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.value IS NOT DISTINCT FROM OLD.value THEN NEW.updated_at := OLD.updated_at; RETURN NEW; END IF;
  IF NEW.value NOT IN ('true', 'false') THEN RAISE EXCEPTION 'must be true or false'; END IF;
  NEW.updated_at := NOW();
  IF NEW.value = 'true' THEN
    UPDATE public.subscriptions SET
      trial_ends_at = CASE WHEN trial_ends_at > GREATEST(OLD.updated_at, created_at) THEN trial_ends_at + (NOW() - GREATEST(OLD.updated_at, created_at)) ELSE trial_ends_at END,
      paid_until    = CASE WHEN paid_until    > GREATEST(OLD.updated_at, created_at) THEN paid_until    + (NOW() - GREATEST(OLD.updated_at, created_at)) ELSE paid_until    END,
      updated_at    = NOW()
    WHERE trial_ends_at > GREATEST(OLD.updated_at, created_at) OR paid_until > GREATEST(OLD.updated_at, created_at);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.premium_switched() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS premium_switched ON public.admin_settings;
CREATE TRIGGER premium_switched BEFORE UPDATE ON public.admin_settings FOR EACH ROW WHEN (OLD.key = 'premium_enabled') EXECUTE FUNCTION public.premium_switched();

-- ─── 3. Admin page ──────────────────────────────────────────────────────────────────────────
-- Automatic payments that Razorpay still makes. With Premium off these people would pay for something that is free: the Admin page warns.
CREATE OR REPLACE FUNCTION public.admin_running_renewals() RETURNS INTEGER AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'not allowed'; END IF;
  RETURN (SELECT COUNT(*) FROM public.renewals WHERE status IN ('authenticated', 'active', 'pending'));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;
REVOKE ALL ON FUNCTION public.admin_running_renewals() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_running_renewals() TO authenticated;

NOTIFY pgrst, 'reload schema';

-- Check: premium_is_on says false until you switch it on in the Admin page
SELECT public.premium_on()                                                                                     AS premium_is_on,
       (SELECT COUNT(*) FROM public.users)                                                                     AS accounts,
       (SELECT COUNT(*) FROM public.renewals WHERE status IN ('authenticated', 'active', 'pending'))           AS automatic_payments_still_running,
       NOT has_function_privilege('anon', 'public.admin_setting(text)', 'EXECUTE')                             AS secret_is_safe;
