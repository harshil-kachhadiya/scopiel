import { wallpaperModule, PRESETS } from '@/modules/wallpaper'
import { themeEngine } from '@/modules/themeEngine'
import { authModule } from '@/modules/auth'
import { welcomeNoteId } from '@/modules/starters'
import { storageManager } from '@/utils/StorageManager'
import { escapeHtml, faviconImg, hydrateFavicons } from '@/utils/domHelpers'
import { icon } from '@/utils/icons'
import {
  Sparkles, Image as ImageIcon, Plus, MousePointer2, Check, ArrowRight, ArrowLeft, X,
  StickyNote, ListChecks, Timer, History, Keyboard,
} from 'lucide'

/**
 * First-run welcome tour (about 30 seconds):
 *   1 Hello  →  2 Pick a wallpaper  →  3 Add shortcuts  →  4 Learn the gestures  →  5 Ready
 * Shown once per person: it counts as seen as soon as it opens (closing the tab halfway does not bring it back), and the
 * account remembers it for their other computers (syncManager). It can be replayed from the shortcuts popup (`?`).
 */

const KEY_DONE  = 'scopiel_onboarded'
const KEY_LINKS = 'scopiel_quick_links'

const WALLPAPER_IDS = ['planet-rise', 'summer-beach', 'venice-night', 'coral-moon', 'moonlit-clouds', 'fuji-sakura']

const SUGGESTED = [
  { title: 'YouTube',  url: 'https://www.youtube.com/', color: '#ff0033' },
  { title: 'Gmail',    url: 'https://mail.google.com/', color: '#ea4335' },
  { title: 'GitHub',   url: 'https://github.com/',      color: '#24292f' },
  { title: 'ChatGPT',  url: 'https://chatgpt.com/',     color: '#10a37f' },
  { title: 'Claude',   url: 'https://claude.ai/',       color: '#d97757' },
  { title: 'Notion',   url: 'https://www.notion.so/',   color: '#111111' },
  { title: 'LinkedIn', url: 'https://www.linkedin.com/', color: '#0a66c2' },
  { title: 'Spotify',  url: 'https://open.spotify.com/', color: '#1db954' },
]

interface QuickLink { id: string; title: string; url: string; color: string }

export function isOnboarded(): boolean { return storageManager.get<boolean>(KEY_DONE) === true }

let active: Welcome | null = null

/** Open the tour. `force` replays it even if it was finished before. */
export function openWelcome(force = false): void {
  if (active) return
  if (!force && isOnboarded()) return
  active = new Welcome()
  active.open()
}

class Welcome {
  private readonly root: HTMLElement
  private step = 0
  private readonly total = 5
  private picked = new Set<string>()
  private readonly opener = document.activeElement as HTMLElement | null

  constructor() {
    this.root = document.createElement('div')
    this.root.className = 'welcome'
    this.root.setAttribute('role', 'dialog')
    this.root.setAttribute('aria-modal', 'true')
    this.root.setAttribute('aria-label', 'Welcome to Startnook')

    // Remember what is already a shortcut so we never add duplicates.
    const existing = storageManager.get<QuickLink[]>(KEY_LINKS) ?? []
    this.existingHosts = new Set(existing.map(l => this.host(l.url)))
  }
  private existingHosts: Set<string>

  private host(url: string): string { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return url } }

  open(): void {
    storageManager.set(KEY_DONE, true)
    document.body.appendChild(this.root)
    this.render()
    void this.root.offsetWidth
    this.root.classList.add('is-open')
    document.addEventListener('keydown', this.onKey, true)
  }

  private finish(): void {
    document.removeEventListener('keydown', this.onKey, true)
    this.commitShortcuts()
    this.root.classList.remove('is-open')
    this.root.classList.add('is-closing')
    setTimeout(() => this.root.remove(), 260)
    active = null
    this.opener?.focus?.({ preventScroll: true })
  }

  private onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); this.finish() }
    else if (e.key === 'ArrowRight' && !(e.target as HTMLElement).closest('input,textarea')) { e.preventDefault(); this.next() }
    else if (e.key === 'ArrowLeft'  && !(e.target as HTMLElement).closest('input,textarea')) { e.preventDefault(); this.back() }
    else if (e.key === 'Tab') this.trap(e)
  }

  private trap(e: KeyboardEvent): void {
    const items = [...this.root.querySelectorAll<HTMLElement>('button:not([disabled]), [tabindex="0"]')].filter(el => el.offsetParent !== null)
    if (!items.length) return
    const first = items[0], last = items[items.length - 1]
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
  }

  private next(): void { if (this.step < this.total - 1) { this.step++; this.render() } else this.finish() }
  private back(): void { if (this.step > 0) { this.step--; this.render() } }

  // ─── Saving shortcuts ───────────────────────────────────────────────────────

  private commitShortcuts(): void {
    if (!this.picked.size) return
    const links = storageManager.get<QuickLink[]>(KEY_LINKS) ?? []
    for (const url of this.picked) {
      const s = SUGGESTED.find(x => x.url === url)
      if (!s || links.length >= 8 || this.existingHosts.has(this.host(s.url))) continue
      links.push({ id: crypto.randomUUID(), title: s.title, url: s.url, color: s.color })
    }
    storageManager.set(KEY_LINKS, links)
    window.dispatchEvent(new CustomEvent('scopiel:quicklinks-changed'))
    this.picked.clear()
  }

  // ─── Steps ──────────────────────────────────────────────────────────────────

  private stepHello(): string {
    const name = authModule.getUser()?.display_name?.split(' ')[0]
    return `
      <div class="welcome__hero">
        <span class="welcome__badge">${icon(Sparkles, 30)}</span>
        <h2 class="welcome__title">Welcome${name ? `, ${escapeHtml(name)}` : ''} to Startnook</h2>
        <p class="welcome__lead">Your new tab, built around you. Let's set it up in about 30 seconds — four quick steps.</p>
        <ul class="welcome__list">
          <li>${icon(ImageIcon, 18)}<span>Pick a look you love</span></li>
          <li>${icon(Plus, 18)}<span>Add your favourite sites</span></li>
          <li>${icon(MousePointer2, 18)}<span>Learn two tiny gestures</span></li>
        </ul>
      </div>`
  }

  private stepWallpaper(): string {
    const items = WALLPAPER_IDS.map(id => PRESETS.find(p => p.id === id)).filter(Boolean) as typeof PRESETS
    const current = wallpaperModule.getCurrent().id
    return `
      <h2 class="welcome__title">Pick a wallpaper</h2>
      <p class="welcome__lead">Tap one to try it right now. There are many more under the <b>Wallpaper</b> button.</p>
      <div class="welcome__walls">
        ${items.map(w => `
          <button type="button" class="welcome__wall ${w.id === current ? 'is-on' : ''}" data-wall="${w.id}" aria-pressed="${w.id === current}" aria-label="${escapeHtml(w.name)}">
            <img src="${escapeHtml(w.thumb)}" alt="" loading="lazy" draggable="false" />
            <span class="welcome__wall-name">${escapeHtml(w.name)}</span>
            <span class="welcome__wall-check">${icon(Check, 13, { stroke: 3 })}</span>
          </button>`).join('')}
      </div>`
  }

  private stepShortcuts(): string {
    const avail = SUGGESTED.filter(s => !this.existingHosts.has(this.host(s.url)))
    return `
      <h2 class="welcome__title">Add your favourite sites</h2>
      <p class="welcome__lead">Choose a few — they appear as one-click tiles under the search bar. You can change them any time.</p>
      <div class="welcome__sites">
        ${avail.map(s => {
          const on = this.picked.has(s.url)
          return `<button type="button" class="welcome__site ${on ? 'is-on' : ''}" data-site="${escapeHtml(s.url)}" aria-pressed="${on}">
            <span class="welcome__site-ico">${faviconImg(s.url, s.title, 'welcome__fav', 64)}</span>
            <span class="welcome__site-name">${escapeHtml(s.title)}</span>
            <span class="welcome__site-check">${icon(Check, 12, { stroke: 3.2 })}</span>
          </button>`
        }).join('')}
      </div>
      <p class="welcome__count" id="welcome-count">${this.picked.size ? `${this.picked.size} selected` : 'Pick 3 or more for the best start'}</p>`
  }

  private stepGestures(): string {
    return `
      <h2 class="welcome__title">Two gestures worth knowing</h2>
      <p class="welcome__lead">No buttons to hunt for — just move your mouse.</p>
      <div class="welcome__gest">
        <div class="welcome__card">
          <div class="welcome__screen" aria-hidden="true">
            <span class="zone zone--left">${icon(StickyNote, 15)}<i>Notes</i></span>
            <span class="zone zone--rt">${icon(ListChecks, 15)}<i>Tasks</i></span>
            <span class="zone zone--rb">${icon(Timer, 15)}<i>Timer</i></span>
            <span class="zone zone--bottom">${icon(History, 15)}<i>History</i></span>
            <span class="welcome__screen-mid"></span>
          </div>
          <h3>Click the edges</h3>
          <p>Left edge opens <b>Notes</b>. Right edge opens <b>Tasks</b> (top) or the <b>Timer</b> (bottom). The bottom edge shows <b>History</b>.</p>
        </div>
        <div class="welcome__card">
          <div class="welcome__ctrl" aria-hidden="true">
            <div class="welcome__ctrl-row"><kbd>Ctrl</kbd><span>+</span><b>hover</b><em>search icon</em><span class="arrow">→</span><i>round engine menu</i></div>
            <div class="welcome__ctrl-row"><kbd>Ctrl</kbd><span>+</span><b>hover</b><em>your shortcuts</em><span class="arrow">→</span><i>top &amp; recent sites</i></div>
          </div>
          <h3>Hold Ctrl and hover</h3>
          <p>A quick way to switch search engines, or jump to your most visited sites. Press <kbd>?</kbd> any time to see every shortcut.</p>
        </div>
      </div>`
  }

  private stepReady(): string {
    return `
      <div class="welcome__hero">
        <span class="welcome__badge welcome__badge--ok">${icon(Check, 30, { stroke: 2.4 })}</span>
        <h2 class="welcome__title">You're all set</h2>
        <p class="welcome__lead">Start typing anywhere to search. Everything you've chosen is saved on this device.</p>
        <div class="welcome__keys">
          <span><kbd>?</kbd> all shortcuts</span><span><kbd>N</kbd> notes</span><span><kbd>T</kbd> tasks</span><span><kbd>R</kbd> timer</span><span><kbd>/</kbd> bookmarks</span>
        </div>
        ${welcomeNoteId() ? `<button type="button" class="welcome__link" data-act="note">${icon(StickyNote, 15)}<span>Open my welcome note</span></button>` : ''}
        <button type="button" class="welcome__link" data-act="kbd">${icon(Keyboard, 15)}<span>See all shortcuts</span></button>
      </div>`
  }

  // ─── Render ─────────────────────────────────────────────────────────────────

  private render(): void {
    const body = [this.stepHello, this.stepWallpaper, this.stepShortcuts, this.stepGestures, this.stepReady][this.step].call(this)
    const last = this.step === this.total - 1
    const first = this.step === 0
    this.root.innerHTML = `
      <div class="welcome__scrim"></div>
      <div class="welcome__card-wrap">
        <div class="welcome__panel" data-step="${this.step}">
          <button type="button" class="welcome__skip" data-act="skip" aria-label="Skip the tour">${first || !last ? 'Skip' : ''}${icon(X, 16)}</button>
          <div class="welcome__body" key="${this.step}">${body}</div>
          <div class="welcome__foot">
            <div class="welcome__dots" role="presentation">${Array.from({ length: this.total }, (_, i) => `<i class="${i === this.step ? 'is-on' : i < this.step ? 'is-done' : ''}"></i>`).join('')}</div>
            <div class="welcome__nav">
              ${first ? '' : `<button type="button" class="welcome__btn welcome__btn--ghost" data-act="back">${icon(ArrowLeft, 16)}<span>Back</span></button>`}
              <button type="button" class="welcome__btn welcome__btn--primary" data-act="next" ${''}>
                <span>${first ? "Let's go" : last ? 'Start using Startnook' : 'Next'}</span>${last ? icon(Check, 16, { stroke: 2.6 }) : icon(ArrowRight, 16)}
              </button>
            </div>
          </div>
        </div>
      </div>`
    hydrateFavicons(this.root)
    this.wire()
    this.root.querySelector<HTMLElement>('[data-act="next"]')?.focus({ preventScroll: true })
  }

  private wire(): void {
    this.root.querySelector('[data-act="skip"]')?.addEventListener('click', () => this.finish())
    this.root.querySelector('[data-act="back"]')?.addEventListener('click', () => this.back())
    this.root.querySelector('[data-act="next"]')?.addEventListener('click', () => this.next())
    this.root.querySelector('[data-act="note"]')?.addEventListener('click', () => {
      const id = welcomeNoteId()
      this.finish()
      if (id) window.dispatchEvent(new CustomEvent('scopiel:open-note', { detail: id }))
    })
    this.root.querySelector('[data-act="kbd"]')?.addEventListener('click', async () => {
      this.finish()
      const { openShortcuts } = await import('@/components/ShortcutsModal/ShortcutsModal')
      openShortcuts()
    })

    this.root.querySelectorAll<HTMLButtonElement>('[data-wall]').forEach(b => {
      b.addEventListener('click', async () => {
        const preset = PRESETS.find(p => p.id === b.dataset.wall)
        if (!preset) return
        await wallpaperModule.setPreset(preset)
        themeEngine.applyForWallpaper(preset)
        this.root.querySelectorAll<HTMLElement>('[data-wall]').forEach(x => {
          const on = x === b
          x.classList.toggle('is-on', on); x.setAttribute('aria-pressed', String(on))
        })
      })
    })

    this.root.querySelectorAll<HTMLButtonElement>('[data-site]').forEach(b => {
      b.addEventListener('click', () => {
        const url = b.dataset.site!
        this.picked.has(url) ? this.picked.delete(url) : this.picked.add(url)
        b.classList.toggle('is-on', this.picked.has(url))
        b.setAttribute('aria-pressed', String(this.picked.has(url)))
        const c = this.root.querySelector('#welcome-count')
        if (c) c.textContent = this.picked.size ? `${this.picked.size} selected` : 'Pick 3 or more for the best start'
      })
    })
  }
}
