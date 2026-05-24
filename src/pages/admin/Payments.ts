import { supabase } from '@/lib/supabase'
import { logger } from '@/utils/Logger'

export class Payments {
  private readonly el: HTMLElement
  private filter: 'all' | 'success' | 'pending' | 'failed' = 'all'

  constructor() {
    this.el = document.createElement('div')
    this.el.innerHTML = `<div class="spinner" style="margin:var(--space-8) auto;display:block"></div>`
    this.load()
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }

  private async load(): Promise<void> {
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
      this.el.innerHTML = `<div class="admin-empty">Failed to load payments.</div>`
    }
  }

  private render(payments: any[], totalCents: number): void {
    const total = (totalCents / 100).toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })

    this.el.innerHTML = `
      <div class="admin-section-header">
        <h2 class="admin-section-title">Payments</h2>
        <p class="admin-section-sub">Total revenue: <strong style="color:var(--color-success)">${total}</strong></p>
      </div>

      <div class="admin-filter-bar">
        ${['all','success','pending','failed'].map(f => `
          <button class="btn ${this.filter === f ? 'btn--primary' : 'btn--ghost'} filter-btn"
                  data-filter="${f}" style="font-size:var(--text-xs);padding:var(--space-2) var(--space-3)">
            ${f.charAt(0).toUpperCase() + f.slice(1)}
          </button>
        `).join('')}
      </div>

      <div class="admin-table-wrap">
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
              ? `<tr><td colspan="7" class="admin-empty">No transactions found.</td></tr>`
              : payments.map(p => this.paymentRow(p)).join('')}
          </tbody>
        </table>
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
    const date    = new Date(p.created_at).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' })
    const amount  = `₹${(p.amount_cents / 100).toLocaleString('en-IN')}`
    const statusBadge: Record<string, string> = {
      success:  `<span class="badge badge--success">Success</span>`,
      pending:  `<span class="badge badge--warning">Pending</span>`,
      failed:   `<span class="badge badge--error">Failed</span>`,
      refunded: `<span class="badge badge--info">Refunded</span>`,
    }
    return `
      <tr>
        <td style="font-size:var(--text-xs);color:var(--color-text-muted)">${date}</td>
        <td style="font-family:var(--font-mono);font-size:11px">${p.users?.email ?? '—'}</td>
        <td><span class="badge badge--accent">${p.plan}</span></td>
        <td style="color:var(--color-text-primary);font-weight:var(--weight-semibold)">${amount}</td>
        <td><span class="badge badge--info">${p.gateway}</span></td>
        <td style="font-family:var(--font-mono);font-size:10px;color:var(--color-text-muted)">${(p.gateway_txn_id ?? '—').slice(0, 20)}…</td>
        <td>${statusBadge[p.status] ?? `<span class="badge">${p.status}</span>`}</td>
      </tr>
    `
  }
}
