/**
 * Switched off for the first Chrome Web Store release. Everything stays in the code; flip a flag (and rebuild) to bring it back.
 *
 *   AUTH_ENABLED         accounts and cloud sync (Google / email sign-in). Off = SCOPIEL works fully on this device, with no account UI.
 *                        Needs the Google client secret moved to a server function before it is turned on again.
 *   DEFAULT_OTP_ENABLED  the shared "bypass" sign-in code. Off for good unless limited to the owner's account.
 *
 * The Admin page is switched off in manifest.json (the `options_ui` block was removed). Put it back there to re-enable it.
 */
export const AUTH_ENABLED = false
export const DEFAULT_OTP_ENABLED = false
