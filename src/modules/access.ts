import { supabase } from '@/lib/supabase'
import { storageManager } from '@/utils/StorageManager'
import { logger } from '@/utils/Logger'

/**
 * Who may use SCOPIEL right now. The answer comes from the database (get_access), so it cannot be edited on the device:
 *   lifetime  the email is on the admin's free-access list
 *   paid      a paid period is running
 *   trial     the free trial is running
 *   expired   trial over and nothing paid  -> the app shows the payment screen
 * The last answer is kept on the device, so a short offline spell or server hiccup never locks anyone out.
 */
export type AccessStatus = 'signed_out' | 'lifetime' | 'paid' | 'trial' | 'expired' | 'unknown'

export interface Access {
  status:          AccessStatus
  endsAt:          string | null
  plan:            string | null
  noticeDays:      number
  priceMonthlyInr: number
  priceAnnualInr:  number
  checkedAt:       number
}

const KEY = 'scopiel_access'
const EMPTY: Access = { status: 'unknown', endsAt: null, plan: null, noticeDays: 5, priceMonthlyInr: 449, priceAnnualInr: 1799, checkedAt: 0 }

class AccessModule {
  private cur: Access = storageManager.get<Access>(KEY) ?? EMPTY

  /** The latest known answer, with the end date re-checked against today. */
  get(): Access {
    const a = this.cur
    if ((a.status === 'trial' || a.status === 'paid') && a.endsAt && new Date(a.endsAt).getTime() <= Date.now()) return { ...a, status: 'expired' }
    return a
  }

  /** Whole days left (rounded up), or null when there is no end (lifetime). */
  daysLeft(): number | null {
    const a = this.get()
    if (!a.endsAt) return null
    return Math.max(0, Math.ceil((new Date(a.endsAt).getTime() - Date.now()) / 86_400_000))
  }

  /** May the person use the app? Unknown (never checked / server unreachable) counts as yes: an outage must not lock people out. */
  allowed(): boolean {
    const s = this.get().status
    return s === 'lifetime' || s === 'paid' || s === 'trial' || s === 'unknown'
  }

  async refresh(): Promise<Access> {
    try {
      const { data, error } = await (supabase as any).rpc('get_access')
      if (error) throw error
      const d = (data ?? {}) as Record<string, unknown>
      const next: Access = {
        status: (d.status as AccessStatus) ?? 'unknown',
        endsAt: (d.ends_at as string | null) ?? null,
        plan: (d.plan as string | null) ?? null,
        noticeDays: Number(d.notice_days ?? EMPTY.noticeDays),
        priceMonthlyInr: Number(d.price_monthly_inr ?? EMPTY.priceMonthlyInr),
        priceAnnualInr: Number(d.price_annual_inr ?? EMPTY.priceAnnualInr),
        checkedAt: Date.now(),
      }
      this.cur = next
      storageManager.set(KEY, next)
    } catch (err) {
      logger.warn('Access', 'Could not check access — using the last known answer', err)
    }
    window.dispatchEvent(new CustomEvent('scopiel:access-changed'))
    return this.get()
  }

  clear(): void {
    this.cur = EMPTY
    storageManager.remove(KEY)
    window.dispatchEvent(new CustomEvent('scopiel:access-changed'))
  }
}

export const accessModule = new AccessModule()
