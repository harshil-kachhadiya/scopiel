import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Razorpay tells us a payment link was paid; we extend the user's paid period.
// Razorpay dashboard -> Webhooks -> URL .../functions/v1/razorpay-webhook, events: payment_link.paid, payment.failed.
// Deploy:  supabase functions deploy razorpay-webhook --no-verify-jwt      secret: RAZORPAY_WEBHOOK_SECRET
const WEBHOOK_SECRET = Deno.env.get('RAZORPAY_WEBHOOK_SECRET')!
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

serve(async (req: Request) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  const body = await req.text()
  if (!await verify(body, req.headers.get('x-razorpay-signature') ?? '')) return new Response('Unauthorized', { status: 401 })

  try {
    const event = JSON.parse(body) as { event: string; payload: { payment_link?: { entity: { id: string } } } }
    const linkId = event.payload?.payment_link?.entity?.id

    if (event.event === 'payment_link.paid' && linkId) {
      const { data: pay } = await admin.from('payments').select('id, user_id, plan, status').eq('gateway_ref', linkId).single()
      if (pay && pay.status !== 'paid') {                       // idempotent: a repeated webhook changes nothing
        await admin.from('payments').update({ status: 'paid', paid_at: new Date().toISOString() }).eq('id', pay.id)
        const { data: sub } = await admin.from('subscriptions').select('paid_until, trial_ends_at').eq('user_id', pay.user_id).maybeSingle()
        const left = [sub?.paid_until, sub?.trial_ends_at].map(v => (v ? new Date(v) : new Date(0))).filter(d => d > new Date())
        const start = left.length ? new Date(Math.max(...left.map(d => d.getTime()))) : new Date()   // after whatever trial or paid time is still left
        const end = new Date(start)
        if (pay.plan === 'monthly') end.setMonth(end.getMonth() + 1); else end.setFullYear(end.getFullYear() + 1)
        await admin.from('subscriptions').upsert(
          { user_id: pay.user_id, plan: pay.plan, paid_until: end.toISOString(), gateway: 'razorpay', updated_at: new Date().toISOString() },
          { onConflict: 'user_id' },
        )
      }
    }
    if (event.event === 'payment.failed' && linkId) {
      await admin.from('payments').update({ status: 'failed' }).eq('gateway_ref', linkId).eq('status', 'pending')
    }
    return new Response(JSON.stringify({ received: true }), { headers: { 'Content-Type': 'application/json' } })
  } catch (err) {
    console.error('[razorpay-webhook]', err)
    return new Response(JSON.stringify({ error: String(err) }), { status: 500 })
  }
})

async function verify(body: string, signature: string): Promise<boolean> {
  try {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(WEBHOOK_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
    const hex = [...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)))].map(b => b.toString(16).padStart(2, '0')).join('')
    return hex === signature
  } catch { return false }
}
