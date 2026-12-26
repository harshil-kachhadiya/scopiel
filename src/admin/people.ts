/** Trial, paid time and free access of one person: the same rules as access_for() in docs/schema/11_premium_switch.sql. */
import { DAY, count, date, dayDiff } from './ui'
import type { User } from './api'

const ms = (v: string | null): number => v ? Date.parse(v) : 0
const GRACE = 4                      // with automatic renewal people keep their access this many days longer, while Razorpay tries again

/** The server does not say so directly, but only automatic renewal gives more days than the paid time has. */
export const renewsItself = (u: User): boolean =>
  u.status === 'paid' && u.days_left !== null && u.days_left - Math.ceil((ms(u.paid_until) - Date.now()) / DAY) >= GRACE - 1

export interface Ending { at: string | null; words: string; soon: boolean }

/** When somebody's access ends, and how to say it. */
export function ending(u: User): Ending {
  if (u.status === 'lifetime') return { at: null, words: 'Never ends', soon: false }
  if (u.status === 'paid' && renewsItself(u)) return { at: u.paid_until, words: ms(u.paid_until) < Date.now() ? 'Renewal is late' : 'Renews by itself', soon: ms(u.paid_until) < Date.now() }
  if (u.status === 'paid' || u.status === 'trial') {
    const left = u.days_left ?? 0
    return { at: u.status === 'paid' ? u.paid_until : u.trial_ends_at, words: left < 1 ? 'Ends today' : `${count(left, 'day')} left`, soon: left <= 7 }
  }
  const at = ms(u.paid_until) > ms(u.trial_ends_at) ? u.paid_until : u.trial_ends_at
  const d = at ? -dayDiff(at) : null
  return { at, words: d === null ? '' : d < 1 ? 'Ended today' : d === 1 ? 'Ended yesterday' : `Ended ${count(d, 'day')} ago`, soon: false }
}

export type Kind = 'trial' | 'paid'
export interface Change { to: number; status: string; before: number | null; nothing: boolean }

/** What happens when `days` (negative: taken away) are given. Counted as the database does it: from the end, or from now if that is over. */
export function change(u: User, kind: Kind, days: number): Change {
  const now = Date.now(), have = ms(kind === 'trial' ? u.trial_ends_at : u.paid_until)
  const to = Math.max(now, have) + days * DAY
  const trial = kind === 'trial' ? to : ms(u.trial_ends_at), paid = (kind === 'paid' ? to : ms(u.paid_until)) + (renewsItself(u) ? GRACE * DAY : 0)
  return { to, before: have || null, nothing: days < 0 && have <= now, status: u.status === 'lifetime' ? 'lifetime' : paid > now ? 'paid' : trial > now ? 'trial' : 'expired' }
}

/** Accounts without a row in `subscriptions` cannot be given time: the database would change nothing and say nothing. */
export const hasRecord = (u: User): boolean => u.trial_ends_at !== null
export const until = (t: number | null): string => t === null ? 'none' : date(t)
