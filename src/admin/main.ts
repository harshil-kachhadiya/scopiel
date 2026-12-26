import '@fontsource-variable/inter'
import '@fontsource-variable/manrope'
import '@/styles/design-tokens.css'
import '@/styles/base.css'
import '@/styles/components.css'
import './admin.css'

import { supabase } from '@/lib/supabase'
import { escapeHtml } from '@/utils/domHelpers'

// Dark by default; follow the OS when it explicitly prefers light.
if (window.matchMedia?.('(prefers-color-scheme: light)').matches) document.documentElement.dataset.theme = 'light'

type Row = Record<string, any>
type Tab = 'settings' | 'free' | 'users' | 'payments'

const root = document.getElementById('admin-root')!
const db = supabase as any
let tab: Tab = 'settings'
let userSearch = ''

/** Friendly labels for the settings rows (anything unknown shows its key). */
const LABELS: Record<string, { label: string; kind: 'number' | 'switch' | 'secret'; unit?: string }> = {
  trial_days:         { label: 'Free trial length',            kind: 'number', unit: 'days' },
  trial_notice_days:  { label: 'Show "trial ending" notice',   kind: 'number', unit: 'days before the end' },
  price_monthly_inr:  { label: 'Monthly price',                kind: 'number', unit: '₹' },
  price_annual_inr:   { label: 'Yearly price',                 kind: 'number', unit: '₹' },
  renewal_enabled:    { label: 'Customers can choose automatic renewal', kind: 'switch' },
  otp_bypass_enabled: { label: 'Access code on sign-in screen', kind: 'switch' },
  otp_bypass_code:    { label: 'Access code (the key)',        kind: 'secret' },
  max_custom_engines: { label: 'Most search engines a user can add', kind: 'number' },
  max_pinned_engines: { label: 'Most engines a user can pin',  kind: 'number' },
  max_top_links:      { label: 'Most top bar shortcuts a user can add', kind: 'number' },
  max_note_words:     { label: 'Most words in one note', kind: 'number' },
}

const fmtDate = (v: string | null): string => v ? new Date(v).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—'
const fmtMoney = (paise: number, cur: string): string => `${cur === 'INR' ? '₹' : cur + ' '}${(paise / 100).toLocaleString()}`
const randomCode = (): string => {
  const a = new Uint8Array(18); crypto.getRandomValues(a)
  return Array.from(a, b => 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'[b % 55]).join('')
}

function toast(message: string, bad = false): void {
  const t = document.createElement('div')
  t.className = `adm-toast${bad ? ' adm-toast--bad' : ''}`
  t.setAttribute('role', 'status')
  t.textContent = message
  document.body.appendChild(t)
  setTimeout(() => t.remove(), 3200)
}

async function rpc<T = Row[]>(name: string, args?: Row): Promise<T> {
  const { data, error } = await db.rpc(name, args)
  if (error) throw new Error(error.message)
  return data as T
}

/** Runs an action, shows the problem in a toast instead of failing silently. */
async function run(fn: () => Promise<void>, ok?: string): Promise<void> {
  try { await fn(); if (ok) toast(ok) } catch (e) { toast(e instanceof Error ? e.message : 'Something went wrong', true) }
}

// ─── Shell ───────────────────────────────────────────────────────────────────

const TABS: [Tab, string][] = [['settings', 'Settings'], ['free', 'Free access'], ['users', 'Users'], ['payments', 'Payments']]

function shell(email: string): void {
  root.innerHTML = `
    <div class="adm">
      <header class="adm-head">
        <div><h1>Startnook Admin</h1><p class="adm-note">Signed in as ${escapeHtml(email)}</p></div>
        <nav class="adm-tabs" role="tablist">
          ${TABS.map(([id, name]) => `<button role="tab" class="adm-tab${id === tab ? ' is-on' : ''}" data-tab="${id}" aria-selected="${id === tab}">${name}</button>`).join('')}
        </nav>
      </header>
      <main id="adm-body" class="adm-body"></main>
    </div>`
  root.querySelectorAll<HTMLButtonElement>('.adm-tab').forEach(b => b.addEventListener('click', () => {
    tab = b.dataset.tab as Tab
    root.querySelectorAll('.adm-tab').forEach(x => { x.classList.toggle('is-on', x === b); x.setAttribute('aria-selected', String(x === b)) })
    void render()
  }))
}

async function render(): Promise<void> {
  const body = document.getElementById('adm-body')!
  body.innerHTML = '<p class="adm-note">Loading…</p>'
  try {
    if (tab === 'settings') await renderSettings(body)
    else if (tab === 'free') await renderFree(body)
    else if (tab === 'users') await renderUsers(body)
    else await renderPayments(body)
  } catch (e) {
    body.innerHTML = `<p class="adm-error">${escapeHtml(e instanceof Error ? e.message : 'Could not load')}</p>`
  }
}

// ─── Settings ────────────────────────────────────────────────────────────────

async function renderSettings(body: HTMLElement): Promise<void> {
  const rows = await rpc<Row[]>('admin_get_settings')
  const group = (scope: string, title: string, hint: string): string => `
    <section class="adm-card">
      <h2>${title}</h2><p class="adm-note">${hint}</p>
      ${rows.filter(r => r.scope === scope).map(r => settingRow(r)).join('')}
    </section>`
  body.innerHTML =
    group('admin', 'Trial, prices and access code', 'Changes apply to everyone straight away. A new trial length only affects accounts created afterwards.') +
    group('app', 'App limits', 'How much each user may add.')

  body.querySelectorAll<HTMLElement>('[data-key]').forEach(el => {
    const scope = el.dataset.scope!, key = el.dataset.key!
    const save = (value: string): Promise<void> => run(async () => { await rpc('admin_set_setting', { p_scope: scope, p_key: key, p_value: value }) }, 'Saved')
    const input = el.querySelector<HTMLInputElement>('input.adm-input')
    const sw = el.querySelector<HTMLInputElement>('input[type=checkbox]')
    sw?.addEventListener('change', () => void save(String(sw.checked)))
    el.querySelector('[data-act=save]')?.addEventListener('click', () => { if (input) void save(input.value.trim()) })
    input?.addEventListener('keydown', e => { if ((e as KeyboardEvent).key === 'Enter') void save(input.value.trim()) })
    el.querySelector('[data-act=gen]')?.addEventListener('click', () => { if (input) { input.type = 'text'; input.value = randomCode() } })
    el.querySelector('[data-act=show]')?.addEventListener('click', () => { if (input) input.type = input.type === 'password' ? 'text' : 'password' })
  })
}

function settingRow(r: Row): string {
  const meta = LABELS[r.key] ?? { label: r.key, kind: 'number' as const }
  const attrs = `data-scope="${escapeHtml(r.scope)}" data-key="${escapeHtml(r.key)}"`
  const desc = r.description ? `<span class="adm-note">${escapeHtml(r.description.replace(/^true = (.)/, (_all: string, c: string) => 'On: ' + c))}</span>` : ''
  let control: string
  if (meta.kind === 'switch') {
    control = `<label class="adm-switch"><input type="checkbox" ${r.value === 'true' ? 'checked' : ''} aria-label="${escapeHtml(meta.label)}"><span></span></label>`
  } else if (meta.kind === 'secret') {
    control = `<div class="adm-inline"><input class="adm-input adm-input--wide" type="password" value="${escapeHtml(r.value)}" autocomplete="off" spellcheck="false" aria-label="${escapeHtml(meta.label)}">
      <button class="adm-btn" data-act="show" type="button">Show</button><button class="adm-btn" data-act="gen" type="button">Generate</button><button class="adm-btn adm-btn--primary" data-act="save" type="button">Save</button></div>`
  } else {
    control = `<div class="adm-inline"><input class="adm-input" inputmode="numeric" value="${escapeHtml(r.value)}" aria-label="${escapeHtml(meta.label)}">${meta.unit ? `<span class="adm-note">${escapeHtml(meta.unit)}</span>` : ''}
      <button class="adm-btn adm-btn--primary" data-act="save" type="button">Save</button></div>`
  }
  return `<div class="adm-row" ${attrs}><div class="adm-row__text"><strong>${escapeHtml(meta.label)}</strong>${desc}</div>${control}</div>`
}

// ─── Free access emails ──────────────────────────────────────────────────────

async function renderFree(body: HTMLElement): Promise<void> {
  const rows = await rpc<Row[]>('admin_list_free_emails')
  body.innerHTML = `
    <section class="adm-card">
      <h2>Free for life</h2>
      <p class="adm-note">Anyone who signs in with one of these emails uses Startnook free, forever. They can also use the access code if you switch it on.</p>
      <form class="adm-inline adm-add" id="free-form">
        <input class="adm-input adm-input--wide" id="free-email" type="email" placeholder="person@example.com" required aria-label="Email">
        <input class="adm-input" id="free-note" placeholder="Note (optional)" aria-label="Note">
        <button class="adm-btn adm-btn--primary" type="submit">Add</button>
      </form>
      ${rows.length ? `<table class="adm-table"><thead><tr><th>Email</th><th>Note</th><th>Added</th><th></th></tr></thead><tbody>
        ${rows.map(r => `<tr><td>${escapeHtml(r.email)}</td><td>${escapeHtml(r.note ?? '')}</td><td>${fmtDate(r.created_at)}</td>
          <td class="adm-right"><button class="adm-btn adm-btn--danger" data-remove="${escapeHtml(r.email)}" type="button">Remove</button></td></tr>`).join('')}</tbody></table>`
        : '<p class="adm-note">No emails yet.</p>'}
    </section>`
  body.querySelector('#free-form')!.addEventListener('submit', e => {
    e.preventDefault()
    const email = (body.querySelector('#free-email') as HTMLInputElement).value
    const note = (body.querySelector('#free-note') as HTMLInputElement).value
    void run(async () => { await rpc('admin_add_free_email', { p_email: email, p_note: note }); await renderFree(body) }, 'Added')
  })
  body.querySelectorAll<HTMLButtonElement>('[data-remove]').forEach(b => b.addEventListener('click', () => {
    if (!confirm(`Remove ${b.dataset.remove} from free access?`)) return
    void run(async () => { await rpc('admin_remove_free_email', { p_email: b.dataset.remove }); await renderFree(body) }, 'Removed')
  }))
}

// ─── Users ───────────────────────────────────────────────────────────────────

async function renderUsers(body: HTMLElement): Promise<void> {
  const rows = await rpc<Row[]>('admin_list_users', { p_search: userSearch })
  body.innerHTML = `
    <section class="adm-card">
      <h2>Users <span class="adm-note">(${rows.length}${rows.length === 300 ? '+' : ''})</span></h2>
      <form class="adm-inline adm-add" id="user-search"><input class="adm-input adm-input--wide" id="user-q" value="${escapeHtml(userSearch)}" placeholder="Search by email or name" aria-label="Search users"><button class="adm-btn" type="submit">Search</button></form>
      <div class="adm-scroll"><table class="adm-table"><thead><tr><th>User</th><th>Status</th><th>Ends</th><th>Joined</th><th>Payments</th><th>Give time</th></tr></thead><tbody>
      ${rows.map(u => `<tr>
        <td><strong>${escapeHtml(u.display_name ?? '')}</strong><br><span class="adm-note">${escapeHtml(u.email)}${u.is_admin ? ' · admin' : ''}</span></td>
        <td><span class="adm-pill adm-pill--${escapeHtml(u.status)}">${escapeHtml(u.status)}</span></td>
        <td>${u.status === 'lifetime' ? '—' : `${fmtDate(u.status === 'paid' ? u.paid_until : u.trial_ends_at)}${u.days_left != null && u.status !== 'expired' ? `<br><span class="adm-note">${u.days_left} d left</span>` : ''}`}</td>
        <td>${fmtDate(u.created_at)}</td><td>${u.paid_count}</td>
        <td><div class="adm-inline"><input class="adm-input adm-input--sm" data-days="${u.id}" value="30" inputmode="numeric" aria-label="Days">
          <button class="adm-btn" data-extend="${u.id}" data-kind="trial" type="button" title="Extend the free trial">+ Trial</button>
          <button class="adm-btn" data-extend="${u.id}" data-kind="paid" type="button" title="Give paid days">+ Paid</button></div></td></tr>`).join('')}
      </tbody></table></div>
      ${rows.length ? '' : '<p class="adm-note">No users found.</p>'}
    </section>`
  body.querySelector('#user-search')!.addEventListener('submit', e => { e.preventDefault(); userSearch = (body.querySelector('#user-q') as HTMLInputElement).value.trim(); void render() })
  body.querySelectorAll<HTMLButtonElement>('[data-extend]').forEach(b => b.addEventListener('click', () => {
    const days = parseInt((body.querySelector(`[data-days="${b.dataset.extend}"]`) as HTMLInputElement).value, 10)
    if (!Number.isFinite(days) || days === 0) { toast('Enter the number of days', true); return }
    void run(async () => { await rpc('admin_extend_access', { p_user: b.dataset.extend, p_days: days, p_kind: b.dataset.kind }); await renderUsers(body) }, `${days > 0 ? 'Added' : 'Removed'} ${Math.abs(days)} days`)
  }))
}

// ─── Payments ────────────────────────────────────────────────────────────────

async function renderPayments(body: HTMLElement): Promise<void> {
  const rows = await rpc<Row[]>('admin_list_payments')
  const total = rows.filter(r => r.status === 'paid' && r.currency === 'INR').reduce((n, r) => n + r.amount_paise, 0)
  body.innerHTML = `
    <section class="adm-card">
      <h2>Payments</h2>
      <p class="adm-note">Received (last 200): <strong>${fmtMoney(total, 'INR')}</strong></p>
      ${rows.length ? `<div class="adm-scroll"><table class="adm-table"><thead><tr><th>When</th><th>User</th><th>Plan</th><th>Amount</th><th>Status</th></tr></thead><tbody>
        ${rows.map(p => `<tr><td>${fmtDate(p.paid_at ?? p.created_at)}</td><td>${escapeHtml(p.email)}</td><td>${escapeHtml(p.plan)}</td><td>${fmtMoney(p.amount_paise, p.currency)}</td>
          <td><span class="adm-pill adm-pill--${escapeHtml(p.status)}">${escapeHtml(p.status)}</span></td></tr>`).join('')}</tbody></table></div>` : '<p class="adm-note">No payments yet.</p>'}
    </section>`
}

// ─── Start ───────────────────────────────────────────────────────────────────

/** Rejects if a step takes too long, so the page shows what stalled instead of "Loading…" forever. */
function within<T>(what: string, p: Promise<T>, ms = 12000): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error(`${what} is taking too long`)), ms))])
}

async function init(): Promise<void> {
  const { data } = await within('Checking your sign-in', supabase.auth.getSession())
  const user = data.session?.user
  if (!user) { root.innerHTML = '<div class="adm-gate"><h1>Startnook Admin</h1><p>Sign in to Startnook in a new tab first, then reopen this page.</p></div>'; return }
  let admin = false
  let why = ''
  try { admin = (await within('Checking admin access', rpc<boolean>('is_admin'))) === true } catch (e) { why = e instanceof Error ? e.message : '' }
  if (!admin) { root.innerHTML = `<div class="adm-gate"><h1>No access</h1><p>This account is not an admin.</p>${why ? `<p class="adm-note">${escapeHtml(why)}</p>` : ''}</div>`; return }
  shell(user.email ?? '')
  await render()
}

init().catch(err => { console.error('[Startnook Admin]', err); root.innerHTML = `<div class="adm-gate"><h1>Something went wrong</h1><p>${escapeHtml(err instanceof Error ? err.message : 'Reload the page to try again.')}</p></div>` })
