import { supabase } from '@/lib/supabase'
import { logger } from '@/utils/Logger'
import { icon } from '@/utils/icons'
import { CircleX, TriangleAlert, Info, List, Trash2, CircleCheck } from 'lucide'
import type { IconNode } from 'lucide'
import { esc, skeletonTable, errorState, bindRetry, emptyRow, badge } from './ui'

const FILTER_ICONS: Record<string, IconNode> = { error: CircleX, warn: TriangleAlert, info: Info, all: List }

export class ErrorLogs {
  private readonly el: HTMLElement
  private filter: 'all' | 'error' | 'warn' | 'info' = 'error'

  constructor() {
    this.el = document.createElement('div')
    this.load()
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }

  private async load(): Promise<void> {
    this.el.innerHTML = `
      <div class="admin-section-header">
        <h2 class="admin-section-title">Error Logs</h2>
        <p class="admin-section-sub">Loading logs…</p>
      </div>
      ${skeletonTable(8, 5)}`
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
      this.el.innerHTML = errorState('Failed to load error logs.')
      bindRetry(this.el, () => this.load())
    }
  }

  private render(logs: any[]): void {
    this.el.innerHTML = `
      <div class="admin-section-header">
        <h2 class="admin-section-title">Error Logs</h2>
        <p class="admin-section-sub">Last 100 entries &mdash; client-side errors piped from Logger</p>
      </div>

      <div class="admin-filter-bar" role="group" aria-label="Filter by level">
        ${['all','error','warn','info'].map(f => `
          <button class="admin-chip filter-btn ${this.filter === f ? 'is-active' : ''}"
                  data-filter="${f}" aria-pressed="${this.filter === f}">
            ${icon(FILTER_ICONS[f], 14)}<span>${f.charAt(0).toUpperCase() + f.slice(1)}</span>
          </button>
        `).join('')}
        <button class="btn btn--ghost admin-btn admin-btn--danger admin-filter-bar__end" id="clear-logs" type="button">
          ${icon(Trash2, 14)}<span>Clear all logs</span>
        </button>
      </div>

      <div class="admin-table-wrap">
        <div class="admin-table-scroll">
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
              ? emptyRow(5, this.filter === 'error' ? 'All quiet' : 'No logs found', this.filter === 'error' ? 'No errors have been logged.' : 'Nothing matches this filter.', CircleCheck)
              : logs.map(l => this.logRow(l)).join('')}
          </tbody>
        </table>
        </div>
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
      row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); row.click() } })
      row.addEventListener('click', () => {
        const existing = row.nextElementSibling
        if (existing?.classList.contains('stack-row')) { existing.remove(); return }
        const stackRow = document.createElement('tr')
        stackRow.className = 'stack-row'
        stackRow.innerHTML = `<td colspan="5"><pre class="error-stack">${esc(row.dataset.stack || 'No stack trace recorded.')}</pre></td>`
        row.insertAdjacentElement('afterend', stackRow)
      })
    })
  }

  private logRow(l: any): string {
    const time    = new Date(l.created_at).toLocaleString('en-IN', { hour:'2-digit', minute:'2-digit', second:'2-digit', day:'2-digit', month:'short' })
    const levelBadge: Record<string, string> = {
      error: badge('Error', 'error'),
      warn:  badge('Warn', 'warning'),
      info:  badge('Info', 'info'),
    }
    return `
      <tr class="admin-log-row" data-stack="${esc(l.stack ?? '')}" title="Click to show stack trace" tabindex="0">
        <td class="admin-muted-sm admin-nowrap">${time}</td>
        <td>${levelBadge[l.level] ?? badge(l.level)}</td>
        <td><code class="admin-code">${esc(l.module)}</code></td>
        <td class="admin-log-msg">${esc(l.message)}</td>
        <td class="admin-muted-sm">${esc(l.users?.email ?? '—')}</td>
      </tr>
    `
  }
}
