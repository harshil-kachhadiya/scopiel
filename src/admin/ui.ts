/** The small parts every page of the admin panel is made of. */
import { AlertTriangle, Check, CircleAlert, Clock, CloudOff, Copy, Crown, Gift, Hourglass, Moon, RotateCw, X } from 'lucide'
import type { IconNode } from 'lucide'
import { icon as svg } from '@/utils/icons'
import { escapeHtml } from '@/utils/domHelpers'
import type { Problem, Source, User } from './api'

// ─── HTML that cannot be broken by a name or a note ──────────────────────────

export class Safe { constructor(private readonly s: string) {} toString(): string { return this.s } }
type Part = Safe | string | number | null | undefined | false | Part[]

const put = (v: Part): string => v === null || v === undefined || v === false ? '' : Array.isArray(v) ? v.map(put).join('') : v instanceof Safe ? v.toString() : escapeHtml(v)

/** Everything put into the text is escaped, unless it was made by `html` itself. */
export function html(text: TemplateStringsArray, ...parts: Part[]): Safe {
  return new Safe(text.reduce((all, s, i) => all + put(parts[i - 1]) + s))
}
export const icon = (node: IconNode, size = 18, stroke = 1.9): Safe => new Safe(svg(node, size, { stroke }))

// ─── Words, dates and money ──────────────────────────────────────────────────

export const DAY = 86_400_000
export const num = (n: number): string => n.toLocaleString('en-IN')
export const count = (n: number, one: string, many = `${one}s`): string => `${num(n)} ${n === 1 ? one : many}`
export const inr = (rupees: number): string => `₹${rupees.toLocaleString('en-IN', Number.isInteger(rupees) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
export const money = (paise: number, currency: string): string => {
  if (currency === 'INR') return inr(paise / 100)
  return `${currency} ${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
}
export const date = (v: string | number | null): string => v ? new Date(v).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—'
export const dateTime = (v: string | number): string => new Date(v).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
export const time = (v: number): string => new Date(v).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })

const midnight = (t: number): number => new Date(t).setHours(0, 0, 0, 0)
/** Calendar days from today: 0 today, -1 yesterday. */
export const dayDiff = (v: string | number): number => Math.round((midnight(new Date(v).getTime()) - midnight(Date.now())) / DAY)
export function ago(v: string): string {
  const d = -dayDiff(v)
  return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : d < 30 ? `${d} days ago` : date(v)
}

const PLAN: Record<string, string> = { monthly: 'Monthly', annual: 'Yearly', trial: 'Free trial' }
/** "annual (automatic)" from the server becomes ["Yearly", true]. */
export function planName(plan: string): [string, boolean] {
  const auto = plan.endsWith(' (automatic)'), p = plan.replace(' (automatic)', '')
  return [PLAN[p] ?? p, auto]
}

// ─── Status labels: always an icon and a word, never only a colour ───────────

type Tone = 'ok' | 'warn' | 'bad' | 'info' | 'brand' | 'quiet'
const CHIPS: Record<string, [Tone, string, IconNode]> = {
  lifetime: ['brand', 'Free for life', Gift],
  paid:     ['ok',    'Paid',          Check],
  trial:    ['info',  'Trial',         Hourglass],
  expired:  ['bad',   'Ended',         X],
  pending:  ['warn',  'Pending',       Clock],
  failed:   ['bad',   'Failed',        X],
  active:   ['ok',    'Active',        Check],
  quiet:    ['warn',  'Quiet',         Clock],
  away:     ['quiet', 'Not using',     Moon],
}
export function chip(status: string): Safe {
  const [tone, label, node] = CHIPS[status] ?? ['quiet', status, CircleAlert]
  return html`<span class="chip chip--${tone}">${icon(node, 13, 2.4)}${label}</span>`
}
export const statusName = (status: string): string => CHIPS[status]?.[1] ?? status
export const adminBadge = (): Safe => html`<span class="chip chip--quiet">${icon(Crown, 13, 2.2)}Admin</span>`

// ─── People ──────────────────────────────────────────────────────────────────

export const nameOf = (u: Pick<User, 'display_name' | 'email'>): string => u.display_name?.trim() || u.email.split('@')[0]
export function avatar(name: string, big = false): Safe {
  const letters = name.split(/[\s.]+/).filter(Boolean).slice(0, 2).map(w => [...w][0].toUpperCase()).join('') || '?'
  let h = 0
  for (const c of name) h = (h * 31 + c.codePointAt(0)!) % 5
  return html`<span class="avatar avatar--${h}${big ? ' avatar--big' : ''}" aria-hidden="true">${letters}</span>`
}

// ─── Loading, empty and broken ───────────────────────────────────────────────

export const loadingRows = (rows = 6): Safe => html`<div class="ghosts" role="status"><span class="sr-only">Loading</span>${Array.from({ length: rows }, () => html`<div class="ghost-row" aria-hidden="true"><i class="ghost ghost--dot"></i><i class="ghost ghost--name"></i><i class="ghost ghost--text"></i><i class="ghost ghost--chip"></i></div>`)}</div>`

export const empty = (node: IconNode, title: string, text: Part = '', more: Part = ''): Safe => html`
  <div class="empty"><span class="empty__icon">${icon(node, 24, 1.7)}</span><h3 class="empty__title">${title}</h3>${text && html`<p>${text}</p>`}${more}</div>`

export const broken = (p: Problem): Safe => html`
  <div class="empty empty--bad" role="alert"><span class="empty__icon">${icon(p.kind === 'offline' || p.kind === 'network' ? CloudOff : AlertTriangle, 24, 1.7)}</span>
    <h3 class="empty__title">This could not be loaded</h3><p>${p.message}</p>
    <button class="btn" type="button" data-act="refresh" data-f="retry">${icon(RotateCw, 16)}Try again</button></div>`

/** What a card shows: its content if there is any (also when a later refresh failed), else why there is none. */
export function when<T>(s: Source<T>, ok: (data: T) => Safe, wait: Safe = loadingRows()): Safe {
  return s.data !== null ? ok(s.data) : s.problem ? broken(s.problem) : wait
}

export const note = (tone: 'warn' | 'info' | 'bad', body: Part, node: IconNode = tone === 'info' ? CircleAlert : AlertTriangle): Safe => html`<div class="note note--${tone}">${icon(node, 18)}<div>${body}</div></div>`

// ─── Drawing again without losing the place ──────────────────────────────────

/** data-f is the name of one control. data-key can stand on several (the Save and Undo of one setting), so it comes second. */
const keyOf = (n: Node): string | undefined => n instanceof Element ? n.getAttribute('data-f') ?? n.getAttribute('data-key') ?? (n.id || undefined) : undefined
const alike = (a: Node, b: Node): boolean => a.nodeType === b.nodeType && a.nodeName === b.nodeName && keyOf(a) === keyOf(b)
  && (!(a instanceof Element) || (a.getAttribute('class') ?? '').split(' ')[0] === ((b as Element).getAttribute('class') ?? '').split(' ')[0])

/** Makes `old` look like `next` by changing only what is different. So a field keeps its cursor, and a screen reader does not start again. */
function morph(old: Node, next: Node): void {
  if (old instanceof Element && next instanceof Element) {
    for (const { name } of [...old.attributes]) if (!next.hasAttribute(name)) old.removeAttribute(name)
    for (const { name, value } of next.attributes) if (old.getAttribute(name) !== value) old.setAttribute(name, value)
  } else if (old.nodeValue !== next.nodeValue) old.nodeValue = next.nodeValue

  // 1. which old child each new one continues  2. drop the rest  3. put them in order, moving nothing that is already in place
  const keyed = new Map<string, Node>(), plain: Node[] = [], used = new Set<Node>()
  for (const c of old.childNodes) { const k = keyOf(c); if (k) keyed.set(k, c); else plain.push(c) }
  let p = 0
  const pairs = [...next.childNodes].map((want): [Node, Node | null] => {
    const k = keyOf(want)
    let have = k ? keyed.get(k) ?? null : null
    if (have && (used.has(have) || !alike(have, want))) have = null
    if (!k) { const i = plain.findIndex((c, n) => n >= p && alike(c, want)); if (i >= 0) { have = plain[i]; p = i + 1 } }
    if (have) used.add(have)
    return [want, have]
  })
  for (const c of [...old.childNodes]) if (!used.has(c)) old.removeChild(c)
  let at = old.firstChild
  for (const [want, have] of pairs) {
    if (!have) { old.insertBefore(want, at); continue }
    if (have === at) at = at.nextSibling; else old.insertBefore(have, at)
    morph(have, want)
  }

  if (old instanceof HTMLInputElement) {
    if (old.type === 'radio' || old.type === 'checkbox') old.checked = old.hasAttribute('checked')
    else { const v = old.getAttribute('value') ?? ''; if (old.value !== v) old.value = v }
  } else if (old instanceof HTMLSelectElement) { const o = old.querySelector<HTMLOptionElement>('option[selected]'); if (o) old.value = o.value }
}

/** Shows new content in `el`. If the focused control had to be made again, the focus moves to the new one (found by its data-f name). */
export function redraw(el: HTMLElement, content: Safe): void {
  const at = document.activeElement as HTMLElement | null, key = at && el.contains(at) ? at.dataset.f : undefined
  const t = document.createElement('template')
  t.innerHTML = `<div>${content.toString()}</div>`
  const next = t.content.firstElementChild!
  for (const { name, value } of el.attributes) next.setAttribute(name, value)
  morph(el, next)
  if (key && !el.contains(document.activeElement)) el.querySelector<HTMLElement>(`[data-f="${CSS.escape(key)}"]`)?.focus({ preventScroll: true })
}

// ─── Short messages at the bottom ────────────────────────────────────────────

let shelf: HTMLElement | null = null
/** Messages have to lie over an open dialog, and be read out while it is open: so they live inside the top one. */
function shelve(): HTMLElement {
  if (!shelf) {
    shelf = document.createElement('div')
    shelf.className = 'toasts'
    shelf.popover = 'manual'
    shelf.innerHTML = '<div role="status" aria-live="polite"></div><div role="alert"></div>'
  }
  const home = [...document.querySelectorAll<HTMLElement>('dialog[open]')].pop() ?? document.body
  if (shelf.parentElement !== home) { if (shelf.isConnected && shelf.matches(':popover-open')) shelf.hidePopover(); home.append(shelf) }
  if (!shelf.matches(':popover-open')) shelf.showPopover()
  return shelf
}

export function toast(message: string, bad = false): void {
  const el = document.createElement('div')
  el.className = `toast${bad ? ' toast--bad' : ''}`
  el.innerHTML = html`<span class="toast__icon">${icon(bad ? CircleAlert : Check, 16, 2.4)}</span><span>${message}</span><button class="toast__x" type="button" aria-label="Close this message">${icon(X, 15, 2.2)}</button>`.toString()
  const home = shelve().children[bad ? 1 : 0]
  while (home.children.length > 1) home.firstElementChild!.remove()
  home.append(el)
  let timer = 0
  const gone = (): void => { el.remove(); if (shelf && !shelf.querySelector('.toast') && shelf.matches(':popover-open')) shelf.hidePopover() }
  const wait = (): void => { timer = window.setTimeout(gone, bad ? 9000 : 4500) }
  el.addEventListener('pointerenter', () => clearTimeout(timer))
  el.addEventListener('pointerleave', wait)
  el.querySelector('button')!.addEventListener('click', gone)
  wait()
}

export async function copy(text: string, what: string): Promise<void> {
  try { await navigator.clipboard.writeText(text); toast(`${what} copied`) } catch { toast(`${what} could not be copied`, true) }
}
export const copyButton = (text: string, what: string, f: string): Safe => html`<button class="icon-btn icon-btn--sm" type="button" data-act="copy" data-text="${text}" data-what="${what}" data-f="${f}" aria-label="Copy ${what.toLowerCase()}" title="Copy ${what.toLowerCase()}">${icon(Copy, 15)}</button>`

// ─── Dialogs ─────────────────────────────────────────────────────────────────

let made = 0
/** A dialog of the browser itself: the page behind it is out of reach, Esc closes it, and the focus goes back afterwards. */
export function openDialog(cls: string, content: (id: string) => Safe, locked: () => boolean = () => false): { el: HTMLDialogElement; closed: Promise<void>; close: () => void } {
  const el = document.createElement('dialog'), id = `d${++made}`
  el.className = `dialog ${cls}`
  el.setAttribute('aria-labelledby', `${id}-title`)
  el.innerHTML = content(id).toString()
  document.body.append(el)
  const from = document.activeElement as HTMLElement | null
  const closed = new Promise<void>(done => el.addEventListener('close', () => {
    const left = !!shelf && el.contains(shelf) && !!shelf.querySelector('.toast')
    if (shelf && el.contains(shelf)) shelf.remove()
    el.remove()
    if (left) shelve()
    // The control that opened it may have been drawn again meanwhile
    if (from && !from.isConnected && from.dataset.f) document.querySelector<HTMLElement>(`[data-f="${CSS.escape(from.dataset.f)}"]`)?.focus()
    done()
  }, { once: true }))
  const close = (): void => { if (el.open) el.close() }
  el.addEventListener('cancel', e => { if (locked()) e.preventDefault() })
  // Esc twice would close it even while something is being saved
  el.addEventListener('keydown', e => { if (e.key === 'Escape' && locked()) e.preventDefault() })
  let pressed = false                                                    // a drag that starts inside and ends outside is not a click outside
  el.addEventListener('pointerdown', e => { pressed = e.target === el })
  el.addEventListener('click', e => { if (e.target === el && pressed && !locked()) close(); if ((e.target as Element).closest('[data-close]') && !locked()) close() })
  el.showModal()
  return { el, closed, close }
}

export interface Question {
  title: string
  body: Safe
  yes: string
  no?: string
  bad?: boolean                      // red button: something is taken away
  icon: IconNode
  run?: () => Promise<void>          // done while the dialog is open; a problem is shown in it
  more?: Promise<Safe | null>        // something that has to be asked first; shown when it is there
}

/** A question before something risky. True when it was answered with yes, and `run` worked. */
export async function ask(q: Question): Promise<boolean> {
  let busy = false, yes = false
  const d = openDialog('dialog--ask', id => html`
    <div class="ask" id="${id}-body">
      <span class="ask__icon${q.bad ? ' ask__icon--bad' : ''}">${icon(q.icon, 22)}</span>
      <h2 class="dialog__title" id="${id}-title">${q.title}</h2>
      <div class="ask__text" id="${id}-text">${q.body}<div data-more></div></div>
      <p class="field-error" role="alert" data-problem hidden></p>
      <div class="dialog__foot">
        <button class="btn" type="button" data-close autofocus>${q.no ?? 'Cancel'}</button>
        <button class="btn ${q.bad ? 'btn--bad' : 'btn--main'}" type="button" data-yes>${q.yes}</button>
      </div>
    </div>`, () => busy)
  d.el.setAttribute('role', 'alertdialog')
  d.el.setAttribute('aria-describedby', d.el.querySelector('.ask__text')!.id)
  const more = d.el.querySelector<HTMLElement>('[data-more]')!, bad = d.el.querySelector<HTMLElement>('[data-problem]')!, go = d.el.querySelector<HTMLButtonElement>('[data-yes]')!
  if (q.more) {
    more.innerHTML = html`<p class="wait"><i class="spin" aria-hidden="true"></i>Checking automatic renewals…</p>`.toString()
    void q.more.then(s => { more.innerHTML = s ? s.toString() : '' })
  }
  go.addEventListener('click', async () => {
    if (busy) return
    if (!q.run) { yes = true; d.close(); return }
    busy = true; bad.hidden = true; working(go, true); d.el.setAttribute('aria-busy', 'true')
    try { await q.run(); yes = true; busy = false; d.close() } catch (e) {
      busy = false; working(go, false); d.el.removeAttribute('aria-busy')
      bad.textContent = e instanceof Error ? e.message : 'Something went wrong.'; bad.hidden = false
    }
  })
  await d.closed
  return yes
}

/** A button that is doing its work: it keeps its size and its focus, and cannot be pressed again. */
export function working(b: HTMLButtonElement, on: boolean): void {
  b.classList.toggle('is-busy', on)
  if (on) b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled')
}
