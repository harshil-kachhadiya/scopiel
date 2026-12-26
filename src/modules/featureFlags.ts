/**
 * Feature switches. Everything stays in the code; flip a flag (and rebuild) to change it.
 *
 *   AUTH_ENABLED     accounts and cloud sync (Sign in with Google / email code).
 *   PAID_PLANS       the free trial, the trial-ending notice and the payment screen (decided by the database: see docs/schema/08_billing_admin.sql).
 *                    Leave this on. The admin switches Premium on and off for everyone in Admin → Settings (docs/schema/11_premium_switch.sql); off by default.
 *   ADMIN_ENABLED    the Admin page (settings, free emails, users, payments). It only opens for accounts marked is_admin in the database.
 *
 * Signing in is required to use the app; the trial and any payment are tied to the account.
 */
export const AUTH_ENABLED = true
export const PAID_PLANS = true
export const ADMIN_ENABLED = true
