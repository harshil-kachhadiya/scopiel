import { ArrowRight, CircleAlert, CreditCard, KeyRound, Hourglass, Sparkles, SunMedium, Users as UsersIcon, X } from 'lucide'
import type { IconNode } from 'lucide'
import { MAX_PAYMENTS, MAX_USERS, activity, freeList, payments, premium, premiumOn, renewals, setting, settings, users, type Activity, type Payment, type Use, type User } from './api'
import { ending } from './people'
import { panel, type Page } from './page'
import { premiumCard, renewalWarning } from './premium'
import { received, showPayments } from './payments'
import { showUsers } from './users'
import { openUser } from './user'
import { ago, avatar, chip, count, dayDiff, empty, html, icon, loadingRows, money, nameOf, num, when, type Safe } from './ui'

const DAYS = 30
const recent = (v: string, days: number): boolean => dayDiff(v) > -days
const endingSoon = (all: User[]): User[] => all.filter(u => u.status === 'trial' && ending(u).soon)

// ─── Numbers ─────────────────────────────────────────────────────────────────

const tile = (label: string, value: string, sub: string, cls = ''): Safe => html`<div class="tile ${cls}"><span class="tile__label">${label}</span><strong class="tile__value">${value}</strong><span class="tile__sub">${sub}</span></div>`
const ghostTile = (label: string): Safe => html`<div class="tile"><span class="tile__label">${label}</span><i class="ghost ghost--big"></i><i class="ghost ghost--text"></i></div>`
const noTile = (label: string): Safe => tile(label, '—', 'Could not be loaded')

function tiles(): Safe {
  const on = premiumOn(), all = users.data, full = (all?.length ?? 0) >= MAX_USERS, among = full ? ` of the ${MAX_USERS} newest` : ''
  const from = <T>(s: { data: T | null; problem: unknown }, label: string, ok: (d: T) => Safe): Safe => s.data !== null ? ok(s.data) : s.problem ? noTile(label) : ghostTile(label)
  return html`<div class="tiles">
    ${from(users, 'Users', d => { const n = d.filter(u => recent(u.created_at, 7)).length; return tile('Users', full ? `${MAX_USERS}+` : num(d.length), n >= MAX_USERS ? `${MAX_USERS} or more new in 7 days` : `${num(n)} new in the last 7 days`) })}
    ${on ? [from(users, 'On trial', d => tile('On trial', num(d.filter(u => u.status === 'trial').length), `${num(endingSoon(d).length)} end within 7 days${among}`)),
            from(users, 'Paying', d => tile('Paying', num(d.filter(u => u.status === 'paid').length), `with paid time left${among}`))]
         : from(freeList, 'Free access list', d => tile('Free access list', num(d.length), 'counts when Premium is on'))}
    ${from(payments, 'Received', d => { const n = d.filter(p => p.status === 'paid').length; return tile('Received', received(d), d.length >= MAX_PAYMENTS ? `in the last ${MAX_PAYMENTS} payments` : `from ${count(n, 'payment')}`) })}</div>`
}

// ─── Who uses it ─────────────────────────────────────────────────────────────

const USES: [Use, string, string][] = [['active', 'Active', 'used in the last 7 days'], ['quiet', 'Quiet', 'last used 8 to 30 days ago'], ['away', 'Not using', 'not used for over 30 days']]
function inUse(a: Activity): Safe {
  const sum = a.active + a.quiet + a.away, part = (n: number): number => sum ? n / sum * 100 : 0
  return html`<section class="card" aria-label="Who uses Startnook" data-key="uses"><div class="card__head"><h2>Who uses Startnook</h2><p><strong>${num(Math.round(part(a.active)))}%</strong> active this week</p></div>
    <div class="share" aria-hidden="true">${USES.map(([id]) => a[id] > 0 && html`<i class="share__${id}" data-key="${id}" style="flex-grow:${a[id]}"></i>`)}</div>
    <div class="uses">${USES.map(([id, label, text]) => html`<button class="uses__one" type="button" data-act="use" data-use="${id}" data-f="use-${id}"><span class="uses__label"><i class="share__${id}" aria-hidden="true"></i>${label}</span><strong>${num(a[id])}</strong><small>${text}</small></button>`)}</div></section>`
}

// ─── New users per day ───────────────────────────────────────────────────────

interface Day { at: number; n: number }
function perDay(all: User[]): Day[] {
  const start = new Date(); start.setHours(0, 0, 0, 0)
  // The server sends only the newest accounts. A day of which some are missing would look too low, so it is left out.
  const whole = all.length >= MAX_USERS ? -Math.max(...all.map(u => -dayDiff(u.created_at))) + 1 : -Infinity
  const days = Array.from({ length: DAYS }, (_, i) => i - DAYS + 1).filter(d => d >= whole || d === 0)
  const n = new Map<number, number>()
  for (const u of all) { const d = dayDiff(u.created_at); n.set(d, (n.get(d) ?? 0) + 1) }
  return days.map(d => ({ at: new Date(start).setDate(start.getDate() + d), n: n.get(d) ?? 0 }))
}
const short = (t: number): string => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })

function chart(all: User[]): Safe {
  const days = perDay(all), most = Math.max(...days.map(d => d.n)), sum = days.reduce((a, d) => a + d.n, 0)
  const step = [1, 2, 5].flatMap(b => [1, 10, 100].map(m => b * m)).sort((a, b) => a - b).find(s => s * 3 >= most) ?? most, top = step * Math.max(1, Math.ceil(most / step))
  const span = `the last ${count(days.length, 'day')}`, marks = [0, Math.floor((days.length - 1) / 2), days.length - 1]
  if (!sum) return html`<div class="card__head"><h2>New users</h2></div>${empty(UsersIcon, 'No new users', html`Nobody joined in ${span}.`)}`
  return html`<div class="card__head"><h2>New users</h2><p><strong>${num(sum)}</strong> in ${span}</p></div>
    <div class="chart" tabindex="0" role="group" data-chart data-f="chart" aria-label="New users per day in ${span}. ${num(sum)} in total, at most ${num(most)} a day. Left and right arrow keys go through the days.">
      <div class="chart__grid" aria-hidden="true">${Array.from({ length: top / step + 1 }, (_, i) => html`<span style="bottom:${(i * step / top) * 100}%"><b>${num(i * step)}</b></span>`)}</div>
      <div class="chart__bars" aria-hidden="true">${days.map((d, i) => html`<span class="bar" data-i="${i}" data-tip="${num(d.n)}" data-day="${i === days.length - 1 ? 'Today' : short(d.at)}"><i style="height:${(d.n / top) * 100}%"></i></span>`)}</div>
      <div class="chart__days" aria-hidden="true">${[...new Set(marks)].map(i => html`<span style="left:${((i + .5) / days.length) * 100}%">${i === days.length - 1 ? 'Today' : short(days[i].at)}</span>`)}</div>
      <div class="chart__tip" data-key="tip" role="status"></div>
    </div>`
}

// ─── What needs a look ───────────────────────────────────────────────────────

function todo(): Safe {
  const items: [IconNode, 'warn' | 'bad' | 'info', Safe, string, string][] = []
  const on = premiumOn(), list = users.data ?? [], pay = payments.data ?? []
  if (setting('otp_bypass_enabled')?.value === 'true') items.push(setting('otp_bypass_code')?.value
    ? [KeyRound, 'warn', html`<strong>The access code is on.</strong> Switch it off when nobody needs it.`, 'code', 'Open']
    : [KeyRound, 'warn', html`<strong>The access code is on, but there is no code.</strong> Nobody can use it.`, 'code', 'Open'])
  const soon = on ? endingSoon(list).length : 0
  if (soon) items.push([Hourglass, 'info', html`<strong>${count(soon, 'trial')} ${soon === 1 ? 'ends' : 'end'} within 7 days.</strong>`, 'trials', 'Show'])
  const failed = pay.filter(p => p.status === 'failed' && recent(p.created_at, 7)).length, waiting = pay.filter(p => p.status === 'pending' && recent(p.created_at, 7)).length
  if (failed) items.push([X, 'bad', html`<strong>${count(failed, 'payment')} failed</strong> in the last 7 days.`, 'failed', 'Show'])
  if (waiting) items.push([CreditCard, 'info', html`<strong>${count(waiting, 'payment')} not finished</strong> in the last 7 days.`, 'pending', 'Show'])
  const asked = [users, payments, settings].filter(s => s.data === null)
  if (asked.length && !items.length) return asked.some(s => s.problem) ? empty(CircleAlert, 'This could not be checked', 'Refresh to try again.') : loadingRows(3)
  if (!items.length) return renewalWarning() ? empty(SunMedium, 'Nothing else', 'Only the automatic renewals above need you.') : empty(SunMedium, 'All good', 'Nothing needs your attention.')
  return html`<ul class="todo">${items.map(([node, tone, text, act, label]) => html`<li data-key="todo-${act}"><span class="todo__icon todo__icon--${tone}">${icon(node, 17)}</span><p>${text}</p><button class="link" type="button" data-act="${act}" data-f="todo-${act}">${label}</button></li>`)}</ul>`
}

// ─── The newest people and payments ──────────────────────────────────────────

const lastUsers = (all: User[]): Safe => !all.length ? empty(UsersIcon, 'No users yet', 'Everyone who signs in to Startnook appears here.')
  : html`<ul class="mini">${all.slice(0, 5).map(u => html`<li data-key="${u.id}">${avatar(nameOf(u))}<div class="who__text"><button class="who__name" type="button" data-act="user" data-id="${u.id}" data-f="ou-${u.id}" aria-haspopup="dialog"><bdi>${nameOf(u)}</bdi></button><span class="who__mail" title="${u.email}">${u.email}</span></div><span class="mini__end">${ago(u.created_at)}</span></li>`)}</ul>`
const lastPayments = (all: Payment[]): Safe => !all.length ? empty(Sparkles, 'No payments yet', premiumOn() ? 'A payment appears here as soon as somebody chooses a plan.' : 'Premium is off, so nobody is asked to pay.')
  : html`<ul class="mini">${all.slice(0, 5).map(p => html`<li data-key="${p.id}"><div class="who__text"><span class="mini__money">${money(p.amount_paise, p.currency)}</span><span class="who__mail" title="${p.email}">${p.email}</span></div>${chip(p.status)}<span class="mini__end">${ago(p.paid_at ?? p.created_at)}</span></li>`)}</ul>`

const all = (label: string, act: string): Safe => html`<button class="link" type="button" data-act="${act}" data-f="all-${act}">${label}${icon(ArrowRight, 14, 2.2)}</button>`

export const overviewPage: Page = {
  title: 'Overview',
  about: 'How Startnook is doing right now.',
  sources: () => [premium, settings, users, activity, payments, freeList, ...(premiumOn() ? [] : [renewals])],

  draw: () => html`
    ${premium.data === null && !settings.data ? html`<div class="hero hero--wait"></div>`
      : premiumCard(html`<button class="btn btn--glass" type="button" data-act="settings" data-f="settings">Premium settings${icon(ArrowRight, 16)}</button>`, html`<h2>Premium is ${premiumOn() ? 'on' : 'off'}</h2>`)}
    ${renewalWarning()}
    ${tiles()}
    ${activity.data && inUse(activity.data)}
    <div class="halves halves--wide">
      <section class="card" aria-label="New users">${users.data ? chart(users.data) : html`<div class="card__head"><h2>New users</h2></div>${when(users, chart, html`<div class="ghost ghost--chart" role="status"><span class="sr-only">Loading</span></div>`)}`}</section>
      <section class="card" aria-label="Needs a look"><div class="card__head"><h2>Needs a look</h2></div>${todo()}</section>
    </div>
    <div class="halves">
      <section class="card" aria-label="Newest users"><div class="card__head"><h2>Newest users</h2>${all('All users', 'users')}</div>${when(users, lastUsers, loadingRows(5))}</section>
      <section class="card" aria-label="Latest payments"><div class="card__head"><h2>Latest payments</h2>${all('All payments', 'payments')}</div>${when(payments, lastPayments, loadingRows(5))}</section>
    </div>`,

  bind(body) {
    // Days of the chart: with the mouse, or with the arrow keys
    const show = (chart: HTMLElement, bar: HTMLElement | null): void => {
      chart.querySelector('.bar.is-on')?.classList.remove('is-on')
      const tip = chart.querySelector<HTMLElement>('.chart__tip')!
      tip.classList.toggle('is-on', !!bar)
      if (!bar) return
      bar.classList.add('is-on')
      const n = document.createElement('strong'); n.textContent = bar.dataset.tip!
      tip.replaceChildren(n, ` new · ${bar.dataset.day}`)
      const half = tip.offsetWidth / 2, x = bar.offsetLeft + bar.offsetWidth / 2 + (bar.parentElement as HTMLElement).offsetLeft
      tip.style.left = `${Math.min(Math.max(x, half), chart.clientWidth - half)}px`
    }
    body.addEventListener('pointerover', e => { const chart = (e.target as Element).closest<HTMLElement>('[data-chart]'); if (chart) show(chart, (e.target as Element).closest<HTMLElement>('.bar')) })
    body.addEventListener('pointerout', e => { const chart = (e.target as Element).closest<HTMLElement>('[data-chart]'); if (chart && !chart.contains(e.relatedTarget as Node | null)) show(chart, null) })
    body.addEventListener('focusout', e => { const chart = (e.target as HTMLElement).closest<HTMLElement>('[data-chart]'); if (chart) show(chart, null) })
    body.addEventListener('keydown', e => {
      const chart = e.target as HTMLElement
      if (!('chart' in chart.dataset) || !/^(Arrow(Left|Right)|Home|End|Escape)$/.test(e.key)) return
      e.preventDefault()
      if (e.key === 'Escape') { show(chart, null); return }
      const bars = [...chart.querySelectorAll<HTMLElement>('.bar')], now = bars.findIndex(b => b.classList.contains('is-on'))
      const to = e.key === 'Home' ? 0 : e.key === 'End' ? bars.length - 1 : now < 0 ? bars.length - 1 : now + (e.key === 'ArrowLeft' ? -1 : 1)
      show(chart, bars[Math.min(Math.max(to, 0), bars.length - 1)])
    })
  },

  acts: {
    settings: () => panel.go('settings'),
    code:     () => panel.go('settings'),
    users:    () => showUsers('all', 'new'),
    payments: () => showPayments('all'),
    use:      el => showUsers('all', el.dataset.use === 'active' ? 'seen' : 'gone', el.dataset.use as Use),
    trials:   () => showUsers('trial', 'ends'),
    failed:   () => showPayments('failed'),
    pending:  () => showPayments('pending'),
    user:     el => { const u = users.data?.find(x => x.id === el.dataset.id); if (u) openUser(u) },
  },
}
