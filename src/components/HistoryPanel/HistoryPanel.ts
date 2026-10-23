import { historyModule } from '@/modules/history'
import { icon } from '@/utils/icons'
import { ChevronLeft, Globe, Clock, Flame, Inbox } from 'lucide'

type Site = { url: string; title: string; domain: string; favicon: string; visitCount: number; lastVisit: number }

export class HistoryPanel {
  private readonly el: HTMLElement

  constructor() {
    this.el = document.createElement('div')
    this.el.className = 'history-panel-content'
    this.renderLoading()
    this.load()
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }
  getElement(): HTMLElement        { return this.el }

  private async load(): Promise<void> {
    const data = await historyModule.analyze()
    this.render(data)
  }

  private header(sub = ''): string {
    return `
      <div class="panel-header">
        <button class="btn btn--icon drawer-back-btn" aria-label="Close panel" data-tooltip="Close">${icon(ChevronLeft, 18)}</button>
        <h3 class="panel-title">Browsing Intelligence</h3>
        ${sub ? `<span class="panel-header__meta">${sub}</span>` : ''}
      </div>`
  }

  private renderLoading(): void {
    this.el.innerHTML = `
      ${this.header()}
      <div class="panel-loading"><div class="spinner"></div></div>
    `
    this.wireBack()
  }

  private render(data: Awaited<ReturnType<typeof historyModule.analyze>>): void {
    const top    = data.topSites as Site[]
    const recent = data.recentSites as Site[]
    const visits = top.reduce((n, s) => n + s.visitCount, 0)
    const max    = Math.max(1, ...top.map(s => s.visitCount))

    this.el.innerHTML = `
      ${this.header('Last 7 days')}

      <div class="history-stats">
        <div class="stat-card">
          <span class="stat-card__icon">${icon(Flame, 16)}</span>
          <span class="stat-card__value">${visits.toLocaleString()}</span>
          <span class="stat-card__label">Top-site visits</span>
        </div>
        <div class="stat-card">
          <span class="stat-card__icon">${icon(Globe, 16)}</span>
          <span class="stat-card__value">${top.length}</span>
          <span class="stat-card__label">Favourite sites</span>
        </div>
      </div>

      <div class="history-grid">
        <div class="history-section">
          <p class="section-label">${icon(Flame, 13)} Top Sites</p>
          ${top.length
            ? top.map(s => this.siteRow(s, true, max)).join('')
            : this.empty('Browse a little first.')}
        </div>

        <div class="history-section">
          <p class="section-label">${icon(Clock, 13)} Recently Visited</p>
          ${recent.length
            ? recent.map(s => this.siteRow(s, false, max)).join('')
            : this.empty('No recent history.')}
        </div>
      </div>
    `
    this.wireBack()
    this.el.querySelectorAll<HTMLImageElement>('.history-site-row__icon').forEach(img => {
      img.addEventListener('error', () => { img.style.visibility = 'hidden' }, { once: true })
    })
  }

  private empty(msg: string): string {
    return `<div class="empty-state empty-state--sm"><div class="empty-state__icon">${icon(Inbox, 22)}</div><p>${msg}</p></div>`
  }

  private wireBack(): void {
    this.el.querySelector('.drawer-back-btn')?.addEventListener('click', () => {
      const panel = this.el.closest('.history-panel') as HTMLElement | null
      if (!panel) return
      panel.classList.remove('history-panel--open')
      panel.hidden = true
    })
  }

  private siteRow(site: Site, showCount: boolean, max: number): string {
    const pct = Math.round((site.visitCount / max) * 100)
    return `
      <a class="history-site-row" href="${site.url}" target="_blank"
         rel="noopener noreferrer" aria-label="${site.title}">
        <img class="history-site-row__icon" src="${site.favicon}" alt="" aria-hidden="true" />
        <div class="history-site-row__info">
          <span class="history-site-row__title">${site.title}</span>
          <span class="history-site-row__domain">${site.domain}</span>
          ${showCount ? `<span class="history-site-row__bar"><span style="width:${pct}%"></span></span>` : ''}
        </div>
        ${showCount
          ? `<span class="history-site-row__count">${site.visitCount}</span>`
          : `<span class="history-site-row__time">${this.timeAgo(site.lastVisit)}</span>`
        }
      </a>
    `
  }

  private timeAgo(ts: number): string {
    const diff = Date.now() - ts
    const m = Math.floor(diff / 60000)
    if (m < 1) return 'now'
    if (m < 60) return `${m}m ago`
    const h = Math.floor(m / 60)
    if (h < 24) return `${h}h ago`
    return `${Math.floor(h / 24)}d ago`
  }
}
