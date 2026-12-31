# Startnook — Admin guide (you, the owner)

Everyday things are done in the **Admin panel** of the extension; everything can also be done in the Supabase dashboard → **Table Editor**. The new tab page itself can never read or change these tables.

## One-time setup (in this order)
1. **SQL Editor:** run `docs/schema/00_fresh_start.sql`, then `08_billing_admin.sql`, `09_rate_limits.sql`, `10_notes_sync_renewal.sql`, `11_premium_switch.sql`, `12_last_used.sql` and `13_feedback.sql` from the same folder, in this order. All but 00 are safe to run again. **Whenever you run 08 or 10 again, run the later ones again after it**: they replace some of its functions. The last line of 10 shows a small table; `secret_is_safe` must say `true`.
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

Then click your avatar → **Admin panel**. Only accounts with `is_admin = true` can use it; every action is checked again on the server.

## The Admin panel
It opens in its own tab and has six pages. The menu is on the left, in a narrow window at the top.

| Page | What you see and do there |
|---|---|
| **Overview** | Whether Premium is on, the number of users, trials and paying people, money received, new users per day (last 30 days) and **Needs a look**: trials that end soon, failed or unfinished payments of the last 7 days, an access code that is still on. Nothing is changed here. |
| **Users** | Search by email or name, sort, and show one kind of account (Trial, Paid, Free for life, Ended). Click a person: dates, payments, **Give time** (trial or paid days, give or take away; you see the new end date before you press the button) and **Make free for life**. |
| **Payments** | The last 200 payments and their sums. Search by email, or show only paid, pending or failed ones. Read only: refunds and disputes are done at Razorpay. |
| **Feedback** | Why people removed Startnook: how often each reason was chosen, and what they wrote. Answers have no name or email. To delete one, use the `feedback` table in the Supabase Table Editor. |
| **Free access** | Emails that are free for life: add, search, edit the note, copy, remove. |
| **Settings** | The Premium switch, trial and prices, the access code and the app limits. |

Good to know:
- **Settings are saved one by one.** Change a value, and **Save** and **Undo** appear under it (Enter saves, Esc puts the old value back). Leave the page with something unsaved, and the panel asks first.
- **Switches work at once.** Premium and "Access code on" ask first and say what will happen. So does everything that takes something away from a person.
- **The server sends the 300 newest accounts and the 200 newest payments.** Search in Users to find an older account. With 300 accounts or more, the Overview counts only the newest 300 and says so.
- **Giving time** counts from the end of the time a person already has, or from now if that is over. An account without a row in `subscriptions` cannot get time; the panel says so.
- **Colours** (like the computer, light, dark) are chosen at the bottom of the menu, for this browser only.
- **Keyboard:** `/` jumps to the search field, Esc closes a window or empties the search.
- If you are offline, signed out or no longer an admin, the panel says so. Nothing is saved then.

## The Premium switch
**Admin panel → Settings → Premium.** One switch for everyone, off by default.

| | Off (default) | On |
|---|---|---|
| New and existing accounts | everything free, no end date | free trial, then a plan |
| Trial notice, prices, payment screen, plan in the menu and in Settings | not shown | shown |
| Limits (words per note, shortcuts, search engines) | apply | apply |
| Admin panel → Settings | trial, prices and automatic renewal hidden | shown |
| Admin panel → Users | without status, end date, payments and **Give time** | with them |
| Admin panel → Free access | the list can be edited, but counts only when Premium is on | counts |

- It works for every installed version. A new tab follows within a minute; a tab that stays open follows when you come back to it, or within half an hour.
- Trial and paid time **stand still** while Premium is off. When you switch it on, people have the days they had left, and accounts made in the meantime get a full trial. A trial or plan that was already over stays over: those people see the payment screen at once.
- Automatic renewals at Razorpay do **not** stop by themselves. The Admin panel says how many go on when you switch Premium off, and warns on Overview, Payments and Settings while some are still running. Cancel them in the Razorpay dashboard.
- The Chrome Web Store listing and the website say that Startnook is free. **Change those texts before you switch Premium on.**

## The tables you manage
You can also edit them directly in Supabase → Table Editor. `admin_settings` and `app_settings` are vertical **key / value** tables: one row per setting.

### `admin_settings`
| key | What it does |
|---|---|
| `premium_enabled` | **The Premium switch.** `false` (default) = everything is free for everyone. `true` = trial, prices and payment screen. |
| `trial_days` | Length of the free trial for **new** accounts (default 30). |
| `trial_notice_days` | The "trial ending" notice appears this many days before the end (default 5). |
| `price_monthly_inr`, `price_annual_inr` | Prices in rupees (default 449 and 1799, the rupee amount charged for $4.99 and $19.99). The payment screen and Razorpay use these. |
| `renewal_enabled` | `true` (default) = customers can choose automatic renewal when they pay. `false` = one payment at a time; renewals that already run go on. |
| `otp_bypass_enabled` | **OTP bypass switch** ("Access code on the sign-in screen" in the Admin panel). `false` = off (default). `true` = the "Have an access code?" box appears on the sign-in screen, once there is a code. |
| `otp_bypass_code` | **The OTP bypass key.** You choose it (long, random; **Generate** in the Admin panel makes one; 64 characters at most). It is stored only here and is never sent to the app. |

The access code only works for emails listed in `free_access_emails`, so a leaked code cannot open anyone else's account.

### `app_settings`
`max_custom_engines` (default 10), `max_pinned_engines` (default 3), `max_top_links` (shortcuts in the top bar, default 10) and `max_note_words` (words in one note, default 10,000). A note that is already longer stays as it is; it can only get shorter.

### `free_access_emails`
Add a row (`email` in **lower case**, optional `note`) and that person has Startnook **free for life**. Remove the row to end it.

```sql
insert into public.free_access_emails (email, note) values ('friend@example.com', 'family');
```

### `subscriptions` (read-mostly)
One row per account: `trial_ends_at`, `paid_until`. A trial starts automatically at sign-up. To extend someone's trial or give a free month, use **Users** in the Admin panel, or edit their `trial_ends_at` or `paid_until` here.

### `payments` (read-only log)
Written by the payment functions. Shows each Razorpay payment: plan, amount, status (`pending` / `paid` / `failed`). A payment and the time it buys are saved together, exactly once, whether the webhook, the app or both report it.

### `renewals` and `razorpay_plans` (read-only)
One row per automatic renewal (`active`, `pending` = a charge failed and Razorpay tries again, `halted`, `cancelled` …) and one per price that was offered. **Refunds and disputes** are done in the Razorpay dashboard; then shorten `paid_until` of that person in `subscriptions` if needed.

## How access is decided (server side)
Premium off: everyone has access. Premium on: `lifetime` (email on the free list) → `paid` (`paid_until` in the future; with automatic renewal 4 days longer, while Razorpay tries a failed charge again) → `trial` (`trial_ends_at` in the future) → otherwise `expired`, and the app shows the payment screen. Without access, the database also refuses new cloud saves (deleting is always allowed).

## Deleting
Everything the user deletes (notes, folders, tasks, settings, search engines) is removed from the database for good. **Settings → Account → Delete my account** first ends the automatic renewal at Razorpay (if that fails, nothing is deleted and the user is told), then removes the account and every row it owns.
