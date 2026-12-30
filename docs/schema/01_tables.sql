-- ═══════════════════════════════════════════════════════════════════
-- Startnook — Table Definitions
-- Run this file ONCE on a fresh Supabase project.
-- Order matters — users must exist before subscriptions etc.
-- ═══════════════════════════════════════════════════════════════════

-- ─── 1. users ────────────────────────────────────────────────────────────────
-- Mirrors auth.users. Extended with app-specific profile fields.
-- Auto-populated by trigger on_auth_user_created (see 03_triggers.sql)

CREATE TABLE IF NOT EXISTS public.users (
  id            UUID        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email         TEXT        NOT NULL UNIQUE,
  display_name  TEXT,
  avatar_url    TEXT,
  is_admin      BOOLEAN     NOT NULL DEFAULT FALSE,
  deleted_at    TIMESTAMPTZ          DEFAULT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── 2. auth_settings ────────────────────────────────────────────────────────
-- Single-row admin-controlled auth configuration.
-- Constraint enforces only 1 row ever exists.

CREATE TABLE IF NOT EXISTS public.auth_settings (
  id                   INTEGER     PRIMARY KEY DEFAULT 1,
  email_otp_enabled    BOOLEAN     NOT NULL DEFAULT TRUE,
  google_enabled       BOOLEAN     NOT NULL DEFAULT TRUE,
  default_otp_enabled  BOOLEAN     NOT NULL DEFAULT FALSE,
  default_otp_code     TEXT        NOT NULL DEFAULT '000000',
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT single_row CHECK (id = 1)
);

INSERT INTO public.auth_settings (id, email_otp_enabled, google_enabled, default_otp_enabled, default_otp_code)
VALUES (1, true, true, false, '000000')
ON CONFLICT (id) DO NOTHING;

-- ─── 3. subscriptions ────────────────────────────────────────────────────────
-- One row per user. Auto-created as free_trial by trigger.

CREATE TABLE IF NOT EXISTS public.subscriptions (
  id                   UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id              UUID        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  plan                 TEXT        NOT NULL CHECK (plan IN ('free_trial','monthly','annual','lifetime')),
  status               TEXT        NOT NULL CHECK (status IN ('active','expired','cancelled','paused')),
  trial_start          TIMESTAMPTZ,
  trial_end            TIMESTAMPTZ,
  current_period_start TIMESTAMPTZ,
  current_period_end   TIMESTAMPTZ,
  gateway              TEXT        CHECK (gateway IN ('razorpay','stripe','paypal','manual')),
  gateway_sub_id       TEXT,
  deleted_at           TIMESTAMPTZ          DEFAULT NULL,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── 4. payments ─────────────────────────────────────────────────────────────
-- Immutable financial record. Never soft-deleted — only archived.

CREATE TABLE IF NOT EXISTS public.payments (
  id              UUID    PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID    NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  subscription_id UUID    REFERENCES public.subscriptions(id),
  gateway         TEXT    NOT NULL,
  gateway_txn_id  TEXT    UNIQUE,
  amount_cents    INTEGER NOT NULL,
  currency        TEXT    NOT NULL DEFAULT 'INR',
  status          TEXT    NOT NULL CHECK (status IN ('pending','success','failed','refunded')),
  plan            TEXT    NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── 5. user_settings ────────────────────────────────────────────────────────
-- One row per user. Upserted on every settings change.

CREATE TABLE IF NOT EXISTS public.user_settings (
  user_id           UUID        PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  wallpaper_id      TEXT,
  wallpaper_url     TEXT,
  theme_mode        TEXT        NOT NULL DEFAULT 'auto' CHECK (theme_mode IN ('dark','light','auto')),
  accent_color      TEXT,
  user_name_display TEXT,
  clock_format      TEXT        NOT NULL DEFAULT '12h' CHECK (clock_format IN ('12h','24h')),
  sound_preset      TEXT,
  sound_volume      NUMERIC(3,2) NOT NULL DEFAULT 0.50,
  pomodoro_work     INTEGER     NOT NULL DEFAULT 25,
  pomodoro_short    INTEGER     NOT NULL DEFAULT 5,
  pomodoro_long     INTEGER     NOT NULL DEFAULT 15,
  focus_blocklist   TEXT[]      DEFAULT '{}',
  deleted_at        TIMESTAMPTZ          DEFAULT NULL,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── 6. todos ────────────────────────────────────────────────────────────────
-- Supports subtasks via parent_id (max 1 level deep).
-- Soft-deleted — never hard-deleted from client.

CREATE TABLE IF NOT EXISTS public.todos (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  parent_id   UUID        REFERENCES public.todos(id) ON DELETE CASCADE,
  title       TEXT        NOT NULL,
  is_done     BOOLEAN     NOT NULL DEFAULT FALSE,
  priority    INTEGER     NOT NULL DEFAULT 0,
  tag_name    TEXT,
  tag_color   TEXT,
  due_date    DATE,
  deleted_at  TIMESTAMPTZ          DEFAULT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── 7a. note_folders ───────────────────────────────────────────────────────
-- User-created folders to organise notes.

CREATE TABLE IF NOT EXISTS public.note_folders (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name       TEXT        NOT NULL DEFAULT 'New Folder',
  icon       TEXT        NOT NULL DEFAULT '📁',
  position   INTEGER     NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── 7b. notes ───────────────────────────────────────────────────────────────
-- Multi-note per user. Stores full rich-text HTML (content_html).
-- Soft-deleted — deleted_at IS NULL means active.

CREATE TABLE IF NOT EXISTS public.notes (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  folder_id    UUID        REFERENCES public.note_folders(id) ON DELETE SET NULL,
  title        TEXT        NOT NULL DEFAULT 'Untitled',
  content_html TEXT        NOT NULL DEFAULT '',
  position     INTEGER     NOT NULL DEFAULT 0,
  deleted_at   TIMESTAMPTZ          DEFAULT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── 8. pomodoro_sessions ────────────────────────────────────────────────────
-- Append-only session log. Soft-deleted for admin cleanup.

CREATE TABLE IF NOT EXISTS public.pomodoro_sessions (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  session_type  TEXT        NOT NULL CHECK (session_type IN ('work','short_break','long_break')),
  duration_min  INTEGER     NOT NULL,
  deleted_at    TIMESTAMPTZ          DEFAULT NULL,
  completed_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── 9. app_settings ─────────────────────────────────────────────────────────
-- Single-row global settings controlled by admin.

CREATE TABLE IF NOT EXISTS public.app_settings (
  id                   INTEGER     PRIMARY KEY DEFAULT 1,
  max_custom_engines   INTEGER     NOT NULL DEFAULT 5,
  max_pinned_engines   INTEGER     NOT NULL DEFAULT 3,
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT app_settings_single_row CHECK (id = 1)
);

INSERT INTO public.app_settings (id, max_custom_engines, max_pinned_engines)
VALUES (1, 5, 3)
ON CONFLICT (id) DO NOTHING;

-- ─── 10. custom_search_engines ───────────────────────────────────────────────
-- Per-user custom search engines added from the search bar dropdown.

CREATE TABLE IF NOT EXISTS public.custom_search_engines (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name        TEXT        NOT NULL,
  search_url  TEXT        NOT NULL,
  icon        TEXT        NOT NULL DEFAULT '🔍',
  position    INTEGER     NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── 11. error_logs ───────────────────────────────────────────────────────────
-- Client-side errors piped from Logger module.
-- INSERT for all auth'd users; SELECT only for admin.

CREATE TABLE IF NOT EXISTS public.error_logs (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID        REFERENCES public.users(id) ON DELETE SET NULL,
  level       TEXT        NOT NULL CHECK (level IN ('error','warn','info')),
  module      TEXT        NOT NULL,
  message     TEXT        NOT NULL,
  stack       TEXT,
  context     JSONB,
  deleted_at  TIMESTAMPTZ          DEFAULT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
