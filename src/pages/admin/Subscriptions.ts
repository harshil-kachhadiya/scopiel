import { supabase } from '@/lib/supabase'
import { toastManager } from '@/utils/ToastManager'
import { logger } from '@/utils/Logger'

export class Subscriptions {
  private readonly el: HTMLElement

  constructor() {
    this.el = document.createElement('div')
    this.el.innerHTML = `<div class="spinner" style="margin:var(--space-8) auto;display:block"></div>`
    this.load()
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }

  private async load(): Promise<void> {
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
      this.el.innerHTML = `<div class="admin-empty">Failed to load subscriptions.</div>`
    }
  }

  private render(subs: any[]): void {
    const active  = subs.filter(s => s.status === 'active').length
    const paid    = subs.filter(s => ['monthly','annual','lifetime'].includes(s.plan) && s.status === 'active').length
    const trials  = subs.filter(s => s.plan === 'free_trial' && s.status === 'active').length

    this.el.innerHTML = `
      <div class="admin-section-header">
        <h2 class="admin-section-title">Subscriptions</h2>
        <p class="admin-section-sub">${active} active · ${paid} paid · ${trials} trial</p>
      </div>

      <div class="admin-table-wrap">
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
              ? `<tr><td colspan="6" class="admin-empty">No subscriptions yet.</td></tr>`
              : subs.map(s => this.subRow(s)).join('')}
          </tbody>
        </table>
      </div>
    `
    this.wireActions()
  }

  private subRow(s: any): string {
    const email   = s.users?.email ?? '—'
    const endDate = s.trial_end ?? s.current_period_end
    const endStr  = endDate ? new Date(endDate).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' }) : '—'
    const isExpired = endDate && new Date(endDate) < new Date()

    const planBadge: Record<string, string> = {
      free_trial: `<span class="badge badge--warning">Trial</span>`,
      monthly:    `<span class="badge badge--accent">Monthly</span>`,
      annual:     `<span class="badge badge--success">Annual</span>`,
      lifetime:   `<span class="badge badge--success">Lifetime</span>`,
    }

    const statusBadge = s.status === 'active' && !isExpired
      ? `<span class="badge badge--success">Active</span>`
      : s.status === 'cancelled'
      ? `<span class="badge badge--error">Cancelled</span>`
      : isExpired
      ? `<span class="badge badge--error">Expired</span>`
      : `<span class="badge">${s.status}</span>`

    return `
      <tr>
        <td><span style="font-family:var(--font-mono);font-size:var(--text-xs)">${email}</span></td>
        <td>${planBadge[s.plan] ?? `<span class="badge">${s.plan}</span>`}</td>
        <td>${statusBadge}</td>
        <td style="${isExpired ? 'color:var(--color-error)' : ''}">${endStr}</td>
        <td><span class="badge badge--info">${s.gateway ?? 'system'}</span></td>
        <td>
          <div style="display:flex;gap:var(--space-2)">
            <button class="btn btn--ghost extend-btn" data-id="${s.id}" data-uid="${s.user_id}"
                    style="font-size:10px;padding:2px var(--space-2)">+30 days</button>
            <button class="btn btn--ghost" data-id="${s.id}" data-action="cancel"
                    style="font-size:10px;padding:2px var(--space-2);color:var(--color-error)">Cancel</button>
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
