import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const RAZORPAY_KEY_ID     = Deno.env.get('RAZORPAY_KEY_ID')!
const RAZORPAY_KEY_SECRET = Deno.env.get('RAZORPAY_KEY_SECRET')!
const SUPABASE_URL        = Deno.env.get('SUPABASE_URL')!
const SUPABASE_SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

const PRICE_INR_PAISE: Record<string, number> = {
  monthly: 34900,   // ₹349 in paise
  annual:  249900,  // ₹2499 in paise
}

const PLAN_LABELS: Record<string, string> = {
  monthly: 'SCOPIEL Monthly Premium',
  annual:  'SCOPIEL Annual Premium',
}

serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  try {
    const { plan, userId, email } = await req.json() as {
      plan: string; userId: string; email: string
    }

    if (!plan || !userId || !['monthly','annual'].includes(plan)) {
      return json({ error: 'Invalid plan or userId' }, 400)
    }

    const amount = PRICE_INR_PAISE[plan]
    if (!amount) return json({ error: 'Invalid plan' }, 400)

    // Create Razorpay Payment Link
    const credentials = btoa(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`)
    const rzpRes = await fetch('https://api.razorpay.com/v1/payment_links', {
      method:  'POST',
      headers: {
        'Authorization': `Basic ${credentials}`,
        'Content-Type':  'application/json',
      },
      body: JSON.stringify({
        amount,
        currency:    'INR',
        description: PLAN_LABELS[plan],
        customer:    { email },
        notify:      { email: true, sms: false },
        notes:       { user_id: userId, plan },
        reminder_enable: false,
      }),
    })

    if (!rzpRes.ok) {
      const err = await rzpRes.json()
      console.error('[create-order] Razorpay error:', err)
      return json({ error: 'Payment provider error' }, 502)
    }

    const rzpData = await rzpRes.json() as { short_url: string; id: string }

    // Log the pending order in Supabase
    const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY)
    await supabaseAdmin.from('payments').insert({
      user_id:       userId,
      gateway:       'razorpay',
      gateway_txn_id: rzpData.id,
      amount_cents:  amount,
      currency:      'INR',
      status:        'pending',
      plan,
    })

    console.log(`[create-order] Payment link created: ${rzpData.short_url}`)
    return json({ payment_link_url: rzpData.short_url, order_id: rzpData.id }, 200)

  } catch (err) {
    console.error('[create-order] Error:', err)
    return json({ error: String(err) }, 500)
  }
})

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}
