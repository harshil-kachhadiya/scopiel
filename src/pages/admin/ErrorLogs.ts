import { supabase } from '@/lib/supabase'
import { logger } from '@/utils/Logger'

export class ErrorLogs {
  private readonly el: HTMLElement
  private filter: 'all' | 'error' | 'warn' | 'info' = 'error'

  constructor() {
    this.el = document.createElement('div')
    this.el.innerHTML = `<div class="spinner" style="margin:var(--space-8) auto;display:block"></div>`
    this.load()
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }

  private async load(): Promise<void> {
    try {
      let q = (supabase as any)
        .from('error_logs')
        .select('*, users(email)')
        .order('created_at', { ascending: false })
        .limit(100)
      if (this.filter !== 'all') q = q.eq('level', this.filter)
      const { data, error } = await q
      if (error) throw error
      this.render(data ?? [])
    } catch (err) {
      logger.error('Admin:ErrorLogs', 'Load failed', err)
      this.el.innerHTML = `<div class="admin-empty">Failed to load error logs.</div>`
    }
  }

  private render(logs: any[]): void {
    this.el.innerHTML = `
      <div class="admin-section-header">
        <h2 class="admin-section-title">Error Logs</h2>
        <p class="admin-section-sub">Last 100 entries — client-side errors piped from Logger</p>
      </div>

      <div class="admin-filter-bar">
        ${['all','error','warn','info'].map(f => `
          <button class="btn ${this.filter === f ? 'btn--primary' : 'btn--ghost'} filter-btn"
                  data-filter="${f}" style="font-size:var(--text-xs);padding:var(--space-2) var(--space-3)">
            ${f === 'error' ? '🚨' : f === 'warn' ? '⚠️' : f === 'info' ? 'ℹ️' : '📋'} ${f.charAt(0).toUpperCase() + f.slice(1)}
          </button>
        `).join('')}
        <button class="btn btn--ghost" id="clear-logs" style="margin-left:auto;font-size:var(--text-xs);padding:var(--space-2) var(--space-3);color:var(--color-error)">
          Clear all logs
        </button>
      </div>

      <div class="admin-table-wrap">
        <table class="admin-table" aria-label="Error logs">
          <thead>
            <tr>
              <th>Time</th>
              <th>Level</th>
              <th>Module</th>
              <th>Message</th>
              <th>User</th>
            </tr>
          </thead>
          <tbody>
            ${logs.length === 0
              ? `<tr><td colspan="5" class="admin-empty">No logs found. ${this.filter === 'error' ? 'All quiet — no errors logged.' : ''}</td></tr>`
              : logs.map(l => this.logRow(l)).join('')}
          </tbody>
        </table>
      </div>
    `

    this.el.querySelectorAll<HTMLButtonElement>('.filter-btn').forEach(btn => {
      btn.addEventListener('click', () => { this.filter = btn.dataset.filter as typeof this.filter; this.load() })
    })

    this.el.querySelector('#clear-logs')?.addEventListener('click', async () => {
      if (!confirm('Permanently delete all error logs?')) return
      await (supabase as any).from('error_logs').delete().neq('id', '00000000-0000-0000-0000-000000000000')
      this.load()
    })

    // Expand stack trace on click
    this.el.querySelectorAll<HTMLElement>('[data-stack]').forEach(row => {
      row.style.cursor = 'pointer'
      row.addEventListener('click', () => {
        const existing = row.nextElementSibling
        if (existing?.classList.contains('stack-row')) { existing.remove(); return }
        const stackRow = document.createElement('tr')
        stackRow.className = 'stack-row'
        stackRow.innerHTML = `<td colspan="5"><pre class="error-stack">${row.dataset.stack}</pre></td>`
        row.insertAdjacentElement('afterend', stackRow)
      })
    })
  }

  private logRow(l: any): string {
    const time    = new Date(l.created_at).toLocaleString('en-IN', { hour:'2-digit', minute:'2-digit', second:'2-digit', day:'2-digit', month:'short' })
    const levelBadge: Record<string, string> = {
      error: `<span class="badge badge--error">Error</span>`,
      warn:  `<span class="badge badge--warning">Warn</span>`,
      info:  `<span class="badge badge--info">Info</span>`,
    }
    return `
      <tr data-stack="${(l.stack ?? '').replace(/"/g, '&quot;')}" title="Click to show stack trace">
        <td style="font-size:10px;color:var(--color-text-muted);white-space:nowrap">${time}</td>
        <td>${levelBadge[l.level] ?? `<span class="badge">${l.level}</span>`}</td>
        <td><code style="font-size:11px;color:var(--color-accent-primary)">${l.module}</code></td>
        <td style="max-width:360px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${l.message}</td>
        <td style="font-size:11px;color:var(--color-text-muted)">${l.users?.email ?? '—'}</td>
      </tr>
    `
  }
}
