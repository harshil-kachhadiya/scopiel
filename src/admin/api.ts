/**
 * Everything the admin panel asks the server. Each function is checked again in the database (is_admin), so nothing here grants a right.
 * See docs/schema/08_billing_admin.sql, 10_notes_sync_renewal.sql, 11_premium_switch.sql, 12_last_used.sql and 13_feedback.sql.
 */
import { supabase } from '@/lib/supabase'
import { account } from '@/modules/account'

const db = supabase as any
const WAIT_MS = 12_000

// ─── Problems, in plain words ────────────────────────────────────────────────

export type ProblemKind = 'offline' | 'network' | 'slow' | 'signed-out' | 'not-admin' | 'old-database' | 'refused' | 'server'

export class Problem extends Error {
  constructor(readonly kind: ProblemKind, message: string) { super(message) }
}

/** What the database says, and what the admin reads. */
const SAID: Record<string, string> = {
  'that is not an email address':        'This is not a complete email address.',
  'that setting must be a whole number': 'Enter a whole number with up to 6 digits.',
  'that setting must be at least 1':     'Enter 1 or more.',
  'days out of range':                   'Choose between 1 and 3,650 days.',
}

interface ServerError { message?: string; code?: string; status?: number; name?: string }

export function toProblem(e: unknown, status = 0, write = false): Problem {
  if (e instanceof Problem) return e
  const { message = '', code = '', status: own, name = '' } = (e ?? {}) as ServerError
  const http = own ?? status
  const lost = write ? ' Nothing was saved.' : ''
  if (!navigator.onLine) return new Problem('offline', `You are offline.${lost}`)
  if (code === 'PGRST202' || code === '42883') return new Problem('old-database', 'The database does not know this action yet. Run the files in docs/schema again, in order.')
  if (message === 'not allowed') return new Problem('not-admin', 'This account is no longer an admin.')
  if (http === 401 || /^PGRST30[1-3]$/.test(code) || /jwt|refresh token|session missing/i.test(message)) return new Problem('signed-out', 'Your sign-in has ended.')
  if (/failed to fetch|networkerror|load failed|fetch failed/i.test(message) || name === 'AuthRetryableFetchError') return new Problem('network', `The server cannot be reached.${lost}`)
  if (code === 'P0001') return new Problem('refused', SAID[message] ?? `The server refused this: ${message}.`)
  return new Problem('server', `The server has a problem${message ? `: ${message}` : ''}.${lost}`)
}

/** Rejects if a step takes too long, so the page says what is wrong instead of loading forever. */
export function within<T>(p: PromiseLike<T>, message: string): Promise<T> {
  let timer = 0
  return Promise.race([p, new Promise<T>((_, no) => { timer = window.setTimeout(() => no(new Problem('slow', message)), WAIT_MS) })]).finally(() => clearTimeout(timer))
}

async function rpc<T>(name: string, args?: Record<string, unknown>, write = false): Promise<T> {
  if (!navigator.onLine) throw toProblem(null, 0, write)
  let res: { data: T; error: ServerError | null; status: number }
  try {
    res = await within(db.rpc(name, args) as PromiseLike<typeof res>, write
      ? 'The server takes too long. Refresh to see whether this was saved.'
      : 'The server takes too long to answer.')
  } catch (e) { throw report(toProblem(e, 0, write)) }
  if (res.error) throw report(toProblem(res.error, res.status, write))
  return res.data
}

/** Signed out, or no longer an admin: the whole panel has to go, whichever call found out. */
function report(p: Problem): Problem {
  if (p.kind === 'signed-out' || p.kind === 'not-admin') window.dispatchEvent(new CustomEvent('admin:locked', { detail: p }))
  return p
}

// ─── What comes back ─────────────────────────────────────────────────────────

export interface Setting { scope: 'admin' | 'app'; key: string; value: string; description: string | null }
export interface FreeEmail { email: string; note: string | null; created_at: string }
export interface Payment { id: string; email: string; plan: string; amount_paise: number; currency: string; status: string; created_at: string; paid_at: string | null }
export interface User {
  id: string; email: string; display_name: string | null; created_at: string
  status: string; days_left: number | null; plan: string | null
  trial_ends_at: string | null; paid_until: string | null; paid_count: number; is_admin: boolean
  last_seen_at?: string | null           // missing when 12_last_used.sql was not run yet
}
/** active: used in the last 7 days, quiet: 8 to 30 days ago, away: longer ago or never. The same rule as use_of() in the database. */
export type Use = 'active' | 'quiet' | 'away'
export type Activity = Record<Use, number>

export type Reason = 'chrome' | 'signin' | 'missing' | 'broken' | 'slow' | 'other'
export interface Answer { id: string; created_at: string; reason: Reason; comment: string | null; version: string | null }
export interface Feedback { counts: Partial<Record<Reason, number>>; rows: Answer[] }

/** The server never sends more than this many. */
export const MAX_USERS = 300
export const MAX_PAYMENTS = 200
export const MAX_FEEDBACK = 300

// ─── Lists that are kept while the panel is open ─────────────────────────────

const FRESH_MS = 20_000

export class Source<T> {
  data: T | null = null
  at = 0                                   // when `data` was loaded
  problem: Problem | null = null           // why the last try failed
  busy = false
  private asking: Promise<void> | null = null
  private turn = 0

  constructor(private readonly ask: () => Promise<T>) {}

  /** Asks again unless the answer is only seconds old. Never throws: see `problem`. */
  load(force = false): Promise<void> {
    if (!force && this.data !== null && !this.problem && Date.now() - this.at < FRESH_MS) return Promise.resolve()
    if (!force && this.asking) return this.asking
    const turn = ++this.turn
    this.busy = true
    const job = this.ask().then(
      data => { if (turn === this.turn) { this.data = data; this.at = Date.now(); this.problem = null } },
      e    => { if (turn === this.turn) this.problem = toProblem(e) },
    ).then(() => {
      if (turn === this.turn) { this.busy = false; this.asking = null }
      else if (this.asking) return this.asking                             // asked again meanwhile: only the newest answer counts, so wait for it
    })
    return (this.asking = job)
  }

  /** The next load asks the server, but until then the old answer stays on the screen. */
  stale(): void { this.at = 0 }
  clear(): void { this.data = null; this.at = 0; this.problem = null; this.turn++; this.asking = null; this.busy = false }
}

const oldDatabase = <T>(fallback: T) => (e: unknown): T => { if (e instanceof Problem && e.kind === 'old-database') return fallback; throw e }

/** A database without the Premium switch works as before it: with trial and plans. */
export const premium  = new Source<boolean>(() => rpc<boolean>('premium_on').catch(oldDatabase(true)))
export const settings = new Source<Setting[]>(async () => {
  const rows = await rpc<Setting[]>('admin_get_settings')
  const sw = rows.find(r => r.key === 'premium_enabled')
  premium.data = !sw || sw.value === 'true'; premium.at = Date.now(); premium.problem = null
  return rows
})
export const renewals = new Source<number>(() => rpc<number>('admin_running_renewals').catch(oldDatabase(0)))
export const freeList = new Source<FreeEmail[]>(() => rpc<FreeEmail[]>('admin_list_free_emails'))
export const users    = new Source<User[]>(() => findUsers(''))
/** How many people use it, counted over everyone. False when the database does not know it yet. */
export const activity = new Source<Activity | false>(() => rpc<Activity | false>('admin_activity').catch(oldDatabase<Activity | false>(false)))
export const payments = new Source<Payment[]>(() => rpc<Payment[]>('admin_list_payments'))

/** Why people removed Startnook. False when the database does not know it yet. */
export const feedback = new Source<Feedback | false>(() => rpc<Feedback | false>('admin_feedback').catch(oldDatabase<Feedback | false>(false)))

export const premiumOn = (): boolean => premium.data !== false
export const setting = (key: string): Setting | undefined => settings.data?.find(r => r.key === key)
export const forgetAll = (): void => [premium, settings, renewals, freeList, users, activity, payments, feedback].forEach(s => s.clear())

// ─── Questions and actions ───────────────────────────────────────────────────

export const isAdmin = (): Promise<boolean> => rpc<boolean>('is_admin').then(v => v === true)
export async function findUsers(text: string, use: Use | 'all' = 'all'): Promise<User[]> {
  try { return await rpc<User[]>('admin_list_people', { p_search: text, p_use: use }) }
  catch (e) { if (!(e instanceof Problem && e.kind === 'old-database')) throw e }
  return rpc<User[]>('admin_list_users', { p_search: text })
}

export async function saveSetting(row: Setting, value: string): Promise<void> {
  await rpc('admin_set_setting', { p_scope: row.scope, p_key: row.key, p_value: value }, true)
  row.value = value
  account.forget()                         // your own open tabs ask again instead of using the answer of a minute ago
  if (row.key === 'premium_enabled') {     // everyone's status changes with it
    premium.data = value === 'true'; premium.at = Date.now()
    users.stale(); renewals.stale()
  }
}

export async function saveFreeEmail(email: string, note: string): Promise<void> {
  await rpc('admin_add_free_email', { p_email: email, p_note: note }, true)
  freeList.stale(); users.stale()
}

export async function removeFreeEmail(email: string): Promise<void> {
  await rpc('admin_remove_free_email', { p_email: email }, true)
  freeList.stale(); users.stale()
}

/** Counted from the end of the time they have, or from now if that is over. A negative number takes time away. */
export async function giveTime(user: string, days: number, kind: 'trial' | 'paid'): Promise<void> {
  await rpc('admin_extend_access', { p_user: user, p_days: days, p_kind: kind }, true)
  users.stale()
}
