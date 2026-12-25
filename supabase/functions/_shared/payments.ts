import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// Shared by create-order, verify-payment, cancel-renewal, razorpay-webhook and delete-account (it is uploaded together with them).
// Secrets: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET.  Database: docs/schema/10_notes_sync_renewal.sql.
//
// One rule everywhere: a message or a click is only a hint. What counts is what Razorpay answers when asked, and
// the database function apply_payment() adds the time, once per payment.

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
export const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

/** Full rights: only for what the functions themselves decide. */
export const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })

/** Stops with a message meant for the person. */
export class Refused extends Error {
  constructor(message: string, readonly status = 400) { super(message) }
}

/** The shape every function called by the app has: POST, signed in, and a plain message when something fails. */
export function forUser(run: (user: { id: string; email?: string }, body: Record<string, unknown>) => Promise<Response>): (req: Request) => Promise<Response> {
  return async req => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
    try {
      // Who is asking comes from the login token, never from what the browser claims
      const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
      const { data: { user } } = token ? await db.auth.getUser(token) : { data: { user: null } }
      if (!user) return json({ error: 'Sign in first' }, 401)
      return await run(user, await req.json().catch(() => ({})))
    } catch (err) {
      console.error('[payments]', err)
      if (err instanceof Refused) return json({ error: err.message }, err.status)
      return json({ error: 'Something went wrong. Please try again in a minute.' }, 500)
    }
  }
}

/** Database answers carry their error along instead of throwing it: never go on as if it had worked. */
export function must<T>({ data, error }: { data: T; error: { message: string } | null }): T {
  if (error) throw new Error(`Database: ${error.message}`)
  return data
}

// ─── Razorpay ────────────────────────────────────────────────────────────────

export class RazorpayError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
  /** Razorpay does not know this number (any more), for example because it was made with the test key. */
  get unknownId(): boolean { return this.status === 404 || /does not exist/i.test(this.message) }
}

export const keyId = (): string => Deno.env.get('RAZORPAY_KEY_ID') ?? ''

export async function razorpay<T>(path: string, body?: unknown): Promise<T> {
  const secret = Deno.env.get('RAZORPAY_KEY_SECRET')
  if (!keyId() || !secret) throw new Refused('Payments are not set up yet.', 500)
  const res = await fetch(`https://api.razorpay.com/v1/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Basic ${btoa(`${keyId()}:${secret}`)}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10_000),
  })
  const answer = await res.json().catch(() => ({})) as T & { error?: { description?: string } }
  if (!res.ok) throw new RazorpayError(res.status, answer.error?.description ?? `Razorpay answered ${res.status}`)
  return answer
}

export type Plan = 'monthly' | 'annual'
export interface Link { plan: Plan; gateway_ref: string; amount_paise: number; url: string | null; created_at: string }
export interface Renewal { id: string; plan: Plan; status: string; amount_paise: number; url: string | null; created_at: string }

export const RUNNING = ['authenticated', 'active', 'pending']            // Razorpay will charge again by itself
export const UNFINISHED = ['created', ...RUNNING, 'halted', 'paused']

/** Adds the time for one payment. True if it had not been added before. */
export async function apply(ref: string, renewal?: string, amount?: number): Promise<boolean> {
  return must(await db.rpc('apply_payment', renewal ? { p_ref: ref, p_renewal: renewal, p_amount: amount ?? null } : { p_ref: ref })) === true
}

/** Asks Razorpay about a payment link. Returns whether it is still open, and whether a payment was added just now. */
export async function checkLink(ref: string): Promise<{ open: boolean; applied: boolean }> {
  const { status } = await razorpay<{ status: string }>(`payment_links/${encodeURIComponent(ref)}`)
    .catch(e => { if (e instanceof RazorpayError && e.unknownId) return { status: 'cancelled' }; throw e })
  if (status === 'paid') return { open: false, applied: await apply(ref) }
  if (status === 'expired' || status === 'cancelled') {
    must(await db.from('payments').update({ status: 'failed' }).eq('gateway_ref', ref).eq('status', 'pending'))
    return { open: false, applied: false }
  }
  return { open: true, applied: false }
}

/** Asks Razorpay about an automatic renewal: notes its state and adds every payment that is not here yet. Null: not one of ours. */
export async function checkRenewal(id: string): Promise<{ status: string; applied: boolean } | null> {
  if (!must(await db.from('renewals').select('id').eq('id', id).maybeSingle())) return null
  const sub = await razorpay<{ status: string; paid_count?: number; charge_at?: number | null; current_end?: number | null }>(`subscriptions/${encodeURIComponent(id)}`)
    .catch(e => { if (e instanceof RazorpayError && e.unknownId) return { status: 'cancelled' } as { status: string; paid_count?: number; charge_at?: null; current_end?: null }; throw e })
  let applied = false
  const { count, error } = await db.from('payments').select('id', { count: 'exact', head: true }).eq('renewal_id', id)
  if (error) throw new Error(`Database: ${error.message}`)
  if ((sub.paid_count ?? 0) > (count ?? 0)) {
    const { items } = await razorpay<{ items: { payment_id: string | null; status: string; amount: number }[] }>(`invoices?subscription_id=${encodeURIComponent(id)}&count=100`)
    for (const i of items) if (i.status === 'paid' && i.payment_id) applied = await apply(i.payment_id, id, i.amount) || applied
  }
  const next = sub.charge_at ?? sub.current_end
  must(await db.from('renewals').update({ status: sub.status, next_charge_at: next ? new Date(next * 1000).toISOString() : null, updated_at: new Date().toISOString() }).eq('id', id))
  return { status: sub.status, applied }
}

/** Everything this person has open, each checked with Razorpay. `applied`: how many payments were added just now. */
export async function checkOpen(user: string): Promise<{ applied: number; links: Link[]; renewals: Renewal[] }> {
  const links = must(await db.from('payments').select('plan, gateway_ref, amount_paise, url, created_at').eq('user_id', user).eq('gateway', 'razorpay').eq('status', 'pending').order('created_at', { ascending: false }).limit(10)) as Link[]
  const renewals = must(await db.from('renewals').select('id, plan, status, amount_paise, url, created_at').eq('user_id', user).in('status', UNFINISHED).order('created_at', { ascending: false }).limit(10)) as Renewal[]
  const l = await Promise.all(links.map(async link => ({ link, ...await checkLink(link.gateway_ref) })))
  const r = await Promise.all(renewals.map(async renewal => ({ renewal, ...(await checkRenewal(renewal.id))! })))
  return {
    applied: [...l, ...r].filter(x => x.applied).length,
    links: l.filter(x => x.open).map(x => x.link),
    renewals: r.filter(x => UNFINISHED.includes(x.status)).map(x => ({ ...x.renewal, status: x.status })),
  }
}

/** Closes a payment page nobody needs any more, so it cannot be paid by mistake. */
export async function closeLink(ref: string): Promise<void> {
  await razorpay(`payment_links/${encodeURIComponent(ref)}/cancel`, {}).catch(() => {})       // paid or closed meanwhile: the check below finds out
  await checkLink(ref)
}

/** Ends an automatic renewal at once: nothing is charged any more. Time already paid for stays. Throws if Razorpay did not end it. */
export async function stopRenewal(id: string): Promise<void> {
  const problem = await razorpay(`subscriptions/${encodeURIComponent(id)}/cancel`, { cancel_at_cycle_end: 0 }).then(() => null, e => e as Error)
  const now = await checkRenewal(id)
  if (now && RUNNING.includes(now.status)) throw problem ?? new Error(`Razorpay still has ${id} as ${now.status}`)
}
