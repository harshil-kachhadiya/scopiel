# Startnook — Admin guide (you, the owner)

Everything is managed in the Supabase dashboard → **Table Editor**. The app itself can never read or change these tables.

## One-time setup (in this order)
1. **SQL Editor:** run `docs/schema/00_fresh_start.sql`, then `08_billing_admin.sql`, `09_rate_limits.sql` and `10_notes_sync_renewal.sql` from the same folder, in this order. All but 00 are safe to run again. **Whenever you run 08 again, run 10 again after it**: 10 replaces some of its functions with safer ones. The last line of 10 shows a small table; `secret_is_safe` must say `true`.
2. **Google sign-in:** Authentication → Providers → Google → add your Google OAuth client ID and secret. Authentication → URL Configuration → add `https://<extension-id>.chromiumapp.org/` to Redirect URLs. In Google Cloud add `https://<project-ref>.supabase.co/auth/v1/callback` as an authorised redirect URI.
3. **Functions** (terminal in the project folder, after `supabase login` and `supabase link --project-ref <ref>`):

```
supabase functions deploy delete-account
supabase functions deploy create-order
supabase functions deploy verify-payment
supabase functions deploy cancel-renewal
supabase functions deploy razorpay-webhook --no-verify-jwt
supabase functions deploy bypass-signin --no-verify-jwt
supabase functions deploy custom-email --no-verify-jwt
```

Deploy all of them after an update: the payment functions share one file (`supabase/functions/_shared/payments.ts`). Run the SQL first, then deploy, then publish the new version of the extension.

4. **Secrets** (Razorpay keys from the Razorpay dashboard):

```
supabase secrets set RAZORPAY_KEY_ID=rzp_live_xxx RAZORPAY_KEY_SECRET=xxx RAZORPAY_WEBHOOK_SECRET=xxx
```

5. **Razorpay → Settings → Webhooks:** URL `https://<project-ref>.supabase.co/functions/v1/razorpay-webhook`, with the same webhook secret as above. Tick these events: `payment_link.paid`, `payment_link.expired`, `payment_link.cancelled`, `subscription.authenticated`, `subscription.activated`, `subscription.charged`, `subscription.pending`, `subscription.halted`, `subscription.cancelled`, `subscription.completed`.
6. **Automatic renewal:** Razorpay must switch on **Subscriptions** for your account, and **UPI AutoPay** if customers should renew by UPI (ask Razorpay support; cards alone also work). Until then customers can still pay: Startnook offers one payment instead. The plans at Razorpay are made by the function itself; do not make them by hand.

## Become admin (once)
After you have signed in to Startnook once, run this in the SQL Editor with your own email:

```sql
update public.users set is_admin = true where email = 'you@example.com';
```

Then click your avatar → **Admin panel**. It opens a page with four tabs: **Settings**, **Free access** (add or remove lifetime-free emails), **Users** (status, days left, give extra trial or paid days) and **Payments**. Only accounts with `is_admin = true` can use it; every action is checked again on the server.

## The tables you manage
You can also edit them directly in Supabase → Table Editor. `admin_settings` and `app_settings` are vertical **key / value** tables: one row per setting.

### `admin_settings`
| key | What it does |
|---|---|
| `trial_days` | Length of the free trial for **new** accounts (default 30). |
| `trial_notice_days` | The "trial ending" notice appears this many days before the end (default 5). |
| `price_monthly_inr`, `price_annual_inr` | Prices in rupees (default 449 and 1799, the rupee amount charged for $4.99 and $19.99). The payment screen and Razorpay use these. |
| `renewal_enabled` | `true` (default) = customers can choose automatic renewal when they pay. `false` = one payment at a time; renewals that already run go on. |
| `otp_bypass_enabled` | **OTP bypass switch.** `false` = off (default). `true` = the "Have an access code?" box appears on the sign-in screen. |
| `otp_bypass_code` | **The OTP bypass key.** You choose it (long, random; the Admin page can generate one). It is stored only here and is never sent to the app. |

The access code only works for emails listed in `free_access_emails`, so a leaked code cannot open anyone else's account.

### `app_settings`
`max_custom_engines` (default 10), `max_pinned_engines` (default 3), `max_top_links` (shortcuts in the top bar, default 10) and `max_note_words` (words in one note, default 10,000). A note that is already longer stays as it is; it can only get shorter.

### `free_access_emails`
Add a row (`email` in **lower case**, optional `note`) and that person has Startnook **free for life**. Remove the row to end it.

```sql
insert into public.free_access_emails (email, note) values ('friend@example.com', 'family');
```

### `subscriptions` (read-mostly)
One row per account: `trial_ends_at`, `paid_until`. A trial starts automatically at sign-up. To extend someone's trial or give a free month, edit their `trial_ends_at` or `paid_until`.

### `payments` (read-only log)
Written by the payment functions. Shows each Razorpay payment: plan, amount, status (`pending` / `paid` / `failed`). A payment and the time it buys are saved together, exactly once, whether the webhook, the app or both report it.

### `renewals` and `razorpay_plans` (read-only)
One row per automatic renewal (`active`, `pending` = a charge failed and Razorpay tries again, `halted`, `cancelled` …) and one per price that was offered. **Refunds and disputes** are done in the Razorpay dashboard; then shorten `paid_until` of that person in `subscriptions` if needed.

## How access is decided (server side)
`lifetime` (email on the free list) → `paid` (`paid_until` in the future; with automatic renewal 4 days longer, while Razorpay tries a failed charge again) → `trial` (`trial_ends_at` in the future) → otherwise `expired`, and the app shows the payment screen. Without access, the database also refuses new cloud saves (deleting is always allowed).

## Deleting
Everything the user deletes (notes, folders, tasks, settings, search engines) is removed from the database for good. **Settings → Account → Delete my account** first ends the automatic renewal at Razorpay (if that fails, nothing is deleted and the user is told), then removes the account and every row it owns.
