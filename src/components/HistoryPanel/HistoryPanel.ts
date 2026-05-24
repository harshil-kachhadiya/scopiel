import { historyModule } from '@/modules/history'
import { logger } from '@/utils/Logger'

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

  private renderLoading(): void {
    this.el.innerHTML = `
      <div class="panel-header">
        <h3 class="panel-title">Browsing Intelligence</h3>
      </div>
      <div style="display:flex;justify-content:center;padding:var(--space-8)">
        <div class="spinner"></div>
      </div>
    `
  }

  private render(data: Awaited<ReturnType<typeof historyModule.analyze>>): void {
    this.el.innerHTML = `
      <div class="panel-header">
        <h3 class="panel-title">Browsing Intelligence</h3>
        <span style="font-size:var(--text-xs);color:var(--color-text-muted)">Last 7 days</span>
      </div>

      <div class="history-grid">

        <!-- Top sites -->
        <div class="history-section">
          <p class="history-section__label">Top Sites</p>
          ${data.topSites.length
            ? data.topSites.map(s => this.siteRow(s, true)).join('')
            : `<div class="empty-state" style="padding:var(--space-4)">Browse a little first.</div>`
          }
        </div>

        <!-- Recently visited -->
        <div class="history-section">
          <p class="history-section__label">Recently Visited</p>
          ${data.recentSites.length
            ? data.recentSites.map(s => this.siteRow(s, false)).join('')
            : `<div class="empty-state" style="padding:var(--space-4)">No recent history.</div>`
          }
        </div>

      </div>
    `
  }

  private siteRow(site: { url: string; title: string; domain: string; favicon: string; visitCount: number; lastVisit: number }, showCount: boolean): string {
    return `
      <a class="history-site-row" href="${site.url}" target="_blank"
         rel="noopener noreferrer" aria-label="${site.title}">
        <img class="history-site-row__icon" src="${site.favicon}" alt="" aria-hidden="true"
             onerror="this.style.display='none'" />
        <div class="history-site-row__info">
          <span class="history-site-row__title">${site.title}</span>
          <span class="history-site-row__domain">${site.domain}</span>
        </div>
        ${showCount
          ? `<span class="history-site-row__count">${site.visitCount}×</span>`
          : `<span class="history-site-row__time">${this.timeAgo(site.lastVisit)}</span>`
        }
      </a>
    `
  }

  private timeAgo(ts: number): string {
    const diff = Date.now() - ts
    const m = Math.floor(diff / 60000)
    if (m < 60) return `${m}m ago`
    const h = Math.floor(m / 60)
    if (h < 24) return `${h}h ago`
    return `${Math.floor(h / 24)}d ago`
  }
}
