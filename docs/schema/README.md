# Startnook — Schema Documentation

> All Supabase database definitions in one place.
> Admin settings and deployment: see `../ADMIN.md`.

---

## Start here

Run these seven in the Supabase SQL editor, in this order:

| File | What it does | Run again? |
|------|--------------|------------|
| `00_fresh_start.sql` | Builds the database. **Deletes the old Startnook tables first**: only on a project you are happy to reset | No |
| `08_billing_admin.sql` | Trial, payments, free access, Admin page | Yes, then run 10, 11 and 12 again |
| `09_rate_limits.sql` | Counts tries of the access code | Yes |
| `10_notes_sync_renewal.sql` | Markdown notes, light sync, safe payments, automatic renewal, closed rights | Yes, then run 11 and 12 again |
| `11_premium_switch.sql` | One switch for Premium; off by default, everything is free | Yes |
| `12_last_used.sql` | When each account was last used, for the Admin page | Yes |
| `13_feedback.sql` | Why people remove Startnook: answers from the website, for the Admin page | Yes |

An existing Startnook database only needs the ones it has not had yet: 10 for version 1.75, 11 for version 1.77, 12 for version 1.92, 13 for version 1.93.

## Old schema (kept for reference, no longer needed)

Everything below describes the first version of the database.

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

## Quick Setup of the old schema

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
