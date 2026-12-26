import { authModule } from '@/modules/auth'
import { PRICE_USD, RENEW_WINDOW_DAYS, YEARLY_SAVING_PCT, usd } from '@/modules/pricing'
import { toastManager } from '@/utils/ToastManager'
import { accessModule } from '@/modules/access'
import type { Access } from '@/modules/access'
import { paymentModule } from '@/modules/payment'
import type { PlanId } from '@/modules/payment'
import { eventBus } from '@/utils/EventBus'
import { escapeHtml as esc } from '@/utils/domHelpers'
import { icon } from '@/utils/icons'
import { Hourglass, Sparkles, Check, LogOut, RefreshCw } from 'lucide'

const KEY_BANNER = 'scopiel_banner_dismissed'
const MIN = 60_000

export const planDate = (v: string | null): string => v ? new Date(v).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : ''
/** Had a paid plan before (so it was not the trial that ended). */
export const hadPlan = (a: Access): boolean => a.plan === 'monthly' || a.plan === 'annual'

/**
 * Keeps Startnook behind the account:
 *   signed out        -> the sign-in screen, no way around it
 *   trial ending soon -> a slim notice at the top (once a day it can be dismissed)
 *   trial over / not paid -> the payment screen covers everything until a payment goes through
 *   Premium switched off by the admin -> none of these, everything is free
 * The decision always comes from the database (access.ts); the screens here only show it.
 */
export class AccessGate {
  private paywall: HTMLElement | null = null
  private banner: HTMLElement | null = null
  private authShown = false
  private paywallClosable = false
  private openedFor = ''
  private drawn = ''
  private message = ''
  private renew = true
  private watchTimer: ReturnType<typeof setTimeout> | null = null
  private ticks = 0

  start(): void {
    eventBus.on('auth:signed-in', () => { this.authShown = false; void this.check() })
    eventBus.on('auth:signed-out', () => { accessModule.clear(); this.render() })
    window.addEventListener('scopiel:access-changed', () => this.render())
    window.addEventListener('scopiel:open-paywall', () => this.openPaywall(true))
    setInterval(() => { if (authModule.isAuthenticated()) void accessModule.refresh() }, 30 * MIN)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden || !authModule.isAuthenticated()) return
      void this.refresh()
    })
    void this.check()
  }

  private async check(): Promise<void> {
    if (authModule.isAuthenticated()) await this.refresh()
    this.render()
    this.watch()
  }

  /** Coming from the payment page, people expect to be let in at once: then ask Razorpay too. */
  private async refresh(): Promise<void> {
    const w = paymentModule.waiting()
    if (w && Date.now() - w.startedAt < 60 * MIN) await this.look(true); else await accessModule.refresh()
  }

  // ─── Decide what to show ───────────────────────────────────────────────────

  private render(): void {
    const a = accessModule.get()
    if (!authModule.isAuthenticated()) { this.hidePaywall(); this.hideBanner(); void this.requireSignIn(); return }
    if (a.paying && !document.hidden) void this.look()

    // A payment went through while the payment screen was open or awaited: say thanks
    const waiting = paymentModule.waiting(), key = accessModule.key()
    if ((a.status === 'paid' || a.status === 'lifetime') && ((waiting && waiting.before !== key) || (this.paywall && this.openedFor !== key))) {
      paymentModule.settled()
      this.hidePaywall(); this.hideBanner()
      toastManager.success(`Payment received. Thank you! ${a.renewal === 'on' ? `Your plan renews by itself on ${planDate(a.renewsAt)}.` : a.endsAt ? `Your plan runs until ${planDate(a.endsAt)}.` : ''}`, { duration: 8000 })
      return
    }

    if (a.status === 'expired') { this.hideBanner(); this.openPaywall(false); return }

    if (this.paywall && (!this.paywallClosable || a.status === 'free')) this.hidePaywall()
    else if (this.paywall) this.draw()
    else this.lock(false)
    this.updateBanner()
  }

  // ─── Notice a payment ──────────────────────────────────────────────────────

  /** Asks whether a payment arrived. The message from Razorpay may be late or lost, so our server also asks Razorpay itself. */
  private looking = false
  private async look(now = false): Promise<void> {
    if (this.looking) return
    this.looking = true
    try {
      const found = now ? await paymentModule.check() : await paymentModule.checkNowAndThen()
      if (found || now) await accessModule.refresh(true)
    } finally { this.looking = false }
  }

  /** After the payment page was opened: look often at first, then less and less, and stop after an hour (a new tab looks again). */
  private watch(): void {
    if (this.watchTimer) { clearTimeout(this.watchTimer); this.watchTimer = null }
    const w = paymentModule.waiting(), age = w ? Date.now() - w.startedAt : Infinity
    if (age > 60 * MIN) return
    this.watchTimer = setTimeout(async () => {
      if (!document.hidden && authModule.isAuthenticated()) {
        if (this.ticks++ % 3 === 2) await this.look(true); else await accessModule.refresh(true)
      }
      this.watch()
    }, age < 3 * MIN ? 5000 : age < 15 * MIN ? 15_000 : MIN)
  }

  private async requireSignIn(): Promise<void> {
    if (this.authShown || document.querySelector('.modal-overlay--auth')) return
    this.authShown = true
    const { AuthModal } = await import('@/components/AuthModal/AuthModal')
    await new AuthModal({ required: true }).show()
    this.lock(true)
  }

  // ─── Trial / renewal notice (top of the screen) ────────────────────────────

  private updateBanner(): void {
    const a = accessModule.get(), left = accessModule.daysLeft()
    const failing = a.status === 'paid' && a.renewal === 'failing'
    const soon = left !== null && (a.status === 'trial' ? left <= a.noticeDays : a.status === 'paid' && !a.renewal && left <= 3)
    const today = new Date().toDateString()
    if (!(soon || failing) || localStorage.getItem(KEY_BANNER) === today) { this.hideBanner(); return }

    const when = left === 0 ? 'ends today' : left === 1 ? 'ends tomorrow' : `ends in ${left} days`
    const [what, more, cta] = failing ? ['Your automatic payment did not go through.', 'Razorpay tries again on its own, or pay another way.', 'Pay now']
      : a.status === 'trial' ? [`Your free trial ${when}.`, 'Upgrade to keep using Startnook.', 'Upgrade'] : [`Your plan ${when}.`, 'Renew to keep your access.', 'Renew']
    const el = this.banner ?? document.createElement('div')
    el.className = `trial-banner${failing || (left ?? 0) <= 1 ? ' trial-banner--urgent' : ''}`
    el.setAttribute('role', 'status')
    if (el.dataset.says !== what) {
      el.dataset.says = what
      el.innerHTML = `
        <span class="trial-banner__icon">${icon(Hourglass, 16)}</span>
        <span class="trial-banner__text"><strong>${esc(what)}</strong> ${esc(more)}</span>
        <button type="button" class="trial-banner__cta" data-act="upgrade">${cta}</button>
        <button type="button" class="trial-banner__x" data-act="dismiss" aria-label="Dismiss until tomorrow">×</button>`
      el.querySelector('[data-act="upgrade"]')!.addEventListener('click', () => this.openPaywall(true))
      el.querySelector('[data-act="dismiss"]')!.addEventListener('click', () => { localStorage.setItem(KEY_BANNER, today); this.hideBanner() })
    }
    if (!this.banner) { document.body.appendChild(el); this.banner = el }
  }

  private hideBanner(): void { this.banner?.remove(); this.banner = null }

  // ─── Payment screen ────────────────────────────────────────────────────────

  /** `closable`: opened by choice from the menu or the notice (can be closed). Not closable: the trial is over. */
  openPaywall(closable: boolean): void {
    // Someone with a running plan has nothing to buy (a plan that does not renew by itself can be renewed near its end)
    const a = accessModule.get(), left = accessModule.daysLeft()
    if (a.status === 'free') return
    if (!this.paywall && (a.status === 'lifetime' || (a.status === 'paid' && a.renewal !== 'failing' && (a.renewal === 'on' || left === null || left > RENEW_WINDOW_DAYS)))) {
      toastManager.info(a.status === 'lifetime' ? 'You have free access for life.'
        : a.renewal === 'on' ? `Your plan renews by itself on ${planDate(a.renewsAt)}. Nothing to pay right now.` : 'Your plan is active. Nothing to pay right now.')
      return
    }
    if (this.paywall) { this.paywallClosable = this.paywallClosable && closable; this.draw(); return }
    this.openedFor = accessModule.key()
    this.paywallClosable = closable
    this.message = ''; this.drawn = ''
    const el = document.createElement('div')
    el.className = 'modal-overlay access-gate'
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Upgrade Startnook')
    document.body.appendChild(el)
    this.paywall = el
    this.lock(true)
    this.draw()
    void el.offsetWidth
    el.classList.add('modal-overlay--visible')
    document.addEventListener('keydown', this.onKey, true)
  }

  private say(text: string): void {
    this.message = text
    const msg = this.paywall?.querySelector<HTMLElement>('#gate-msg')
    if (msg) { msg.textContent = text; msg.hidden = !text }
  }

  /** Draws the screen, but only when something on it changed: a redraw would take the focus away. */
  private draw(): void {
    const el = this.paywall
    if (!el) return
    const a = accessModule.get(), user = authModule.getUser()
    const renew = a.renewalOffered && this.renew
    const now = JSON.stringify([a.status, a.plan, a.renewal, a.renewalOffered, a.priceMonthlyInr, a.priceAnnualInr, renew, this.paywallClosable, user?.email])
    if (now === this.drawn) return
    this.drawn = now

    const inr = (n: number): string => `₹${n.toLocaleString('en-IN')}`
    const [title, sub] = a.status === 'expired'
      ? [hadPlan(a) ? 'Your plan has ended' : 'Your free trial has ended', 'Choose a plan to keep using your notes, tasks, shortcuts and everything else. Your data is safe and waiting.']
      : a.renewal === 'failing' ? ['Your last payment did not go through', 'Razorpay tries again on its own. You can also pay now with another card or UPI: the old automatic payment is then stopped, so you never pay twice.']
      : ['Upgrade Startnook', 'Pick a plan. The time you still have is added on top.']
    const plans: Array<{ id: PlanId; label: string; price: string; per: string; tag?: string }> = [
      { id: 'monthly', label: 'Monthly', price: usd(PRICE_USD.monthly), per: 'month' },
      { id: 'annual', label: 'Yearly', price: usd(PRICE_USD.annual), per: 'year', tag: `Save ${YEARLY_SAVING_PCT}%` },
    ]
    el.innerHTML = `
      <div class="modal access-gate__panel">
        ${this.paywallClosable ? `<button type="button" class="access-gate__close" data-act="close" aria-label="Close">×</button>` : ''}
        <span class="access-gate__badge">${icon(Sparkles, 22)}</span>
        <h2 class="access-gate__title">${title}</h2>
        <p class="access-gate__sub">${sub}</p>
        <div class="access-gate__plans">
          ${plans.map(p => `
            <button type="button" class="access-plan" data-plan="${p.id}">
              ${p.tag ? `<span class="access-plan__tag">${esc(p.tag)}</span>` : ''}
              <span class="access-plan__label">${esc(p.label)}</span>
              <span class="access-plan__price">${esc(p.price)}<small> / ${p.per}</small></span>
              <span class="access-plan__cta">Pay with Razorpay</span>
            </button>`).join('')}
        </div>
        ${a.renewalOffered ? `
          <button type="button" class="access-renew" role="switch" aria-checked="${renew}" data-act="renew">
            <span class="access-renew__knob" aria-hidden="true"></span>
            <span class="access-renew__text"><strong>Renew automatically</strong><span>${renew
              ? `You are charged ${inr(a.priceMonthlyInr)} every month or ${inr(a.priceAnnualInr)} every year, until you turn it off in Settings.`
              : 'You pay once. Nothing is charged after that, and we tell you before your plan ends.'}</span></span>
          </button>` : ''}
        <p class="access-gate__note">Prices are in US dollars. Razorpay takes the payment in Indian rupees (${inr(a.priceMonthlyInr)} per month or ${inr(a.priceAnnualInr)} per year).</p>
        <ul class="access-gate__perks">
          <li>${icon(Check, 15)}<span>${renew ? 'Cards and UPI AutoPay' : 'UPI, cards and netbanking'}</span></li>
          <li>${icon(Check, 15)}<span>Notes, tasks and settings synced everywhere</span></li>
          <li>${icon(Check, 15)}<span>Cancel any time — see the Refund Policy</span></li>
        </ul>
        <p class="access-gate__msg" id="gate-msg" role="status" ${this.message ? '' : 'hidden'}>${esc(this.message)}</p>
        <div class="access-gate__foot">
          <button type="button" class="access-gate__link" data-act="recheck">${icon(RefreshCw, 14)}<span>I have paid — check again</span></button>
          <span class="access-gate__who">${user ? esc(user.email) : ''}</span>
          <button type="button" class="access-gate__link" data-act="signout">${icon(LogOut, 14)}<span>Sign out</span></button>
        </div>
      </div>`
    el.querySelector('[data-act="close"]')?.addEventListener('click', () => this.hidePaywall())
    el.querySelector('[data-act="signout"]')?.addEventListener('click', () => { this.hidePaywall(); void authModule.signOut() })
    el.querySelector('[data-act="renew"]')?.addEventListener('click', () => {
      this.renew = !this.renew
      this.draw()
      this.paywall?.querySelector<HTMLElement>('[data-act="renew"]')?.focus()
    })
    el.querySelector('[data-act="recheck"]')?.addEventListener('click', async () => {
      this.say('Checking…')
      await this.look(true)
      if (this.paywall === el) this.say('No payment found yet. It can take a minute after you pay.')
    })
    el.querySelectorAll<HTMLButtonElement>('[data-plan]').forEach(b => b.addEventListener('click', () => void this.pay(b.dataset.plan as PlanId)))
  }

  private async pay(plan: PlanId): Promise<void> {
    const buttons = (): NodeListOf<HTMLButtonElement> | undefined => this.paywall?.querySelectorAll<HTMLButtonElement>('[data-plan]')
    buttons()?.forEach(b => { b.disabled = true })
    this.say('Opening the payment page…')
    const asked = this.renew && accessModule.get().renewalOffered
    const r = await paymentModule.open(plan, asked)
    buttons()?.forEach(b => { b.disabled = false })
    if ('error' in r) { this.say(r.error); return }
    if ('paid' in r) { this.say('Your earlier payment has arrived.'); await accessModule.refresh(true); return }
    this.say(asked && !r.renewal
      ? `Automatic renewal is not available right now. The page that opened is for one payment: one ${plan === 'monthly' ? 'month' : 'year'}, and nothing is charged later.`
      : 'Finish the payment in the new tab. This screen closes by itself when it is done.')
    this.ticks = 0
    this.watch()
  }

  private onKey = (e: KeyboardEvent): void => {
    if (!this.paywall) return
    if (e.key === 'Escape') { e.stopPropagation(); if (this.paywallClosable) this.hidePaywall() }
  }

  private hidePaywall(): void {
    if (!this.paywall) return
    document.removeEventListener('keydown', this.onKey, true)
    const el = this.paywall
    this.paywall = null
    el.classList.remove('modal-overlay--visible')
    setTimeout(() => el.remove(), 240)
    this.lock(false)
  }

  /** While a blocking screen is up, the page behind cannot be reached with the keyboard either. */
  private lock(on: boolean): void {
    for (const child of Array.from(document.body.children) as HTMLElement[]) {
      if (child === this.paywall || child.classList.contains('modal-overlay') || child.classList.contains('toast-container')) continue
      if (on) child.setAttribute('inert', ''); else child.removeAttribute('inert')
    }
  }
}

/** Opened from the account menu: lets the user pay early or renew. */
export function openPaywall(): void { window.dispatchEvent(new CustomEvent('scopiel:open-paywall')) }
