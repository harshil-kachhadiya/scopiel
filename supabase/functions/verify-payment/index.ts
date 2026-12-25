import { checkOpen, forUser, json } from '../_shared/payments.ts'

// Backup for the Razorpay webhook: asks Razorpay whether anything the signed-in user has open was paid, and unlocks the plan.
// Safe to call again and again (each payment is only ever added once).
// Deploy:  supabase functions deploy verify-payment      secrets: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET
Deno.serve(forUser(async user => json({ activated: (await checkOpen(user.id)).applied })))
