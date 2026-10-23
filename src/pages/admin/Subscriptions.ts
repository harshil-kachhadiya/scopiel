import { supabase } from '@/lib/supabase'
import { toastManager } from '@/utils/ToastManager'
import { logger } from '@/utils/Logger'
import { icon } from '@/utils/icons'
import { CalendarPlus, Ban, CreditCard } from 'lucide'
import { esc, fmtDate, skeletonTable, errorState, bindRetry, emptyRow, badge } from './ui'

export class Subscriptions {
  private readonly el: HTMLElement

  constructor() {
    this.el = document.createElement('div')
    this.load()
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }

  private async load(): Promise<void> {
    this.el.innerHTML = `
      <div class="admin-section-header">
        <h2 class="admin-section-title">Subscriptions</h2>
        <p class="admin-section-sub">Loading…</p>
      </div>
      ${skeletonTable(8, 6)}`
    try {
      const { data, error } = await (supabase as any)
        .from('subscriptions')
        .select('*, users!inner(email,display_name)')
        .is('deleted_at', null)
        .order('updated_at', { ascending: false })
        .limit(100)
      if (error) throw error
      this.render(data ?? [])
    } catch (err) {
      logger.error('Admin:Subscriptions', 'Load failed', err)
      this.el.innerHTML = errorState('Failed to load subscriptions.')
      bindRetry(this.el, () => this.load())
    }
  }

  private render(subs: any[]): void {
    const active  = subs.filter(s => s.status === 'active').length
    const paid    = subs.filter(s => ['monthly','annual','lifetime'].includes(s.plan) && s.status === 'active').length
    const trials  = subs.filter(s => s.plan === 'free_trial' && s.status === 'active').length

    this.el.innerHTML = `
      <div class="admin-section-header">
        <h2 class="admin-section-title">Subscriptions</h2>
        <p class="admin-section-sub">${active} active &middot; ${paid} paid &middot; ${trials} trial</p>
      </div>

      <div class="admin-table-wrap">
        <div class="admin-table-scroll">
        <table class="admin-table" aria-label="Subscriptions">
          <thead>
            <tr>
              <th>User</th>
              <th>Plan</th>
              <th>Status</th>
              <th>Trial End / Period End</th>
              <th>Gateway</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${subs.length === 0
              ? emptyRow(6, 'No subscriptions yet', 'Subscriptions appear here when users start a trial or pay.', CreditCard)
              : subs.map(s => this.subRow(s)).join('')}
          </tbody>
        </table>
        </div>
      </div>
    `
    this.wireActions()
  }

  private subRow(s: any): string {
    const email   = s.users?.email ?? '—'
    const endDate = s.trial_end ?? s.current_period_end
    const endStr  = endDate ? fmtDate(endDate) : '—'
    const isExpired = endDate && new Date(endDate) < new Date()

    const planBadge: Record<string, string> = {
      free_trial: badge('Trial', 'warning'),
      monthly:    badge('Monthly', 'accent'),
      annual:     badge('Annual', 'success'),
      lifetime:   badge('Lifetime', 'success'),
    }

    const statusBadge = s.status === 'active' && !isExpired
      ? badge('Active', 'success')
      : s.status === 'cancelled'
      ? badge('Cancelled', 'error')
      : isExpired
      ? badge('Expired', 'error')
      : badge(s.status)

    return `
      <tr>
        <td><span class="admin-mono">${esc(email)}</span></td>
        <td>${planBadge[s.plan] ?? badge(s.plan)}</td>
        <td>${statusBadge}</td>
        <td class="${isExpired ? 'admin-text-error' : ''}">${endStr}</td>
        <td>${badge(s.gateway ?? 'system', 'info')}</td>
        <td>
          <div class="admin-row-actions">
            <button class="btn btn--ghost admin-btn admin-btn--sm extend-btn" data-id="${esc(s.id)}" data-uid="${esc(s.user_id)}">${icon(CalendarPlus, 13)}<span>+30 days</span></button>
            <button class="btn btn--ghost admin-btn admin-btn--sm admin-btn--danger" data-id="${esc(s.id)}" data-action="cancel">${icon(Ban, 13)}<span>Cancel</span></button>
          </div>
        </td>
      </tr>
    `
  }

  private wireActions(): void {
    this.el.querySelectorAll<HTMLButtonElement>('.extend-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        try {
          const { data: sub } = await (supabase as any).from('subscriptions').select('trial_end,current_period_end').eq('id', btn.dataset.id!).single()
          const base = new Date(sub?.trial_end ?? sub?.current_period_end ?? Date.now())
          if (base < new Date()) base.setTime(Date.now())
          base.setDate(base.getDate() + 30)
          const field = sub?.trial_end ? 'trial_end' : 'current_period_end'
          await (supabase as any).from('subscriptions').update({ [field]: base.toISOString(), status: 'active', updated_at: new Date().toISOString() }).eq('id', btn.dataset.id!)
          toastManager.success('Extended by 30 days.')
          this.load()
        } catch (err) { toastManager.error('Failed.'); logger.error('Admin:Subs', 'Extend failed', err) }
      })
    })

    this.el.querySelectorAll<HTMLButtonElement>('[data-action="cancel"]').forEach(btn => {
      btn.addEventListener('click', async () => {
        try {
          await (supabase as any).from('subscriptions').update({ status: 'cancelled', updated_at: new Date().toISOString() }).eq('id', btn.dataset.id!)
          toastManager.success('Subscription cancelled.')
          this.load()
        } catch (err) { toastManager.error('Failed.'); logger.error('Admin:Subs', 'Cancel failed', err) }
      })
    })
  }
}
