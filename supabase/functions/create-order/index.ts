import { Refused, RazorpayError, RUNNING, checkOpen, closeLink, db, forUser, json, keyId, must, razorpay, stopRenewal } from '../_shared/payments.ts'
import type { Plan } from '../_shared/payments.ts'

// Opens a Razorpay payment page for the SIGNED-IN user.   body: { plan: 'monthly' | 'annual', renew?: boolean }
//   renew false  one payment for one month or year (a "payment link")
//   renew true   the same, and Razorpay charges again by itself every month or year (a "subscription": cards, UPI AutoPay)
// Answers { payment_link_url, renewal }, or { paid: true } when an earlier payment turned out to have arrived.
// Prices come from admin_settings.
// Deploy:  supabase functions deploy create-order      secrets: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET
const NAME = { monthly: 'Startnook Monthly', annual: 'Startnook Yearly' }
const DAY = 86_400_000

Deno.serve(forUser(async (user, body) => {
  const plan = body.plan as Plan
  if (plan !== 'monthly' && plan !== 'annual') throw new Refused('Choose a plan first.')

  const rows = must(await db.from('admin_settings').select('key, value').in('key', ['price_monthly_inr', 'price_annual_inr', 'renewal_enabled'])) as { key: string; value: string }[]
  const settings = Object.fromEntries(rows.map(r => [r.key, r.value]))
  const amount = parseInt(settings[plan === 'monthly' ? 'price_monthly_inr' : 'price_annual_inr'] ?? '', 10) * 100
  if (!(amount >= 100)) throw new Refused('The price is not set yet.', 500)
  const renew = body.renew === true && settings.renewal_enabled === 'true'

  const access = must(await db.rpc('access_for', { uid: user.id })) as { status: string }
  if (access.status === 'lifetime') throw new Refused('You have free access for life. There is nothing to pay.')

  // Nobody pays twice: first see whether something opened earlier was paid
  const open = await checkOpen(user.id)
  if (open.applied) return json({ paid: true })
  if (open.renewals.some(r => r.status === 'authenticated' || r.status === 'active')) throw new Refused('Automatic renewal is already on. There is nothing to pay now.', 409)

  // The same page, opened a while ago: use it again. Anything else that is open gets closed.
  const usable = (x: { plan: Plan; amount_paise: number; url: string | null; created_at: string }): boolean =>
    x.plan === plan && x.amount_paise === amount && !!x.url && Date.now() - Date.parse(x.created_at) < DAY / 2
  const again = renew ? open.renewals.find(r => r.status === 'created' && usable(r)) : open.links.find(usable)
  if (again) return json({ payment_link_url: again.url, renewal: renew })

  if (await madeLastHour('payments', user.id) + await madeLastHour('renewals', user.id) >= 10) throw new Refused('That was a lot of payment pages. Please wait an hour, or finish the one you opened.', 429)

  await Promise.all(open.links.map(l => closeLink(l.gateway_ref)))
  for (const r of open.renewals) {
    try {
      await stopRenewal(r.id)
    } catch (e) {
      if (!RUNNING.includes(r.status)) continue
      console.error('[create-order]', e)
      throw new Refused('Your earlier automatic payment could not be stopped, so nothing new was started. Please try again in a minute.', 502)
    }
  }

  const page = (renew ? await automatic(user.id, plan, amount) : null) ?? await once(user, plan, amount)
  return json(page)
}))

interface Page { payment_link_url: string; renewal: boolean }
const expireBy = (): number => Math.floor((Date.now() + DAY) / 1000)
const readable = (e: unknown): unknown => e instanceof RazorpayError ? new Refused(`The payment service said: ${e.message}`, 502) : e

async function madeLastHour(table: string, user: string): Promise<number> {
  const answer = await db.from(table).select('id', { count: 'exact', head: true }).eq('user_id', user).gte('created_at', new Date(Date.now() - 3_600_000).toISOString())
  must(answer)
  return answer.count ?? 0
}

/** One payment for one month or year. */
async function once(user: { id: string; email?: string }, plan: Plan, amount: number): Promise<Page> {
  const link = await razorpay<{ id: string; short_url: string }>('payment_links', {
    amount, currency: 'INR', description: NAME[plan], expire_by: expireBy(),
    customer: { email: user.email }, notify: { email: true, sms: false }, reminder_enable: false, notes: { user_id: user.id, plan },
    callback_url: 'https://startnook.extention.in/paid.html', callback_method: 'get',
  }).catch(e => { throw readable(e) })
  const { error } = await db.from('payments').insert({ user_id: user.id, gateway: 'razorpay', gateway_ref: link.id, plan, amount_paise: amount, currency: 'INR', status: 'pending', url: link.short_url })
  if (error) {                                                     // never open a page whose payment we could not recognise
    await razorpay(`payment_links/${link.id}/cancel`, {}).catch(() => {})
    throw new Error(`Database: ${error.message}`)
  }
  return { payment_link_url: link.short_url, renewal: false }
}

/** The same, renewed by itself. Null: Subscriptions is not switched on for this Razorpay account. */
async function automatic(user: string, plan: Plan, amount: number): Promise<Page | null> {
  try {
    const sub = await razorpay<{ id: string; short_url: string }>('subscriptions', {
      plan_id: await planId(plan, amount), total_count: plan === 'monthly' ? 120 : 10, quantity: 1,
      expire_by: expireBy(), customer_notify: 1, notes: { user_id: user, plan },
    })
    const { error } = await db.from('renewals').insert({ id: sub.id, user_id: user, plan, amount_paise: amount, url: sub.short_url })
    if (error) {
      await razorpay(`subscriptions/${sub.id}/cancel`, { cancel_at_cycle_end: 0 }).catch(() => {})
      throw new Error(`Database: ${error.message}`)
    }
    return { payment_link_url: sub.short_url, renewal: true }
  } catch (e) {
    if (!(e instanceof RazorpayError) || !(e.status === 404 || /not found on the server|not enabled/i.test(e.message))) throw readable(e)
    console.error('[create-order] Subscriptions is not available on this Razorpay account:', e.message)
    return null
  }
}

/** Razorpay's plan for this price: made once, then found in razorpay_plans. A changed price gets a new one. */
async function planId(plan: Plan, amount: number): Promise<string> {
  const known = must(await db.from('razorpay_plans').select('plan_id').eq('key_id', keyId()).eq('plan', plan).eq('amount_paise', amount).maybeSingle()) as { plan_id: string } | null
  if (known) return known.plan_id
  const made = await razorpay<{ id: string }>('plans', { period: plan === 'monthly' ? 'monthly' : 'yearly', interval: 1, item: { name: NAME[plan], amount, currency: 'INR' } })
  must(await db.from('razorpay_plans').upsert({ key_id: keyId(), plan, amount_paise: amount, plan_id: made.id }, { onConflict: 'key_id,plan,amount_paise' }))
  return made.id
}
