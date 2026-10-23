import { supabase } from '@/lib/supabase'
import { logger } from '@/utils/Logger'
import { Users, Gem, Gift, IndianRupee, Clock, CircleCheck, TriangleAlert } from 'lucide'
import { skeletonCards, errorState, bindRetry, statCard } from './ui'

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
    this.load()
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }

  private async load(): Promise<void> {
    this.el.innerHTML = `
      <div class="admin-section-header">
        <h2 class="admin-section-title">Overview</h2>
        <p class="admin-section-sub">Real-time snapshot of SCOPIEL's key metrics.</p>
      </div>
      ${skeletonCards(7)}`
    try {
      const { data, error } = await (supabase as any).rpc('admin_stats')
      if (error) throw error
      this.render(data as AdminStats)
    } catch (err) {
      logger.error('Admin:Dashboard', 'Failed to load stats', err)
      this.el.innerHTML = errorState('Failed to load stats. Make sure the admin_stats() function exists in Supabase.')
      bindRetry(this.el, () => this.load())
    }
  }

  private render(stats: AdminStats): void {
    const revenue = (stats.total_revenue / 100).toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
    const errVariant = stats.error_count_24h > 10 ? 'error' : stats.error_count_24h > 0 ? 'warning' : 'success'

    this.el.innerHTML = `
      <div class="admin-section-header">
        <h2 class="admin-section-title">Overview</h2>
        <p class="admin-section-sub">Real-time snapshot of SCOPIEL's key metrics.</p>
      </div>

      <div class="admin-stats-grid">
        ${statCard('Total Users',    stats.total_users.toLocaleString(),   'All registered accounts', Users)}
        ${statCard('Premium Active', stats.premium_users.toLocaleString(), 'Monthly + Annual plans', Gem, 'success')}
        ${statCard('On Trial',       stats.trial_users.toLocaleString(),   'Active free trials', Gift, 'warning')}
        ${statCard('Revenue',        revenue,                              'Total lifetime revenue', IndianRupee, 'accent')}
      </div>

      <div class="admin-stats-grid admin-stats-grid--3">
        ${statCard('Expired / Cancelled', stats.expired_users.toLocaleString(), 'Need upgrade nudge', Clock, 'error')}
        ${statCard('Total Tasks Created', stats.total_todos.toLocaleString(),   'Todos across all users', CircleCheck)}
        ${statCard('Errors (24h)',        stats.error_count_24h.toLocaleString(), 'Client errors in last 24h', TriangleAlert, errVariant)}
      </div>
    `
  }
}
