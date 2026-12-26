# Startnook — Database Design (Supabase)

> Version: 1.0 | Last Updated: 2026-05-24

---

## Overview

All persistent user data is stored in Supabase (PostgreSQL). The local layer (Chrome localStorage + IndexedDB) is a cache that syncs to Supabase when online. Supabase Row Level Security (RLS) is enabled on all tables.

**Sync strategy:** Write to local cache first → queue for sync → flush to Supabase when online. All tables include `updated_at` for conflict resolution (last-write-wins).

---

## Table Definitions

---

### `users`

Mirrors Supabase Auth `auth.users`. Extended with app-specific profile data.

```sql
CREATE TABLE public.users (
  id            UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email         TEXT NOT NULL UNIQUE,
  display_name  TEXT,
  avatar_url    TEXT,
  is_admin      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

**Notes:**
- `is_admin` is only true for `kachhadiya.harshil@silvertouch.com`.
- Populated automatically via a Supabase Auth trigger on `auth.users` INSERT.
- Never set `is_admin` via client code — only via Supabase dashboard or migration.

**RLS Policies:**
- `SELECT`: user can only read their own row (`auth.uid() = id`)
- `UPDATE`: user can only update their own row
- Admin can read all rows via service role key (server-side only)

---

### `subscriptions`

Tracks each user's subscription plan and status.

```sql
CREATE TABLE public.subscriptions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  plan            TEXT NOT NULL CHECK (plan IN ('free_trial', 'monthly', 'annual', 'lifetime')),
  status          TEXT NOT NULL CHECK (status IN ('active', 'expired', 'cancelled', 'paused')),
  trial_start     TIMESTAMPTZ,
  trial_end       TIMESTAMPTZ,
  current_period_start  TIMESTAMPTZ,
  current_period_end    TIMESTAMPTZ,
  gateway         TEXT CHECK (gateway IN ('razorpay', 'stripe', 'paypal', 'manual')),
  gateway_sub_id  TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

**Notes:**
- On first sign-in, insert a row with `plan = 'free_trial'`, `trial_start = NOW()`, `trial_end = NOW() + INTERVAL '30 days'`.
- Admin email: no row needed. App checks `users.is_admin` first and bypasses subscription logic entirely.

**RLS Policies:**
- `SELECT`: user can only read their own subscription
- `INSERT/UPDATE`: blocked from client; only service role (Edge Functions / webhooks) can write

---

### `payments`

Log of every payment transaction.

```sql
CREATE TABLE public.payments (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  subscription_id UUID REFERENCES public.subscriptions(id),
  gateway         TEXT NOT NULL,
  gateway_txn_id  TEXT UNIQUE,
  amount_cents    INTEGER NOT NULL,
  currency        TEXT NOT NULL DEFAULT 'USD',
  status          TEXT NOT NULL CHECK (status IN ('pending', 'success', 'failed', 'refunded')),
  plan            TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

**RLS Policies:**
- `SELECT`: user can only read their own payments
- `INSERT/UPDATE`: service role only (webhook handlers)

---

### `user_settings`

All user preferences — wallpaper, theme, layout, shortcuts.

```sql
CREATE TABLE public.user_settings (
  user_id           UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  wallpaper_id      TEXT,
  wallpaper_url     TEXT,
  theme_mode        TEXT NOT NULL DEFAULT 'auto' CHECK (theme_mode IN ('dark', 'light', 'auto')),
  accent_color      TEXT,
  user_name_display TEXT,
  clock_format      TEXT NOT NULL DEFAULT '12h' CHECK (clock_format IN ('12h', '24h')),
  sound_preset      TEXT,
  sound_volume      NUMERIC(3,2) NOT NULL DEFAULT 0.50,
  pomodoro_work     INTEGER NOT NULL DEFAULT 25,
  pomodoro_short    INTEGER NOT NULL DEFAULT 5,
  pomodoro_long     INTEGER NOT NULL DEFAULT 15,
  focus_blocklist   TEXT[] DEFAULT '{}',
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

**RLS Policies:**
- `SELECT/UPDATE`: user can only access their own row
- `INSERT`: allowed (upsert on first login)

---

### `todos`

User tasks with tag and subtask support.

```sql
CREATE TABLE public.todos (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  parent_id   UUID REFERENCES public.todos(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  is_done     BOOLEAN NOT NULL DEFAULT FALSE,
  priority    INTEGER NOT NULL DEFAULT 0,
  tag_name    TEXT,
  tag_color   TEXT,
  due_date    DATE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

**Notes:**
- `parent_id IS NULL` = top-level task. `parent_id IS NOT NULL` = subtask.
- `priority` used for drag-to-reorder sort order.

**RLS Policies:**
- Full CRUD: user can only access their own todos

---

### `notes`

Quick notes / scratch pad content.

```sql
CREATE TABLE public.notes (
  user_id     UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  content     TEXT NOT NULL DEFAULT '',
  word_count  INTEGER GENERATED ALWAYS AS (
                array_length(string_to_array(trim(content), ' '), 1)
              ) STORED,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

**Notes:**
- One note per user (the scratch pad). Upsert on every save.

**RLS Policies:**
- `SELECT/UPDATE/INSERT`: user can only access their own note

---

### `pomodoro_sessions`

Log of completed Pomodoro sessions.

```sql
CREATE TABLE public.pomodoro_sessions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  session_type  TEXT NOT NULL CHECK (session_type IN ('work', 'short_break', 'long_break')),
  duration_min  INTEGER NOT NULL,
  completed_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

**RLS Policies:**
- Full CRUD: user can only access their own sessions

---

### `error_logs`

System error log piped from the client-side Logger module.

```sql
CREATE TABLE public.error_logs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID REFERENCES public.users(id) ON DELETE SET NULL,
  level       TEXT NOT NULL CHECK (level IN ('error', 'warn', 'info')),
  module      TEXT NOT NULL,
  message     TEXT NOT NULL,
  stack       TEXT,
  context     JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

**RLS Policies:**
- `INSERT`: any authenticated user (errors logged server-side)
- `SELECT`: admin only (via service role)

---

## Indexes

```sql
-- Performance indexes
CREATE INDEX idx_todos_user_id         ON public.todos(user_id);
CREATE INDEX idx_todos_parent_id       ON public.todos(parent_id);
CREATE INDEX idx_pomodoro_user_id      ON public.pomodoro_sessions(user_id);
CREATE INDEX idx_pomodoro_completed    ON public.pomodoro_sessions(completed_at DESC);
CREATE INDEX idx_error_logs_created    ON public.error_logs(created_at DESC);
CREATE INDEX idx_payments_user_id      ON public.payments(user_id);
CREATE INDEX idx_subscriptions_user_id ON public.subscriptions(user_id);
```

---

## Supabase Edge Functions

| Function | Trigger | Purpose |
|----------|---------|---------|
| `on-auth-user-created` | Supabase Auth webhook: INSERT | Create `users` row + initial `subscriptions` free trial row |
| `razorpay-webhook` | Razorpay payment webhook | Update `subscriptions` + insert `payments` on success |
| `stripe-webhook` | Stripe payment webhook | Same as above for Stripe |
| `paypal-webhook` | PayPal IPN webhook | Same as above for PayPal |

---

## Local Cache Strategy (Chrome Extension)

| Data | Storage | TTL | Sync |
|------|---------|-----|------|
| User session | localStorage | Session | N/A |
| User settings | localStorage | Permanent | On change |
| Todos | IndexedDB | Permanent | On change, only what changed |
| Notes content (Markdown) | IndexedDB | Permanent | On change, only what changed |
| Pomodoro sessions | localStorage | Permanent | On session complete |
| Weather data | localStorage | 30 minutes | Background refresh |
| Wallpaper blob | IndexedDB | Permanent | Manual upload only |
| Sync queue | IndexedDB | Until flushed | On online event |

---

## Environment Variables

See `.env.example` for all required keys:

```
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
VITE_RAZORPAY_KEY_ID=
VITE_STRIPE_PUBLISHABLE_KEY=
VITE_PAYPAL_CLIENT_ID=
```
