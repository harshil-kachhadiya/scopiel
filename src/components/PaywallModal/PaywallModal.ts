import { paymentModule, PLANS } from '@/modules/payment'
import { subscriptionModule } from '@/modules/subscription'
import { createPricingCard } from '@/components/PricingCard/PricingCard'
import { toastManager } from '@/utils/ToastManager'
import type { PlanId } from '@/modules/payment'

const UPI_ID = '9265523750@ybl'  // Replace with actual UPI ID via env

export class PaywallModal {
  private readonly overlay: HTMLElement
  private readonly panel: HTMLElement
  private selectedPlan: PlanId = 'annual'
  private step: 'plans' | 'checkout' = 'plans'

  constructor() {
    this.overlay = document.createElement('div')
    this.overlay.className = 'modal-overlay'
    this.overlay.setAttribute('role', 'dialog')
    this.overlay.setAttribute('aria-modal', 'true')
    this.overlay.setAttribute('aria-label', 'Upgrade to SCOPIEL Premium')

    this.panel = document.createElement('div')
    this.panel.className = 'modal paywall-modal'
    this.overlay.appendChild(this.panel)
    this.renderPlans()
  }

  async show(): Promise<void> {
    document.body.appendChild(this.overlay)
    requestAnimationFrame(() => this.overlay.classList.add('modal-overlay--visible'))
  }

  hide(): void {
    this.overlay.classList.remove('modal-overlay--visible')
    this.overlay.addEventListener('transitionend', () => this.overlay.remove(), { once: true })
  }

  // ─── Step 1: Plan selection ───────────────────────────────────────────────

  private async renderPlans(): Promise<void> {
    this.step = 'plans'
    const sub = await subscriptionModule.check()

    const trialBanner = sub.isTrialActive && sub.daysLeft !== null
      ? `<div class="paywall-trial-banner">
           🎁 Your free trial ends in <strong>${sub.daysLeft} day${sub.daysLeft === 1 ? '' : 's'}</strong>
         </div>`
      : sub.isPremium ? ''
      : `<div class="paywall-trial-banner paywall-trial-banner--expired">
           ⏰ Your free trial has ended
         </div>`

    this.panel.innerHTML = `
      <button class="btn btn--icon paywall-close" id="paywall-close" aria-label="Close">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
        </svg>
      </button>

      <div class="paywall-header">
        <span class="paywall-logo">SCOPIEL</span>
        <h2 class="paywall-title">Upgrade to Premium</h2>
        <p class="paywall-subtitle">Sync your workspace. Keep everything forever.</p>
      </div>

      ${trialBanner}

      <div class="paywall-features">
        <div class="paywall-feature">✦ Unlimited sync across devices</div>
        <div class="paywall-feature">✦ Full history intelligence</div>
        <div class="paywall-feature">✦ Priority support</div>
        <div class="paywall-feature">✦ All future features included</div>
      </div>

      <div class="paywall-plans" id="paywall-plans"></div>

      <button class="btn btn--primary paywall-cta" id="paywall-cta">
        Continue with ${PLANS[this.selectedPlan].label} →
      </button>

      <button class="paywall-skip" id="paywall-skip">
        ${sub.isTrialActive ? 'Continue with free trial →' : 'Continue in limited mode →'}
      </button>
    `

    this.renderPlanCards()

    this.panel.querySelector('#paywall-close')?.addEventListener('click', () => this.hide())
    this.panel.querySelector('#paywall-skip')?.addEventListener('click', () => this.hide())
    this.panel.querySelector('#paywall-cta')?.addEventListener('click', () => this.renderCheckout())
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
          if (cta) cta.textContent = `Continue with ${PLANS[plan.id].label} →`
        },
      })
      container.appendChild(card)
    }
  }

  // ─── Step 2: Checkout ─────────────────────────────────────────────────────

  private renderCheckout(): void {
    this.step = 'checkout'
    const plan = PLANS[this.selectedPlan]

    this.panel.innerHTML = `
      <button class="btn btn--icon paywall-back" id="paywall-back" aria-label="Back">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <polyline points="15 18 9 12 15 6"/>
        </svg>
      </button>

      <div class="paywall-header">
        <span class="paywall-logo">SCOPIEL</span>
        <h2 class="paywall-title">Complete payment</h2>
        <p class="paywall-subtitle">
          ${plan.label} — <strong>$${plan.priceUSD}</strong>${plan.period}
          ${plan.savings ? `<span class="paywall-savings-badge">${plan.savings}</span>` : ''}
        </p>
      </div>

      <div class="checkout-methods">

        <button class="checkout-method" id="pay-razorpay">
          <div class="checkout-method__icon">💳</div>
          <div class="checkout-method__info">
            <span class="checkout-method__name">Razorpay</span>
            <span class="checkout-method__sub">UPI · Cards · Netbanking · Wallets</span>
          </div>
          <svg class="checkout-method__arrow" width="16" height="16" viewBox="0 0 24 24"
               fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <polyline points="9 18 15 12 9 6"/>
          </svg>
        </button>

        <button class="checkout-method" id="pay-upi">
          <div class="checkout-method__icon">📱</div>
          <div class="checkout-method__info">
            <span class="checkout-method__name">UPI Direct</span>
            <span class="checkout-method__sub">Pay directly to UPI ID</span>
          </div>
          <svg class="checkout-method__arrow" width="16" height="16" viewBox="0 0 24 24"
               fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <polyline points="9 18 15 12 9 6"/>
          </svg>
        </button>

        <button class="checkout-method" id="pay-paypal">
          <div class="checkout-method__icon">🅿</div>
          <div class="checkout-method__info">
            <span class="checkout-method__name">PayPal</span>
            <span class="checkout-method__sub">Pay with PayPal account or card</span>
          </div>
          <svg class="checkout-method__arrow" width="16" height="16" viewBox="0 0 24 24"
               fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <polyline points="9 18 15 12 9 6"/>
          </svg>
        </button>

      </div>

      <div id="upi-detail" class="upi-detail" style="display:none">
        <p class="upi-detail__label">Pay to UPI ID:</p>
        <div class="upi-detail__id-row">
          <code class="upi-detail__id">${UPI_ID}</code>
          <button class="btn btn--ghost" id="copy-upi" style="font-size:var(--text-xs)">Copy</button>
        </div>
        <p class="upi-detail__amount">Amount: <strong>₹${plan.priceINR}</strong></p>
        <button class="btn btn--primary" id="copy-upi-link" style="width:100%;justify-content:center;margin-top:var(--space-3)">
          Copy UPI payment link
        </button>
        <p style="font-size:var(--text-xs);color:var(--color-text-muted);text-align:center;margin-top:var(--space-2)">
          Open your UPI app and paste the link, or pay manually to the UPI ID above.
        </p>
      </div>

      <p class="checkout-note">
        After payment, your subscription activates within a few minutes.
        If not, contact support.
      </p>
    `

    this.panel.querySelector('#paywall-back')?.addEventListener('click', () => this.renderPlans())

    this.panel.querySelector('#pay-razorpay')?.addEventListener('click', async () => {
      const btn = this.panel.querySelector('#pay-razorpay') as HTMLButtonElement
      btn.disabled   = true
      btn.style.opacity = '0.6'
      await paymentModule.openRazorpay(this.selectedPlan)
      btn.disabled   = false
      btn.style.opacity = ''
      toastManager.info('Razorpay opened in a new tab. Return here after payment.')
      this.hide()
    })

    const upiDetail = this.panel.querySelector('#upi-detail') as HTMLElement
    this.panel.querySelector('#pay-upi')?.addEventListener('click', () => {
      upiDetail.style.display = upiDetail.style.display === 'none' ? 'block' : 'none'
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
