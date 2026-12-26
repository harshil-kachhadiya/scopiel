import { PAID_PLANS, ADMIN_ENABLED } from '@/modules/featureFlags'
import { accessModule } from '@/modules/access'
import { hadPlan, openPaywall, planDate } from '@/components/AccessGate/AccessGate'
import { Crown, ExternalLink, Gift, Lock, LogIn, LogOut, ShieldCheck, Sparkles, Star } from 'lucide'
import type { IconNode } from 'lucide'
import { authModule } from '@/modules/auth'
import { subscriptionModule } from '@/modules/subscription'
import { eventBus } from '@/utils/EventBus'
import { icon } from '@/utils/icons'
import { escapeHtml } from '@/utils/domHelpers'

/** Temporarily hides the header Sign in button. Set to true to bring it back. */
const SHOW_SIGN_IN = true

export class UserAvatar {
  private readonly el: HTMLElement
  private closeMenu: (() => void) | null = null

  constructor() {
    this.el = document.createElement('div')
    this.el.className = 'user-avatar-wrap'
    this.render()

    eventBus.on('auth:signed-in',  () => this.render())
    eventBus.on('auth:signed-out', () => this.render())
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }
  getElement(): HTMLElement        { return this.el }

  private render(): void {
    this.closeMenu?.()
    const user = authModule.getUser()
    this.el.hidden = false

    if (!user) {
      this.el.hidden = !SHOW_SIGN_IN
      if (!SHOW_SIGN_IN) { this.el.innerHTML = ''; return }
      this.el.innerHTML = `
        <button class="user-avatar__signin" id="ua-signin" type="button" aria-label="Sign in">
          ${icon(LogIn, 18)}
          <span>Sign in</span>
        </button>
      `
      this.el.querySelector('#ua-signin')?.addEventListener('click', async () => {
        const { AuthModal } = await import('@/components/AuthModal/AuthModal')
        new AuthModal().show()
      })
      return
    }

    const initials = (user.display_name ?? user.email ?? '?')
      .split(' ').slice(0, 2).map(w => w[0]?.toUpperCase()).join('')

    this.el.innerHTML = `
      <button class="user-avatar__btn" id="ua-btn" type="button"
              aria-label="Account menu" aria-haspopup="menu" aria-expanded="false"
              data-tooltip="Account">
        ${user.avatar_url
          ? `<img class="user-avatar__img" src="${escapeHtml(user.avatar_url)}" alt="" referrerpolicy="no-referrer" />
             <span class="user-avatar__initials" style="display:none">${escapeHtml(initials)}</span>`
          : `<span class="user-avatar__initials">${escapeHtml(initials)}</span>`
        }
      </button>
    `

    const avatarImg = this.el.querySelector<HTMLImageElement>('.user-avatar__img')
    avatarImg?.addEventListener('error', () => {
      avatarImg.style.display = 'none'
      const fb = avatarImg.nextElementSibling as HTMLElement | null
      if (fb) fb.style.display = 'flex'
    }, { once: true })

    const triggerBtn = this.el.querySelector<HTMLButtonElement>('#ua-btn')!
    triggerBtn.addEventListener('click', async (e) => {
      e.stopPropagation()
      if (document.querySelector('.ua-dropdown')) { this.closeMenu?.(); return }

      const sub = await subscriptionModule.check()
      let badgeIcon: IconNode = Lock
      let badge = hadPlan(accessModule.get()) ? 'Plan ended' : 'Trial ended'
      let tier = 'free'
      const allFree = accessModule.get().status === 'free'          // Premium is switched off: no plan to show
      if (sub.isAdmin)                                   { badgeIcon = Crown; badge = 'Admin';   tier = 'admin' }
      else if (sub.isPremium && !sub.isTrialActive) {
        const a = accessModule.get()
        badgeIcon = Star; tier = 'premium'
        badge = sub.plan === 'lifetime' || !a.endsAt ? 'Premium — for life' : a.renewal === 'on' ? `Premium — renews ${planDate(a.renewsAt)}` : a.renewal === 'failing' ? 'Premium — payment failed' : `Premium — until ${planDate(a.endsAt)}`
      }
      else if (sub.isTrialActive)                        { badgeIcon = Gift;  badge = `Trial \u2014 ${sub.daysLeft}d left`; tier = 'trial' }

      const showUpgrade = PAID_PLANS && !sub.isAdmin && !sub.isPremium
      const showTrial   = PAID_PLANS && !sub.isAdmin && sub.isTrialActive
      const isAdmin     = ADMIN_ENABLED && authModule.isAdmin()

      const dropdown = document.createElement('div')
      dropdown.className = 'ua-dropdown card'
      dropdown.setAttribute('role', 'menu')
      dropdown.innerHTML = `
        <div class="ua-dropdown__header">
          <span class="ua-dropdown__avatar" aria-hidden="true">${escapeHtml(initials)}</span>
          <div class="ua-dropdown__who">
            <p class="ua-dropdown__name">${escapeHtml(user.display_name ?? 'User')}</p>
            <p class="ua-dropdown__email">${escapeHtml(user.email)}</p>
          </div>
        </div>
        ${allFree ? '' : `<span class="ua-dropdown__badge ua-dropdown__badge--${tier}">${icon(badgeIcon, 12)}${escapeHtml(badge)}</span>`}
        <div class="ua-dropdown__menu">
          ${(showUpgrade || showTrial) ? `
            <button class="ua-dropdown__item ua-dropdown__item--upgrade" id="ua-upgrade" role="menuitem">
              ${icon(Sparkles, 16)}
              <span>${showTrial ? `Upgrade \u2014 ${sub.daysLeft}d left` : 'Upgrade to Premium'}</span>
            </button>` : ''}
          ${isAdmin ? `
            <button class="ua-dropdown__item" id="ua-admin" role="menuitem">
              ${icon(ShieldCheck, 16)}
              <span>Admin panel</span>
              ${icon(ExternalLink, 14, { cls: 'ua-dropdown__trail' })}
            </button>` : ''}
          <button class="ua-dropdown__item ua-dropdown__item--danger" id="ua-signout" role="menuitem">
            ${icon(LogOut, 16)}
            <span>Sign out</span>
          </button>
        </div>
      `

      document.body.appendChild(dropdown)
      triggerBtn.setAttribute('aria-expanded', 'true')

      const rect = triggerBtn.getBoundingClientRect()
      const width = dropdown.offsetWidth
      const left = Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12))
      dropdown.style.cssText = `position:fixed;left:${left}px;top:${rect.bottom + 12}px;z-index:400;`
      requestAnimationFrame(() => dropdown.classList.add('ua-dropdown--open'))
      dropdown.querySelector<HTMLElement>('button')?.focus({ preventScroll: true })

      const close = () => {
        dropdown.remove()
        triggerBtn.setAttribute('aria-expanded', 'false')
        document.removeEventListener('click', dismiss)
        document.removeEventListener('keydown', onKey)
        this.closeMenu = null
      }
      const dismiss = (ev: MouseEvent) => {
        if (!dropdown.contains(ev.target as Node)) close()
      }
      const onKey = (ev: KeyboardEvent) => {
        if (ev.key === 'Escape') { close(); triggerBtn.focus() }
      }
      this.closeMenu = close
      setTimeout(() => document.addEventListener('click', dismiss), 0)
      document.addEventListener('keydown', onKey)

      dropdown.querySelector('#ua-upgrade')?.addEventListener('click', () => {
        close()
        openPaywall()
      })

      dropdown.querySelector('#ua-admin')?.addEventListener('click', () => {
        close()
        chrome.tabs.create({ url: chrome.runtime.getURL('src/admin/index.html') })
      })

      dropdown.querySelector('#ua-signout')?.addEventListener('click', async () => {
        close()
        await authModule.signOut()
      })
    })
  }
}
