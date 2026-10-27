/**
 * Feature switches. Everything stays in the code; flip a flag (and rebuild) to change it.
 *
 *   AUTH_ENABLED         accounts and cloud sync (Sign in with Google; notes, tasks, shortcuts, engines and settings sync to Supabase).
 *   NAG_SIGN_IN          pop the sign-in dialog on first run. Off: SCOPIEL works without an account and sign-in is one click away.
 *   PAID_PLANS           show Upgrade / trial badges and the payment page. Off while SCOPIEL is free.
 *   ADMIN_ENABLED        the owner's admin tools (the Admin page also needs `options_ui` back in manifest.json).
 *   DEFAULT_OTP_ENABLED  the shared "bypass" sign-in code. Leave off.
 */
export const AUTH_ENABLED = true
export const NAG_SIGN_IN = false
export const PAID_PLANS = false
export const ADMIN_ENABLED = false
export const DEFAULT_OTP_ENABLED = false
