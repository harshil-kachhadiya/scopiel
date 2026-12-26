import { Check, Copy, Dices, Eye, EyeOff, Info, KeyRound, TriangleAlert, Undo2 } from 'lucide'
import { PRICE_USD, usd } from '@/modules/pricing'
import { freeList, premiumOn, renewals, saveSetting, setting, settings, type Setting } from './api'
import { panel, type Page } from './page'
import { premiumCard, renewalWarning, turnPremium } from './premium'
import { ask, broken, copy, count, html, icon, loadingRows, note, num, type Safe } from './ui'

type Part = Safe | string
interface Field {
  label: string
  kind: 'number' | 'switch' | 'secret' | 'text'
  hint: (value: string) => Part
  before?: string
  after?: string
  min?: number
  /** Shown next to Save: what the new value changes. */
  then?: (value: string) => Part
}

const MAX_CODE = 64                                                      // the sign-in screen takes no more
const whole = (v: string): string => v.replace(/[\s,₹]/g, '')            // "1,799" is fine too
const percent = (): number | null => { const m = +whole(current('price_monthly_inr')), y = +whole(current('price_annual_inr')); return m > 0 && y > 0 ? Math.round((1 - y / (m * 12)) * 100) : null }

const FIELDS: Record<string, Field> = {
  trial_days: { label: 'Free trial', kind: 'number', after: 'days', min: 0,
    hint: v => whole(v) === '0' ? '0 means no trial: new people see the payment screen at once.' : 'For new accounts only. Existing accounts keep their end date.' },
  trial_notice_days: { label: 'Notice before the trial ends', kind: 'number', after: 'days', min: 0,
    hint: v => whole(v) === '0' ? '0 means people get no notice.' : 'The “trial ending” notice appears this many days before the end.' },
  price_monthly_inr: { label: 'Monthly price', kind: 'number', before: '₹', min: 1,
    hint: () => `Razorpay charges this. The payment screen shows it next to ${usd(PRICE_USD.monthly)}, which is fixed in the app.`,
    then: () => 'New payments use it at once. Automatic renewals that already run keep their old price.' },
  price_annual_inr: { label: 'Yearly price', kind: 'number', before: '₹', min: 1,
    hint: () => { const p = percent(); return html`Razorpay charges this. The payment screen shows it next to ${usd(PRICE_USD.annual)}, which is fixed in the app.${p === null ? '' : p > 0 ? ` That is ${p}% less than 12 months.` : ' That is not less than 12 months.'}` },
    then: () => 'New payments use it at once. Automatic renewals that already run keep their old price.' },
  renewal_enabled: { label: 'Automatic renewal', kind: 'switch',
    hint: () => 'Customers can choose it when they pay. It needs Subscriptions switched on at Razorpay. When this is off, each payment is for one month or year, and renewals that already run go on.' },
  otp_bypass_enabled: { label: 'Access code on the sign-in screen', kind: 'switch',
    hint: () => 'Shows “Have an access code?” when somebody signs in.' },
  otp_bypass_code: { label: 'Access code', kind: 'secret',
    hint: () => { const n = freeList.data?.length; return n === undefined ? 'Works only for the emails on the Free access list.' : `Works only for the Free access list (${count(n, 'email')}).` },
    then: v => !v.trim() ? 'Without a code nobody can sign in this way.' : v.trim().length < 12 ? 'Short codes are easy to guess. Better: 12 characters or more.' : current('otp_bypass_code', true) ? 'The old code stops working at once.' : '' },
  max_note_words:     { label: 'Words in one note', kind: 'number', min: 1, hint: () => 'A note that is already longer stays as it is. It can only get shorter.' },
  max_top_links:      { label: 'Shortcuts in the top bar', kind: 'number', min: 1, hint: () => 'How many a person can add.' },
  max_custom_engines: { label: 'Own search engines', kind: 'number', min: 1, hint: () => 'How many a person can add.' },
  max_pinned_engines: { label: 'Pinned search engines', kind: 'number', min: 1, hint: () => 'How many a person can pin under the search bar.' },
}
const PREMIUM = ['trial_days', 'trial_notice_days', 'price_monthly_inr', 'price_annual_inr', 'renewal_enabled']
const CODE = ['otp_bypass_enabled', 'otp_bypass_code']
const LIMITS = ['max_note_words', 'max_top_links', 'max_custom_engines', 'max_pinned_engines']

/** A setting this version does not know (added in the database): its key is the label, its value says what kind it is. */
const fieldOf = (r: Setting): Field => FIELDS[r.key] ?? { label: r.key, kind: r.value === 'true' || r.value === 'false' ? 'switch' : 'text', hint: () => r.description ?? '' }

// ─── What is typed, being saved, just saved, or wrong ────────────────────────

const drafts = new Map<string, string>(), errors = new Map<string, string>(), saving = new Set<string>(), saved = new Set<string>()
let codeVisible = false

const current = (key: string, stored = false): string => (stored ? undefined : drafts.get(key)) ?? setting(key)?.value ?? ''
const clean = (f: Field, v: string): string => f.kind === 'number' ? whole(v) : v.trim()
const changed = (r: Setting): boolean => { const d = drafts.get(r.key); return d !== undefined && clean(fieldOf(r), d) !== r.value }
const unsaved = (): Setting[] => (settings.data ?? []).filter(changed)

function wrong(r: Setting): string {
  const f = fieldOf(r), v = clean(f, drafts.get(r.key) ?? r.value)
  if (f.kind === 'secret') return v.length > MAX_CODE ? `The sign-in screen takes ${MAX_CODE} characters at most.` : ''
  if (f.kind !== 'number') return ''
  if (!/^\d{1,6}$/.test(v)) return `Enter a whole number from ${f.min ?? 0} to 999,999.`
  return +v < (f.min ?? 0) ? `Enter ${f.min} or more.` : ''
}

async function save(r: Setting, value: string): Promise<boolean> {
  saving.add(r.key); errors.delete(r.key); panel.draw()
  try {
    await saveSetting(r, value)
    drafts.delete(r.key); saved.add(r.key)
    window.setTimeout(() => { saved.delete(r.key); panel.draw() }, 3500)
    return true
  } catch (e) { errors.set(r.key, e instanceof Error ? e.message : 'Something went wrong.'); return false } finally { saving.delete(r.key); panel.draw() }
}

const randomCode = (): string => {
  const a = new Uint8Array(18); crypto.getRandomValues(a)
  return Array.from(a, b => 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'[b % 55]).join('')
}

// ─── One setting ─────────────────────────────────────────────────────────────

const show = (f: Field, v: string): string => f.kind === 'secret' ? '' : !v ? 'empty' : f.before ? `${f.before}${num(+v)}` : f.kind === 'number' ? `${num(+v)}${f.after ? ` ${f.after}` : ''}` : `“${v}”`
const said = (key: string): Safe => html`<span class="saved" role="status">${saved.has(key) && html`${icon(Check, 15, 2.6)}Saved`}</span>`

function toggle(key: string, on: boolean, busy: boolean, cls = '', label = ''): Safe {
  return html`<button class="switch ${cls}${busy ? ' is-busy' : ''}" type="button" role="switch" aria-checked="${String(on)}" ${label ? html`aria-label="${label}"` : html`aria-labelledby="l-${key}"`} aria-describedby="h-${key}" data-act="switch" data-key="${key}" data-f="sw-${key}"${busy ? html` aria-disabled="true"` : ''}><span></span></button>`
}

function row(r: Setting): Safe {
  const f = fieldOf(r), value = drafts.get(r.key) ?? (f.kind === 'number' && /^\d+$/.test(r.value) ? num(+r.value) : r.value), busy = saving.has(r.key), id = `f-${r.key}`
  const text = (label: Safe): Safe => html`<div class="row__text">${label}<p class="hint" id="h-${r.key}">${f.hint(value)}</p></div>`
  if (f.kind === 'switch') return html`<div class="row row--switch" data-key="row-${r.key}">${text(html`<span class="row__label" id="l-${r.key}">${f.label}</span>`)}
    <div class="row__ctl">${said(r.key)}${toggle(r.key, r.value === 'true', busy)}</div>
    ${errors.has(r.key) && html`<p class="field-error" role="alert">${errors.get(r.key)!}</p>`}</div>`

  const dirty = changed(r), bad = errors.get(r.key) ?? (dirty ? wrong(r) : ''), then = dirty && !bad ? f.then?.(clean(f, value)) : ''
  const from = show(f, r.value), to = show(f, clean(f, value))
  return html`<div class="row${dirty ? ' is-dirty' : ''}" data-key="row-${r.key}">${text(html`<label class="row__label" for="${id}">${f.label}</label>`)}
    <div class="row__ctl">${said(r.key)}
      <div class="box${f.kind === 'number' ? ' box--num' : ' box--long'}${bad ? ' is-bad' : ''}">${f.before && html`<span class="box__unit">${f.before}</span>`}
        <input class="box__in${f.kind === 'secret' ? ' box__in--code' : ''}" id="${id}" type="${f.kind === 'secret' && !codeVisible ? 'password' : 'text'}" value="${value}" ${f.kind === 'number' ? html`inputmode="numeric" maxlength="9"` : f.kind === 'secret' ? html`maxlength="${MAX_CODE}" placeholder="No code yet"` : html`maxlength="500"`} autocomplete="off" autocapitalize="none" spellcheck="false" data-field="${r.key}" data-f="${id}" aria-describedby="h-${r.key} b-${r.key}" aria-invalid="${String(!!bad)}">
        ${f.after && html`<span class="box__unit">${f.after}</span>`}
        ${f.kind === 'secret' && html`<button class="icon-btn icon-btn--sm" type="button" data-act="show-code" data-f="show-code" aria-pressed="${String(codeVisible)}" aria-label="Show the code" title="${codeVisible ? 'Hide' : 'Show'}">${icon(codeVisible ? EyeOff : Eye, 17)}</button>${value && html`<button class="icon-btn icon-btn--sm" type="button" data-act="copy-code" data-f="copy-code" aria-label="Copy the code" title="Copy">${icon(Copy, 16)}</button>`}`}
      </div>${f.kind === 'secret' && html`<button class="btn" type="button" data-act="new-code" data-f="new-code">${icon(Dices, 16)}Generate</button>`}</div>
    <div class="row__bar" id="b-${r.key}"${dirty || bad ? '' : html` hidden`}>
      <div class="row__what">${bad ? html`<p class="field-error" role="alert">${bad}</p>` : dirty ? html`<p>${f.kind === 'secret' ? (r.value ? 'New code, not saved yet.' : 'Not saved yet.') : html`From ${from} to <strong>${to}</strong>.`} ${then || ''}</p>` : ''}</div>
      ${dirty && html`<div class="row__acts"><button class="btn btn--quiet" type="button" data-act="undo" data-key="${r.key}" data-f="undo-${r.key}">${icon(Undo2, 15)}Undo</button>
        <button class="btn btn--main${busy ? ' is-busy' : ''}" type="button" data-act="save" data-key="${r.key}" data-f="save-${r.key}"${busy || wrong(r) ? html` aria-disabled="true"` : ''}>Save</button></div>`}
    </div></div>`
}

const block = (id: string, title: string, about: Part, content: Safe): Safe => html`<section class="block" aria-labelledby="t-${id}" data-key="block-${id}"><div class="block__head"><h2 id="t-${id}">${title}</h2><p>${about}</p></div><div class="block__main">${content}</div></section>`
const rows = (keys: string[]): Safe => html`<div class="card card--rows">${keys.map(k => setting(k)).filter((r): r is Setting => !!r).map(row)}</div>`

function content(all: Setting[]): Safe {
  const on = premiumOn(), sw = setting('premium_enabled'), codeOn = setting('otp_bypass_enabled')?.value === 'true'
  const known = new Set(['premium_enabled', ...PREMIUM, ...CODE, ...LIMITS]), other = all.filter(r => !known.has(r.key)).map(r => r.key)
  return html`
    ${block('premium', 'Premium', 'One switch for everyone, for new and existing accounts. New tabs follow within a minute.', html`
      ${sw ? premiumCard(html`<div class="hero__switch">${toggle('premium_enabled', on, saving.has('premium_enabled'), 'switch--big', 'Premium')}<span aria-hidden="true">${on ? 'On' : 'Off'} for everyone</span></div>`, html`<h3 id="h-premium_enabled">Premium is ${on ? 'on' : 'off'}</h3>`)
        : note('info', html`<p><strong>This database does not have the Premium switch yet.</strong> Until <code>docs/schema/11_premium_switch.sql</code> is run in Supabase, Startnook works with trial and plans.</p>`, Info)}
      ${renewalWarning()}`)}
    ${on && block('plans', 'Trial and prices', 'Used while Premium is on. A change works at once.', rows(PREMIUM))}
    ${block('code', 'Access code', 'Lets the people on the Free access list sign in with a code you choose, without an email.', html`${codeOn && (setting('otp_bypass_code')?.value
      ? note('warn', html`<p><strong>The access code is on.</strong> Whoever knows it can sign in as anyone on the Free access list. Switch it off when nobody needs it.</p>`)
      : note('warn', html`<p><strong>The switch is on, but there is no code.</strong> “Have an access code?” does not appear until you save one.</p>`))}${rows(CODE)}`)}
    ${block('limits', 'App limits', 'How much one person can add. These count whether Premium is on or off.', rows(LIMITS))}
    ${other.length > 0 && block('other', 'Other settings', 'These are in the database, but this version of the panel does not know them.', rows(other))}`
}

// ─── The page ────────────────────────────────────────────────────────────────

const rowOf = (el: HTMLElement): Setting | undefined => setting(el.dataset.key ?? el.dataset.field ?? '')
const focus = (id: string): void => document.getElementById(id)?.focus()

async function trySave(r: Setting): Promise<void> {
  if (saving.has(r.key) || !changed(r)) return
  if (wrong(r)) { focus(`f-${r.key}`); return }
  await save(r, clean(fieldOf(r), drafts.get(r.key)!))
  focus(`f-${r.key}`)                                                    // the Save button is gone, or there is something to correct
}

export const settingsPage: Page = {
  title: 'Settings',
  about: 'What Startnook offers, and to whom.',
  sources: () => [settings, freeList, ...(premiumOn() ? [] : [renewals])],
  draw: () => settings.data ? content(settings.data) : settings.problem ? html`<section class="card">${broken(settings.problem)}</section>` : html`<div class="hero hero--wait"></div><section class="card">${loadingRows(5)}</section>`,

  dirty: () => unsaved().length > 0,
  async leave() {
    const list = unsaved()
    if (list.length && !await ask({ icon: TriangleAlert, bad: true, title: 'Leave without saving?', yes: 'Leave', no: 'Stay here',
      body: html`<p>Not saved yet: ${list.map(r => fieldOf(r).label).join(', ')}.</p>` })) return false
    drafts.clear(); errors.clear(); codeVisible = false
    return true
  },

  bind(body) {
    body.addEventListener('input', e => {
      const el = e.target as HTMLInputElement, key = el.dataset.field
      if (!key) return
      drafts.set(key, el.value); errors.delete(key); saved.delete(key)
      if (!(e as InputEvent).isComposing) panel.draw()
    })
    body.addEventListener('keydown', e => {
      const el = e.target as HTMLInputElement, r = el.dataset?.field ? setting(el.dataset.field) : undefined
      if (!r) return
      if (e.key === 'Enter' && !e.isComposing) void trySave(r)
      if (e.key === 'Escape' && drafts.has(r.key)) { e.preventDefault(); drafts.delete(r.key); errors.delete(r.key); panel.draw() }
    })
  },

  acts: {
    async switch(el) {
      const r = rowOf(el)
      if (!r || saving.has(r.key)) return
      const on = r.value !== 'true'
      if (r.key === 'premium_enabled') { await turnPremium(on); return }
      if (r.key === 'otp_bypass_enabled' && on) {
        const list = freeList.data, code = setting('otp_bypass_code')?.value
        if (!await ask({ icon: KeyRound, title: 'Switch the access code on?', yes: 'Switch on',
          body: html`<ul class="facts"><li>${code ? 'The sign-in screen shows “Have an access code?”.' : 'The sign-in screen shows “Have an access code?” once you have saved a code.'}</li>
            <li>Whoever knows the code can sign in as anyone on the Free access list${list ? ` (${count(list.length, 'email')})` : ''}, without a code by email. If your own address is on the list, that includes this admin account.</li>
            <li>After 5 wrong tries an email is blocked for 15 minutes.</li></ul>` })) return
      }
      await save(r, String(on))
    },
    save: el => { const r = rowOf(el); if (r) void trySave(r) },
    undo: el => { const r = rowOf(el); if (r) { drafts.delete(r.key); errors.delete(r.key); panel.draw(); focus(`f-${r.key}`) } },
    'show-code': () => { codeVisible = !codeVisible; panel.draw() },
    'copy-code': () => { void copy(current('otp_bypass_code'), 'Code') },
    'new-code': () => { drafts.set('otp_bypass_code', randomCode()); errors.delete('otp_bypass_code'); codeVisible = true; panel.draw() },
  },
}
