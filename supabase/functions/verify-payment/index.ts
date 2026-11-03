import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Backup for the Razorpay webhook: asks Razorpay directly whether the signed-in user's pending payment links were paid,
// and unlocks the plan if so. Safe to call repeatedly (a payment is only ever applied once).
// Deploy:  supabase functions deploy verify-payment      secrets: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const url = Deno.env.get('SUPABASE_URL')!
  const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
  const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: `Bearer ${token}` } } })
  const { data: { user }, error: authErr } = await asUser.auth.getUser()
  if (authErr || !user) return json({ error: 'Sign in first' }, 401)

  const keyId = Deno.env.get('RAZORPAY_KEY_ID'), keySecret = Deno.env.get('RAZORPAY_KEY_SECRET')
  if (!keyId || !keySecret) return json({ error: 'Payments are not configured yet' }, 500)
  const auth = `Basic ${btoa(`${keyId}:${keySecret}`)}`

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const { data: pending } = await admin.from('payments').select('id, plan, gateway_ref').eq('user_id', user.id).eq('gateway', 'razorpay').eq('status', 'pending').order('created_at', { ascending: false }).limit(10)

  let activated = 0
  for (const pay of pending ?? []) {
    const res = await fetch(`https://api.razorpay.com/v1/payment_links/${encodeURIComponent(pay.gateway_ref)}`, { headers: { Authorization: auth } })
    if (!res.ok) continue
    const link = await res.json() as { status?: string }
    if (link.status !== 'paid') continue

    // Claim the row first so a webhook arriving at the same moment cannot apply the same payment twice
    const { data: claimed } = await admin.from('payments').update({ status: 'paid', paid_at: new Date().toISOString() }).eq('id', pay.id).eq('status', 'pending').select('id')
    if (!claimed?.length) continue

    const { data: sub } = await admin.from('subscriptions').select('paid_until, trial_ends_at').eq('user_id', user.id).maybeSingle()
    const left = [sub?.paid_until, sub?.trial_ends_at].map(v => (v ? new Date(v) : new Date(0))).filter(d => d > new Date())
        const start = left.length ? new Date(Math.max(...left.map(d => d.getTime()))) : new Date()   // after whatever trial or paid time is still left
    const end = new Date(start)
    if (pay.plan === 'monthly') end.setMonth(end.getMonth() + 1); else end.setFullYear(end.getFullYear() + 1)
    await admin.from('subscriptions').upsert(
      { user_id: user.id, plan: pay.plan, paid_until: end.toISOString(), gateway: 'razorpay', updated_at: new Date().toISOString() },
      { onConflict: 'user_id' },
    )
    activated++
  }
  return json({ activated })
})
