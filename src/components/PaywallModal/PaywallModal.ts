import { paymentModule, PLANS } from '@/modules/payment'
import { subscriptionModule } from '@/modules/subscription'
import { createPricingCard } from '@/components/PricingCard/PricingCard'
import { trapFocus } from '@/components/AuthModal/focusTrap'
import { toastManager } from '@/utils/ToastManager'
import { icon } from '@/utils/icons'
import {
  X, ArrowLeft, ArrowRight, ChevronRight, Check, Gift, Clock, CreditCard, Smartphone,
  Wallet, Lock, Sparkles, Copy, ShieldCheck,
} from 'lucide'
import type { PlanId } from '@/modules/payment'

const UPI_ID = '9265523750@ybl'  // Replace with actual UPI ID via env

const FEATURES = [
  'Unlimited sync across devices',
  'Full history intelligence',
  'Priority support',
  'All future features included',
]

export class PaywallModal {
  private readonly overlay: HTMLElement
  private readonly panel: HTMLElement
  private selectedPlan: PlanId = 'annual'
  private step: 'plans' | 'checkout' = 'plans'
  private releaseTrap: (() => void) | null = null

  constructor() {
    this.overlay = document.createElement('div')
    this.overlay.className = 'modal-overlay'
    this.overlay.setAttribute('role', 'dialog')
    this.overlay.setAttribute('aria-modal', 'true')
    this.overlay.setAttribute('aria-label', 'Upgrade to SCOPIEL Premium')

    this.panel = document.createElement('div')
    this.panel.className = 'modal paywall-modal'
    this.overlay.appendChild(this.panel)

    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.hide()
    })
    this.renderPlans()
  }

  async show(): Promise<void> {
    document.body.appendChild(this.overlay)
    this.releaseTrap = trapFocus(this.panel, () => this.hide())
    requestAnimationFrame(() => this.overlay.classList.add('modal-overlay--visible'))
  }

  hide(): void {
    this.releaseTrap?.()
    this.releaseTrap = null
    this.overlay.classList.remove('modal-overlay--visible')
    this.overlay.addEventListener('transitionend', () => this.overlay.remove(), { once: true })
  }

  private ctaLabel(): string {
    return `<span>Continue with ${PLANS[this.selectedPlan].label}</span>${icon(ArrowRight, 16, { stroke: 2 })}`
  }

  // ─── Step 1: Plan selection ───────────────────────────────────────────────

  private async renderPlans(): Promise<void> {
    this.step = 'plans'
    this.panel.innerHTML = `
      <div class="paywall-loading" role="status" aria-live="polite">
        <span class="spinner"></span><span>Loading plans…</span>
      </div>`
    const sub = await subscriptionModule.check()

    const trialBanner = sub.isTrialActive && sub.daysLeft !== null
      ? `<div class="paywall-trial-banner">
           ${icon(Gift, 16)}
           <span>Your free trial ends in <strong>${sub.daysLeft} day${sub.daysLeft === 1 ? '' : 's'}</strong></span>
         </div>`
      : sub.isPremium ? ''
      : `<div class="paywall-trial-banner paywall-trial-banner--expired">
           ${icon(Clock, 16)}
           <span>Your free trial has ended</span>
         </div>`

    this.panel.innerHTML = `
      <button class="btn btn--icon paywall-close" id="paywall-close" type="button" aria-label="Close">
        ${icon(X, 18, { stroke: 2 })}
      </button>

      <div class="paywall-header">
        <span class="paywall-logo"><span class="paywall-logo__mark">${icon(Sparkles, 14, { stroke: 2.25 })}</span>SCOPIEL Premium</span>
        <h2 class="paywall-title">Upgrade to Premium</h2>
        <p class="paywall-subtitle">Sync your workspace. Keep everything forever.</p>
      </div>

      ${trialBanner}

      <ul class="paywall-features">
        ${FEATURES.map(f => `
          <li class="paywall-feature"><span class="paywall-feature__check">${icon(Check, 12, { stroke: 3 })}</span>${f}</li>
        `).join('')}
      </ul>

      <div class="paywall-plans" id="paywall-plans" role="radiogroup" aria-label="Choose a plan"></div>

      <button class="btn btn--primary paywall-cta" id="paywall-cta" type="button">
        ${this.ctaLabel()}
      </button>

      <p class="paywall-trust">${icon(ShieldCheck, 14)}<span>Secure checkout &middot; Cancel anytime</span></p>

      <button class="paywall-skip" id="paywall-skip" type="button">
        ${sub.isTrialActive ? 'Continue with free trial' : 'Continue in limited mode'}
      </button>
    `

    this.renderPlanCards()

    this.panel.querySelector('#paywall-close')?.addEventListener('click', () => this.hide())
    this.panel.querySelector('#paywall-skip')?.addEventListener('click', () => this.hide())
    this.panel.querySelector('#paywall-cta')?.addEventListener('click', () => this.renderCheckout())
    requestAnimationFrame(() => (this.panel.querySelector('#paywall-cta') as HTMLElement | null)?.focus())
  }

  private renderPlanCards(): void {
    const container = this.panel.querySelector('#paywall-plans')
    if (!container) return
    container.innerHTML = ''

    for (const plan of Object.values(PLANS)) {
      const card = createPricingCard({
        plan,
        selected: this.selectedPlan === plan.id,
        onClick:  () => {
          this.selectedPlan = plan.id
          this.renderPlanCards()
          const cta = this.panel.querySelector('#paywall-cta') as HTMLButtonElement
          if (cta) cta.innerHTML = this.ctaLabel()
          ;(this.panel.querySelector('.pricing-card--selected') as HTMLElement | null)?.focus()
        },
      })
      container.appendChild(card)
    }
  }

  // ─── Step 2: Checkout ─────────────────────────────────────────────────────

  private methodMarkup(id: string, iconSvg: string, name: string, sub: string): string {
    return `
      <button class="checkout-method" id="${id}" type="button">
        <div class="checkout-method__icon">${iconSvg}</div>
        <div class="checkout-method__info">
          <span class="checkout-method__name">${name}</span>
          <span class="checkout-method__sub">${sub}</span>
        </div>
        <span class="checkout-method__arrow">${icon(ChevronRight, 16, { stroke: 2 })}</span>
      </button>`
  }

  private renderCheckout(): void {
    this.step = 'checkout'
    const plan = PLANS[this.selectedPlan]

    this.panel.innerHTML = `
      <button class="btn btn--icon paywall-back" id="paywall-back" type="button" aria-label="Back to plans">
        ${icon(ArrowLeft, 18, { stroke: 2 })}
      </button>

      <div class="paywall-header">
        <span class="paywall-logo"><span class="paywall-logo__mark">${icon(Lock, 13, { stroke: 2.25 })}</span>Secure checkout</span>
        <h2 class="paywall-title">Complete payment</h2>
        <p class="paywall-subtitle">
          ${plan.label} &mdash; <strong>$${plan.priceUSD}</strong> ${plan.period}
          ${plan.savings ? `<span class="paywall-savings-badge">${plan.savings}</span>` : ''}
        </p>
      </div>

      <div class="checkout-methods">
        ${this.methodMarkup('pay-razorpay', icon(CreditCard, 20), 'Razorpay', 'UPI &middot; Cards &middot; Netbanking &middot; Wallets')}
        ${this.methodMarkup('pay-upi', icon(Smartphone, 20), 'UPI Direct', 'Pay directly to UPI ID')}
        ${this.methodMarkup('pay-paypal', icon(Wallet, 20), 'PayPal', 'Pay with PayPal account or card')}
      </div>

      <div id="upi-detail" class="upi-detail" hidden>
        <p class="upi-detail__label">Pay to UPI ID</p>
        <div class="upi-detail__id-row">
          <code class="upi-detail__id">${UPI_ID}</code>
          <button class="btn btn--ghost upi-detail__copy" id="copy-upi" type="button" aria-label="Copy UPI ID">${icon(Copy, 14)}<span>Copy</span></button>
        </div>
        <p class="upi-detail__amount">Amount: <strong>&#8377;${plan.priceINR}</strong></p>
        <button class="btn btn--primary upi-detail__link" id="copy-upi-link" type="button">
          ${icon(Copy, 16)}<span>Copy UPI payment link</span>
        </button>
        <p class="upi-detail__hint">
          Open your UPI app and paste the link, or pay manually to the UPI ID above.
        </p>
      </div>

      <p class="checkout-note">
        ${icon(Lock, 13)}
        <span>After payment, your subscription activates within a few minutes. If not, contact support.</span>
      </p>
    `

    this.panel.querySelector('#paywall-back')?.addEventListener('click', () => this.renderPlans())

    this.panel.querySelector('#pay-razorpay')?.addEventListener('click', async () => {
      const btn = this.panel.querySelector('#pay-razorpay') as HTMLButtonElement
      btn.disabled   = true
      btn.classList.add('is-busy')
      const failed = await paymentModule.openRazorpay(this.selectedPlan)
      btn.disabled   = false
      btn.classList.remove('is-busy')
      if (failed) { toastManager.error(`Could not open the payment page: ${failed}`); return }
      toastManager.info('Razorpay opened in a new tab. Return here after payment.')
      this.hide()
    })

    const upiDetail = this.panel.querySelector('#upi-detail') as HTMLElement
    this.panel.querySelector('#pay-upi')?.addEventListener('click', () => {
      upiDetail.hidden = !upiDetail.hidden
    })

    this.panel.querySelector('#copy-upi')?.addEventListener('click', async () => {
      await navigator.clipboard.writeText(UPI_ID)
      toastManager.success('UPI ID copied!')
    })

    this.panel.querySelector('#copy-upi-link')?.addEventListener('click', async () => {
      await paymentModule.copyUPILink(this.selectedPlan, UPI_ID)
      toastManager.success('UPI payment link copied!')
    })

    this.panel.querySelector('#pay-paypal')?.addEventListener('click', () => {
      paymentModule.openPayPal(this.selectedPlan)
      toastManager.info('PayPal opened in a new tab.')
      this.hide()
    })
  }
}
