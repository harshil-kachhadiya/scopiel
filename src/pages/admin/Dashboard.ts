import { supabase } from '@/lib/supabase'
import { logger } from '@/utils/Logger'

interface AdminStats {
  total_users:    number
  premium_users:  number
  trial_users:    number
  expired_users:  number
  total_revenue:  number
  total_todos:    number
  error_count_24h: number
}

export class Dashboard {
  private readonly el: HTMLElement

  constructor() {
    this.el = document.createElement('div')
    this.el.innerHTML = `<div class="spinner" style="margin:var(--space-8) auto;display:block"></div>`
    this.load()
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }

  private async load(): Promise<void> {
    try {
      const { data, error } = await (supabase as any).rpc('admin_stats')
      if (error) throw error
      this.render(data as AdminStats)
    } catch (err) {
      logger.error('Admin:Dashboard', 'Failed to load stats', err)
      this.el.innerHTML = `<div class="admin-empty">Failed to load stats. Make sure admin_stats() function exists in Supabase.</div>`
    }
  }

  private render(stats: AdminStats): void {
    const revenue = (stats.total_revenue / 100).toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })

    this.el.innerHTML = `
      <div class="admin-section-header">
        <h2 class="admin-section-title">Overview</h2>
        <p class="admin-section-sub">Real-time snapshot of SCOPIEL's key metrics.</p>
      </div>

      <div class="admin-stats-grid">
        ${this.statCard('Total Users',    stats.total_users,    'All registered accounts', '👥')}
        ${this.statCard('Premium Active', stats.premium_users,  'Monthly + Annual plans', '💎', 'success')}
        ${this.statCard('On Trial',       stats.trial_users,    'Active free trials', '🎁', 'warning')}
        ${this.statCard('Revenue',        revenue,              'Total lifetime revenue', '💰', 'accent')}
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:var(--space-4)">
        ${this.statCard('Expired / Cancelled', stats.expired_users, 'Need upgrade nudge', '⏰', 'error')}
        ${this.statCard('Total Tasks Created', stats.total_todos,   'Todos across all users', '✅')}
        ${this.statCard('Errors (24h)',         stats.error_count_24h, 'Client errors in last 24h', '🚨',
          stats.error_count_24h > 10 ? 'error' : stats.error_count_24h > 0 ? 'warning' : 'success')}
      </div>
    `
  }

  private statCard(label: string, value: string | number, sub: string, icon: string, variant = ''): string {
    return `
      <div class="stat-card">
        <div class="stat-card__label">${icon} ${label}</div>
        <div class="stat-card__value stat-card__trend-${variant}">${value}</div>
        <div class="stat-card__sub">${sub}</div>
      </div>
    `
  }
}
