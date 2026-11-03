import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Creates a Razorpay payment link for the SIGNED-IN user (identified by their login token, never by what the browser claims).
// Prices come from admin_settings.
// Deploy:  supabase functions deploy create-order      secrets: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET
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

  const { plan } = await req.json().catch(() => ({})) as { plan?: string }
  if (plan !== 'monthly' && plan !== 'annual') return json({ error: 'Invalid plan' }, 400)

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const priceKey = plan === 'monthly' ? 'price_monthly_inr' : 'price_annual_inr'
  const { data: cfg } = await admin.from('admin_settings').select('value').eq('key', priceKey).maybeSingle()
  const rupees = parseInt(cfg?.value ?? '', 10)
  if (!rupees || rupees < 1) return json({ error: 'Price not set' }, 500)
  const amount = rupees * 100

  // Stop one account from piling up unpaid payment links
  const since = new Date(Date.now() - 60 * 60_000).toISOString()
  const { count } = await admin.from('payments').select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('status', 'pending').gte('created_at', since)
  if ((count ?? 0) >= 5) return json({ error: 'Too many unpaid payment attempts. Please wait a while or finish the one you started.' }, 429)

  const keyId = Deno.env.get('RAZORPAY_KEY_ID'), keySecret = Deno.env.get('RAZORPAY_KEY_SECRET')
  if (!keyId || !keySecret) return json({ error: 'Payments are not configured yet' }, 500)

  const res = await fetch('https://api.razorpay.com/v1/payment_links', {
    method: 'POST',
    headers: { Authorization: `Basic ${btoa(`${keyId}:${keySecret}`)}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      amount, currency: 'INR',
      description: plan === 'monthly' ? 'SCOPIEL Monthly ($4.99)' : 'SCOPIEL Yearly ($19.99)',
      customer: { email: user.email },
      notify: { email: true, sms: false },
      notes: { user_id: user.id, plan },
      reminder_enable: false,
      callback_url: 'https://scopiel.extention.in/paid.html',
      callback_method: 'get',
    }),
  })
  if (!res.ok) {
    const raw = await res.text()
    console.error('[create-order] Razorpay', res.status, raw)
    let reason = ''
    try { reason = (JSON.parse(raw) as { error?: { description?: string } }).error?.description ?? '' } catch { /* not JSON */ }
    return json({ error: reason ? `Payment provider error: ${reason}` : 'Payment provider error' }, 502)
  }
  const link = await res.json() as { id: string; short_url: string }

  await admin.from('payments').insert({ user_id: user.id, gateway: 'razorpay', gateway_ref: link.id, plan, amount_paise: amount, currency: 'INR', status: 'pending' })
  return json({ payment_link_url: link.short_url })
})
