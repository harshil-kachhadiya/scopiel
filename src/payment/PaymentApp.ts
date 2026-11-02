import { supabase }          from '@/lib/supabase'
import { paymentModule, PLANS } from '@/modules/payment'
import { subscriptionModule }   from '@/modules/subscription'
import { toastManager }         from '@/utils/ToastManager'
import { icon }                 from '@/utils/icons'
import {
  ArrowLeft, ArrowRight, ChevronRight, ChevronUp, Check, Gift, Clock, CreditCard, Smartphone,
  Wallet, Lock, ShieldCheck, Sparkles, UserRound, CircleCheck, CircleX, Copy, RefreshCw,
} from 'lucide'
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

const BRAND = `
  <span class="pay-brand">
    <span class="pay-brand__mark">${icon(Sparkles, 16, { stroke: 2 })}</span>
    <span class="pay-brand__name">SCOPIEL</span>
  </span>`

const CLOSE_BTN = `
  <button class="pay-back" type="button" onclick="window.close()">
    ${icon(ArrowLeft, 16, { stroke: 2 })}<span>Close</span>
  </button>`

const SPIN = `<span class="spinner pay-spinner" role="status" aria-label="Loading"></span>`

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

  private statusScreen(opts: { tone: 'accent' | 'success' | 'error'; icon: string; title: string; text: string; id?: string; actions?: string }): string {
    return `
      <div class="pay-page pay-page--narrow">
        <header class="pay-header">${BRAND}</header>
        <div class="pay-status-screen" role="status" aria-live="polite">
          <div class="pay-status-screen__icon pay-status-screen__icon--${opts.tone}">${opts.icon}</div>
          <h2 class="pay-status-screen__title">${opts.title}</h2>
          <p class="pay-status-screen__sub"${opts.id ? ` id="${opts.id}"` : ''}>${opts.text}</p>
          ${opts.actions ?? ''}
        </div>
      </div>`
  }

  // ─── Auth gate ────────────────────────────────────────────────────────────

  private renderAuthGate(): void {
    this.root.innerHTML = this.statusScreen({
      tone: 'accent',
      icon: icon(UserRound, 30),
      title: 'Sign in first',
      text: 'Open a new tab in your extension, sign in to SCOPIEL, then come back here to upgrade.',
      actions: `<button class="btn btn--ghost pay-btn" type="button" onclick="window.close()">Close</button>`,
    })
  }

  // ─── Already premium ──────────────────────────────────────────────────────

  private renderAlreadyPremium(): void {
    const plan = this.sub!.plan === 'lifetime' ? 'Lifetime'
               : this.sub!.plan === 'annual'   ? 'Annual'
               : 'Monthly'

    this.root.innerHTML = this.statusScreen({
      tone: 'success',
      icon: icon(CircleCheck, 32),
      title: "You're Premium",
      text: `You already have an active <strong>${plan}</strong> subscription. All features are unlocked.`,
      actions: `<button class="btn btn--primary pay-btn" type="button" onclick="window.close()">Back to SCOPIEL</button>`,
    })
  }

  // ─── Polling after payment ────────────────────────────────────────────────

  private renderPolling(): void {
    this.root.innerHTML = this.statusScreen({
      tone: 'accent',
      icon: SPIN,
      title: 'Confirming payment&hellip;',
      text: 'Checking your subscription status. This takes a few seconds.',
      id: 'poll-status',
    })

    paymentModule.pollSubscription(8).then(confirmed => {
      if (confirmed) {
        this.root.innerHTML = this.statusScreen({
          tone: 'success',
          icon: icon(CircleCheck, 32),
          title: 'Welcome to Premium',
          text: 'Your subscription is now active. Open a new tab to enjoy all features.',
          actions: `<button class="btn btn--primary pay-btn" type="button" onclick="window.close()">Back to SCOPIEL</button>`,
        })
      } else {
        this.root.innerHTML = this.statusScreen({
          tone: 'error',
          icon: icon(Clock, 30),
          title: 'Still activating',
          text: 'Payment received — activation may take a minute. Close this tab and reload your extension.',
          id: 'poll-status',
          actions: `
            <div class="pay-status-screen__actions">
              <button class="btn btn--ghost pay-btn" type="button" onclick="location.reload()">${icon(RefreshCw, 16)}<span>Check again</span></button>
              <button class="btn btn--primary pay-btn" type="button" onclick="window.close()">Close</button>
            </div>`,
        })
        // Failure icon variant when we never confirmed
        this.root.querySelector('.pay-status-screen__icon')?.classList.replace('pay-status-screen__icon--error', 'pay-status-screen__icon--warn')
      }
    }).catch(() => {
      this.root.innerHTML = this.statusScreen({
        tone: 'error',
        icon: icon(CircleX, 32),
        title: 'Could not confirm payment',
        text: 'We could not check your subscription. If you were charged, contact support and we will sort it out.',
        actions: `<button class="btn btn--primary pay-btn" type="button" onclick="location.reload()">Retry</button>`,
      })
    })
  }

  // ─── Main render ──────────────────────────────────────────────────────────

  private methodMarkup(id: string, ic: string, name: string, sub: string): string {
    return `
      <button class="pay-method" id="${id}" type="button">
        <span class="pay-method__icon">${ic}</span>
        <div class="pay-method__info">
          <span class="pay-method__name">${name}</span>
          <span class="pay-method__sub">${sub}</span>
        </div>
        <span class="pay-method__arrow">${icon(ChevronRight, 16, { stroke: 2 })}</span>
      </button>`
  }

  private ctaLabel(): string {
    const p = PLANS[this.selectedPlan]
    return `<span>Get ${p.label} &mdash; $${p.priceUSD}${p.period}</span>${icon(ArrowRight, 18, { stroke: 2 })}`
  }

  private render(): void {
    const sub  = this.sub!
    const plan = PLANS[this.selectedPlan]

    const statusHtml = sub.isTrialActive && sub.daysLeft !== null
      ? `<div class="pay-status pay-status--trial">
           <span class="pay-status__icon">${icon(Gift, 18)}</span>
           <span class="pay-status__text">Your free trial ends in <strong>${sub.daysLeft} day${sub.daysLeft === 1 ? '' : 's'}</strong>. Upgrade now to keep everything.</span>
         </div>`
      : `<div class="pay-status pay-status--expired">
           <span class="pay-status__icon">${icon(Clock, 18)}</span>
           <span class="pay-status__text">Your free trial has ended. Upgrade to restore sync and all features.</span>
         </div>`

    const featuresHtml = FEATURES.map(f => `
      <li class="pay-feature">
        <span class="pay-feature__check">${icon(Check, 12, { stroke: 3 })}</span>
        <span>${f}</span>
      </li>
    `).join('')

    const planHtml = (id: PlanId) => {
      const p        = PLANS[id]
      const selected = this.selectedPlan === id
      return `
        <button class="pay-plan ${selected ? 'pay-plan--selected' : ''} ${p.popular ? 'pay-plan--popular' : ''}"
                data-plan="${id}" type="button" role="radio" aria-checked="${selected}" aria-pressed="${selected}">
          ${p.popular ? `<span class="pay-plan__badge">${icon(Sparkles, 11, { stroke: 2.25 })}Best value</span>` : ''}
          <div class="pay-plan__radio" aria-hidden="true">${icon(Check, 12, { stroke: 3 })}</div>
          <div class="pay-plan__name">${p.label}</div>
          <div class="pay-plan__price">
            <span class="pay-plan__amount">$${p.priceUSD}</span>
            <span class="pay-plan__period">${p.period}</span>
          </div>
          <div class="pay-plan__inr">&asymp; &#8377;${p.priceINR} INR</div>
          ${p.savings ? `<span class="pay-plan__savings">${p.savings}</span>` : '<span class="pay-plan__savings pay-plan__savings--empty">&nbsp;</span>'}
        </button>
      `
    }

    this.root.innerHTML = `
      <div class="pay-page">

        <header class="pay-header">
          ${BRAND}
          ${CLOSE_BTN}
        </header>

        <div class="pay-layout">
          <div class="pay-main">
            <section class="pay-hero">
              <p class="pay-hero__eyebrow">SCOPIEL Premium</p>
              <h1 class="pay-hero__title">Your personal command center, fully unlocked</h1>
              <p class="pay-hero__sub">One simple plan. Works on every device. Everything synced, always.</p>
            </section>

            ${statusHtml}

            <div class="pay-plans" id="pay-plans" role="radiogroup" aria-label="Choose a plan">
              ${planHtml('monthly')}
              ${planHtml('annual')}
            </div>

            <ul class="pay-features">${featuresHtml}</ul>
          </div>

          <aside class="pay-summary" aria-label="Order summary">
            <h2 class="pay-summary__title">Order summary</h2>
            <dl class="pay-summary__rows">
              <div class="pay-summary__row"><dt>SCOPIEL Premium &middot; ${plan.label}</dt><dd>$${plan.priceUSD}</dd></div>
              ${plan.savings ? `<div class="pay-summary__row pay-summary__row--save"><dt>${plan.savings}</dt><dd>Applied</dd></div>` : ''}
              <div class="pay-summary__row pay-summary__row--total">
                <dt>Total <small>${plan.period}</small></dt>
                <dd>$${plan.priceUSD}<small>&asymp; &#8377;${plan.priceINR}</small></dd>
              </div>
            </dl>

            <button class="btn btn--primary pay-cta" id="pay-cta" type="button" aria-expanded="false" aria-controls="pay-checkout">
              ${this.ctaLabel()}
            </button>

            <div class="pay-checkout" id="pay-checkout" hidden>
              <p class="pay-checkout__label">Choose payment method</p>

              ${this.methodMarkup('pay-razorpay', icon(CreditCard, 20), 'Razorpay', 'UPI &middot; Cards &middot; Net Banking &middot; Wallets')}
              ${this.methodMarkup('pay-upi', icon(Smartphone, 20), 'UPI Direct', 'Pay directly to UPI ID &mdash; any UPI app')}

              <div class="pay-upi-expand" id="upi-expand" hidden>
                <p class="pay-upi-expand__label">Pay to UPI ID</p>
                <div class="pay-upi-expand__row">
                  <code class="pay-upi-expand__id">${UPI_ID}</code>
                  <button class="btn btn--ghost pay-upi-expand__copy" id="copy-upi" type="button" aria-label="Copy UPI ID">${icon(Copy, 14)}<span>Copy</span></button>
                </div>
                <p class="pay-upi-expand__amount">Amount: <strong>&#8377;${plan.priceINR}</strong></p>
                <button class="btn btn--primary pay-upi-expand__link" id="copy-upi-link" type="button">${icon(Copy, 16)}<span>Copy UPI payment link</span></button>
              </div>

              ${this.methodMarkup('pay-paypal', icon(Wallet, 20), 'PayPal', 'Pay with PayPal or international card')}
            </div>

            <ul class="pay-trust">
              <li>${icon(Lock, 14)}<span>Secure, encrypted checkout</span></li>
              <li>${icon(ShieldCheck, 14)}<span>Cancel anytime &middot; No hidden fees</span></li>
            </ul>
          </aside>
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
        ;(this.root.querySelector('.pay-plan--selected') as HTMLElement | null)?.focus()
      })
    })

    // CTA — toggle checkout section
    this.root.querySelector('#pay-cta')?.addEventListener('click', () => {
      const checkout = this.root.querySelector('#pay-checkout') as HTMLElement
      const cta      = this.root.querySelector('#pay-cta') as HTMLButtonElement
      const visible  = !checkout.hidden
      checkout.hidden = visible
      cta.setAttribute('aria-expanded', String(!visible))
      cta.innerHTML = visible
        ? this.ctaLabel()
        : `<span>Hide payment methods</span>${icon(ChevronUp, 18, { stroke: 2 })}`
    })

    // Razorpay
    this.root.querySelector('#pay-razorpay')?.addEventListener('click', async () => {
      const btn = this.root.querySelector('#pay-razorpay') as HTMLButtonElement
      btn.disabled = true
      btn.classList.add('is-busy')
      btn.querySelector('.pay-method__name')!.textContent = 'Opening…'
      const failed = await paymentModule.openRazorpay(this.selectedPlan)
      btn.disabled = false
      btn.classList.remove('is-busy')
      btn.querySelector('.pay-method__name')!.textContent = 'Razorpay'
      if (failed) toastManager.error(`Could not open the payment page: ${failed}`)
      else toastManager.info('Razorpay opened in a new tab. Return here after payment.')
    })

    // UPI toggle
    this.root.querySelector('#pay-upi')?.addEventListener('click', () => {
      this.upiOpen = !this.upiOpen
      const expand = this.root.querySelector('#upi-expand') as HTMLElement
      expand.hidden = !this.upiOpen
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
