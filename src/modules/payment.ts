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

const SUPABASE_URL = ((import.meta.env.VITE_SUPABASE_URL as string) ?? "")
  .replace(/\/(rest|auth)(\/v\d+)?\/?$/, '').replace(/\/$/, '')

const ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string

class PaymentModule {
  // ─── Razorpay ──────────────────────────────────────────────────────────────

  /** Returns null on success, or a human-readable reason why the payment page could not be opened. */
  async openRazorpay(plan: PlanId): Promise<string | null> {
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.user) throw new Error('Sign in required to pay')

      // The server knows who you are from your login and uses the prices set by the admin
      const { data, error } = await supabase.functions.invoke('create-order', { body: { plan } })
      if (error) {
        let reason = (data as { error?: string } | null)?.error
        const res = (error as { context?: Response }).context
        if (!reason && res && typeof res.json === 'function') reason = ((await res.json().catch(() => null)) as { error?: string } | null)?.error
        throw new Error(reason ?? 'Could not reach the payment service. Please try again.')
      }
      const url = (data as { payment_link_url?: string } | null)?.payment_link_url
      if (!url) throw new Error('No payment link returned')

      if (typeof chrome !== 'undefined' && chrome.tabs?.create) chrome.tabs.create({ url }); else window.open(url, '_blank')
      logger.info('Payment', `Razorpay opened for ${plan}`)
      storageManager.set('scopiel_pending_payment', { plan, startedAt: Date.now() })
      return null
    } catch (err) {
      errorHandler.handle(err, { module: 'Payment', action: 'openRazorpay' })
      return err instanceof Error ? err.message : 'Could not start the payment'
    }
  }

  /** Asks the server to check Razorpay for payments that were paid but not yet applied (covers a missing webhook). */
  async verifyPending(): Promise<void> {
    try { await supabase.functions.invoke('verify-payment', { body: {} }) } catch (err) { logger.warn('Payment', `verify failed: ${String(err)}`) }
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
      if (i % 2 === 0) await this.verifyPending()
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
