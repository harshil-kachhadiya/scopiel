import { CreditCard, ExternalLink, Info, Search, SearchX, X } from 'lucide'
import { MAX_PAYMENTS, payments, premium, premiumOn, renewals, type Payment } from './api'
import { panel, type Page } from './page'
import { renewalWarning } from './premium'
import { chip, count, date, dateTime, empty, html, icon, money, note, num, planName, statusName, when, type Safe } from './ui'

const STEP = 50
type Show = 'all' | 'paid' | 'pending' | 'failed'
const view = { text: '', show: 'all' as Show, rows: STEP }

export function showPayments(show: Show, text = ''): void { Object.assign(view, { text, show, rows: STEP }); panel.go('payments') }

/** One amount per currency: rupees first. Different currencies are never added together. */
export function received(rows: Payment[]): string {
  const sums = new Map<string, number>([['INR', 0]])
  for (const p of rows) if (p.status === 'paid') sums.set(p.currency, (sums.get(p.currency) ?? 0) + p.amount_paise)
  return [...sums].filter(([cur, n]) => n || cur === 'INR' && sums.size === 1).map(([cur, n]) => money(n, cur)).join(' + ')
}

const matching = (rows: Payment[]): Payment[] => { const t = view.text.trim().toLowerCase(); return t ? rows.filter(p => p.email.toLowerCase().includes(t)) : rows }

function row(p: Payment): Safe {
  const [name, auto] = planName(p.plan), at = p.paid_at ?? p.created_at
  return html`<tr role="row" data-key="${p.id}">
    <td role="cell" class="cell-mail"><span class="cut" title="${p.email}">${p.email}</span></td>
    <td role="cell" data-label="When"><time datetime="${at}" title="${dateTime(at)}">${date(at)}</time></td>
    <td role="cell" data-label="Plan"><span class="two"><span>${name}</span><small>${auto ? 'Automatic' : ''}</small></span></td>
    <td role="cell" data-label="Status">${chip(p.status)}</td>
    <td role="cell" data-label="Amount" class="cell-num cell-money">${money(p.amount_paise, p.currency)}</td></tr>`
}

function table(all: Payment[]): Safe {
  if (!all.length) return empty(CreditCard, 'No payments yet', premiumOn() ? 'A payment appears here as soon as somebody chooses a plan.' : 'Premium is off, so nobody is asked to pay.')
  const hits = matching(all), rows = view.show === 'all' ? hits : hits.filter(p => p.status === view.show)
  if (!rows.length) return empty(SearchX, 'No payments found', html`Nothing here matches${view.text.trim() ? html` “${view.text.trim()}”` : ''}${view.show !== 'all' ? html` with the status “${statusName(view.show)}”` : ''}.`, html`<button class="btn" type="button" data-act="clear" data-f="clear2">Show all payments</button>`)
  const left = rows.length - view.rows
  return html`<table class="table table--money" role="table" aria-label="Payments">
      <thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">User</th><th role="columnheader" scope="col">When</th><th role="columnheader" scope="col">Plan</th><th role="columnheader" scope="col">Status</th><th role="columnheader" scope="col" class="cell-num">Amount</th></tr></thead>
      <tbody role="rowgroup">${rows.slice(0, view.rows).map(row)}</tbody></table>
    ${left > 0 && html`<div class="more"><button class="btn" type="button" data-act="more" data-f="more">Show ${num(Math.min(STEP, left))} more</button><span>${num(view.rows)} of ${num(rows.length)}</span></div>`}`
}

function sums(all: Payment[]): Safe {
  const n = (s: string): number => all.filter(p => p.status === s).length
  const some = all.length >= MAX_PAYMENTS ? `In the last ${MAX_PAYMENTS} payments` : 'In total'
  return html`<div class="tiles tiles--three">
    <div class="tile"><span class="tile__label">Received</span><strong class="tile__value">${received(all)}</strong><span class="tile__sub">${some}</span></div>
    <div class="tile"><span class="tile__label">Paid</span><strong class="tile__value">${num(n('paid'))}</strong><span class="tile__sub">${count(all.filter(p => p.status === 'paid' && planName(p.plan)[1]).length, 'automatic renewal')}</span></div>
    <div class="tile"><span class="tile__label">Not completed</span><strong class="tile__value">${num(n('pending') + n('failed'))}</strong><span class="tile__sub">${num(n('pending'))} pending, ${num(n('failed'))} failed</span></div></div>`
}
const waitingSums = html`<div class="tiles tiles--three" aria-hidden="true">${[1, 2, 3].map(() => html`<div class="tile"><i class="ghost ghost--name"></i><i class="ghost ghost--big"></i><i class="ghost ghost--text"></i></div>`)}</div>`

const FILTERS: [Show, string][] = [['all', 'All'], ['paid', 'Paid'], ['pending', 'Pending'], ['failed', 'Failed']]

export const paymentsPage: Page = {
  title: 'Payments',
  about: `The last ${MAX_PAYMENTS} payments through Razorpay. This list is only for reading.`,
  sources: () => [premium, payments, ...(premiumOn() ? [] : [renewals])],

  draw() {
    const all = payments.data ?? [], hits = matching(all)
    return html`
      ${premium.data === false && (renewalWarning() || note('info', html`<p><strong>Premium is off, so nobody is asked to pay.</strong> Older payments stay in this list.</p>`, Info))}
      ${payments.data ? sums(payments.data) : payments.problem ? '' : waitingSums}
      <section class="card card--flush" aria-label="Payments">
        ${all.length > 0 && html`<div class="tools">
          <div class="search">${icon(Search, 17)}<input class="search__in" id="pay-q" type="search" value="${view.text}" placeholder="Search by email" aria-label="Search these payments by email" autocomplete="off" spellcheck="false" maxlength="200" data-f="q" data-search>
            ${view.text ? html`<button class="icon-btn icon-btn--sm search__x" type="button" data-act="clear-text" data-f="qx" aria-label="Clear the search">${icon(X, 16)}</button>` : html`<kbd class="search__key" aria-hidden="true">/</kbd>`}</div>
          <div class="tabs" role="group" aria-label="Show" data-keep-scroll>${FILTERS.map(([id, label]) => html`<button class="tab" type="button" data-act="show" data-show="${id}" data-f="s-${id}" aria-pressed="${String(view.show === id)}">${label}<span class="tab__n">${num(id === 'all' ? hits.length : hits.filter(p => p.status === id).length)}</span></button>`)}</div>
        </div>`}
        ${when(payments, table)}
      </section>
      <p class="foot">Refunds and disputes are handled at Razorpay. <a class="link" href="https://dashboard.razorpay.com/" target="_blank" rel="noopener noreferrer">Open the Razorpay dashboard${icon(ExternalLink, 13, 2.2)}</a></p>`
  },

  bind(body) {
    body.addEventListener('input', e => { const el = e.target as HTMLInputElement; if ('search' in el.dataset && !(e as InputEvent).isComposing) { view.text = el.value; view.rows = STEP; panel.draw() } })
    body.addEventListener('compositionend', e => { const el = e.target as HTMLInputElement; if ('search' in el.dataset) { view.text = el.value; panel.draw() } })
    body.addEventListener('keydown', e => { if (e.key === 'Escape' && 'search' in ((e.target as HTMLElement).dataset ?? {}) && view.text) { e.preventDefault(); view.text = ''; panel.draw() } })
  },

  acts: {
    show: el => { view.show = el.dataset.show as Show; view.rows = STEP; panel.draw() },
    more: () => { view.rows += STEP; panel.draw() },
    'clear-text': () => { view.text = ''; panel.draw(); document.getElementById('pay-q')?.focus() },
    clear: () => { view.text = ''; view.show = 'all'; view.rows = STEP; panel.draw(); document.getElementById('pay-q')?.focus() },
  },
}
