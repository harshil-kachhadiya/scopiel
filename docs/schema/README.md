# SCOPIEL — Schema Documentation

> All Supabase database definitions in one place.
> Run files in order on a fresh project. For existing projects, use `05_migrations.sql`.

---

## Start here: `00_fresh_start.sql`

**One file builds the whole database** (seven tables: `users`, `notes`, `note_folders`, `todos`, `custom_search_engines`, `user_data`, `app_settings`) with security rules and indexes. It first **deletes the old SCOPIEL tables**, so run it on a project you are happy to reset. The numbered files below are the old, longer schema and are **no longer needed** (the app does not use payments, subscriptions, error logs or the soft-delete helpers any more).

## File Order (old schema, kept for reference)

| File | Run When | Purpose |
|------|----------|---------|
| `01_tables.sql` | Fresh project | Create all tables with soft delete columns |
| `02_rls_policies.sql` | After tables | Row Level Security — per-operation policies |
| `03_triggers_functions.sql` | After RLS | Auto-timestamps, auto-create trial, admin stats |
| `04_indexes.sql` | After tables | Performance indexes (partial on deleted_at IS NULL) |
| `05_migrations.sql` | Existing project | Add soft delete, default OTP, seed trials, set admin |
| `06_edge_functions.md` | Reference | Edge function specs, deployment, secrets |
| `07_hard_delete.sql` | **Run for cloud sync** | Purges old soft-deleted rows and makes sure users can delete their own rows |
| `06_user_data.sql` | **Run for cloud sync** | `user_data` table (settings/shortcuts that follow the user) + update policies for folders and search engines |

---

## Quick Setup (Fresh Project)

```sql
-- Run in Supabase SQL Editor in this order:
-- 1. Paste 01_tables.sql        → Run
-- 2. Paste 02_rls_policies.sql  → Run
-- 3. Paste 03_triggers_functions.sql → Run
-- 4. Paste 04_indexes.sql       → Run
-- Done. No need for 05_migrations.sql on fresh project.
```

---

## Tables Overview

| Table | Soft Delete | CRUD | Notes |
|-------|-------------|------|-------|
| `users` | ✅ | R, U | Auto-created on auth signup |
| `auth_settings` | — | R (all), U (admin) | Single row, admin-managed |
| `subscriptions` | ✅ | R (own), all (admin) | Auto-created as free_trial |
| `payments` | — | R (own), all (admin) | Immutable financial records |
| `user_settings` | ✅ | Full CRUD (own) | One row per user |
| `todos` | ✅ | Full CRUD (own) | Supports subtasks via parent_id |
| `notes` | ✅ | Full CRUD (own) | Single scratch-pad per user |
| `pomodoro_sessions` | ✅ | R, I, D (own) | Append-only session log |
| `error_logs` | ✅ | I (all auth), R, D (admin) | Client-side error pipe |

---

## Soft Delete Pattern

All user data tables have `deleted_at TIMESTAMPTZ DEFAULT NULL`.

- **Soft delete:** `UPDATE SET deleted_at = NOW()` (used by app)
- **Restore:** `UPDATE SET deleted_at = NULL` (admin only)
- **Hard delete:** `DELETE` (admin via `purge_soft_deleted()` function)
- **All SELECT queries filter:** `WHERE deleted_at IS NULL`

```sql
-- Manually soft-delete a row
SELECT public.soft_delete('todos', 'uuid-here');

-- Restore a soft-deleted row
SELECT public.restore_deleted('todos', 'uuid-here');

-- Purge todos deleted more than 30 days ago
SELECT public.purge_soft_deleted('todos', 30);
```

---

## Admin Functions

```sql
-- Dashboard stats
SELECT public.admin_stats();

-- Returns:
-- { total_users, premium_users, trial_users, expired_users,
--   total_revenue (cents), total_todos, error_count_24h }
```

---

## Edge Functions

See `06_edge_functions.md` for full specs.

| Function | URL |
|----------|-----|
| `custom-email` | `.../functions/v1/custom-email` |
| `default-otp-signin` | `.../functions/v1/default-otp-signin` |
