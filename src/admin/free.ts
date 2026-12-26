import { Gift, Info, Pencil, Search, SearchX, Trash2, X } from 'lucide'
import { freeList, premium, premiumOn, removeFreeEmail, saveFreeEmail, setting, settings, type FreeEmail } from './api'
import { panel, type Page } from './page'
import { ago, ask, count, copyButton, date, empty, html, icon, note, num, openDialog, toast, when, working, type Safe } from './ui'

const STEP = 50
const view = { text: '', rows: STEP, email: '', note: '', bad: '', twice: '', busy: false }
/** Same rule as the database. */
const isEmail = (v: string): boolean => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)
const codeOn = (): boolean => setting('otp_bypass_enabled')?.value === 'true'

/** Says what somebody loses before they are taken off the list. */
export function askRemoveFree(email: string): Promise<boolean> {
  return ask({ icon: Trash2, bad: true, title: 'Remove from the Free access list?', yes: 'Remove',
    body: html`<p class="ask__who">${email}</p><ul class="facts">
      <li>${premiumOn() ? 'They keep their access only while they have trial or paid time. Otherwise they see the payment screen.' : 'Nothing changes for them now, because Premium is off. When you switch it on, they need a trial or a plan.'}</li>
      <li>They can no longer sign in with the access code.</li><li>Their account, notes and tasks stay.</li></ul>`,
    run: () => removeFreeEmail(email) })
}

function editNote(row: FreeEmail): void {
  let busy = false
  const d = openDialog('dialog--ask', id => html`<form class="ask" novalidate>
      <span class="ask__icon">${icon(Pencil, 20)}</span><h2 class="dialog__title" id="${id}-title">Edit note</h2>
      <div class="ask__text"><p class="ask__who">${row.email}</p>
        <label class="label" for="${id}-note">Note</label><div class="box"><input class="box__in" id="${id}-note" type="text" maxlength="200" value="${row.note ?? ''}" autocomplete="off" autofocus></div>
        <p class="hint">Only admins see it. Leave it empty to remove the note.</p></div>
      <p class="field-error" role="alert" data-problem hidden></p>
      <div class="dialog__foot"><button class="btn" type="button" data-close>Cancel</button><button class="btn btn--main" type="submit">Save note</button></div></form>`, () => busy)
  const input = d.el.querySelector('input')!, go = d.el.querySelector<HTMLButtonElement>('[type=submit]')!, bad = d.el.querySelector<HTMLElement>('[data-problem]')!
  input.select()
  d.el.querySelector('form')!.addEventListener('submit', async e => {
    e.preventDefault()
    if (busy) return
    busy = true; bad.hidden = true; working(go, true)
    try { await saveFreeEmail(row.email, input.value); busy = false; row.note = input.value.trim() || null; d.close(); panel.draw(); toast('Note saved'); await panel.refresh() }
    catch (err) { busy = false; working(go, false); bad.textContent = err instanceof Error ? err.message : 'Something went wrong.'; bad.hidden = false }
  })
}

const matching = (all: FreeEmail[]): FreeEmail[] => { const t = view.text.trim().toLowerCase(); return t ? all.filter(f => f.email.includes(t) || (f.note ?? '').toLowerCase().includes(t)) : all }

function table(all: FreeEmail[]): Safe {
  if (!all.length) return empty(Gift, 'Nobody is on the list yet', 'Add an email address above. That person then uses Startnook free for life.')
  const rows = matching(all), left = rows.length - view.rows
  if (!rows.length) return empty(SearchX, 'Nobody found', html`No email or note contains “${view.text.trim()}”.`, html`<button class="btn" type="button" data-act="clear" data-f="clear2">Show the whole list</button>`)
  return html`<table class="table table--free" role="table" aria-label="Free access list">
      <thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">Email</th><th role="columnheader" scope="col">Note</th><th role="columnheader" scope="col">Added</th><th role="columnheader" class="cell-acts"><span class="sr-only">Actions</span></th></tr></thead>
      <tbody role="rowgroup">${rows.slice(0, view.rows).map(f => html`<tr role="row" data-key="${f.email}">
        <td role="cell" class="cell-mail"><span class="cut" title="${f.email}">${f.email}</span></td>
        <td role="cell" data-label="Note" class="cell-note">${f.note ? html`<span class="wrap2" title="${f.note}">${f.note}</span>` : html`<span class="muted">—</span>`}</td>
        <td role="cell" data-label="Added"><span class="two"><span>${date(f.created_at)}</span><small>${ago(f.created_at) === date(f.created_at) ? '' : ago(f.created_at)}</small></span></td>
        <td role="cell" class="cell-acts"><div class="acts">${copyButton(f.email, 'Email', `c-${f.email}`)}
          <button class="icon-btn icon-btn--sm" type="button" data-act="edit" data-email="${f.email}" data-f="e-${f.email}" aria-label="Edit the note of ${f.email}" title="Edit note">${icon(Pencil, 16)}</button>
          <button class="icon-btn icon-btn--sm icon-btn--bad" type="button" data-act="remove" data-email="${f.email}" data-f="r-${f.email}" aria-label="Remove ${f.email}" title="Remove">${icon(Trash2, 16)}</button></div></td></tr>`)}</tbody></table>
    ${left > 0 && html`<div class="more"><button class="btn" type="button" data-act="more" data-f="more">Show ${num(Math.min(STEP, left))} more</button><span>${num(view.rows)} of ${num(rows.length)}</span></div>`}`
}

async function add(): Promise<void> {
  const email = view.email.trim().toLowerCase()
  view.bad = ''; view.twice = ''
  if (!email) view.bad = 'Enter an email address.'
  else if (!isEmail(email)) view.bad = 'This is not a complete email address.'
  else if (freeList.data?.some(f => f.email === email)) { view.bad = 'This email is already on the list.'; view.twice = email }      // adding it again would replace its note
  if (view.bad) { panel.draw(); document.getElementById('free-email')?.focus(); return }
  view.busy = true; panel.draw()
  try {
    await saveFreeEmail(email, view.note)
    Object.assign(view, { email: '', note: '', text: '', busy: false })
    toast(`${email} is free for life`)
    await panel.refresh()
    document.getElementById('free-email')?.focus()
  } catch (e) { view.busy = false; view.bad = e instanceof Error ? e.message : 'Something went wrong.'; panel.draw() }
}

export const freePage: Page = {
  title: 'Free access',
  about: 'Anyone who signs in with one of these emails uses Startnook free for life.',
  sources: () => [premium, freeList, settings],

  draw() {
    const all = freeList.data ?? []
    return html`
      ${premium.data === false && note('info', html`<p><strong>Premium is off, so everyone is free right now.</strong> This list counts again when you switch it on.</p>`, Info)}
      <form class="card add" data-add novalidate aria-label="Add an email">
        <div class="add__field"><label class="label" for="free-email">Email</label>
          <div class="box${view.bad ? ' is-bad' : ''}"><input class="box__in" id="free-email" type="text" inputmode="email" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="254" placeholder="person@example.com" value="${view.email}" data-f="email" aria-invalid="${String(!!view.bad)}" aria-describedby="free-bad"></div></div>
        <div class="add__field"><label class="label" for="free-note">Note <span class="label__opt">(optional)</span></label>
          <div class="box"><input class="box__in" id="free-note" type="text" autocomplete="off" maxlength="200" placeholder="Why, or who it is" value="${view.note}" data-f="note"></div></div>
        <button class="btn btn--main add__go${view.busy ? ' is-busy' : ''}" type="submit" data-f="add"${view.busy ? html` aria-disabled="true"` : ''}>Add to the list</button>
        <p class="field-error add__bad" id="free-bad" role="alert"${view.bad ? '' : html` hidden`}>${view.bad}${view.twice ? html` <button class="link" type="button" data-act="edit" data-email="${view.twice}" data-f="twice">Edit its note</button>` : ''}</p>
      </form>
      <section class="card card--flush" aria-label="Free access list">
        ${all.length > 5 && html`<div class="tools"><div class="search">${icon(Search, 17)}<input class="search__in" id="free-q" type="search" value="${view.text}" placeholder="Search this list" aria-label="Search the Free access list" autocomplete="off" spellcheck="false" maxlength="200" data-f="q" data-search>
          ${view.text ? html`<button class="icon-btn icon-btn--sm search__x" type="button" data-act="clear" data-f="qx" aria-label="Clear the search">${icon(X, 16)}</button>` : html`<kbd class="search__key" aria-hidden="true">/</kbd>`}</div></div>`}
        ${when(freeList, table)}
      </section>
      <p class="foot" role="status">${freeList.data && html`${count(matching(all).length, 'person', 'people')}${view.text.trim() ? html` found for “${view.text.trim()}”` : ''}. `}${settings.data && (codeOn() ? 'The access code is on: these people can also sign in with it.' : 'The access code, if you switch it on in Settings, works only for these emails.')}</p>`
  },

  bind(body) {
    body.addEventListener('submit', e => { e.preventDefault(); if (!view.busy) void add() })
    body.addEventListener('input', e => {
      const el = e.target as HTMLInputElement
      if (el.id === 'free-email') { view.email = el.value; if (view.bad) { view.bad = ''; view.twice = ''; panel.draw() } }
      if (el.id === 'free-note') view.note = el.value
      if ('search' in el.dataset && !(e as InputEvent).isComposing) { view.text = el.value; view.rows = STEP; panel.draw() }
    })
    body.addEventListener('compositionend', e => { const el = e.target as HTMLInputElement; if ('search' in el.dataset) { view.text = el.value; panel.draw() } })
    body.addEventListener('keydown', e => { if (e.key === 'Escape' && 'search' in ((e.target as HTMLElement).dataset ?? {}) && view.text) { e.preventDefault(); view.text = ''; panel.draw() } })
  },

  acts: {
    edit: el => { const row = freeList.data?.find(f => f.email === el.dataset.email); if (row) editNote(row) },
    async remove(el) {
      const email = el.dataset.email!, rows = matching(freeList.data ?? []), i = rows.findIndex(f => f.email === email), next = rows[i + 1] ?? rows[i - 1]
      if (!await askRemoveFree(email)) return
      freeList.data = freeList.data?.filter(f => f.email !== email) ?? null
      panel.draw()
      ;(next ? document.querySelector<HTMLElement>(`[data-f="${CSS.escape(`r-${next.email}`)}"]`) : document.getElementById('free-email'))?.focus()
      toast(`${email} removed`)
      await panel.refresh()
    },
    more: () => { view.rows += STEP; panel.draw() },
    clear: () => { view.text = ''; view.rows = STEP; panel.draw(); document.getElementById('free-q')?.focus() },
  },
}
