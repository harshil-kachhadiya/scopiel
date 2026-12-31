/** One person: a panel at the side, with everything about them and what the admin can give them. */
import { ArrowRight, CreditCard, Gift, Info, TriangleAlert, X } from 'lucide'
import { findUsers, freeList, giveTime, premium, premiumOn, saveFreeEmail, type User } from './api'
import { change, ending, hasRecord, lastUsed, renewsItself, until, useOf, type Kind } from './people'
import { panel } from './page'
import { askRemoveFree } from './free'
import { showPayments } from './payments'
import { adminBadge, ago, ask, avatar, chip, copy, copyButton, count, date, html, icon, nameOf, note, num, openDialog, planName, redraw, toast, working, type Safe } from './ui'

const QUICK = [7, 30, 90, 365]

export function openUser(first: User): void {
  let u = first, busy = false, problem = ''
  const form = { kind: (first.status === 'paid' ? 'paid' : 'trial') as Kind, take: false, days: '30' }
  const mail = u.email.toLowerCase()
  const listed = () => freeList.data?.find(f => f.email === mail)
  const days = (): number | null => /^\d{1,4}$/.test(form.days.trim()) && +form.days >= 1 && +form.days <= 3650 ? +form.days * (form.take ? -1 : 1) : null

  /** What the button will do, in words, before it is pressed. */
  function preview(): { text: Safe; ok: boolean; ends: boolean } {
    const n = days()
    if (n === null) return { ok: false, ends: false, text: html`<p class="field-error">Enter 1 to 3,650 days.</p>` }
    const c = change(u, form.kind, n), word = form.kind === 'trial' ? 'Trial' : 'Paid time'
    if (c.nothing) return { ok: false, ends: false, text: html`<p class="give__plain">There is no ${form.kind === 'trial' ? 'trial' : 'paid'} time left to take away.</p>` }
    const ends = c.status === 'expired' && u.status !== 'expired', over = c.to <= Date.now()
    return { ok: true, ends, text: html`
      <p class="give__dates"><span>${word} ends</span><span class="give__from">${until(c.before)}</span>${icon(ArrowRight, 15, 2.2)}<strong>${over ? 'now' : date(c.to)}</strong></p>
      ${ends ? html`<p class="give__plain is-bad">Their access ends at once and they see the payment screen.</p>`
        : u.status === 'lifetime' ? html`<p class="give__plain">They are free for life, so this counts only if you take them off the Free access list.</p>`
        : form.kind === 'trial' && c.status === 'paid' ? html`<p class="give__plain">They have paid time, so the trial makes no difference right now.</p>`
        : form.kind === 'paid' && !form.take && u.status === 'trial' ? html`<p class="give__plain">Paid time counts from today, also while the trial runs.</p>`
        : u.status === 'expired' && c.status !== 'expired' ? html`<p class="give__plain is-ok">They can use Startnook again at once.</p>` : ''}` }
  }

  function give(): Safe {
    if (!hasRecord(u)) return note('info', html`<p>This account has no row in the table <code>subscriptions</code>, so it cannot be given time. Running <code>08_billing_admin.sql</code> again, and then 10 and 11, adds the missing rows.</p>`, Info)
    const p = preview(), n = days()
    const label = n === null ? (form.take ? 'Take days away' : 'Give days') : `${form.take ? 'Take away' : 'Give'} ${count(Math.abs(n), 'day')}`
    return html`<form class="give" data-give novalidate>
      <fieldset class="seg"><legend class="sr-only">Which time</legend>
        ${([['trial', 'Trial time'], ['paid', 'Paid time']] as [Kind, string][]).map(([v, l]) => html`<label class="seg__opt"><input type="radio" name="kind" value="${v}" data-f="k-${v}"${form.kind === v ? html` checked` : ''}><span>${l}</span></label>`)}</fieldset>
      <fieldset class="seg"><legend class="sr-only">Give or take away</legend>
        ${([['', 'Give'], ['1', 'Take away']] as const).map(([v, l]) => html`<label class="seg__opt"><input type="radio" name="take" value="${v}" data-f="t-${v}"${form.take === !!v ? html` checked` : ''}><span>${l}</span></label>`)}</fieldset>
      <div class="give__days"><label class="label" for="give-days">Days</label>
        <div class="box box--short"><input class="box__in" id="give-days" type="text" inputmode="numeric" autocomplete="off" maxlength="4" value="${form.days}" data-f="days" aria-describedby="give-out" aria-invalid="${String(n === null)}"></div>
        <div class="quick" role="group" aria-label="Often used">${QUICK.map(d => html`<button class="tab" type="button" data-act="quick" data-days="${d}" data-f="d-${d}" aria-pressed="${String(form.days.trim() === String(d))}" aria-label="${count(d, 'day')}">${d}</button>`)}</div></div>
      <div class="give__out" id="give-out" aria-live="polite">${p.text}</div>
      <p class="field-error" role="alert"${problem ? '' : html` hidden`}>${problem}</p>
      <button class="btn ${form.take ? 'btn--bad' : 'btn--main'} btn--wide${busy ? ' is-busy' : ''}" type="submit" data-f="give"${p.ok && !busy ? '' : html` aria-disabled="true"`}>${label}</button>
    </form>`
  }

  function free(): Safe {
    const row = listed()
    if (row) return html`<p class="muted">On the Free access list since ${date(row.created_at)}${row.note ? html`: “${row.note}”` : ''}. ${premiumOn() ? 'They never see a trial or a price.' : 'It counts again when Premium is on.'}</p><button class="btn" type="button" data-act="unfree" data-f="unfree">Remove from the list</button>`
    return html`<p class="muted">Puts them on the Free access list. They never see a trial, a price or the payment screen.</p>
      <button class="btn" type="button" data-act="free" data-f="free">${icon(Gift, 16)}Make free for life</button>`
  }

  const view = (id: string): Safe => {
    const on = premiumOn(), use = useOf(u), end = ending(u), [plan] = planName(u.plan ?? 'trial')
    return html`
      <header class="side-head"><h2 class="sr-only" id="${id}-title">${nameOf(u)}</h2>${avatar(nameOf(u), true)}
        <div class="side-head__who"><p class="side-head__name"><bdi>${nameOf(u)}</bdi></p><p class="side-head__mail"><span>${u.email}</span>${copyButton(u.email, 'Email', 'copy-mail')}</p></div>
        <button class="icon-btn" type="button" data-close data-f="close" aria-label="Close" autofocus>${icon(X, 20)}</button></header>
      <div class="side-body">
        ${(on || use || u.is_admin) && html`<div class="side-chips">${use && chip(use)}${on && chip(u.status)}${u.is_admin && adminBadge()}</div>`}
        <dl class="info">
          <div><dt>Joined</dt><dd>${date(u.created_at)}${ago(u.created_at) !== date(u.created_at) ? html`<small>${ago(u.created_at)}</small>` : ''}</dd></div>
          ${use && html`<div><dt>Last used</dt><dd>${u.last_seen_at ? date(u.last_seen_at) : 'Never'}${u.last_seen_at && lastUsed(u) !== date(u.last_seen_at) ? html`<small>${lastUsed(u)}</small>` : ''}</dd></div>`}
          ${on && html`
          <div><dt>${renewsItself(u) ? 'Next renewal' : 'Access ends'}</dt><dd>${end.at ? date(end.at) : 'Never'}${end.at ? html`<small class="${end.soon ? 'is-soon' : ''}">${!renewsItself(u) ? end.words : end.soon ? 'Late' : ''}</small>` : ''}</dd></div>
          <div><dt>Free trial</dt><dd>${!u.trial_ends_at ? 'None' : Date.parse(u.trial_ends_at) > Date.now() ? `Until ${date(u.trial_ends_at)}` : `Ended ${date(u.trial_ends_at)}`}</dd></div>
          <div><dt>Paid time</dt><dd>${!u.paid_until ? 'None' : Date.parse(u.paid_until) > Date.now() ? `Until ${date(u.paid_until)}` : `Ended ${date(u.paid_until)}`}${u.paid_until && u.plan !== 'trial' ? html`<small>${plan}</small>` : ''}</dd></div>
          <div><dt>Payments</dt><dd>${num(u.paid_count)}${u.paid_count > 0 ? html`<button class="link" type="button" data-act="pays" data-f="pays">${icon(CreditCard, 14)}Show them</button>` : ''}</dd></div>`}
        </dl>
        ${renewsItself(u) && note('info', html`<p>Automatic renewal is on. If a charge fails, they keep their access for 4 more days while Razorpay tries again.</p>`, Info)}
        ${on && html`<section class="side-part"><h3>Give time</h3>${give()}</section>`}
        <section class="side-part"><h3>Free for life</h3>${free()}</section>
        ${premium.data === false && html`<p class="muted side-foot">Premium is off, so everyone is free right now. Status, end date, payments and extra time come back when you switch it on.</p>`}
      </div>`
  }

  let id = ''
  const d = openDialog('dialog--side', i => { id = i; return html`<div class="side-in" data-side>${view(i)}</div>` }, () => busy)
  const box = d.el.querySelector<HTMLElement>('[data-side]')!
  const draw = (): void => { if (d.el.isConnected) redraw(box, view(id)) }
  void freeList.load().then(draw)

  /** The person as the database has them now. */
  async function again(): Promise<boolean> {
    void panel.refresh()
    try { const now = (await findUsers(u.email)).find(x => x.id === u.id); if (now) u = now; return !!now } catch { return false } finally { await freeList.load(); draw() }
  }

  async function submit(): Promise<void> {
    const n = days(), p = preview()
    if (busy || n === null || !p.ok) { box.querySelector<HTMLElement>('#give-days')?.focus(); return }
    const kind = form.kind, name = nameOf(u)
    if (p.ends) {
      const yes = await ask({ icon: TriangleAlert, bad: true, title: `End the access of ${name}?`, yes: `Take away ${count(-n, 'day')}`,
        body: html`<p>Their ${kind === 'trial' ? 'trial' : 'paid time'} is over at once. From the next new tab on they see the payment screen. Notes are not deleted.</p>` })
      if (!yes) return
    }
    busy = true; problem = ''; draw()
    try {
      await giveTime(u.id, n, kind)
      busy = false
      const known = await again(), end = kind === 'trial' ? u.trial_ends_at : u.paid_until
      toast(`${n > 0 ? 'Gave' : 'Took away'} ${count(Math.abs(n), kind === 'trial' ? 'trial day' : 'paid day')}.${known && end && Date.parse(end) > Date.now() ? ` New end: ${date(end)}.` : ''}`)
    } catch (e) { busy = false; problem = e instanceof Error ? e.message : 'Something went wrong.'; draw() }
  }

  box.addEventListener('submit', e => { e.preventDefault(); void submit() })
  box.addEventListener('input', e => {
    const el = e.target as HTMLInputElement
    if (el.id === 'give-days') form.days = el.value
    else if (el.name === 'kind') form.kind = el.value as Kind
    else if (el.name === 'take') form.take = !!el.value
    else return
    problem = ''; draw()
  })
  box.addEventListener('click', async e => {
    const el = (e.target as Element).closest<HTMLButtonElement>('[data-act]')
    if (!el || el.getAttribute('aria-disabled')) return
    const act = el.dataset.act
    if (act === 'quick') { form.days = el.dataset.days!; problem = ''; draw() }
    if (act === 'copy') void copy(el.dataset.text!, el.dataset.what!)
    if (act === 'pays') { d.close(); await d.closed; showPayments('all', u.email) }
    if (act === 'unfree') { if (await askRemoveFree(u.email)) await again() }
    if (act === 'free') {
      const paying = renewsItself(u)
      const yes = await ask({ icon: Gift, title: `Make ${nameOf(u)} free for life?`, yes: 'Make free for life',
        body: html`<p>${u.email} goes on the Free access list. ${premiumOn() ? 'They never see a trial, a price or the payment screen.' : 'They stay free when you switch Premium on.'} You can take them off the list again.</p>${paying ? note('warn', html`<p><strong>Their automatic renewal goes on.</strong> Razorpay keeps charging them until you cancel it there.</p>`) : ''}`,
        run: () => saveFreeEmail(u.email, '') })
      if (!yes) return
      working(el, true); await again(); working(el, false)
      toast(`${nameOf(u)} is free for life`)
    }
  })
}
