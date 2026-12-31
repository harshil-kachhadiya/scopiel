import '@fontsource-variable/inter'
import '@fontsource-variable/manrope'
import './admin.css'

import { CloudOff, CreditCard, ExternalLink, Gift, LayoutDashboard, MessageSquareText, Monitor, Moon, RotateCw, Settings, Sun, SunMedium, Sunset, Users } from 'lucide'
import type { IconNode } from 'lucide'
import { supabase } from '@/lib/supabase'
import { Problem, forgetAll, isAdmin, premium, premiumOn, toProblem, within } from './api'
import { panel, type Page, type PageId } from './page'
import { overviewPage } from './overview'
import { usersPage } from './users'
import { paymentsPage } from './payments'
import { feedbackPage } from './feedback'
import { freePage } from './free'
import { settingsPage } from './settings'
import { copy, html, icon, redraw, time, type Safe } from './ui'

const root = document.getElementById('admin-root')!
const PAGES: Record<PageId, [Page, IconNode]> = {
  overview: [overviewPage, LayoutDashboard],
  users:    [usersPage, Users],
  payments: [paymentsPage, CreditCard],
  feedback: [feedbackPage, MessageSquareText],
  free:     [freePage, Gift],
  settings: [settingsPage, Settings],
}

let me = ''                                  // the signed-in email; empty while the panel is locked
let myId = ''
let open: PageId = 'overview'
let loads = 0, loading = false

// ─── Light and dark ──────────────────────────────────────────────────────────

type Theme = 'auto' | 'light' | 'dark'
const THEME = 'scopiel_admin_theme'          // read before the page is drawn by public/admin-theme.js
const lightOs = window.matchMedia('(prefers-color-scheme: light)')
const theme = (): Theme => { try { const t = localStorage.getItem(THEME); return t === 'light' || t === 'dark' ? t : 'auto' } catch { return 'auto' } }
function paint(): void { const t = theme(); document.documentElement.dataset.theme = t === 'auto' ? (lightOs.matches ? 'light' : 'dark') : t }
function setTheme(t: Theme): void {
  try { if (t === 'auto') localStorage.removeItem(THEME); else localStorage.setItem(THEME, t) } catch { /* storage unavailable: it follows the computer */ }
  paint(); drawSide()
}
lightOs.addEventListener('change', paint)

// ─── The frame ───────────────────────────────────────────────────────────────

const THEMES: [Theme, string, IconNode][] = [['auto', 'Same as the computer', Monitor], ['light', 'Light', Sun], ['dark', 'Dark', Moon]]

function side(): Safe {
  const known = premium.data !== null
  return html`
    <a class="brand" href="#overview" data-f="brand"><img src="/icons/icon.svg" width="34" height="34" alt=""><span>Startnook<small>Admin</small></span></a>
    <nav class="nav" aria-label="Admin pages">${(Object.keys(PAGES) as PageId[]).map(id => html`
      <a class="nav__item" href="#${id}" data-f="nav-${id}"${id === open ? html` aria-current="page"` : ''}>${icon(PAGES[id][1], 19)}<span>${PAGES[id][0].title}</span></a>`)}</nav>
    <div class="side__foot">
      ${known && html`<a class="state${premiumOn() ? ' is-on' : ''}" href="#settings" data-f="state">${icon(premiumOn() ? SunMedium : Sunset, 17)}<span>Premium is ${premiumOn() ? 'on' : 'off'}</span></a>`}
      <p class="me" title="${me}"><span>Signed in as</span><strong>${me}</strong></p>
      <div class="side__row"><div class="themes" role="group" aria-label="Colours">${THEMES.map(([id, label, node]) => html`<button type="button" data-theme-to="${id}" data-f="th-${id}" aria-pressed="${String(theme() === id)}" aria-label="${label}" title="${label}">${icon(node, 16)}</button>`)}</div>
        <button class="side__open" type="button" data-newtab data-f="newtab" aria-label="Open Startnook in a new tab" title="Open Startnook in a new tab">${icon(ExternalLink, 17)}</button></div>
    </div>`
}
function drawSide(): void { const el = document.getElementById('side'); if (el) redraw(el, side()) }

function head(): Safe {
  const page = PAGES[open][0], list = page.sources(), at = Math.min(...list.filter(s => s.data !== null && s.at).map(s => s.at)), late = list.find(s => s.problem && s.data !== null), main = list.find(s => s !== premium), gone = !!main?.problem && main.data === null
  return html`<div><h1 id="title" tabindex="-1">${page.title}</h1><p>${page.about}</p></div>
    <div class="head__side"><p class="fresh${late ? ' is-late' : ''}" role="status">${loading ? 'Loading…' : late ? `Could not refresh. ${late.problem!.message}` : Number.isFinite(at) && !gone ? `Updated ${time(at)}` : ''}</p>
      <button class="icon-btn icon-btn--line${loading ? ' is-turning' : ''}" type="button" data-act="refresh" data-f="refresh" aria-label="Refresh" title="Refresh">${icon(RotateCw, 18)}</button></div>`
}

const offline = (): Safe => html`${!navigator.onLine && html`${icon(CloudOff, 18)}<p><strong>You are offline.</strong> You see what was loaded before. Nothing can be saved until you are back.</p>`}`

function draw(): void {
  const body = document.getElementById('body')
  if (!body || !me) return
  redraw(document.getElementById('head')!, head())
  const off = document.getElementById('offline')!
  off.hidden = navigator.onLine
  redraw(off, offline())
  redraw(body, PAGES[open][0].draw())
  drawSide()
}

/** Loads what the open page shows, and draws it again as each answer arrives. */
async function load(force: boolean): Promise<void> {
  const mine = ++loads, page = PAGES[open][0], asked = new Set(page.sources())
  loading = true
  const one = (s: (ReturnType<Page['sources']>)[number]): Promise<void> => s.load(force).then(() => { if (mine === loads) draw() })
  const first = [...asked].map(one)
  draw()
  await Promise.all(first)
  if (mine !== loads) return
  await Promise.all(page.sources().filter(s => !asked.has(s)).map(one))   // Premium turned out to be off: ask for the renewals too
  if (mine === loads) { loading = false; draw() }
}

function mount(id: PageId, byHand: boolean): void {
  open = id
  const page = PAGES[id][0], old = document.getElementById('body')!
  const body = document.createElement('div')                              // a new one, so the listeners of the last page are gone
  body.id = 'body'; body.className = `body body--${id}`
  old.replaceWith(body)
  page.bind?.(body)
  document.title = `${page.title} · Startnook Admin`
  if (byHand) { window.scrollTo(0, 0); document.getElementById('title')?.focus({ preventScroll: true }) }
  void load(false)
  if (byHand) document.getElementById('title')?.focus({ preventScroll: true })
}

const fromHash = (): PageId => { const id = location.hash.slice(1); return Object.hasOwn(PAGES, id) ? id as PageId : 'overview' }
let asking = false
async function route(): Promise<void> {
  const to = fromHash()
  if (!me || to === open && document.getElementById('body')?.childElementCount) return
  if (asking) { history.replaceState(null, '', `#${open}`); return }
  const page = PAGES[open][0]
  if (page.dirty?.()) {
    asking = true
    history.replaceState(null, '', `#${open}`)                            // stay until the question is answered
    const go = await page.leave!()
    asking = false
    if (!go) return
    history.pushState(null, '', `#${to}`)
  } else await page.leave?.()
  mount(to, true)
}

panel.go = to => { if (fromHash() === to) { if (open === to) draw() } else location.hash = to }
panel.refresh = () => load(true)
panel.draw = draw

function frame(): void {
  root.className = 'app'
  root.innerHTML = html`
    <a class="skip" href="#title" data-skip>Skip to the page</a>
    <header class="side" id="side"></header>
    <main class="main"><div class="main__in"><div class="head" id="head"></div><div class="offline" id="offline" role="status" hidden></div><div id="body"></div></div></main>`.toString()
}

// Buttons everywhere on the page. A button that is busy or cannot be used now has aria-disabled.
root.addEventListener('click', e => {
  const at = e.target as Element
  if (at.closest('[data-skip]')) { e.preventDefault(); document.getElementById('title')?.focus(); return }
  const th = at.closest<HTMLElement>('[data-theme-to]')
  if (th) { setTheme(th.dataset.themeTo as Theme); return }
  if (at.closest('[data-newtab]')) { newTab(); return }
  if (at.closest('[data-again]')) { void start(); return }
  const el = at.closest<HTMLElement>('[data-act]')
  if (!el || el.getAttribute('aria-disabled')) return
  if (el.dataset.act === 'refresh') { void load(true); return }
  if (el.dataset.act === 'copy') { void copy(el.dataset.text!, el.dataset.what!); return }
  PAGES[open][0].acts?.[el.dataset.act!]?.(el)
})

document.addEventListener('keydown', e => {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || (e.target as HTMLElement).matches('input, select, textarea')) return
  const search = document.querySelector<HTMLInputElement>('[data-search]')
  if (search) { e.preventDefault(); search.focus(); search.select() }
})
window.addEventListener('hashchange', () => void route())
window.addEventListener('beforeunload', e => { if (me && PAGES[open][0].dirty?.()) e.preventDefault() })
window.addEventListener('offline', draw)
window.addEventListener('online', () => { if (me) void load(true); else void start() })

function newTab(): void {
  if (typeof chrome !== 'undefined' && chrome.tabs?.create) void chrome.tabs.create({}); else window.open('/src/newtab/index.html', '_blank')
}

// ─── Before the panel: signed out, not an admin, or something is wrong ───────

function gate(title: string, text: Safe | string, buttons: Safe): void {
  me = ''
  document.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach(d => d.close())
  document.title = `${title} · Startnook Admin`
  root.className = 'gate'
  root.innerHTML = html`<main class="gate__in"><img src="/icons/icon.svg" width="76" height="76" alt="Startnook Admin">
    <h1 tabindex="-1">${title}</h1><div class="gate__text">${text}</div><div class="gate__acts">${buttons}</div></main>`.toString()
  root.querySelector('h1')!.focus({ preventScroll: true })
}
const again = html`<button class="btn btn--glass" type="button" data-again>${icon(RotateCw, 16)}Try again</button>`

function signedOut(): void {
  myId = ''
  gate('Sign in first', 'The admin panel uses your Startnook account. Sign in on a new tab: this page then opens by itself.',
    html`<button class="btn btn--light" type="button" data-newtab>${icon(ExternalLink, 16)}Open Startnook</button>${again}`)
}
function notAdmin(email: string): void {
  gate('No access', html`<p>This account is not an admin:</p><p class="gate__mail">${email}</p><p>To use another account, sign out in Startnook and sign in with that one.</p>`,
    html`<button class="btn btn--light" type="button" data-newtab>${icon(ExternalLink, 16)}Open Startnook</button>${again}`)
}
function stuck(p: Problem): void {
  if (p.kind === 'signed-out') { signedOut(); return }
  gate(p.kind === 'offline' ? 'You are offline' : 'The panel cannot open', html`<p>${p.kind === 'offline' ? 'The admin panel needs the internet. It opens by itself when you are back online.' : p.message}</p>`, again)
}
/** Nothing for the first moment, so a quick answer does not flash. */
function waiting(): void {
  root.className = 'gate gate--wait'
  root.innerHTML = html`<main class="gate__in" role="status"><img src="/icons/icon.svg" width="76" height="76" alt=""><p>Opening the admin panel…</p></main>`.toString()
}

let starting = 0
async function start(): Promise<void> {
  const mine = ++starting
  me = ''
  waiting()
  try {
    if (!navigator.onLine) throw toProblem(null)
    const { data, error } = await within(supabase.auth.getSession(), 'Checking your sign-in takes too long.')
    if (mine !== starting) return
    if (error) throw toProblem(error)
    const user = data.session?.user
    if (!user) { signedOut(); return }
    myId = user.id
    const [admin] = await Promise.all([isAdmin(), premium.load(true)])
    if (mine !== starting) return
    if (!admin) { notAdmin(user.email ?? ''); return }
    if (premium.problem) throw premium.problem
    me = user.email ?? ''
    frame()
    mount(fromHash(), false)
  } catch (e) {
    if (mine !== starting) return
    console.warn('[Startnook Admin]', e)
    stuck(toProblem(e))
  }
}

// Signed in, signed out or changed account in another tab
supabase.auth.onAuthStateChange((event, session) => {
  const id = session?.user?.id ?? ''
  window.setTimeout(() => {                                               // asking the server inside this callback would wait for itself
    if (event === 'SIGNED_OUT') { if (myId || me) { forgetAll(); starting++; signedOut() } }
    else if (event === 'SIGNED_IN' && id && id !== myId) { forgetAll(); void start() }
  }, 0)
})
// Back in this tab after signing in elsewhere. The page is not drawn again before that is sure: a click on its buttons would get lost.
window.addEventListener('focus', async () => {
  if (me || myId || root.className !== 'gate') return
  const { data } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }))
  if (data.session && !me && !myId) void start()
})
// A call was refused: the sign-in has ended, or the account is no longer an admin
window.addEventListener('admin:locked', e => { if (me) { const p = (e as CustomEvent<Problem>).detail; forgetAll(); starting++; if (p.kind === 'signed-out') signedOut(); else notAdmin(me) } })

paint()
void start()
