import { icon } from '@/utils/icons'
import { TriangleAlert, Inbox, RefreshCw } from 'lucide'
import type { IconNode } from 'lucide'

/** Escape text for safe HTML interpolation. */
export function esc(v: unknown): string {
  return String(v ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))
}

export const fmtDate = (d: string | Date, withTime = false): string =>
  new Date(d).toLocaleDateString('en-IN', withTime
    ? { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { day: '2-digit', month: 'short', year: 'numeric' })

/** Animated placeholder rows for tables. */
export function skeletonTable(rows = 8, cols = 5): string {
  const cells = Array.from({ length: cols }, (_, c) =>
    `<td><span class="skeleton" style="width:${c === 0 ? 70 : 40 + ((c * 17) % 40)}%"></span></td>`).join('')
  return `
    <div class="admin-table-wrap" aria-busy="true" aria-label="Loading">
      <div class="admin-table-scroll">
        <table class="admin-table"><tbody>
          ${Array.from({ length: rows }, () => `<tr>${cells}</tr>`).join('')}
        </tbody></table>
      </div>
    </div>`
}

/** Animated placeholder KPI cards. */
export function skeletonCards(n = 4): string {
  return `
    <div class="admin-stats-grid" aria-busy="true" aria-label="Loading">
      ${Array.from({ length: n }, () => `
        <div class="stat-card">
          <span class="skeleton" style="width:40%;height:12px"></span>
          <span class="skeleton" style="width:60%;height:32px;margin-top:16px"></span>
          <span class="skeleton" style="width:50%;height:10px;margin-top:14px"></span>
        </div>`).join('')}
    </div>`
}

export function skeletonPanel(): string {
  return `
    <div class="admin-panel" aria-busy="true" aria-label="Loading">
      <span class="skeleton" style="width:35%;height:20px"></span>
      <span class="skeleton" style="width:70%;height:12px;margin-top:12px"></span>
      <span class="skeleton" style="width:100%;height:64px;margin-top:24px"></span>
      <span class="skeleton" style="width:100%;height:64px;margin-top:8px"></span>
    </div>`
}

/** Error state with a retry button (`[data-retry]`). */
export function errorState(message: string): string {
  return `
    <div class="admin-state admin-state--error" role="alert">
      <span class="admin-state__icon">${icon(TriangleAlert, 22)}</span>
      <h3 class="admin-state__title">Something went wrong</h3>
      <p class="admin-state__text">${esc(message)}</p>
      <button class="btn btn--ghost admin-btn" data-retry type="button">${icon(RefreshCw, 14)}<span>Try again</span></button>
    </div>`
}

export function bindRetry(root: HTMLElement, fn: () => void): void {
  root.querySelector('[data-retry]')?.addEventListener('click', fn)
}

/** Empty state; inside a table use `emptyRow`. */
export function emptyState(title: string, text = '', ic: IconNode = Inbox): string {
  return `
    <div class="admin-state">
      <span class="admin-state__icon">${icon(ic, 22)}</span>
      <h3 class="admin-state__title">${esc(title)}</h3>
      ${text ? `<p class="admin-state__text">${esc(text)}</p>` : ''}
    </div>`
}

export function emptyRow(cols: number, title: string, text = '', ic: IconNode = Inbox): string {
  return `<tr class="admin-empty-row"><td colspan="${cols}">${emptyState(title, text, ic)}</td></tr>`
}

export function badge(label: string, variant = ''): string {
  return `<span class="badge${variant ? ` badge--${variant}` : ''}">${esc(label)}</span>`
}

export function statCard(
  label: string, value: string | number, sub: string, ic: IconNode, variant = '',
): string {
  return `
    <div class="stat-card${variant ? ` stat-card--${variant}` : ''}">
      <div class="stat-card__head">
        <span class="stat-card__label">${esc(label)}</span>
        <span class="stat-card__icon">${icon(ic, 18)}</span>
      </div>
      <div class="stat-card__value">${value}</div>
      <div class="stat-card__sub">${esc(sub)}</div>
    </div>`
}
