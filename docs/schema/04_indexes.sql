-- ═══════════════════════════════════════════════════════════════════
-- Startnook — Indexes
-- Run after 01_tables.sql
-- Partial indexes on deleted_at IS NULL = faster queries for active rows
-- ═══════════════════════════════════════════════════════════════════

-- ─── users ───────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_users_email
  ON public.users(email)
  WHERE deleted_at IS NULL;

-- ─── subscriptions ───────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_subscriptions_user_id
  ON public.subscriptions(user_id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_subscriptions_status
  ON public.subscriptions(status, plan)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_subscriptions_trial_end
  ON public.subscriptions(trial_end)
  WHERE plan = 'free_trial' AND deleted_at IS NULL;

-- ─── payments ────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_payments_user_id
  ON public.payments(user_id);

CREATE INDEX IF NOT EXISTS idx_payments_status
  ON public.payments(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payments_gateway_txn
  ON public.payments(gateway_txn_id)
  WHERE gateway_txn_id IS NOT NULL;

-- ─── todos ───────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_todos_user_active
  ON public.todos(user_id, priority)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_todos_parent_id
  ON public.todos(parent_id)
  WHERE parent_id IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_todos_updated
  ON public.todos(user_id, updated_at DESC)
  WHERE deleted_at IS NULL;

-- ─── notes ───────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_notes_user_id
  ON public.notes(user_id)
  WHERE deleted_at IS NULL;

-- ─── pomodoro_sessions ───────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_pomodoro_user_id
  ON public.pomodoro_sessions(user_id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_pomodoro_completed
  ON public.pomodoro_sessions(user_id, completed_at DESC)
  WHERE deleted_at IS NULL;

-- ─── error_logs ──────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_error_logs_created
  ON public.error_logs(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_error_logs_level
  ON public.error_logs(level, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_error_logs_user_id
  ON public.error_logs(user_id)
  WHERE user_id IS NOT NULL;
