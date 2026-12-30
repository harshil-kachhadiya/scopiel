# Startnook — What I Need To Do (Manual Tasks)

> Aa file ma badhu j chhe jo CODE thi nai thay — tare manually karvanu chhe.
> Code changes Claude kare chhe. Aa list tari chhe.

---

## STATUS LEGEND
- `[ ]` — Pending
- `[x]` — Done
- `[!]` — Blocked / Issue

---

## ─── SECTION 1: Environment Setup ───────────────────────────────────────────

### 1.1 `.env` file fill karo

File path: `.env` in the project folder (next to `package.json`)

| Variable | Where to find | Status |
|----------|--------------|--------|
| `VITE_SUPABASE_URL` | Supabase → Project Settings → API → Project URL (NO `/rest/v1/` at end) | `[x]` |
| `VITE_SUPABASE_ANON_KEY` | Supabase → Project Settings → API → `anon public` key | `[x]` |
| `VITE_ADMIN_EMAIL` | Taro email (always free, no payment) | `[x]` |
| `VITE_GOOGLE_CLIENT_ID` | Google Cloud Console → OAuth 2.0 → Chrome Extension type client ID | `[ ]` |
| `VITE_RAZORPAY_KEY_ID` | Razorpay Dashboard → Settings → API Keys | `[ ]` |
| `VITE_STRIPE_PUBLISHABLE_KEY` | Stripe Dashboard → Developers → API Keys | `[ ]` |
| `VITE_PAYPAL_CLIENT_ID` | PayPal Developer → Apps & Credentials | `[ ]` |

**Format check:**
```
✅ VITE_SUPABASE_URL=https://abcdef.supabase.co
❌ VITE_SUPABASE_URL=https://abcdef.supabase.co/rest/v1/
❌ VITE_SUPABASE_URL=https://abcdef.supabase.co/
```

---

## ─── SECTION 2: Google Cloud Console ────────────────────────────────────────

URL: https://console.cloud.google.com

### 2.1 Chrome Extension OAuth Client banavo

**Steps:**
1. APIs & Services → Credentials → Create Credentials → OAuth 2.0 Client ID
2. Application type: **Chrome Extension** select karo
3. Name: `Startnook Extension`
4. Extension ID: `cchobmpiapafdilgdpdaanimbkplahmm` (taro current ID)
5. Create → Client ID copy karo → `.env` ma `VITE_GOOGLE_CLIENT_ID` ma nakho

**Status:** `[ ]`

> ⚠️ Note: Chrome Extension type client ma koi secret nai hotu — that's correct.
> Web Application type use karva nai — te kaam nai karse.

---

## ─── SECTION 3: Supabase Dashboard ─────────────────────────────────────────

URL: https://app.supabase.com → taro project

### 3.1 Email Provider Enable karo

1. Authentication → Providers → Email
2. Enable toggle ON karo
3. "Confirm email" → ON
4. Save

**Status:** `[ ]`

---

### 3.2 Google Provider Configure karo (Optional — for Google login)

1. Authentication → Providers → Google
2. Enable toggle ON karo
3. Client ID: Chrome Extension OAuth Client ID (same as `VITE_GOOGLE_CLIENT_ID`)
4. Client Secret: blank rehva do (Chrome Extension clients have no secret)
5. Save

**Status:** `[ ]`

---

### 3.3 Redirect URLs add karo

1. Authentication → URL Configuration → Redirect URLs
2. Add: `https://cchobmpiapafdilgdpdaanimbkplahmm.chromiumapp.org/**`
3. Save

**Status:** `[ ]`

---

### 3.4 SQL Tables — RUN KARO (SQL Editor ma paste karvo)

Authentication → SQL Editor → New Query → paste → Run

---

#### TABLE 1: `users`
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

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

CREATE POLICY "users_own" ON public.users
  FOR ALL USING (auth.uid() = id);

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.users (id, email, display_name, avatar_url)
  VALUES (
    NEW.id,
    NEW.email,
    NEW.raw_user_meta_data->>'full_name',
    NEW.raw_user_meta_data->>'avatar_url'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
```
**Status:** `[ ]`

---

#### TABLE 2: `auth_settings`
```sql
CREATE TABLE public.auth_settings (
  id                INTEGER PRIMARY KEY DEFAULT 1,
  email_otp_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  google_enabled    BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT single_row CHECK (id = 1)
);

INSERT INTO public.auth_settings (id, email_otp_enabled, google_enabled)
VALUES (1, true, true);

ALTER TABLE public.auth_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "read_auth_settings" ON public.auth_settings
  FOR SELECT USING (true);

CREATE POLICY "admin_update_auth_settings" ON public.auth_settings
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM public.users
      WHERE id = auth.uid() AND is_admin = true
    )
  );
```
**Status:** `[ ]`

---

#### TABLE 3: `subscriptions`
```sql
CREATE TABLE public.subscriptions (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  plan                  TEXT NOT NULL CHECK (plan IN ('free_trial','monthly','annual','lifetime')),
  status                TEXT NOT NULL CHECK (status IN ('active','expired','cancelled','paused')),
  trial_start           TIMESTAMPTZ,
  trial_end             TIMESTAMPTZ,
  current_period_start  TIMESTAMPTZ,
  current_period_end    TIMESTAMPTZ,
  gateway               TEXT CHECK (gateway IN ('razorpay','stripe','paypal','manual')),
  gateway_sub_id        TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "subscriptions_own" ON public.subscriptions
  FOR SELECT USING (auth.uid() = user_id);
```
**Status:** `[ ]`

---

#### TABLE 4: `user_settings`
```sql
CREATE TABLE public.user_settings (
  user_id           UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  wallpaper_id      TEXT,
  wallpaper_url     TEXT,
  theme_mode        TEXT NOT NULL DEFAULT 'auto' CHECK (theme_mode IN ('dark','light','auto')),
  accent_color      TEXT,
  user_name_display TEXT,
  clock_format      TEXT NOT NULL DEFAULT '12h' CHECK (clock_format IN ('12h','24h')),
  sound_preset      TEXT,
  sound_volume      NUMERIC(3,2) NOT NULL DEFAULT 0.50,
  pomodoro_work     INTEGER NOT NULL DEFAULT 25,
  pomodoro_short    INTEGER NOT NULL DEFAULT 5,
  pomodoro_long     INTEGER NOT NULL DEFAULT 15,
  focus_blocklist   TEXT[] DEFAULT '{}',
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "user_settings_own" ON public.user_settings
  FOR ALL USING (auth.uid() = user_id);
```
**Status:** `[ ]`

---

#### TABLE 5: `todos`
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

CREATE INDEX idx_todos_user_id   ON public.todos(user_id);
CREATE INDEX idx_todos_parent_id ON public.todos(parent_id);

ALTER TABLE public.todos ENABLE ROW LEVEL SECURITY;

CREATE POLICY "todos_own" ON public.todos
  FOR ALL USING (auth.uid() = user_id);
```
**Status:** `[ ]`

---

#### TABLE 6: `notes`
```sql
CREATE TABLE public.notes (
  user_id    UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  content    TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "notes_own" ON public.notes
  FOR ALL USING (auth.uid() = user_id);
```
**Status:** `[ ]`

---

#### TABLE 7: `pomodoro_sessions`
```sql
CREATE TABLE public.pomodoro_sessions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  session_type  TEXT NOT NULL CHECK (session_type IN ('work','short_break','long_break')),
  duration_min  INTEGER NOT NULL,
  completed_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_pomodoro_user      ON public.pomodoro_sessions(user_id);
CREATE INDEX idx_pomodoro_completed ON public.pomodoro_sessions(completed_at DESC);

ALTER TABLE public.pomodoro_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "pomodoro_own" ON public.pomodoro_sessions
  FOR ALL USING (auth.uid() = user_id);
```
**Status:** `[ ]`

---

#### TABLE 8: `payments`
```sql
CREATE TABLE public.payments (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  subscription_id UUID REFERENCES public.subscriptions(id),
  gateway         TEXT NOT NULL,
  gateway_txn_id  TEXT UNIQUE,
  amount_cents    INTEGER NOT NULL,
  currency        TEXT NOT NULL DEFAULT 'INR',
  status          TEXT NOT NULL CHECK (status IN ('pending','success','failed','refunded')),
  plan            TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_payments_user ON public.payments(user_id);

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "payments_own" ON public.payments
  FOR SELECT USING (auth.uid() = user_id);
```
**Status:** `[ ]`

---

#### TABLE 9: `error_logs`
```sql
CREATE TABLE public.error_logs (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID REFERENCES public.users(id) ON DELETE SET NULL,
  level      TEXT NOT NULL CHECK (level IN ('error','warn','info')),
  module     TEXT NOT NULL,
  message    TEXT NOT NULL,
  stack      TEXT,
  context    JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_error_logs_created ON public.error_logs(created_at DESC);

ALTER TABLE public.error_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "error_logs_insert" ON public.error_logs
  FOR INSERT WITH CHECK (true);

CREATE POLICY "error_logs_admin_read" ON public.error_logs
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.users
      WHERE id = auth.uid() AND is_admin = true
    )
  );
```
**Status:** `[ ]`

---

### 3.5 Admin user set karo

Pehle sign in karo extension thi, pachhi SQL Editor ma run karo:

```sql
UPDATE public.users
SET is_admin = true
WHERE email = 'harshil23kachhadiya@gmail.com';
```

**Status:** `[ ]`

---

### 3.6 Account Linking enable karo (same email = same account)

1. Authentication → Settings
2. "Allow users to link multiple OAuth accounts to a single account via email" → ON
3. Save

**Status:** `[ ]`

---

### 3.7 Soft Delete + Full CRUD Migration — RUN KARO

> Aa SQL badha tables ma `deleted_at` column add karse.
> Jo tables pehle thi baneli hoy to ALTER TABLE use karo.
> Jo navi banavo to CREATE TABLE ma j `deleted_at` include chhe.

**Run in SQL Editor:**

```sql
-- ── Add deleted_at to todos ────────────────────────────────────────────────
ALTER TABLE public.todos
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_todos_deleted ON public.todos(deleted_at)
  WHERE deleted_at IS NULL;

-- Update RLS: SELECT only shows non-deleted rows
DROP POLICY IF EXISTS "todos_own" ON public.todos;

CREATE POLICY "todos_select" ON public.todos
  FOR SELECT USING (auth.uid() = user_id AND deleted_at IS NULL);

CREATE POLICY "todos_insert" ON public.todos
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "todos_update" ON public.todos
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "todos_delete" ON public.todos
  FOR DELETE USING (auth.uid() = user_id);

-- ── Add deleted_at to pomodoro_sessions ────────────────────────────────────
ALTER TABLE public.pomodoro_sessions
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_pomodoro_deleted ON public.pomodoro_sessions(deleted_at)
  WHERE deleted_at IS NULL;

-- ── Add deleted_at to notes ─────────────────────────────────────────────────
ALTER TABLE public.notes
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL;

-- ── Add deleted_at to user_settings ─────────────────────────────────────────
ALTER TABLE public.user_settings
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ DEFAULT NULL;

-- ── Full CRUD policies for todos (separate policies per operation) ──────────
-- (Already done above — replaces old "todos_own" ALL policy)

-- ── Full CRUD policies for notes ───────────────────────────────────────────
DROP POLICY IF EXISTS "notes_own" ON public.notes;

CREATE POLICY "notes_select" ON public.notes
  FOR SELECT USING (auth.uid() = user_id AND deleted_at IS NULL);

CREATE POLICY "notes_insert" ON public.notes
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "notes_update" ON public.notes
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "notes_delete" ON public.notes
  FOR DELETE USING (auth.uid() = user_id);

-- ── Full CRUD policies for user_settings ───────────────────────────────────
DROP POLICY IF EXISTS "user_settings_own" ON public.user_settings;

CREATE POLICY "settings_select" ON public.user_settings
  FOR SELECT USING (auth.uid() = user_id AND deleted_at IS NULL);

CREATE POLICY "settings_insert" ON public.user_settings
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "settings_update" ON public.user_settings
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "settings_delete" ON public.user_settings
  FOR DELETE USING (auth.uid() = user_id);

-- ── Purge function (admin can call to permanently remove old soft-deleted rows) ──
CREATE OR REPLACE FUNCTION public.purge_soft_deleted(table_name TEXT, older_than_days INT DEFAULT 30)
RETURNS INT AS $$
DECLARE
  deleted_count INT;
BEGIN
  EXECUTE format(
    'DELETE FROM public.%I WHERE deleted_at IS NOT NULL AND deleted_at < NOW() - INTERVAL ''%s days''',
    table_name, older_than_days
  );
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Usage: SELECT public.purge_soft_deleted('todos', 30);
```

**Status:** `[ ]`

---

### 3.8 Subscriptions — Auto free trial on signup

Make sure `on_auth_user_created` trigger exists (Section 3.4 TABLE 1). Then add free trial creation:

```sql
-- Create free trial on first user creation
CREATE OR REPLACE FUNCTION public.create_free_trial()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.subscriptions (
    user_id, plan, status, trial_start, trial_end
  ) VALUES (
    NEW.id,
    'free_trial',
    'active',
    NOW(),
    NOW() + INTERVAL '30 days'
  )
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE TRIGGER on_user_created_trial
  AFTER INSERT ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.create_free_trial();
```

**Status:** `[ ]`

---

### 3.9 Notes v2 Tables — RUN KARO (Notes with folders + rich HTML content)

> Notes v2 stores full HTML content (bold, italic, colors, fonts preserved from paste).
> Hard delete is used — no soft delete for notes.

```sql
-- ── note_folders table ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.note_folders (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name       TEXT        NOT NULL DEFAULT 'New Folder',
  icon       TEXT        NOT NULL DEFAULT '📁',
  position   INTEGER     NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.note_folders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "folders_own" ON public.note_folders
  FOR ALL USING (auth.uid() = user_id);

CREATE INDEX idx_note_folders_user ON public.note_folders(user_id);

-- ── notes table v2 (multi-note, rich HTML, hard delete) ──────────────────────
-- If you already have a notes table from v1, drop it first:
-- DROP TABLE IF EXISTS public.notes CASCADE;

CREATE TABLE IF NOT EXISTS public.notes (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  folder_id    UUID        REFERENCES public.note_folders(id) ON DELETE SET NULL,
  title        TEXT        NOT NULL DEFAULT 'Untitled',
  content_html TEXT        NOT NULL DEFAULT '',
  position     INTEGER     NOT NULL DEFAULT 0,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
  -- NO deleted_at column — notes use HARD DELETE
);

ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "notes_select" ON public.notes
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "notes_insert" ON public.notes
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "notes_update" ON public.notes
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "notes_delete" ON public.notes
  FOR DELETE USING (auth.uid() = user_id);

CREATE INDEX idx_notes_user    ON public.notes(user_id);
CREATE INDEX idx_notes_folder  ON public.notes(folder_id);
CREATE INDEX idx_notes_updated ON public.notes(user_id, updated_at DESC);

-- ── Also update docs/schema/ files ───────────────────────────────────────────
-- Add note_folders to 01_tables.sql
-- Add notes v2 to 01_tables.sql (replace old notes table)
-- Add RLS policies to 02_rls_policies.sql
```

**Status:** `[ ]`

---

## ─── SECTION 4: Chrome Extension ────────────────────────────────────────────

### 4.1 Extension load karo (first time)

1. `npm run build` run karo
2. Chrome → `chrome://extensions`
3. Developer mode ON
4. Load unpacked → `dist/` folder select karo

**Status:** `[x]`

### 4.2 Extension reload (after every build)

`chrome://extensions` → Startnook card → Refresh icon (circular arrow)

---

## ─── SECTION 5: Sprint-wise Tasks ──────────────────────────────────────────

### After SP-2 (Wallpaper + Clock + Weather)
- `[ ]` Geolocation permission allow karo Chrome ma (first time popup aavse)
- `[ ]` 8 wallpaper images source karo → `public/wallpapers/` ma nakho (WebP, max 400KB each)

### After SP-3 (Bookmarks + Todo + Pomodoro)
- `[ ]` Chrome bookmarks permission allow karo

### After SP-6 (Payments)
- `[ ]` Razorpay account banavo + test keys `.env` ma nakho
- `[ ]` Stripe account banavo + test keys `.env` ma nakho

### After SP-8 (Launch)
- `[ ]` Chrome Web Store developer account ($5 one-time fee) — https://chrome.google.com/webstore/devconsole
- `[ ]` Extension screenshots banavo (12
- 80×800, min 4 + max 5 images)
- `[ ]` Privacy Policy URL banavo (required — GitHub Pages, Notion, or simple HTML page works)
- `[ ]` Store listing lakhvo (short description max 132 chars, detailed max 400 chars)
- `[ ]` Production build banavo: `NODE_ENV=production npm run build`
- `[ ]` `dist/` folder zip karo and upload to Chrome Web Store

**Screenshot guide (1280×800):**
1. Open new tab → full window screenshot (wallpaper + clock + bookmarks)
2. Right drawer open (tasks + pomodoro)
3. Left drawer open (notes)
4. Bookmark search modal open
5. Focus mode active

**Store short description (132 chars max):**
```
Replace your new tab with a beautiful personal command center — tasks, bookmarks, Pomodoro, notes, and ambient sound.
```

**Privacy Policy must mention:**
- What data is collected (email, todos, notes, settings)
- Where it's stored (Supabase, Chrome localStorage)
- Payment processing (Razorpay, PayPal)
- No data sold to third parties

---

## ─── SECTION 6: Email Setup (Nodemailer via Supabase Edge Function) ────────────

### 6.1 `.env` fill karo

File ma aa 4 values nakho (SMTP_USER = taro Gmail, SMTP_PASS = App Password):

```
SMTP_USER=your@gmail.com
SMTP_PASS=xxxx xxxx xxxx xxxx
SMTP_FROM_EMAIL=your@gmail.com
SUPABASE_SERVICE_ROLE_KEY=eyJ...  ← Supabase → Project Settings → API → service_role
```

**Gmail App Password banavo:**
1. myaccount.google.com → Security → 2-Step Verification (enable karo)
2. Security → App passwords → App: Mail, Device: Other (name: Startnook) → Generate
3. 16-char password copy karo → `SMTP_PASS` ma nakho

**Status:** `[ ]`

---

### 6.2 Supabase Secrets set karo

Supabase Dashboard → **Edge Functions → Manage Secrets** → aa badhu add karo:

| Secret Name | Value |
|-------------|-------|
| `SMTP_HOST` | `smtp.gmail.com` |
| `SMTP_PORT` | `465` |
| `SMTP_SECURE` | `true` |
| `SMTP_USER` | taro@gmail.com |
| `SMTP_PASS` | 16-char app password |
| `SMTP_FROM_NAME` | `Startnook` |
| `SMTP_FROM_EMAIL` | taro@gmail.com |

**Status:** `[ ]`

---

### 6.3 Edge Function deploy karo

Supabase Dashboard → **Edge Functions** → **New Function**

- Function name: `custom-email`
- Code: `supabase/functions/custom-email/index.ts` no content paste karo
- Deploy

**Status:** `[ ]`

---

### 6.4 Auth Hook configure karo

Supabase Dashboard → **Authentication → Hooks**

- **Send Email** hook → Enable
- Function: `custom-email` select karo
- Save

**Status:** `[ ]`

---

## ─── QUICK COMMANDS ──────────────────────────────────────────────────────────

```bash
# Build extension (run after every code change)
npm run build

# Then reload: chrome://extensions → Startnook → refresh icon

# Generate new icons (after changing public/icons/icon.svg)
node scripts/generate-icons.mjs
npm run build

# TypeScript check (no build)
npx tsc --noEmit

# Watch mode (auto-rebuild on save — for development)
npm run dev
```

---

## ─── IMPORTANT NOTES ─────────────────────────────────────────────────────────

| Rule | Detail |
|------|--------|
| Supabase URL | Base URL only — no `/rest/v1/` or trailing slash |
| Extension ID change | Jyare extension remove/re-add karo to ID badle — Google Cloud Console ma update karvanu |
| Admin email | `.env` ma `VITE_ADMIN_EMAIL` — te email thi sign in karo to is_admin=true karvanu zaruri chhe (Section 3.5) |
| Build after `.env` change | `.env` badli tyare hamesha `npm run build` karvo — env vars bundle ma embed thay chhe |
| Tables order | TABLE 1 (users) pehle banavo — baki tables tena par depend kare chhe |