import { supabase } from '@/lib/supabase'
import { toastManager } from '@/utils/ToastManager'
import { logger } from '@/utils/Logger'
import { icon } from '@/utils/icons'
import { Search, ChevronLeft, ChevronRight, Gift, Infinity as InfinityIcon, Ban, SearchX } from 'lucide'
import { esc, fmtDate, skeletonTable, errorState, bindRetry, emptyRow, badge } from './ui'

const PAGE_SIZE = 20

export class Users {
  private readonly el: HTMLElement
  private page       = 1
  private query      = ''
  private totalCount = 0
  private shellReady = false

  constructor() {
    this.el = document.createElement('div')
    this.load()
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }

  private async load(): Promise<void> {
    if (!this.shellReady) {
      this.el.innerHTML = `
        <div class="admin-section-header">
          <h2 class="admin-section-title">Users</h2>
          <p class="admin-section-sub">Loading accounts…</p>
        </div>
        ${skeletonTable(8, 6)}`
    } else {
      this.el.querySelector('.admin-table-wrap')?.setAttribute('aria-busy', 'true')
      this.el.querySelector('.admin-table-wrap')?.classList.add('is-loading')
    }
    try {
      let q = (supabase as any)
        .from('users')
        .select('*, subscriptions!left(plan,status,trial_end)', { count: 'exact' })
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .range((this.page - 1) * PAGE_SIZE, this.page * PAGE_SIZE - 1)

      if (this.query) q = q.ilike('email', `%${this.query}%`)

      const { data, count, error } = await q
      if (error) throw error
      this.totalCount = count ?? 0
      this.render(data ?? [])
    } catch (err) {
      logger.error('Admin:Users', 'Load failed', err)
      this.shellReady = false
      this.el.innerHTML = errorState('Failed to load users.')
      bindRetry(this.el, () => this.load())
    }
  }

  private render(users: any[]): void {
    const hadFocus = document.activeElement?.id === 'user-search'
    this.shellReady = true
    const from = this.totalCount === 0 ? 0 : (this.page - 1) * PAGE_SIZE + 1
    this.el.innerHTML = `
      <div class="admin-section-header">
        <h2 class="admin-section-title">Users</h2>
        <p class="admin-section-sub">${this.totalCount.toLocaleString()} total accounts</p>
      </div>

      <div class="admin-filter-bar">
        <label class="admin-search-field">
          ${icon(Search, 16)}
          <input class="input admin-search" type="search" id="user-search"
                 placeholder="Search by email…" value="${esc(this.query)}" aria-label="Search users" />
        </label>
      </div>

      <div class="admin-table-wrap">
        <div class="admin-table-scroll">
        <table class="admin-table" aria-label="Users list">
          <thead>
            <tr>
              <th>User</th>
              <th>Email</th>
              <th>Plan</th>
              <th>Status</th>
              <th>Joined</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${users.length === 0
              ? emptyRow(6, 'No users found', this.query ? `Nothing matches "${this.query}".` : 'Accounts will appear here once people sign up.', SearchX)
              : users.map(u => this.userRow(u)).join('')
            }
          </tbody>
        </table>
        </div>

        <div class="admin-pagination">
          <span>Showing ${from}&ndash;${Math.min(this.page * PAGE_SIZE, this.totalCount)} of ${this.totalCount}</span>
          <div class="admin-pagination__btns">
            <button class="btn btn--ghost admin-btn" id="prev-page" ${this.page === 1 ? 'disabled' : ''} aria-label="Previous page">${icon(ChevronLeft, 14)}<span>Prev</span></button>
            <button class="btn btn--ghost admin-btn" id="next-page" ${this.page * PAGE_SIZE >= this.totalCount ? 'disabled' : ''} aria-label="Next page"><span>Next</span>${icon(ChevronRight, 14)}</button>
          </div>
        </div>
      </div>
    `
    this.wire()
    if (hadFocus) {
      const s = this.el.querySelector<HTMLInputElement>('#user-search')!
      s.focus(); s.setSelectionRange(s.value.length, s.value.length)
    }
  }

  private userRow(u: any): string {
    const sub    = u.subscriptions?.[0]
    const plan   = sub?.plan ?? 'none'
    const status = sub?.status ?? '—'
    const initials = (u.display_name ?? u.email ?? '?').split(' ').map((w: string) => w[0]?.toUpperCase()).join('').slice(0,2)
    const joined = fmtDate(u.created_at)

    const planBadgeMap: Record<string, string> = {
      free_trial: badge('Trial', 'warning'),
      monthly:    badge('Monthly', 'accent'),
      annual:     badge('Annual', 'success'),
      lifetime:   badge('Lifetime', 'success'),
      none:       badge('Free', 'info'),
    }
    const planBadge = planBadgeMap[plan] ?? badge(plan)

    const statusBadge = status === 'active'
      ? badge('Active', 'success')
      : status === 'expired'
      ? badge('Expired', 'error')
      : badge(status)

    return `
      <tr data-user-id="${esc(u.id)}" data-user-email="${esc(u.email)}">
        <td>
          <div class="admin-user-cell">
            <div class="admin-avatar">
              ${u.avatar_url ? `<img src="${esc(u.avatar_url)}" alt="">` : esc(initials)}
            </div>
            <span class="admin-user-cell__name">${esc(u.display_name ?? '—')}</span>
            ${u.is_admin ? badge('Admin', 'accent') : ''}
          </div>
        </td>
        <td><span class="admin-mono">${esc(u.email)}</span></td>
        <td>${planBadge}</td>
        <td>${statusBadge}</td>
        <td>${joined}</td>
        <td>
          <div class="admin-row-actions">
            <button class="btn btn--ghost admin-btn admin-btn--sm grant-btn" data-uid="${esc(u.id)}" data-plan="monthly">${icon(Gift, 13)}<span>Grant Monthly</span></button>
            <button class="btn btn--ghost admin-btn admin-btn--sm grant-btn" data-uid="${esc(u.id)}" data-plan="lifetime">${icon(InfinityIcon, 13)}<span>Lifetime</span></button>
            <button class="btn btn--ghost admin-btn admin-btn--sm admin-btn--danger revoke-btn" data-uid="${esc(u.id)}">${icon(Ban, 13)}<span>Revoke</span></button>
          </div>
        </td>
      </tr>
    `
  }

  private wire(): void {
    const search = this.el.querySelector<HTMLInputElement>('#user-search')!
    let searchTimer: ReturnType<typeof setTimeout>
    search.addEventListener('input', () => {
      clearTimeout(searchTimer)
      searchTimer = setTimeout(() => { this.query = search.value.trim(); this.page = 1; this.load() }, 400)
    })

    this.el.querySelector('#prev-page')?.addEventListener('click', () => { this.page--; this.load() })
    this.el.querySelector('#next-page')?.addEventListener('click', () => { this.page++; this.load() })

    this.el.querySelectorAll<HTMLButtonElement>('.grant-btn').forEach(btn => {
      btn.addEventListener('click', () => this.grantPlan(btn.dataset.uid!, btn.dataset.plan as 'monthly' | 'lifetime'))
    })

    this.el.querySelectorAll<HTMLButtonElement>('.revoke-btn').forEach(btn => {
      btn.addEventListener('click', () => this.revokePlan(btn.dataset.uid!))
    })
  }

  private async grantPlan(userId: string, plan: 'monthly' | 'lifetime'): Promise<void> {
    try {
      const now = new Date()
      const end = plan === 'monthly' ? new Date(now.setMonth(now.getMonth() + 1)) : null
      await (supabase as any).from('subscriptions').upsert({
        user_id: userId, plan, status: 'active', gateway: 'manual',
        current_period_start: new Date().toISOString(),
        current_period_end: end?.toISOString() ?? null,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_id' })
      toastManager.success(`${plan} plan granted.`)
      this.load()
    } catch (err) {
      logger.error('Admin:Users', 'Grant plan failed', err)
      toastManager.error('Failed to grant plan.')
    }
  }

  private async revokePlan(userId: string): Promise<void> {
    try {
      await (supabase as any).from('subscriptions').update({ status: 'cancelled', updated_at: new Date().toISOString() }).eq('user_id', userId)
      toastManager.success('Plan revoked.')
      this.load()
    } catch (err) {
      logger.error('Admin:Users', 'Revoke failed', err)
      toastManager.error('Failed to revoke plan.')
    }
  }
}
