import { supabase } from '@/lib/supabase'
import { logger } from '@/utils/Logger'
import { Receipt } from 'lucide'
import { esc, fmtDate, skeletonTable, errorState, bindRetry, emptyRow, badge } from './ui'

export class Payments {
  private readonly el: HTMLElement
  private filter: 'all' | 'success' | 'pending' | 'failed' = 'all'

  constructor() {
    this.el = document.createElement('div')
    this.load()
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }

  private async load(): Promise<void> {
    this.el.innerHTML = `
      <div class="admin-section-header">
        <h2 class="admin-section-title">Payments</h2>
        <p class="admin-section-sub">Loading transactions…</p>
      </div>
      ${skeletonTable(8, 7)}`
    try {
      let q = (supabase as any)
        .from('payments')
        .select('*, users!inner(email)')
        .order('created_at', { ascending: false })
        .limit(200)
      if (this.filter !== 'all') q = q.eq('status', this.filter)

      const { data, error } = await q
      if (error) throw error

      const total   = (data ?? []).filter((p: any) => p.status === 'success').reduce((s: number, p: any) => s + p.amount_cents, 0)
      this.render(data ?? [], total)
    } catch (err) {
      logger.error('Admin:Payments', 'Load failed', err)
      this.el.innerHTML = errorState('Failed to load payments.')
      bindRetry(this.el, () => this.load())
    }
  }

  private render(payments: any[], totalCents: number): void {
    const total = (totalCents / 100).toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })

    this.el.innerHTML = `
      <div class="admin-section-header">
        <h2 class="admin-section-title">Payments</h2>
        <p class="admin-section-sub">Total revenue: <strong class="admin-text-success">${total}</strong></p>
      </div>

      <div class="admin-filter-bar" role="group" aria-label="Filter by status">
        ${['all','success','pending','failed'].map(f => `
          <button class="admin-chip filter-btn ${this.filter === f ? 'is-active' : ''}"
                  data-filter="${f}" aria-pressed="${this.filter === f}">
            ${f.charAt(0).toUpperCase() + f.slice(1)}
          </button>
        `).join('')}
      </div>

      <div class="admin-table-wrap">
        <div class="admin-table-scroll">
        <table class="admin-table" aria-label="Payment transactions">
          <thead>
            <tr>
              <th>Date</th>
              <th>User</th>
              <th>Plan</th>
              <th>Amount</th>
              <th>Gateway</th>
              <th>Txn ID</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            ${payments.length === 0
              ? emptyRow(7, 'No transactions found', this.filter === 'all' ? 'Payments will show up here as they come in.' : `No ${this.filter} payments.`, Receipt)
              : payments.map(p => this.paymentRow(p)).join('')}
          </tbody>
        </table>
        </div>
      </div>
    `

    this.el.querySelectorAll<HTMLButtonElement>('.filter-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.filter = btn.dataset.filter as typeof this.filter
        this.load()
      })
    })
  }

  private paymentRow(p: any): string {
    const date    = fmtDate(p.created_at, true)
    const amount  = `&#8377;${(p.amount_cents / 100).toLocaleString('en-IN')}`
    const statusBadge: Record<string, string> = {
      success:  badge('Success', 'success'),
      pending:  badge('Pending', 'warning'),
      failed:   badge('Failed', 'error'),
      refunded: badge('Refunded', 'info'),
    }
    return `
      <tr>
        <td class="admin-muted-sm">${date}</td>
        <td><span class="admin-mono">${esc(p.users?.email ?? '—')}</span></td>
        <td>${badge(p.plan, 'accent')}</td>
        <td class="admin-amount">${amount}</td>
        <td>${badge(p.gateway, 'info')}</td>
        <td><span class="admin-mono admin-mono--muted">${esc((p.gateway_txn_id ?? '—').slice(0, 20))}&hellip;</span></td>
        <td>${statusBadge[p.status] ?? badge(p.status)}</td>
      </tr>
    `
  }
}
