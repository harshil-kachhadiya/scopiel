import { apply, checkLink, checkRenewal } from '../_shared/payments.ts'

// Razorpay tells us that something happened. The state itself is then read from Razorpay, so late, repeated or
// mixed-up messages do no harm. Any problem is answered with 500: Razorpay sends the message again (for 24 hours).
//
// Razorpay dashboard -> Webhooks -> URL .../functions/v1/razorpay-webhook, events:
//   payment_link.paid, payment_link.expired, payment_link.cancelled,
//   subscription.authenticated, .activated, .charged, .pending, .halted, .cancelled, .completed
// Deploy:  supabase functions deploy razorpay-webhook --no-verify-jwt
// Secrets: RAZORPAY_WEBHOOK_SECRET, RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET
interface Message {
  event: string
  payload?: {
    payment_link?: { entity: { id: string } }
    subscription?: { entity: { id: string } }
    payment?: { entity: { id: string; amount: number } }
  }
}

Deno.serve(async req => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  const secret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET')
  if (!secret) {
    console.error('[razorpay-webhook] RAZORPAY_WEBHOOK_SECRET is not set')
    return new Response('Not set up', { status: 500 })
  }
  const body = await req.text()
  if (!await signedBy(secret, body, req.headers.get('x-razorpay-signature') ?? '')) return new Response('Unauthorized', { status: 401 })

  try {
    const { event, payload } = JSON.parse(body) as Message
    const link = payload?.payment_link?.entity.id, renewal = payload?.subscription?.entity.id, payment = payload?.payment?.entity
    if (event === 'payment_link.paid' && link) await apply(link)
    else if (event.startsWith('payment_link.') && link) await checkLink(link)
    if (event === 'subscription.charged' && renewal && payment) await apply(payment.id, renewal, payment.amount)      // at once: the invoice can take a moment
    if (event.startsWith('subscription.') && renewal) await checkRenewal(renewal)
    return new Response('{"received":true}', { headers: { 'Content-Type': 'application/json' } })
  } catch (err) {
    console.error('[razorpay-webhook]', err)
    return new Response('Try again', { status: 500 })
  }
})

async function signedBy(secret: string, body: string, signature: string): Promise<boolean> {
  if (!/^[0-9a-f]{64}$/i.test(signature)) return false
  const bytes = new Uint8Array(signature.match(/../g)!.map(h => parseInt(h, 16)))
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
  return crypto.subtle.verify('HMAC', key, bytes, new TextEncoder().encode(body))
}
