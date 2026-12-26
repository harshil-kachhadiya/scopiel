import { supabase } from '@/lib/supabase'
import { account } from '@/modules/account'
import { storageManager } from '@/utils/StorageManager'
import { logger } from '@/utils/Logger'

/**
 * Who may use Startnook right now. The answer comes from the database (get_access), so it cannot be edited on the device:
 *   lifetime  the email is on the admin's free-access list
 *   paid      a paid period is running
 *   trial     the free trial is running
 *   expired   trial over and nothing paid  -> the app shows the payment screen
 *   free      the admin has Premium switched off: everything is free, and nothing about trials, plans or prices is shown
 * The last answer is kept on the device, so a short offline spell or server hiccup never locks anyone out.
 */
export type AccessStatus = 'signed_out' | 'free' | 'lifetime' | 'paid' | 'trial' | 'expired' | 'unknown'

export interface Access {
  status:          AccessStatus
  endsAt:          string | null
  plan:            string | null
  noticeDays:      number
  priceMonthlyInr: number
  priceAnnualInr:  number
  checkedAt:       number
  renewal:         'on' | 'failing' | null     // Razorpay charges again by itself; failing: the last try did not go through
  renewsAt:        string | null
  renewalOffered:  boolean                     // the admin allows automatic renewal
  paying:          boolean                     // a payment was started, or an automatic one is due: worth asking Razorpay
  skew:            number          // how far this computer's clock is behind the server's, in ms: a wrong clock must not end a paid plan
}

const KEY = 'scopiel_access'
const EMPTY: Access = { status: 'unknown', endsAt: null, plan: null, noticeDays: 5, priceMonthlyInr: 449, priceAnnualInr: 1799, checkedAt: 0,
  renewal: null, renewsAt: null, renewalOffered: false, paying: false, skew: 0 }

class AccessModule {
  private cur: Access = { ...EMPTY, ...storageManager.get<Access>(KEY) }

  private now(): number { return Date.now() + this.cur.skew }

  /** The latest known answer, with the end date re-checked against today. */
  get(): Access {
    const a = this.cur
    if ((a.status === 'trial' || a.status === 'paid') && a.endsAt && new Date(a.endsAt).getTime() <= this.now()) return { ...a, status: 'expired' }
    return a
  }

  /** Changes when the plan or its end changes. */
  key(): string { const a = this.get(); return `${a.status}|${a.endsAt}` }

  /** Whole days left (rounded up), or null when there is no end (free, lifetime). */
  daysLeft(): number | null {
    const a = this.get()
    if (!a.endsAt) return null
    return Math.max(0, Math.ceil((new Date(a.endsAt).getTime() - this.now()) / 86_400_000))
  }

  /** May the person use the app? Unknown (never checked / server unreachable) counts as yes: an outage must not lock people out. */
  allowed(): boolean {
    const s = this.get().status
    return s === 'free' || s === 'lifetime' || s === 'paid' || s === 'trial' || s === 'unknown'
  }

  /** Asks the database again. `now`: also when the last answer is only seconds old (after a payment). */
  async refresh(now = false): Promise<Access> {
    try {
      const state = await account.load(now ? 0 : undefined)
      let d = state?.access
      if (!d && account.old) {
        const { data, error } = await (supabase as any).rpc('get_access')
        if (error) throw error
        d = (data ?? {}) as Record<string, unknown>
      }
      if (!d) return this.get()                       // offline: the last known answer
      const next: Access = {
        status: d.premium === false ? 'free' : (d.status as AccessStatus) ?? 'unknown',
        endsAt: (d.ends_at as string | null) ?? null,
        plan: (d.plan as string | null) ?? null,
        noticeDays: Number(d.notice_days ?? EMPTY.noticeDays),
        priceMonthlyInr: Number(d.price_monthly_inr ?? EMPTY.priceMonthlyInr),
        priceAnnualInr: Number(d.price_annual_inr ?? EMPTY.priceAnnualInr),
        renewal: (d.renewal as Access['renewal']) ?? null,
        renewsAt: (d.renews_at as string | null) ?? null,
        renewalOffered: d.renewal_offered === true,
        paying: d.paying === true,
        checkedAt: Date.now(),
        skew: state ? Date.parse(state.now) - state.at : 0,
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
