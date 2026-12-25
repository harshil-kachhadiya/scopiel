import { Refused, UNFINISHED, db, forUser, json, must, stopRenewal } from '../_shared/payments.ts'

// "Turn off automatic renewal": Razorpay charges nothing any more. The time already paid for stays.
// Deploy:  supabase functions deploy cancel-renewal      secrets: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET
Deno.serve(forUser(async user => {
  const rows = must(await db.from('renewals').select('id').eq('user_id', user.id).in('status', UNFINISHED)) as { id: string }[]
  try {
    for (const r of rows) await stopRenewal(r.id)
  } catch (e) {
    console.error('[cancel-renewal]', e)
    throw new Refused('Razorpay could not turn it off right now, so it is still on. Please try again in a minute.', 502)
  }
  return json({ ok: true })
}))
