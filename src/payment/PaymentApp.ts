import { supabase }          from '@/lib/supabase'
import { paymentModule, PLANS } from '@/modules/payment'
import { subscriptionModule }   from '@/modules/subscription'
import { toastManager }         from '@/utils/ToastManager'
import type { PlanId }          from '@/modules/payment'
import type { SubStatus }       from '@/modules/subscription'

const UPI_ID = import.meta.env.VITE_UPI_ID as string || '9265523750@ybl'

const FEATURES = [
  'Unlimited sync across devices',
  'Full browsing history intelligence',
  'Unlimited notes & folders',
  'Priority support',
  'All future features included',
  'No ads, ever',
]

export class PaymentApp {
  private root!: HTMLElement
  private selectedPlan: PlanId = 'annual'
  private sub: SubStatus | null = null
  private upiOpen = false

  async init(): Promise<void> {
    this.root = document.getElementById('payment-root')!
    toastManager.init()

    // Auth check
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      this.renderAuthGate()
      return
    }

    // Check if returning from payment
    const params = new URLSearchParams(location.search)
    if (params.get('payment') === 'success') {
      this.renderPolling()
      return
    }

    this.sub = await subscriptionModule.check()

    // Already premium — show success
    if (this.sub.isPremium && !this.sub.isTrialActive) {
      this.renderAlreadyPremium()
      return
    }

    this.render()
  }

  // ─── Auth gate ────────────────────────────────────────────────────────────

  private renderAuthGate(): void {
    this.root.innerHTML = `
      <div class="pay-page">
        <header class="pay-header">
          <span class="pay-brand">SCOPIEL</span>
        </header>
        <div class="pay-auth-gate">
          <svg width="56" height="56" viewBox="0 0 56 56" fill="none" aria-hidden="true">
            <circle cx="28" cy="28" r="28" fill="rgba(124,110,255,0.12)"/>
            <path d="M28 18a6 6 0 1 1 0 12 6 6 0 0 1 0-12zm0 14c6.63 0 12 2.69 12 6v2H16v-2c0-3.31 5.37-6 12-6z"
                  fill="var(--color-accent-primary)" opacity=".8"/>
          </svg>
          <h2 style="font-family:var(--font-heading);font-size:var(--text-2xl);font-weight:var(--weight-bold)">
            Sign in first
          </h2>
          <p style="color:var(--color-text-secondary);font-size:var(--text-sm);max-width:320px;line-height:var(--leading-relaxed)">
            Open a new tab in your extension, sign in to SCOPIEL, then come back here to upgrade.
          </p>
          <button class="btn btn--ghost" onclick="window.close()">Close</button>
        </div>
      </div>
    `
  }

  // ─── Already premium ──────────────────────────────────────────────────────

  private renderAlreadyPremium(): void {
    const plan = this.sub!.plan === 'lifetime' ? 'Lifetime'
               : this.sub!.plan === 'annual'   ? 'Annual'
               : 'Monthly'

    this.root.innerHTML = `
      <div class="pay-page">
        <header class="pay-header">
          <span class="pay-brand">SCOPIEL</span>
          <button class="pay-back" onclick="window.close()">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>
            </svg>
            Close
          </button>
        </header>
        <div class="pay-success">
          <div class="pay-success__icon">
            <svg width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true">
              <polyline points="8,19 15,26 28,12" stroke="#4ade80" stroke-width="3"
                        stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </div>
          <h2 class="pay-success__title">You're Premium!</h2>
          <p class="pay-success__sub">
            You already have an active <strong>${plan}</strong> subscription.
            All features are unlocked.
          </p>
          <button class="btn btn--primary" onclick="window.close()">Back to SCOPIEL</button>
        </div>
      </div>
    `
  }

  // ─── Polling after payment ────────────────────────────────────────────────

  private renderPolling(): void {
    this.root.innerHTML = `
      <div class="pay-page">
        <header class="pay-header">
          <span class="pay-brand">SCOPIEL</span>
        </header>
        <div class="pay-success">
          <div class="spinner" style="width:48px;height:48px;border-width:4px"></div>
          <h2 class="pay-success__title">Confirming payment…</h2>
          <p class="pay-success__sub" id="poll-status">
            Checking your subscription status. This takes a few seconds.
          </p>
        </div>
      </div>
    `

    paymentModule.pollSubscription(8).then(confirmed => {
      if (confirmed) {
        this.root.innerHTML = `
          <div class="pay-page">
            <header class="pay-header"><span class="pay-brand">SCOPIEL</span></header>
            <div class="pay-success">
              <div class="pay-success__icon">
                <svg width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true">
                  <polyline points="8,19 15,26 28,12" stroke="#4ade80" stroke-width="3"
                            stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
              </div>
              <h2 class="pay-success__title">Welcome to Premium!</h2>
              <p class="pay-success__sub">Your subscription is now active. Open a new tab to enjoy all features.</p>
              <button class="btn btn--primary" onclick="window.close()">Back to SCOPIEL</button>
            </div>
          </div>
        `
      } else {
        const statusEl = document.getElementById('poll-status')
        if (statusEl) {
          statusEl.textContent = 'Payment received — activation may take a minute. Close this tab and reload your extension.'
        }
        this.root.querySelector('.spinner')?.remove()
        this.root.querySelector('.pay-success')?.insertAdjacentHTML('beforeend', `
          <button class="btn btn--primary" onclick="window.close()">Close</button>
        `)
      }
    })
  }

  // ─── Main render ──────────────────────────────────────────────────────────

  private render(): void {
    const sub = this.sub!

    const statusHtml = sub.isTrialActive && sub.daysLeft !== null
      ? `<div class="pay-status pay-status--trial">
           <span class="pay-status__icon">🎁</span>
           <span class="pay-status__text">Your free trial ends in <strong>${sub.daysLeft} day${sub.daysLeft === 1 ? '' : 's'}</strong>. Upgrade now to keep everything.</span>
         </div>`
      : `<div class="pay-status pay-status--expired">
           <span class="pay-status__icon">⏰</span>
           <span class="pay-status__text">Your free trial has ended. Upgrade to restore sync and all features.</span>
         </div>`

    const featuresHtml = FEATURES.map(f => `
      <div class="pay-feature">
        <span class="pay-feature__check">✓</span>
        <span>${f}</span>
      </div>
    `).join('')

    const planHtml = (id: PlanId) => {
      const p        = PLANS[id]
      const selected = this.selectedPlan === id
      return `
        <button class="pay-plan ${selected ? 'pay-plan--selected' : ''} ${p.popular ? 'pay-plan--popular' : ''}"
                data-plan="${id}" aria-pressed="${selected}">
          <div class="pay-plan__name">${p.label}</div>
          <div class="pay-plan__price">
            <span class="pay-plan__amount">$${p.priceUSD}</span>
            <span class="pay-plan__period">${p.period}</span>
          </div>
          <div class="pay-plan__inr">≈ ₹${p.priceINR} INR</div>
          ${p.savings ? `<span class="pay-plan__savings">${p.savings}</span>` : '<span></span>'}
          <div class="pay-plan__radio"></div>
        </button>
      `
    }

    this.root.innerHTML = `
      <div class="pay-page">

        <header class="pay-header">
          <span class="pay-brand">SCOPIEL</span>
          <button class="pay-back" onclick="window.close()">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>
            </svg>
            Close
          </button>
        </header>

        <section class="pay-hero">
          <p class="pay-hero__eyebrow">SCOPIEL Premium</p>
          <h1 class="pay-hero__title">Your personal command<br>center, fully unlocked</h1>
          <p class="pay-hero__sub">One-time setup. Works on every device. Everything synced, always.</p>
        </section>

        ${statusHtml}

        <div class="pay-plans" id="pay-plans" role="radiogroup" aria-label="Choose a plan">
          ${planHtml('monthly')}
          ${planHtml('annual')}
        </div>

        <div class="pay-features">${featuresHtml}</div>

        <button class="btn btn--primary pay-cta" id="pay-cta">
          Get ${PLANS[this.selectedPlan].label} — $${PLANS[this.selectedPlan].priceUSD}${PLANS[this.selectedPlan].period} →
        </button>

        <div class="pay-checkout" id="pay-checkout" style="display:none">
          <p class="pay-checkout__label">Choose payment method</p>

          <button class="pay-method" id="pay-razorpay">
            <span class="pay-method__icon">💳</span>
            <div class="pay-method__info">
              <span class="pay-method__name">Razorpay</span>
              <span class="pay-method__sub">UPI · Cards · Net Banking · Wallets</span>
            </div>
            <svg class="pay-method__arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <polyline points="9 18 15 12 9 6"/>
            </svg>
          </button>

          <button class="pay-method" id="pay-upi">
            <span class="pay-method__icon">📱</span>
            <div class="pay-method__info">
              <span class="pay-method__name">UPI Direct</span>
              <span class="pay-method__sub">Pay directly to UPI ID — any UPI app</span>
            </div>
            <svg class="pay-method__arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <polyline points="9 18 15 12 9 6"/>
            </svg>
          </button>

          <div class="pay-upi-expand" id="upi-expand" style="display:none">
            <p class="pay-upi-expand__label">Pay to UPI ID:</p>
            <div class="pay-upi-expand__row">
              <code class="pay-upi-expand__id">${UPI_ID}</code>
              <button class="btn btn--ghost" id="copy-upi" style="font-size:var(--text-xs)">Copy</button>
            </div>
            <p class="pay-upi-expand__amount">Amount: <strong>₹${PLANS[this.selectedPlan].priceINR}</strong></p>
            <button class="btn btn--primary" id="copy-upi-link" style="justify-content:center;font-size:var(--text-sm)">
              Copy UPI payment link
            </button>
          </div>

          <button class="pay-method" id="pay-paypal">
            <span class="pay-method__icon">🅿</span>
            <div class="pay-method__info">
              <span class="pay-method__name">PayPal</span>
              <span class="pay-method__sub">Pay with PayPal or international card</span>
            </div>
            <svg class="pay-method__arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <polyline points="9 18 15 12 9 6"/>
            </svg>
          </button>
        </div>

        <p class="pay-note">
          Subscription activates within a few minutes after payment.<br>
          Questions? Contact us at support@scopiel.com
        </p>

      </div>
    `

    this.wireEvents()
  }

  private wireEvents(): void {
    // Plan selection
    this.root.querySelectorAll<HTMLButtonElement>('.pay-plan').forEach(btn => {
      btn.addEventListener('click', () => {
        this.selectedPlan = btn.dataset.plan as PlanId
        this.upiOpen = false
        this.render()
      })
    })

    // CTA — toggle checkout section
    this.root.querySelector('#pay-cta')?.addEventListener('click', () => {
      const checkout = this.root.querySelector('#pay-checkout') as HTMLElement
      const cta      = this.root.querySelector('#pay-cta') as HTMLButtonElement
      const visible  = checkout.style.display !== 'none'
      checkout.style.display = visible ? 'none' : 'flex'
      cta.textContent = visible
        ? `Get ${PLANS[this.selectedPlan].label} — $${PLANS[this.selectedPlan].priceUSD}${PLANS[this.selectedPlan].period} →`
        : `Hide payment methods ↑`
    })

    // Razorpay
    this.root.querySelector('#pay-razorpay')?.addEventListener('click', async () => {
      const btn = this.root.querySelector('#pay-razorpay') as HTMLButtonElement
      btn.disabled = true
      btn.querySelector('.pay-method__name')!.textContent = 'Opening…'
      await paymentModule.openRazorpay(this.selectedPlan)
      btn.disabled = false
      btn.querySelector('.pay-method__name')!.textContent = 'Razorpay'
      toastManager.info('Razorpay opened in a new tab. Return here after payment.')
    })

    // UPI toggle
    this.root.querySelector('#pay-upi')?.addEventListener('click', () => {
      this.upiOpen = !this.upiOpen
      const expand = this.root.querySelector('#upi-expand') as HTMLElement
      expand.style.display = this.upiOpen ? 'flex' : 'none'
      expand.style.flexDirection = 'column'
    })

    this.root.querySelector('#copy-upi')?.addEventListener('click', async () => {
      await navigator.clipboard.writeText(UPI_ID)
      toastManager.success('UPI ID copied!')
    })

    this.root.querySelector('#copy-upi-link')?.addEventListener('click', async () => {
      await paymentModule.copyUPILink(this.selectedPlan, UPI_ID)
      toastManager.success('UPI payment link copied!')
    })

    // PayPal
    this.root.querySelector('#pay-paypal')?.addEventListener('click', () => {
      paymentModule.openPayPal(this.selectedPlan)
      toastManager.info('PayPal opened in a new tab.')
    })
  }
}
