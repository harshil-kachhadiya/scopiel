-- ═══════════════════════════════════════════════════════════════════════════════
-- Startnook 1.93 — why people remove Startnook. Asked on website/feedback.html, shown on the Admin page.
-- Run in the Supabase SQL editor AFTER 08. Safe to run again. Nothing is deleted, and no other function is changed.
--
-- An answer has no name, email or account: the reason, what the person typed (if anything), the version and the time.
-- ═══════════════════════════════════════════════════════════════════════════════

-- Nobody can read or write this table directly: only through the two functions below.
CREATE TABLE IF NOT EXISTS public.feedback (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reason     TEXT        NOT NULL CHECK (reason IN ('chrome', 'signin', 'missing', 'broken', 'slow', 'other')),
  comment    TEXT        CHECK (char_length(comment) <= 1000),
  version    TEXT        CHECK (version ~ '^[0-9]{1,4}(\.[0-9]{1,4}){1,3}$')
);
ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.feedback FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS idx_feedback_created ON public.feedback (created_at DESC);

-- ─── 1. The website sends an answer ─────────────────────────────────────────────────────────
-- No sign-in, because these people have just left. So there is a limit for everyone together: a script cannot fill the database.
CREATE OR REPLACE FUNCTION public.leave_feedback(p_reason TEXT, p_comment TEXT DEFAULT NULL, p_version TEXT DEFAULT NULL) RETURNS VOID AS $$
BEGIN
  IF p_reason IS NULL OR p_reason NOT IN ('chrome', 'signin', 'missing', 'broken', 'slow', 'other') THEN RAISE EXCEPTION 'unknown reason'; END IF;
  IF (SELECT COUNT(*) FROM public.feedback WHERE created_at > NOW() - INTERVAL '1 hour') >= 60
  OR (SELECT COUNT(*) FROM public.feedback WHERE created_at > NOW() - INTERVAL '1 day') >= 300 THEN RAISE EXCEPTION 'too many answers'; END IF;
  INSERT INTO public.feedback (reason, comment, version)
  VALUES (p_reason, NULLIF(BTRIM(LEFT(p_comment, 1000), E' \n\r\t'), ''), CASE WHEN p_version ~ '^[0-9]{1,4}(\.[0-9]{1,4}){1,3}$' THEN p_version END);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.leave_feedback(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.leave_feedback(TEXT, TEXT, TEXT) TO anon, authenticated;

-- ─── 2. Admin page ──────────────────────────────────────────────────────────────────────────
-- The numbers count every answer; the list has the newest 300.
CREATE OR REPLACE FUNCTION public.admin_feedback() RETURNS JSONB AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'not allowed'; END IF;
  RETURN jsonb_build_object(
    'counts', (SELECT COALESCE(jsonb_object_agg(c.reason, c.n), '{}') FROM (SELECT reason, COUNT(*) AS n FROM public.feedback GROUP BY reason) c),
    'rows',   (SELECT COALESCE(jsonb_agg(to_jsonb(f) ORDER BY f.created_at DESC), '[]') FROM (SELECT id, created_at, reason, comment, version FROM public.feedback ORDER BY created_at DESC LIMIT 300) f));
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE SET search_path = public;
REVOKE ALL ON FUNCTION public.admin_feedback() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_feedback() TO authenticated;

NOTIFY pgrst, 'reload schema';

-- Check: all three must say true
SELECT NOT has_table_privilege('anon', 'public.feedback', 'SELECT')                          AS nobody_can_read_it,
       has_function_privilege('anon', 'public.leave_feedback(text, text, text)', 'EXECUTE')  AS website_can_send,
       NOT has_function_privilege('anon', 'public.admin_feedback()', 'EXECUTE')              AS only_admins_can_list;
