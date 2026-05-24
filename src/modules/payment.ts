import { supabase } from '@/lib/supabase'
import { storageManager } from '@/utils/StorageManager'
import { logger } from '@/utils/Logger'
import { errorHandler } from '@/utils/ErrorHandler'
import { subscriptionModule } from '@/modules/subscription'

export type PlanId = 'monthly' | 'annual'

export interface Plan {
  id:        PlanId
  label:     string
  priceUSD:  number
  priceINR:  number
  period:    string
  savings:   string | null
  popular:   boolean
}

export const PLANS: Record<PlanId, Plan> = {
  monthly: {
    id: 'monthly', label: 'Monthly',
    priceUSD: 4,   priceINR: 349,
    period: '/ month', savings: null, popular: false,
  },
  annual: {
    id: 'annual', label: 'Annual',
    priceUSD: 30,  priceINR: 2499,
    period: '/ year', savings: 'Save 37%', popular: true,
  },
}

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string)
  .replace(/\/(rest|auth)(\/v\d+)?\/?$/, '').replace(/\/$/, '')

const ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string

class PaymentModule {
  // ─── Razorpay ──────────────────────────────────────────────────────────────

  async openRazorpay(plan: PlanId): Promise<void> {
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error('Sign in required to purchase')

      const res = await fetch(`${SUPABASE_URL}/functions/v1/create-order`, {
        method:  'POST',
        headers: {
          'Content-Type':  'application/json',
          'Authorization': `Bearer ${ANON_KEY}`,
        },
        body: JSON.stringify({ plan, userId: user.id, email: user.email }),
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({})) as { error?: string }
        throw new Error(err.error ?? `Order creation failed (${res.status})`)
      }

      const { payment_link_url } = await res.json() as { payment_link_url: string }
      if (!payment_link_url) throw new Error('No payment link returned')

      // Open Razorpay hosted payment page in new tab
      chrome.tabs.create({ url: payment_link_url })
      logger.info('Payment', `Razorpay opened for ${plan}`)

      // Store pending payment info — webhook will confirm
      storageManager.set('scopiel_pending_payment', { plan, startedAt: Date.now() })

    } catch (err) {
      errorHandler.handle(err, { module: 'Payment', action: 'openRazorpay' })
    }
  }

  // ─── UPI direct ────────────────────────────────────────────────────────────

  getUPILink(plan: PlanId, upiId: string): string {
    const p    = PLANS[plan]
    const note = `SCOPIEL ${p.label} Premium`
    return `upi://pay?pa=${encodeURIComponent(upiId)}&pn=SCOPIEL&am=${p.priceINR}&cu=INR&tn=${encodeURIComponent(note)}`
  }

  async copyUPILink(plan: PlanId, upiId: string): Promise<void> {
    await navigator.clipboard.writeText(this.getUPILink(plan, upiId))
  }

  // ─── PayPal ─────────────────────────────────────────────────────────────────

  openPayPal(plan: PlanId): void {
    const clientId = import.meta.env.VITE_PAYPAL_CLIENT_ID
    if (!clientId) {
      logger.warn('Payment', 'PayPal client ID not configured')
      return
    }
    // Open PayPal subscription page — customize with your PayPal plan IDs
    const url = `https://www.paypal.com/webapps/billing/plans/subscribe?plan_id=PLAN_ID_${plan.toUpperCase()}`
    chrome.tabs.create({ url })
    logger.info('Payment', `PayPal opened for ${plan}`)
  }

  // ─── Post-payment polling ───────────────────────────────────────────────────
  // Called after user returns from payment page to check if subscription updated

  async pollSubscription(maxAttempts = 5): Promise<boolean> {
    for (let i = 0; i < maxAttempts; i++) {
      await new Promise(r => setTimeout(r, 3000))
      subscriptionModule.invalidate()
      const status = await subscriptionModule.check(true)
      if (status.isPremium && !status.isTrialActive) {
        logger.info('Payment', 'Subscription confirmed active')
        storageManager.remove('scopiel_pending_payment')
        return true
      }
    }
    return false
  }

  hasPendingPayment(): boolean {
    const p = storageManager.get<{ startedAt: number }>('scopiel_pending_payment')
    if (!p) return false
    // Expire pending state after 30 minutes
    return Date.now() - p.startedAt < 30 * 60 * 1000
  }
}

export const paymentModule = new PaymentModule()
