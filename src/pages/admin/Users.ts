import { supabase } from '@/lib/supabase'
import { toastManager } from '@/utils/ToastManager'
import { logger } from '@/utils/Logger'

const PAGE_SIZE = 20

export class Users {
  private readonly el: HTMLElement
  private page       = 1
  private query      = ''
  private totalCount = 0

  constructor() {
    this.el = document.createElement('div')
    this.el.innerHTML = `<div class="spinner" style="margin:var(--space-8) auto;display:block"></div>`
    this.load()
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }

  private async load(): Promise<void> {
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
      this.el.innerHTML = `<div class="admin-empty">Failed to load users.</div>`
    }
  }

  private render(users: any[]): void {
    this.el.innerHTML = `
      <div class="admin-section-header">
        <h2 class="admin-section-title">Users</h2>
        <p class="admin-section-sub">${this.totalCount.toLocaleString()} total accounts</p>
      </div>

      <div class="admin-filter-bar">
        <input class="input admin-search" type="search" id="user-search"
               placeholder="Search by email…" value="${this.query}" aria-label="Search users" />
      </div>

      <div class="admin-table-wrap">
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
              ? `<tr><td colspan="6" class="admin-empty">No users found.</td></tr>`
              : users.map(u => this.userRow(u)).join('')
            }
          </tbody>
        </table>

        <div class="admin-pagination">
          <span>Showing ${(this.page - 1) * PAGE_SIZE + 1}–${Math.min(this.page * PAGE_SIZE, this.totalCount)} of ${this.totalCount}</span>
          <div style="display:flex;gap:var(--space-2)">
            <button class="btn btn--ghost" id="prev-page" ${this.page === 1 ? 'disabled' : ''} style="font-size:var(--text-xs);padding:var(--space-1) var(--space-3)">← Prev</button>
            <button class="btn btn--ghost" id="next-page" ${this.page * PAGE_SIZE >= this.totalCount ? 'disabled' : ''} style="font-size:var(--text-xs);padding:var(--space-1) var(--space-3)">Next →</button>
          </div>
        </div>
      </div>
    `
    this.wire()
  }

  private userRow(u: any): string {
    const sub    = u.subscriptions?.[0]
    const plan   = sub?.plan ?? 'none'
    const status = sub?.status ?? '—'
    const initials = (u.display_name ?? u.email ?? '?').split(' ').map((w: string) => w[0]?.toUpperCase()).join('').slice(0,2)
    const joined = new Date(u.created_at).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' })

    const planBadgeMap: Record<string, string> = {
      free_trial: `<span class="badge badge--warning">Trial</span>`,
      monthly:    `<span class="badge badge--accent">Monthly</span>`,
      annual:     `<span class="badge badge--success">Annual</span>`,
      lifetime:   `<span class="badge badge--success">Lifetime</span>`,
      none:       `<span class="badge badge--info">Free</span>`,
    }
    const planBadge = planBadgeMap[plan] ?? `<span class="badge">${plan}</span>`

    const statusBadge = status === 'active'
      ? `<span class="badge badge--success">Active</span>`
      : status === 'expired'
      ? `<span class="badge badge--error">Expired</span>`
      : `<span class="badge">${status}</span>`

    return `
      <tr data-user-id="${u.id}" data-user-email="${u.email}">
        <td>
          <div style="display:flex;align-items:center;gap:var(--space-3)">
            <div style="width:30px;height:30px;border-radius:50%;background:var(--color-accent-primary);display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;color:#fff;flex-shrink:0;overflow:hidden;">
              ${u.avatar_url ? `<img src="${u.avatar_url}" style="width:100%;height:100%;object-fit:cover">` : initials}
            </div>
            <span style="color:var(--color-text-primary);font-weight:var(--weight-medium)">${u.display_name ?? '—'}</span>
            ${u.is_admin ? `<span class="badge badge--accent">Admin</span>` : ''}
          </div>
        </td>
        <td><span style="font-family:var(--font-mono);font-size:var(--text-xs)">${u.email}</span></td>
        <td>${planBadge}</td>
        <td>${statusBadge}</td>
        <td>${joined}</td>
        <td>
          <div style="display:flex;gap:var(--space-2)">
            <button class="btn btn--ghost grant-btn" data-uid="${u.id}" data-plan="monthly"
                    style="font-size:10px;padding:2px var(--space-2)">Grant Monthly</button>
            <button class="btn btn--ghost grant-btn" data-uid="${u.id}" data-plan="lifetime"
                    style="font-size:10px;padding:2px var(--space-2)">Lifetime</button>
            <button class="btn btn--ghost revoke-btn" data-uid="${u.id}"
                    style="font-size:10px;padding:2px var(--space-2);color:var(--color-error)">Revoke</button>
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
