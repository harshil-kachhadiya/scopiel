import { authModule } from '@/modules/auth'
import { PRICE_USD, RENEW_WINDOW_DAYS, YEARLY_SAVING_PCT, usd } from '@/modules/pricing'
import { toastManager } from '@/utils/ToastManager'
import { accessModule } from '@/modules/access'
import { paymentModule } from '@/modules/payment'
import type { PlanId } from '@/modules/payment'
import { eventBus } from '@/utils/EventBus'
import { icon } from '@/utils/icons'
import { Hourglass, Sparkles, Check, LogOut, RefreshCw } from 'lucide'

const KEY_BANNER = 'scopiel_banner_dismissed'
const esc = (v: string): string => v.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))

/**
 * Keeps SCOPIEL behind the account:
 *   signed out        -> the sign-in screen, no way around it
 *   trial ending soon -> a slim notice at the top (once a day it can be dismissed)
 *   trial over / not paid -> the payment screen covers everything until a payment goes through
 * The decision always comes from the database (access.ts); the screens here only show it.
 */
export class AccessGate {
  private paywall: HTMLElement | null = null
  private banner: HTMLElement | null = null
  private authShown = false
  private pollTimer: ReturnType<typeof setInterval> | null = null
  private paywallClosable = false
  private openedFor = ''

  start(): void {
    eventBus.on('auth:signed-in', () => { this.authShown = false; void this.check() })
    eventBus.on('auth:signed-out', () => { accessModule.clear(); this.render() })
    window.addEventListener('scopiel:access-changed', () => this.render())
    window.addEventListener('scopiel:open-paywall', () => this.openPaywall(true))
    setInterval(() => { if (authModule.isAuthenticated()) void accessModule.refresh() }, 30 * 60_000)
    document.addEventListener('visibilitychange', () => { if (!document.hidden && authModule.isAuthenticated()) void accessModule.refresh() })
    void this.check()
  }

  private async check(): Promise<void> {
    if (authModule.isAuthenticated()) await accessModule.refresh()
    this.render()
  }

  // ─── Decide what to show ───────────────────────────────────────────────────

  private render(): void {
    const signedIn = authModule.isAuthenticated()
    const a = accessModule.get()

    if (!signedIn) { this.hidePaywall(); this.hideBanner(); this.requireSignIn(); return }
    if (a.status === 'trial' || a.status === 'expired') void this.checkPayments()

    // A payment just went through while the payment screen was open: close it and say thanks
    if (this.paywall && (a.status === 'paid' || a.status === 'lifetime') && `${a.status}|${a.endsAt}` !== this.openedFor) {
      this.hidePaywall(); this.hideBanner()
      toastManager.success('Payment confirmed. Thank you, all features are unlocked!')
      return
    }

    if (a.status === 'expired') { this.hideBanner(); this.openPaywall(false); return }

    this.hidePaywallIfBlocking()
    if (!this.paywall) this.lock(false)
    this.updateBanner()
  }

  /** A payment made while the webhook is slow or missing still has to unlock the account, so ask Razorpay (through our server) now and then. */
  private lastVerify = 0
  private async checkPayments(): Promise<void> {
    if (Date.now() - this.lastVerify < 60_000) return
    this.lastVerify = Date.now()
    if (await paymentModule.verifyPending() > 0) await accessModule.refresh()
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
    const a = accessModule.get()
    const left = accessModule.daysLeft()
    const soon = (a.status === 'trial' || a.status === 'paid') && left !== null && left <= (a.status === 'trial' ? a.noticeDays : 3)
    const today = new Date().toDateString()
    if (!soon || localStorage.getItem(KEY_BANNER) === today) { this.hideBanner(); return }

    const urgent = (left ?? 0) <= 1
    const what = a.status === 'trial' ? 'Your free trial' : 'Your plan'
    const when = left === 0 ? 'ends today' : left === 1 ? 'ends tomorrow' : `ends in ${left} days`
    const el = this.banner ?? document.createElement('div')
    el.className = `trial-banner${urgent ? ' trial-banner--urgent' : ''}`
    el.setAttribute('role', 'status')
    el.innerHTML = `
      <span class="trial-banner__icon">${icon(Hourglass, 16)}</span>
      <span class="trial-banner__text"><strong>${esc(what)} ${esc(when)}.</strong> ${a.status === 'trial' ? 'Upgrade to keep using SCOPIEL.' : 'Renew to keep your access.'}</span>
      <button type="button" class="trial-banner__cta" data-act="upgrade">${a.status === 'trial' ? 'Upgrade' : 'Renew'}</button>
      <button type="button" class="trial-banner__x" data-act="dismiss" aria-label="Dismiss until tomorrow">×</button>`
    el.querySelector('[data-act="upgrade"]')!.addEventListener('click', () => this.openPaywall(true))
    el.querySelector('[data-act="dismiss"]')!.addEventListener('click', () => { localStorage.setItem(KEY_BANNER, today); this.hideBanner() })
    if (!this.banner) { document.body.appendChild(el); this.banner = el }
  }

  private hideBanner(): void { this.banner?.remove(); this.banner = null }

  // ─── Payment screen ────────────────────────────────────────────────────────

  /** `closable`: opened by choice from the menu or the notice (can be closed). Not closable: the trial is over. */
  openPaywall(closable: boolean): void {
    // A paid or lifetime account has nothing to buy (a paid plan can renew only near its end)
    const now = accessModule.get(), left = accessModule.daysLeft()
    if (!this.paywall && (now.status === 'lifetime' || (now.status === 'paid' && (left === null || left > RENEW_WINDOW_DAYS)))) {
      toastManager.info(now.status === 'lifetime' ? 'You have free access for life.' : 'Your plan is active. Nothing to pay right now.')
      return
    }
    this.openedFor = `${now.status}|${now.endsAt}`
    if (this.paywall) { this.paywallClosable = this.paywallClosable && closable; this.draw(); return }
    this.paywallClosable = closable
    const el = document.createElement('div')
    el.className = 'modal-overlay access-gate'
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Upgrade SCOPIEL')
    document.body.appendChild(el)
    this.paywall = el
    this.lock(true)
    this.draw()
    void el.offsetWidth
    el.classList.add('modal-overlay--visible')
    let tick = 0
    this.pollTimer = setInterval(() => { void (tick++ % 3 === 0 ? paymentModule.verifyPending() : Promise.resolve()).then(() => accessModule.refresh()) }, 5000)     // notice the payment as soon as it lands
    document.addEventListener('keydown', this.onKey, true)
  }

  private draw(): void {
    const el = this.paywall
    if (!el) return
    const a = accessModule.get()
    const user = authModule.getUser()
    const expired = a.status === 'expired'
    const plans: Array<{ id: PlanId; label: string; price: string; per: string; tag?: string }> = [
      { id: 'monthly', label: 'Monthly', price: usd(PRICE_USD.monthly), per: 'month' },
      { id: 'annual', label: 'Yearly', price: usd(PRICE_USD.annual), per: 'year', tag: `Save ${YEARLY_SAVING_PCT}%` },
    ]
    el.innerHTML = `
      <div class="modal access-gate__panel">
        ${this.paywallClosable ? `<button type="button" class="access-gate__close" data-act="close" aria-label="Close">×</button>` : ''}
        <span class="access-gate__badge">${icon(Sparkles, 22)}</span>
        <h2 class="access-gate__title">${expired ? 'Your free trial has ended' : 'Upgrade SCOPIEL'}</h2>
        <p class="access-gate__sub">${expired ? 'Choose a plan to keep using your notes, tasks, shortcuts and everything else. Your data is safe and waiting.' : 'Pick a plan. Your account stays in sync on every device.'}</p>
        <div class="access-gate__plans">
          ${plans.map(p => `
            <button type="button" class="access-plan" data-plan="${p.id}">
              ${p.tag ? `<span class="access-plan__tag">${esc(p.tag)}</span>` : ''}
              <span class="access-plan__label">${esc(p.label)}</span>
              <span class="access-plan__price">${esc(p.price)}<small> / ${p.per}</small></span>
              <span class="access-plan__cta">Pay with Razorpay</span>
            </button>`).join('')}
        </div>
        <p class="access-gate__note">Prices are in US dollars. Razorpay takes the payment in Indian rupees (₹${a.priceMonthlyInr.toLocaleString('en-IN')} per month or ₹${a.priceAnnualInr.toLocaleString('en-IN')} per year).</p>
        <ul class="access-gate__perks">
          <li>${icon(Check, 15)}<span>UPI, cards and netbanking</span></li>
          <li>${icon(Check, 15)}<span>Notes, tasks and settings synced everywhere</span></li>
          <li>${icon(Check, 15)}<span>Cancel any time — see the Refund Policy</span></li>
        </ul>
        <div class="access-gate__foot">
          <button type="button" class="access-gate__link" data-act="recheck">${icon(RefreshCw, 14)}<span>I have paid — check again</span></button>
          <span class="access-gate__who">${user ? esc(user.email) : ''}</span>
          <button type="button" class="access-gate__link" data-act="signout">${icon(LogOut, 14)}<span>Sign out</span></button>
        </div>
        <p class="access-gate__msg" id="gate-msg" role="status" hidden></p>
      </div>`
    const msg = el.querySelector<HTMLElement>('#gate-msg')!
    el.querySelector('[data-act="close"]')?.addEventListener('click', () => this.hidePaywall())
    el.querySelector('[data-act="signout"]')?.addEventListener('click', () => { this.hidePaywall(); void authModule.signOut() })
    el.querySelector('[data-act="recheck"]')?.addEventListener('click', async () => {
      msg.hidden = false; msg.textContent = 'Checking…'
      await paymentModule.verifyPending()
      const next = await accessModule.refresh()
      msg.textContent = next.status === 'expired' ? 'No payment found yet. It can take a minute after you pay.' : 'Thank you! You are all set.'
    })
    el.querySelectorAll<HTMLButtonElement>('[data-plan]').forEach(b => b.addEventListener('click', async () => {
      b.disabled = true
      msg.hidden = false; msg.textContent = 'Opening the payment page…'
      const failed = await paymentModule.openRazorpay(b.dataset.plan as PlanId)
      msg.textContent = failed ? `Could not open the payment page: ${failed}` : 'Finish the payment in the new tab. This screen unlocks by itself when it is done.'
      b.disabled = false
    }))
  }

  private onKey = (e: KeyboardEvent): void => {
    if (!this.paywall) return
    if (e.key === 'Escape') { e.stopPropagation(); if (this.paywallClosable) this.hidePaywall() }
  }

  private hidePaywallIfBlocking(): void { if (this.paywall && !this.paywallClosable) this.hidePaywall(); else if (this.paywall) this.draw() }

  private hidePaywall(): void {
    if (!this.paywall) return
    document.removeEventListener('keydown', this.onKey, true)
    if (this.pollTimer) { clearInterval(this.pollTimer); this.pollTimer = null }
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
