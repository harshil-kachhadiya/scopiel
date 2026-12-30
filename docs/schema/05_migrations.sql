-- ═══════════════════════════════════════════════════════════════════
-- Startnook — Migrations
-- Run these ONLY if tables were created WITHOUT the updated columns.
-- Safe to run multiple times (uses IF NOT EXISTS / ON CONFLICT DO NOTHING).
-- ═══════════════════════════════════════════════════════════════════

-- ─── Migration 001: Add soft delete to existing tables ───────────────────────

ALTER TABLE public.todos
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL;

ALTER TABLE public.notes
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL;

ALTER TABLE public.user_settings
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL;

ALTER TABLE public.pomodoro_sessions
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL;

ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL;

ALTER TABLE public.error_logs
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL;

-- ─── Migration 002: Add default_otp columns to auth_settings ─────────────────

ALTER TABLE public.auth_settings
  ADD COLUMN IF NOT EXISTS default_otp_enabled BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.auth_settings
  ADD COLUMN IF NOT EXISTS default_otp_code TEXT NOT NULL DEFAULT '000000';

-- ─── Migration 003: Replace catch-all RLS with per-operation policies ─────────
-- (Run 02_rls_policies.sql after this — it uses DROP POLICY IF EXISTS)

-- ─── Migration 004: Add auto-updated_at triggers ─────────────────────────────
-- (Run 03_triggers_functions.sql — uses DROP TRIGGER IF EXISTS)

-- ─── Migration 005: Seed free trial for existing users with no subscription ───

INSERT INTO public.subscriptions (user_id, plan, status, trial_start, trial_end)
SELECT
  u.id,
  'free_trial',
  'active',
  NOW(),
  NOW() + INTERVAL '30 days'
FROM public.users u
WHERE NOT EXISTS (
  SELECT 1 FROM public.subscriptions s WHERE s.user_id = u.id
)
ON CONFLICT DO NOTHING;

-- ─── Migration 006: Set is_admin = true for admin email ──────────────────────
-- Replace the email below with your admin email before running.

UPDATE public.users
SET is_admin = TRUE
WHERE email = 'harshil23kachhadiya@gmail.com';

-- ─── Verify migrations ───────────────────────────────────────────────────────
-- Run this SELECT to confirm all columns exist:

/*
SELECT
  table_name,
  column_name,
  data_type,
  column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND column_name IN ('deleted_at','default_otp_enabled','default_otp_code')
ORDER BY table_name, column_name;
*/
