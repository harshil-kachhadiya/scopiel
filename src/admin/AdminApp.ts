import { Dashboard }           from '@/pages/admin/Dashboard'
import { Users }               from '@/pages/admin/Users'
import { Subscriptions }       from '@/pages/admin/Subscriptions'
import { Payments }            from '@/pages/admin/Payments'
import { ErrorLogs }           from '@/pages/admin/ErrorLogs'
import { AuthSettingsPanel }   from '@/pages/admin/AuthSettingsPanel'
import { SearchSettingsPanel } from '@/pages/admin/SearchSettingsPanel'

type NavId = 'dashboard' | 'users' | 'subs' | 'payments' | 'errors' | 'auth' | 'search'

const NAV_ITEMS: { id: NavId; label: string; icon: string }[] = [
  { id: 'dashboard', label: 'Dashboard',      icon: '📊' },
  { id: 'users',     label: 'Users',          icon: '👥' },
  { id: 'subs',      label: 'Subscriptions',  icon: '💎' },
  { id: 'payments',  label: 'Payments',       icon: '💳' },
  { id: 'errors',    label: 'Error Logs',     icon: '🚨' },
  { id: 'auth',      label: 'Auth Settings',  icon: '🔐' },
  { id: 'search',    label: 'Search Settings', icon: '🔍' },
]

export class AdminApp {
  private readonly root: HTMLElement
  private readonly user: { email: string; display_name: string | null; avatar_url: string | null }
  private active: NavId = 'dashboard'
  private contentEl!: HTMLElement

  constructor(root: HTMLElement, user: typeof this.user) {
    this.root = root
    this.user = user
  }

  async init(): Promise<void> {
    this.active = (location.hash.slice(1) as NavId) || 'dashboard'
    this.render()
    this.loadPage(this.active)
    window.addEventListener('hashchange', () => {
      this.active = (location.hash.slice(1) as NavId) || 'dashboard'
      this.updateNav()
      this.loadPage(this.active)
    })
  }

  private render(): void {
    const initials = (this.user.display_name ?? this.user.email ?? '?')
      .split(' ').slice(0, 2).map(w => w[0]?.toUpperCase()).join('')

    this.root.innerHTML = `
      <div class="admin-shell">

        <aside class="admin-sidebar">
          <div class="admin-sidebar__logo">
            SCOPIEL
            <span>Admin Panel</span>
          </div>

          <nav class="admin-nav" role="navigation" aria-label="Admin navigation">
            ${NAV_ITEMS.map(n => `
              <button class="admin-nav__item ${n.id === this.active ? 'admin-nav__item--active' : ''}"
                      data-nav="${n.id}" aria-current="${n.id === this.active ? 'page' : 'false'}">
                <span>${n.icon}</span>
                <span>${n.label}</span>
              </button>
            `).join('')}

            <div class="admin-nav__divider"></div>

            <button class="admin-nav__item" id="admin-back-ext" aria-label="Back to extension">
              <span>↩</span>
              <span>Back to extension</span>
            </button>
          </nav>

          <div class="admin-sidebar__user">
            <div class="admin-sidebar__user-avatar">
              ${this.user.avatar_url
                ? `<img src="${this.user.avatar_url}" alt="${this.user.display_name ?? ''}">`
                : initials
              }
            </div>
            <div class="admin-sidebar__user-info">
              <div class="admin-sidebar__user-name">
                ${this.user.display_name ?? this.user.email}
              </div>
              <div class="admin-sidebar__user-role">👑 Administrator</div>
            </div>
          </div>
        </aside>

        <div class="admin-main">
          <header class="admin-header">
            <h1 class="admin-header__title" id="admin-page-title">Dashboard</h1>
            <div class="admin-header__actions">
              <span style="font-size:var(--text-xs);color:var(--color-text-muted)">
                ${new Date().toLocaleDateString('en-IN', { weekday:'long', year:'numeric', month:'long', day:'numeric' })}
              </span>
            </div>
          </header>
          <main class="admin-content" id="admin-content" role="main"></main>
        </div>

      </div>
    `

    this.contentEl = this.root.querySelector('#admin-content')!
    this.wireNav()
  }

  private wireNav(): void {
    this.root.querySelectorAll<HTMLButtonElement>('[data-nav]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.nav as NavId
        location.hash = id
      })
    })

    this.root.querySelector('#admin-back-ext')?.addEventListener('click', () => {
      window.close()
    })
  }

  private updateNav(): void {
    this.root.querySelectorAll<HTMLButtonElement>('[data-nav]').forEach(btn => {
      const active = btn.dataset.nav === this.active
      btn.classList.toggle('admin-nav__item--active', active)
      btn.setAttribute('aria-current', active ? 'page' : 'false')
    })
    const title = this.root.querySelector('#admin-page-title')
    if (title) title.textContent = NAV_ITEMS.find(n => n.id === this.active)?.label ?? ''
  }

  private loadPage(id: NavId): void {
    this.contentEl.innerHTML = ''
    this.updateNav()

    const title = this.root.querySelector('#admin-page-title')
    if (title) title.textContent = NAV_ITEMS.find(n => n.id === id)?.label ?? ''

    switch (id) {
      case 'dashboard': new Dashboard().mount(this.contentEl);         break
      case 'users':     new Users().mount(this.contentEl);             break
      case 'subs':      new Subscriptions().mount(this.contentEl);     break
      case 'payments':  new Payments().mount(this.contentEl);          break
      case 'errors':    new ErrorLogs().mount(this.contentEl);         break
      case 'auth':   new AuthSettingsPanel().mount(this.contentEl);   break
      case 'search': new SearchSettingsPanel().mount(this.contentEl); break
    }
  }
}
