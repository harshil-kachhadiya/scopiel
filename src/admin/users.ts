import { ChevronDown, ChevronRight, Info, Search, SearchX, Users as UsersIcon, X } from 'lucide'
import { MAX_USERS, Source, activity, findUsers, freeList, premium, premiumOn, users, type Use, type User } from './api'
import { ending, lastUsed, useOf } from './people'
import { panel, type Page } from './page'
import { openUser } from './user'
import { adminBadge, ago, avatar, broken, chip, count, date, empty, html, icon, loadingRows, nameOf, note, num, statusName, type Safe } from './ui'

const STEP = 50
type Show = 'all' | 'trial' | 'paid' | 'lifetime' | 'expired'
type Sort = 'new' | 'old' | 'name' | 'ends' | 'pays' | 'seen' | 'gone'
const view = { text: '', show: 'all' as Show, use: 'all' as Use | 'all', sort: 'new' as Sort, rows: STEP }
let found: { key: string; list: Source<User[]> } | null = null

/** The list on the screen: everyone, or the answer to the search. */
function list(): Source<User[]> {
  const text = view.text.trim()
  // The server sends the newest accounts only. When there are more, it has to do the choosing: who stopped is often an old account.
  const use = (users.data?.length ?? 0) >= MAX_USERS ? view.use : 'all', key = `${use} ${text}`
  if (!text && use === 'all') { found = null; return users }
  if (found?.key !== key) {
    const before = found?.list ?? users, next = new Source(() => findUsers(text, use))
    next.data = before.data                                              // the old rows stay, dimmed, until the answer is there
    found = { key, list: next }
  }
  return found.list
}

/** Opens the page with one kind of account already chosen (links on other pages). */
export function showUsers(show: Show, sort: Sort, use: Use | 'all' = 'all'): void { Object.assign(view, { text: '', show, use, sort, rows: STEP }); panel.go('users') }

const time = (v: string | null): number => v ? Date.parse(v) : 0
const SORT: Record<Sort, (a: User, b: User) => number> = {
  new:  (a, b) => time(b.created_at) - time(a.created_at),
  old:  (a, b) => time(a.created_at) - time(b.created_at),
  name: (a, b) => nameOf(a).localeCompare(nameOf(b), undefined, { sensitivity: 'base' }),
  seen: (a, b) => time(b.last_seen_at ?? null) - time(a.last_seen_at ?? null),
  gone: (a, b) => time(a.last_seen_at ?? null) - time(b.last_seen_at ?? null),
  pays: (a, b) => b.paid_count - a.paid_count,
  // running first, the nearest end on top; then what is over, the latest on top; then who has no end
  ends: (a, b) => { const g = (u: User): number => u.status === 'lifetime' ? 2 : u.status === 'expired' ? 1 : 0, x = time(ending(a).at), y = time(ending(b).at); return g(a) - g(b) || (g(a) === 1 ? y - x : x - y) },
}

/** The database knows when people last used Startnook. */
const knows = (all: User[]): boolean => all.some(u => useOf(u) !== null)

function picked(all: User[]): User[] {
  const on = premiumOn(), use = knows(all) ? view.use : 'all'
  const rows = all.filter(u => (!on || view.show === 'all' || u.status === view.show) && (use === 'all' || useOf(u) === use))
  return rows.sort(SORT[!on && (view.sort === 'ends' || view.sort === 'pays') ? 'new' : view.sort])
}

export function userRow(u: User, on: boolean): Safe {
  const end = ending(u), use = useOf(u)
  return html`<tr role="row" data-key="${u.id}">
    <td role="cell" class="cell-who"><div class="who">${avatar(nameOf(u))}<div class="who__text">
      <button class="who__name" type="button" data-act="user" data-id="${u.id}" data-f="u-${u.id}" aria-haspopup="dialog" title="${nameOf(u)}"><bdi>${nameOf(u)}</bdi></button>
      <span class="who__mail" title="${u.email}">${u.email}</span></div>${u.is_admin && adminBadge()}</div></td>
    ${use && html`<td role="cell" data-label="Last used"><span class="use">${chip(use)}<small>${lastUsed(u)}</small></span></td>`}
    ${on && html`<td role="cell" data-label="Status">${chip(u.status)}</td>
    <td role="cell" data-label="Ends"><span class="two"><span>${end.at ? date(end.at) : '—'}</span><small class="${end.soon ? 'is-soon' : ''}">${end.words}</small></span></td>`}
    <td role="cell" data-label="Joined"><span class="two"><span>${date(u.created_at)}</span><small>${ago(u.created_at) === date(u.created_at) ? '' : ago(u.created_at)}</small></span></td>
    ${on && html`<td role="cell" data-label="Payments" class="cell-num">${num(u.paid_count)}</td>`}
    <td role="cell" class="cell-go" aria-hidden="true">${icon(ChevronRight, 18)}</td></tr>`
}

function table(src: Source<User[]>): Safe {
  if (src.problem && (src.data === null || !src.at)) return broken(src.problem)
  if (src.data === null) return loadingRows(8)
  const on = premiumOn(), rows = picked(src.data), waiting = src.busy && !src.at
  const seen = knows(src.data), chosen = [...(on && view.show !== 'all' ? [view.show] : []), ...(seen && view.use !== 'all' ? [view.use] : [])].map(s => `“${statusName(s)}”`).join(' and ')
  if (!rows.length && !waiting) {
    if (view.text.trim()) return empty(SearchX, 'Nobody found', html`No email or name contains “${view.text.trim()}”${chosen && ` with the status ${chosen}`}.`, html`<button class="btn" type="button" data-act="clear" data-f="clear2">Show everyone</button>`)
    if (chosen) return empty(UsersIcon, `Nobody with the status ${chosen}`, '', html`<button class="btn" type="button" data-act="clear" data-f="clear2">Show everyone</button>`)
    return empty(UsersIcon, 'No users yet', 'Everyone who signs in to Startnook appears here.')
  }
  const left = rows.length - view.rows
  return html`<div class="${waiting ? 'is-waiting' : ''}">
    <table class="table table--people${on ? '' : ' table--short'}${seen ? ' has-use' : ''}" role="table" aria-label="Users">
      <thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">User</th>${seen && html`<th role="columnheader" scope="col">Last used</th>`}${on && html`<th role="columnheader" scope="col">Status</th><th role="columnheader" scope="col">Ends</th>`}<th role="columnheader" scope="col">Joined</th>${on && html`<th role="columnheader" scope="col" class="cell-num">Payments</th>`}<th role="columnheader" class="cell-go"><span class="sr-only">Open</span></th></tr></thead>
      <tbody role="rowgroup">${rows.slice(0, view.rows).map(u => userRow(u, on))}</tbody>
    </table>
    ${left > 0 && html`<div class="more"><button class="btn" type="button" data-act="more" data-f="more">Show ${num(Math.min(STEP, left))} more</button><span>${num(view.rows)} of ${num(rows.length)}</span></div>`}</div>`
}

const FILTERS: [Show, string][] = [['all', 'All'], ['trial', 'Trial'], ['paid', 'Paid'], ['lifetime', 'Free for life'], ['expired', 'Ended']]

const USES: [Use | 'all', string][] = [['all', 'Everyone'], ['active', 'Active'], ['quiet', 'Quiet'], ['away', 'Not using']]

export const usersPage: Page = {
  title: 'Users',
  about: 'Everyone with a Startnook account. Open a person to see more or to give them time.',
  sources: () => [premium, list(), activity, freeList],

  draw() {
    const src = list(), on = premiumOn(), all = src.data ?? [], full = all.length >= MAX_USERS, known = src.data !== null && !!src.at
    const seen = knows(all) || !!activity.data, counts = !view.text.trim() && activity.data ? activity.data : null, inUse = (id: Use | 'all'): number => counts ? id === 'all' ? counts.active + counts.quiet + counts.away : counts[id] : id === 'all' ? all.length : all.filter(u => useOf(u) === id).length
    const shown = known ? picked(all).length : 0
    return html`
      ${premium.data === false && note('info', html`<p><strong>Premium is off, so everyone is free.</strong> Status, end date, payments and extra time come back here when you switch it on.</p>`, Info)}
      <section class="card card--flush" aria-label="Users">
        <div class="tools">
          <div class="search">${icon(Search, 17)}<input class="search__in" id="user-q" type="search" value="${view.text}" placeholder="Search by email or name" aria-label="Search users by email or name" autocomplete="off" spellcheck="false" maxlength="200" data-f="q" data-search>
            ${view.text ? html`<button class="icon-btn icon-btn--sm search__x" type="button" data-act="clear-text" data-f="qx" aria-label="Clear the search">${icon(X, 16)}</button>` : html`<kbd class="search__key" aria-hidden="true">/</kbd>`}</div>
          <label class="pick"><span>Sort by</span><span class="pick__box"><select class="pick__in" data-sort data-f="sort">
            ${([['new', 'Newest'], ['old', 'Oldest'], ['name', 'Name'], ...(seen ? [['seen', 'Last used'], ['gone', 'Not used longest']] : []), ...(on ? [['ends', 'Ends first'], ['pays', 'Most payments']] : [])] as [Sort, string][]).map(([v, l]) => html`<option value="${v}"${v === view.sort ? html` selected` : ''}>${l}</option>`)}</select>${icon(ChevronDown, 16, 2.2)}</span></label>
          ${seen && html`<div class="tabs" role="group" aria-label="Show by last use" data-key="uses" data-keep-scroll>${USES.map(([id, label]) => html`<button class="tab" type="button" data-act="use" data-use="${id}" data-f="w-${id}" aria-pressed="${String(view.use === id)}">${label}${known && (!full || counts) && html`<span class="tab__n">${num(inUse(id))}</span>`}</button>`)}</div>`}
          ${on && html`<div class="tabs" role="group" aria-label="Show by status" data-key="shows" data-keep-scroll>${FILTERS.map(([id, label]) => html`<button class="tab" type="button" data-act="show" data-show="${id}" data-f="s-${id}" aria-pressed="${String(view.show === id)}">${label}${known && html`<span class="tab__n">${num(id === 'all' ? all.length : all.filter(u => u.status === id).length)}</span>`}</button>`)}</div>`}
        </div>
        ${table(src)}
      </section>
      <p class="foot" role="status">${known && html`${count(shown, 'person', 'people')}${view.text.trim() ? html` found for “${view.text.trim()}”` : ''}.`}${full && html` The server sends the ${num(MAX_USERS)} newest accounts that match. Search to find older ones.`}</p>
      ${seen && html`<p class="foot">Active: used in the last 7 days. Quiet: 8 to 30 days ago. Not using: longer ago. Removing the extension does not delete the account, so those people are under “Not using” after 30 days.</p>`}`
  },

  bind(body) {
    let timer = 0
    const search = (): void => { clearTimeout(timer); view.rows = STEP; const src = list(); panel.draw(); if (src !== users || !src.data) void panel.refresh() }
    body.addEventListener('input', e => {
      const el = e.target as HTMLInputElement
      if (!('search' in el.dataset) || (e as InputEvent).isComposing) return
      view.text = el.value
      clearTimeout(timer)
      timer = window.setTimeout(search, 300)
    })
    body.addEventListener('compositionend', e => { const el = e.target as HTMLInputElement; if ('search' in el.dataset) { view.text = el.value; search() } })
    body.addEventListener('keydown', e => {
      const el = e.target as HTMLInputElement
      if (!('search' in (el.dataset ?? {}))) return
      if (e.key === 'Enter') { view.text = el.value; search() }
      if (e.key === 'Escape' && view.text) { e.preventDefault(); view.text = ''; search() }
    })
    body.addEventListener('change', e => { const el = e.target as HTMLSelectElement; if ('sort' in el.dataset) { view.sort = el.value as Sort; view.rows = STEP; panel.draw() } })
  },

  acts: {
    user: el => { const u = list().data?.find(x => x.id === el.dataset.id); if (u) openUser(u) },
    show: el => { view.show = el.dataset.show as Show; view.rows = STEP; panel.draw() },
    use: el => { view.use = el.dataset.use as Use | 'all'; view.rows = STEP; const src = list(); panel.draw(); if (src !== users && !src.at) void panel.refresh() },
    more: () => {
      const from = view.rows
      view.rows += STEP; panel.draw()
      document.querySelectorAll<HTMLElement>('.table--people .who__name')[from]?.focus()     // go on where the list ended
    },
    'clear-text': () => { view.text = ''; panel.draw(); document.getElementById('user-q')?.focus() },
    clear: () => { view.text = ''; view.show = 'all'; view.use = 'all'; view.rows = STEP; panel.draw(); document.getElementById('user-q')?.focus() },
  },
}
