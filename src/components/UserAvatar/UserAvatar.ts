import { authModule } from '@/modules/auth'
import { subscriptionModule } from '@/modules/subscription'
import { eventBus } from '@/utils/EventBus'
import { toastManager } from '@/utils/ToastManager'

export class UserAvatar {
  private readonly el: HTMLElement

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
    const user = authModule.getUser()

    if (!user) {
      this.el.innerHTML = `
        <button class="btn btn--ghost user-avatar__signin" id="ua-signin"
                aria-label="Sign in" style="font-size:var(--text-xs);padding:var(--space-2) var(--space-3)">
          Sign in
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
      <button class="user-avatar__btn" id="ua-btn"
              aria-label="Account menu" aria-haspopup="true" aria-expanded="false">
        ${user.avatar_url
          ? `<img class="user-avatar__img" src="${user.avatar_url}" alt="${user.display_name ?? ''}"
                  onerror="this.style.display='none';this.nextElementSibling.style.display='flex'" />
             <span class="user-avatar__initials" style="display:none">${initials}</span>`
          : `<span class="user-avatar__initials">${initials}</span>`
        }
      </button>
    `

    this.el.querySelector('#ua-btn')?.addEventListener('click', async (e) => {
      e.stopPropagation()
      document.querySelector('.ua-dropdown')?.remove()

      const sub    = await subscriptionModule.check()
      const badge  = sub.isAdmin   ? '👑 Admin'
                   : sub.isPremium && !sub.isTrialActive ? '⭐ Premium'
                   : sub.isTrialActive ? `🎁 Trial — ${sub.daysLeft}d left`
                   : '🔒 Free'

      const showUpgrade = !sub.isAdmin && !sub.isPremium
      const showTrial   = !sub.isAdmin && sub.isTrialActive

      const dropdown = document.createElement('div')
      dropdown.className = 'ua-dropdown card'
      dropdown.innerHTML = `
        <div class="ua-dropdown__header">
          <p class="ua-dropdown__name">${user.display_name ?? 'User'}</p>
          <p class="ua-dropdown__email">${user.email}</p>
          <span class="ua-dropdown__badge">${badge}</span>
        </div>
        ${(showUpgrade || showTrial) ? `
          <button class="ua-dropdown__item ua-dropdown__item--upgrade" id="ua-upgrade">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <polyline points="18 15 12 9 6 15"/>
            </svg>
            ${showTrial ? `Upgrade — ${sub.daysLeft}d left` : 'Upgrade to Premium'}
          </button>
          <div class="divider"></div>` : ''}
        ${authModule.isAdmin() ? `
          <button class="ua-dropdown__item" id="ua-admin">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
            Admin Panel ↗
          </button>` : ''}
        <div class="divider"></div>
        <button class="ua-dropdown__item" id="ua-signout">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
               stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
            <polyline points="16 17 21 12 16 7"/>
            <line x1="21" y1="12" x2="9" y2="12"/>
          </svg>
          Sign out
        </button>
      `

      const btn  = this.el.querySelector('#ua-btn')!
      const rect = btn.getBoundingClientRect()
      dropdown.style.cssText = `
        position:fixed;
        right:${window.innerWidth - rect.right}px;
        bottom:${window.innerHeight - rect.top + 8}px;
        min-width:200px;
        z-index:400;
      `
      document.body.appendChild(dropdown)

      dropdown.querySelector('#ua-upgrade')?.addEventListener('click', () => {
        dropdown.remove()
        chrome.tabs.create({ url: chrome.runtime.getURL('src/payment/index.html') })
      })

      if (authModule.isAdmin()) {
        const adminBtn = dropdown.querySelector('#ua-admin') as HTMLButtonElement | null
        adminBtn?.addEventListener('click', () => {
          dropdown.remove()
          chrome.runtime.openOptionsPage()
        })
      }

      dropdown.querySelector('#ua-signout')?.addEventListener('click', async () => {
        dropdown.remove()
        await authModule.signOut()
        toastManager.info('Signed out.')
      })

      const dismiss = (ev: MouseEvent) => {
        if (!dropdown.contains(ev.target as Node)) {
          dropdown.remove()
          document.removeEventListener('click', dismiss)
        }
      }
      setTimeout(() => document.addEventListener('click', dismiss), 50)
    })
  }
}
