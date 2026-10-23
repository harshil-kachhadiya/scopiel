import { Dashboard }           from '@/pages/admin/Dashboard'
import { Users }               from '@/pages/admin/Users'
import { Subscriptions }       from '@/pages/admin/Subscriptions'
import { Payments }            from '@/pages/admin/Payments'
import { ErrorLogs }           from '@/pages/admin/ErrorLogs'
import { AuthSettingsPanel }   from '@/pages/admin/AuthSettingsPanel'
import { SearchSettingsPanel } from '@/pages/admin/SearchSettingsPanel'
import { icon } from '@/utils/icons'
import {
  LayoutDashboard, Users as UsersIcon, Gem, CreditCard, Bug, ShieldCheck, Search,
  LogOut, Crown, Menu, Sparkles, Sun, Moon,
} from 'lucide'
import type { IconNode } from 'lucide'

type NavId = 'dashboard' | 'users' | 'subs' | 'payments' | 'errors' | 'auth' | 'search'

const NAV_ITEMS: { id: NavId; label: string; icon: IconNode; group: 'main' | 'system' }[] = [
  { id: 'dashboard', label: 'Dashboard',       icon: LayoutDashboard, group: 'main' },
  { id: 'users',     label: 'Users',           icon: UsersIcon,       group: 'main' },
  { id: 'subs',      label: 'Subscriptions',   icon: Gem,             group: 'main' },
  { id: 'payments',  label: 'Payments',        icon: CreditCard,      group: 'main' },
  { id: 'errors',    label: 'Error Logs',      icon: Bug,             group: 'system' },
  { id: 'auth',      label: 'Auth Settings',   icon: ShieldCheck,     group: 'system' },
  { id: 'search',    label: 'Search Settings', icon: Search,          group: 'system' },
]

const THEME_KEY = 'scopiel-admin-theme'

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

    const navButton = (n: typeof NAV_ITEMS[number]): string => `
      <button class="admin-nav__item ${n.id === this.active ? 'admin-nav__item--active' : ''}"
              data-nav="${n.id}" type="button" aria-current="${n.id === this.active ? 'page' : 'false'}">
        ${icon(n.icon, 18)}
        <span>${n.label}</span>
      </button>`
    const esc = (v: string): string => v.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))

    this.root.innerHTML = `
      <div class="admin-shell">

        <div class="admin-scrim" id="admin-scrim"></div>
        <aside class="admin-sidebar" id="admin-sidebar">
          <div class="admin-sidebar__logo">
            <span class="admin-sidebar__mark">${icon(Sparkles, 18, { stroke: 2 })}</span>
            <div>
              <div class="admin-sidebar__brand">SCOPIEL</div>
              <span>Admin Panel</span>
            </div>
          </div>

          <nav class="admin-nav" role="navigation" aria-label="Admin navigation">
            <p class="admin-nav__label">Manage</p>
            ${NAV_ITEMS.filter(n => n.group === 'main').map(navButton).join('')}
            <p class="admin-nav__label">System</p>
            ${NAV_ITEMS.filter(n => n.group === 'system').map(navButton).join('')}

            <div class="admin-nav__divider"></div>

            <button class="admin-nav__item" id="admin-back-ext" type="button" aria-label="Back to extension">
              ${icon(LogOut, 18)}
              <span>Back to extension</span>
            </button>
          </nav>

          <div class="admin-sidebar__user">
            <div class="admin-sidebar__user-avatar">
              ${this.user.avatar_url
                ? `<img src="${esc(this.user.avatar_url)}" alt="${esc(this.user.display_name ?? '')}">`
                : esc(initials)
              }
            </div>
            <div class="admin-sidebar__user-info">
              <div class="admin-sidebar__user-name">
                ${esc(this.user.display_name ?? this.user.email)}
              </div>
              <div class="admin-sidebar__user-role">${icon(Crown, 11, { stroke: 2 })}Administrator</div>
            </div>
          </div>
        </aside>

        <div class="admin-main">
          <header class="admin-header">
            <div class="admin-header__left">
              <button class="admin-icon-btn admin-menu-btn" id="admin-menu" type="button" aria-label="Open navigation">
                ${icon(Menu, 20)}
              </button>
              <h1 class="admin-header__title" id="admin-page-title">Dashboard</h1>
            </div>
            <div class="admin-header__actions">
              <span class="admin-header__date">
                ${new Date().toLocaleDateString('en-IN', { weekday:'long', year:'numeric', month:'long', day:'numeric' })}
              </span>
              <button class="admin-icon-btn" id="admin-theme" type="button" aria-label="Toggle light or dark theme"></button>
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

    // ── Mobile drawer ──
    const shell = this.root.querySelector('.admin-shell') as HTMLElement
    const setDrawer = (open: boolean): void => { shell.classList.toggle('admin-shell--nav-open', open) }
    this.root.querySelector('#admin-menu')?.addEventListener('click', () => setDrawer(true))
    this.root.querySelector('#admin-scrim')?.addEventListener('click', () => setDrawer(false))
    this.root.querySelectorAll('[data-nav]').forEach(b => b.addEventListener('click', () => setDrawer(false)))
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setDrawer(false) })

    // ── Theme toggle (dark default) ──
    const themeBtn = this.root.querySelector('#admin-theme') as HTMLButtonElement
    const paint = (): void => {
      const light = document.documentElement.dataset.theme === 'light'
      themeBtn.innerHTML = icon(light ? Moon : Sun, 18)
      themeBtn.title = light ? 'Switch to dark theme' : 'Switch to light theme'
    }
    paint()
    themeBtn.addEventListener('click', () => {
      const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'
      document.documentElement.dataset.theme = next
      try { localStorage.setItem(THEME_KEY, next) } catch { /* ignore */ }
      paint()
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
    this.contentEl.scrollTop = 0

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
