import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const WEBHOOK_SECRET      = Deno.env.get('RAZORPAY_WEBHOOK_SECRET')!
const SUPABASE_URL        = Deno.env.get('SUPABASE_URL')!
const SUPABASE_SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

serve(async (req: Request) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })

  const body      = await req.text()
  const signature = req.headers.get('x-razorpay-signature') ?? ''

  // Verify webhook signature
  if (!await verifySignature(body, signature)) {
    console.error('[razorpay-webhook] Invalid signature')
    return new Response('Unauthorized', { status: 401 })
  }

  try {
    const event = JSON.parse(body) as RazorpayEvent
    console.log('[razorpay-webhook] Event:', event.event)

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY)

    if (event.event === 'payment_link.paid' || event.event === 'payment.captured') {
      await handlePaymentSuccess(supabase, event)
    }

    if (event.event === 'payment.failed') {
      await handlePaymentFailed(supabase, event)
    }

    return json({ received: true }, 200)
  } catch (err) {
    console.error('[razorpay-webhook] Error:', err)
    return json({ error: String(err) }, 500)
  }
})

// ─── Handlers ────────────────────────────────────────────────────────────────

async function handlePaymentSuccess(supabase: ReturnType<typeof createClient>, event: RazorpayEvent) {
  const notes   = event.payload?.payment?.entity?.notes ?? event.payload?.payment_link?.entity?.notes
  const userId  = notes?.user_id
  const plan    = notes?.plan as 'monthly' | 'annual'
  const txnId   = event.payload?.payment?.entity?.id ?? ''
  const amount  = event.payload?.payment?.entity?.amount ?? 0

  if (!userId || !plan) {
    console.error('[razorpay-webhook] Missing user_id or plan in notes', notes)
    return
  }

  // Update payment status
  await supabase.from('payments')
    .update({ status: 'success' })
    .eq('gateway_txn_id', txnId)
    .eq('status', 'pending')

  // Calculate period dates
  const now   = new Date()
  const end   = new Date(now)
  plan === 'monthly' ? end.setMonth(end.getMonth() + 1) : end.setFullYear(end.getFullYear() + 1)

  // Upsert subscription
  const { error } = await supabase.from('subscriptions').upsert({
    user_id:              userId,
    plan,
    status:               'active',
    gateway:              'razorpay',
    gateway_sub_id:       txnId,
    current_period_start: now.toISOString(),
    current_period_end:   end.toISOString(),
    updated_at:           now.toISOString(),
  }, { onConflict: 'user_id' })

  if (error) console.error('[razorpay-webhook] Subscription upsert failed:', error)
  else console.log(`[razorpay-webhook] Subscription activated: ${userId} → ${plan}`)
}

async function handlePaymentFailed(supabase: ReturnType<typeof createClient>, event: RazorpayEvent) {
  const txnId = event.payload?.payment?.entity?.id ?? ''
  if (!txnId) return
  await supabase.from('payments').update({ status: 'failed' }).eq('gateway_txn_id', txnId)
  console.log(`[razorpay-webhook] Payment failed: ${txnId}`)
}

// ─── Signature verification ───────────────────────────────────────────────────

async function verifySignature(body: string, signature: string): Promise<boolean> {
  try {
    const key    = await crypto.subtle.importKey(
      'raw', new TextEncoder().encode(WEBHOOK_SECRET),
      { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
    )
    const signed = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body))
    const hex    = [...new Uint8Array(signed)].map(b => b.toString(16).padStart(2,'0')).join('')
    return hex === signature
  } catch {
    return false
  }
}

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

// ─── Types ───────────────────────────────────────────────────────────────────

interface RazorpayEvent {
  event:   string
  payload: {
    payment?: { entity: { id: string; amount: number; notes: Record<string, string> } }
    payment_link?: { entity: { notes: Record<string, string> } }
  }
}
