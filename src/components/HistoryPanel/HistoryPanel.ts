import { historyModule } from '@/modules/history'
import type { SiteVisit, DayStat } from '@/modules/history'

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

        <!-- 7-day chart -->
        <div class="history-chart-wrap" style="grid-column:1/-1">
          <p class="history-section__label" style="margin-bottom:var(--space-3)">Activity — Last 7 Days</p>
          <canvas id="history-chart" width="780" height="72" aria-label="7-day browsing activity chart"></canvas>
        </div>

        <!-- Top sites -->
        <div class="history-section">
          <p class="history-section__label">Top Sites</p>
          ${data.topSites.length
            ? data.topSites.map(s => this.siteRow(s, true)).join('')
            : `<div class="empty-state" style="padding:var(--space-4)">Browse a little first.</div>`
          }
        </div>

        <!-- Recent -->
        <div class="history-section">
          <p class="history-section__label">Recently Visited</p>
          ${data.recentSites.length
            ? data.recentSites.map(s => this.siteRow(s, false)).join('')
            : `<div class="empty-state" style="padding:var(--space-4)">No recent history.</div>`
          }
        </div>

        <!-- Revisit suggestions -->
        ${data.suggestions.length ? `
          <div class="history-section">
            <p class="history-section__label">You might want to revisit</p>
            ${data.suggestions.map(s => this.siteRow(s, false)).join('')}
          </div>
        ` : ''}

      </div>
    `

    this.drawChart(data.weekStats)
  }

  private siteRow(site: SiteVisit, showCount: boolean): string {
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

  private drawChart(stats: DayStat[]): void {
    const canvas = this.el.querySelector<HTMLCanvasElement>('#history-chart')
    if (!canvas) return
    const ctx    = canvas.getContext('2d')
    if (!ctx) return

    const W      = canvas.width
    const H      = canvas.height
    const max    = Math.max(...stats.map(s => s.visits), 1)
    const barW   = Math.floor(W / stats.length) - 6
    const accent = getComputedStyle(document.documentElement)
                     .getPropertyValue('--color-accent-primary').trim() || '#7c6eff'
    const muted  = getComputedStyle(document.documentElement)
                     .getPropertyValue('--color-border').trim() || 'rgba(255,255,255,0.1)'

    ctx.clearRect(0, 0, W, H)

    stats.forEach((stat, i) => {
      const x      = i * (barW + 6) + 3
      const barH   = stat.visits > 0 ? Math.max(4, Math.floor((stat.visits / max) * (H - 20))) : 2
      const y      = H - barH - 16
      const today  = new Date().toISOString().slice(0, 10) === stat.date

      // Bar
      ctx.fillStyle   = today ? accent : muted
      ctx.globalAlpha = today ? 1 : 0.6
      ctx.beginPath()
      ctx.roundRect(x, y, barW, barH, 3)
      ctx.fill()

      // Label
      ctx.globalAlpha = 0.55
      ctx.fillStyle   = '#ffffff'
      ctx.font        = '10px system-ui'
      ctx.textAlign   = 'center'
      ctx.fillText(stat.label, x + barW / 2, H - 2)
    })
    ctx.globalAlpha = 1
  }

  private timeAgo(ts: number): string {
    const diff = Date.now() - ts
    const m = Math.floor(diff / 60000)
    if (m < 60)   return `${m}m ago`
    const h = Math.floor(m / 60)
    if (h < 24)   return `${h}h ago`
    return `${Math.floor(h / 24)}d ago`
  }
}
