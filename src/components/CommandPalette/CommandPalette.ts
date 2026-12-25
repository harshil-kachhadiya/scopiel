import { AUTH_ENABLED } from '@/modules/featureFlags'
import { openUrl } from '@/utils/openUrl'
import Fuse from 'fuse.js'
import { wallpaperModule, PRESETS } from '@/modules/wallpaper'
import { themeEngine } from '@/modules/themeEngine'
import { bookmarksModule } from '@/modules/bookmarks'
import { customEngines, CHROME_ENGINE } from '@/modules/customEngines'
import { pomodoroModule } from '@/modules/pomodoro'
import { authModule } from '@/modules/auth'
import { storageManager } from '@/utils/StorageManager'
import { escapeHtml, faviconImg, hydrateFavicons, hostOf } from '@/utils/domHelpers'
import { icon } from '@/utils/icons'
import type { IconNode } from 'lucide'
import {
  Search, CornerDownLeft, StickyNote, ListChecks, Timer, History, Focus, Keyboard, Image as ImageIcon,
  Play, Pause, RotateCcw, SkipForward, Globe, LogIn, LogOut, Sparkles, Bookmark, Palette, ArrowUp, ArrowDown, Settings2,
} from 'lucide'

/**
 * Command palette (Ctrl + K) — one box to reach any feature.
 * Type to filter; ↑ ↓ to move, Enter to run, Esc to close.
 * The app registers the "open a panel" commands; everything else (wallpapers, engines,
 * shortcuts, bookmarks, timer actions) is gathered here when the palette opens.
 */

export interface Command {
  id:        string
  title:     string
  group:     string
  keywords?: string
  hint?:     string          // shortcut shown on the right, e.g. "N"
  node?:     IconNode
  site?:     string          // show a favicon instead of an icon
  run:       () => void | Promise<void>
}

const KEY_LINKS  = 'scopiel_quick_links'
const KEY_ENGINE = 'scopiel_search_engine'
const KEY_RECENT = 'scopiel_palette_recent'
const MAX_RESULTS = 24
const MAX_WALLPAPERS = 8

let instance: CommandPalette | null = null

export function registerPalette(base: () => Command[]): void {
  instance = new CommandPalette(base)
}
export function openPalette(): void { instance?.open() }

class CommandPalette {
  private root: HTMLElement | null = null
  private all: Command[] = []
  private shown: Command[] = []
  private idx = 0
  private query = ''
  private opener: HTMLElement | null = null

  constructor(private readonly base: () => Command[]) {
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        e.stopPropagation()
        this.root ? this.close() : this.open()
      }
    }, true)
  }

  // ─── Command gathering ───────────────────────────────────────────────────────

  private gather(): Command[] {
    const cmds: Command[] = [...this.base()]

    // Timer actions that fit the current state
    const st = pomodoroModule.getState().status
    if (st === 'running') cmds.push({ id: 't-pause', title: 'Pause timer', group: 'Timer', node: Pause, keywords: 'pomodoro stop break', hint: 'P', run: () => { pomodoroModule.pause() } })
    else if (st === 'paused') cmds.push({ id: 't-resume', title: 'Resume timer', group: 'Timer', node: Play, keywords: 'pomodoro continue', hint: 'P', run: () => { pomodoroModule.resume() } })
    else cmds.push({ id: 't-start', title: 'Start focus timer', group: 'Timer', node: Play, keywords: 'pomodoro begin work session start timer', hint: 'P', run: () => { pomodoroModule.start() } })
    if (st !== 'idle') {
      cmds.push({ id: 't-reset', title: 'Reset timer', group: 'Timer', node: RotateCcw, keywords: 'pomodoro restart', run: () => { pomodoroModule.reset() } })
      cmds.push({ id: 't-skip', title: 'Skip to next session', group: 'Timer', node: SkipForward, keywords: 'pomodoro next', run: () => { pomodoroModule.skip() } })
    }

    // Wallpapers
    cmds.push({
      id: 'wp-more', title: 'Browse wallpapers…', group: 'Wallpaper', node: ImageIcon, keywords: 'change background library more',
      run: async () => { const { WallpaperPicker } = await import('@/components/WallpaperPicker/WallpaperPicker'); new WallpaperPicker().open() },
    })
    for (const w of PRESETS) {
      cmds.push({
        id: `wp-${w.id}`, title: `Wallpaper: ${w.name}`, group: 'Wallpaper', node: w.theme === 'dark' ? Palette : Sparkles,
        keywords: `${w.theme} ${w.category} background theme`,
        run: async () => { await wallpaperModule.setPreset(w); themeEngine.applyForWallpaper(w) },
      })
    }

    // Search engines
    cmds.push({
      id: `en-${CHROME_ENGINE.id}`, title: 'Search with your Chrome search engine', group: 'Search engine', node: Globe, keywords: 'switch engine change default',
      run: () => { window.dispatchEvent(new CustomEvent('scopiel:set-engine', { detail: CHROME_ENGINE.id })) },
    })
    for (const e of customEngines.listLocal()) {
      cmds.push({
        id: `en-${e.id}`, title: `Search with ${e.name}`, group: 'Search engine', site: e.searchUrl, keywords: 'switch engine change default',
        run: () => { window.dispatchEvent(new CustomEvent('scopiel:set-engine', { detail: e.id })) },
      })
    }

    // Your shortcuts
    type Lk = { title: string; url: string; items?: Lk[] }
    const apps = (l: Lk): Lk[] => l.items ? l.items.flatMap(apps) : [l]
    const links = (storageManager.get<Lk[]>(KEY_LINKS) ?? []).flatMap(apps)
    for (const l of links) {
      cmds.push({ id: `ql-${l.url}`, title: l.title, group: 'Your shortcuts', site: l.url, keywords: `${hostOf(l.url)} open site`, run: () => { openUrl(l.url) } })
    }

    // Account
    if (AUTH_ENABLED) cmds.push(authModule.isAuthenticated()
      ? { id: 'acct-out', title: 'Sign out', group: 'Account', node: LogOut, keywords: 'logout account', run: () => { void authModule.signOut() } }
      : { id: 'acct-in', title: 'Sign in', group: 'Account', node: LogIn, keywords: 'login account sync', run: async () => { const { AuthModal } = await import('@/components/AuthModal/AuthModal'); new AuthModal().show() } })

    return cmds
  }

  // ─── Searching ───────────────────────────────────────────────────────────────

  private recentIds(): string[] { return storageManager.get<string[]>(KEY_RECENT) ?? [] }
  private remember(id: string): void {
    storageManager.set(KEY_RECENT, [id, ...this.recentIds().filter(x => x !== id)].slice(0, 6))
  }

  private compute(): Command[] {
    const q = this.query.trim()
    if (!q) {
      const recent = this.recentIds().map(id => this.all.find(c => c.id === id)).filter((c): c is Command => !!c)
      const rest = this.all.filter(c => !recent.includes(c) && ['Open', 'Timer'].includes(c.group))
      return [...recent.map(c => ({ ...c, group: 'Recent' })), ...rest]
    }
    const fuse = new Fuse(this.all, { keys: [{ name: 'title', weight: 3 }, { name: 'keywords', weight: 1 }, { name: 'group', weight: 0.5 }], threshold: 0.38, ignoreLocation: true })
    const hits = fuse.search(q).map(r => r.item)

    // Matching bookmarks
    const marks: Command[] = bookmarksModule.search(q).slice(0, 5).map(b => ({
      id: `bm-${b.id}`, title: b.title || hostOf(b.url), group: 'Bookmarks', site: b.url, keywords: hostOf(b.url),
      run: () => { openUrl(b.url) },
    }))

    const web: Command = {
      id: 'web', title: `Search the web for “${q}”`, group: 'Search', node: Search,
      run: () => { window.dispatchEvent(new CustomEvent('scopiel:search', { detail: q })) },
    }
    // "wallpaper" matches every one of them: a few are enough, so the rest of the list stays in reach
    let papers = 0
    const shown = hits.filter(c => !c.id.startsWith('wp-') || c.id === 'wp-more' || ++papers <= MAX_WALLPAPERS)
    return [...shown.slice(0, MAX_RESULTS), ...marks, web]
  }

  // ─── UI ──────────────────────────────────────────────────────────────────────

  open(): void {
    if (this.root) return
    // Never open on top of the welcome tour or another modal dialog
    if (document.querySelector('.welcome, .modal-overlay, .wpx-preview')) return
    this.opener = document.activeElement as HTMLElement | null
    this.all = this.gather()
    this.query = ''
    this.idx = 0

    const root = document.createElement('div')
    root.className = 'cmdk'
    root.setAttribute('role', 'dialog')
    root.setAttribute('aria-modal', 'true')
    root.setAttribute('aria-label', 'Command palette')
    root.innerHTML = `
      <div class="cmdk__scrim"></div>
      <div class="cmdk__box">
        <div class="cmdk__bar">
          ${icon(Search, 20)}
          <input id="cmdk-input" type="text" placeholder="Type a command or search…" autocomplete="off" spellcheck="false"
                 role="combobox" aria-expanded="true" aria-controls="cmdk-list" aria-autocomplete="list" />
          <kbd>Esc</kbd>
        </div>
        <div class="cmdk__list" id="cmdk-list" role="listbox"></div>
        <div class="cmdk__foot">
          <span>${icon(ArrowUp, 12)}${icon(ArrowDown, 12)} move</span>
          <span>${icon(CornerDownLeft, 12)} run</span>
          <span><kbd>Ctrl</kbd> <kbd>K</kbd> toggle</span>
        </div>
      </div>`
    document.body.appendChild(root)
    this.root = root

    const input = root.querySelector<HTMLInputElement>('#cmdk-input')!
    input.addEventListener('input', () => { this.query = input.value; this.idx = 0; this.render() })
    input.addEventListener('keydown', (e) => this.onKey(e))
    root.querySelector('.cmdk__scrim')!.addEventListener('mousedown', () => this.close())

    this.render()
    void root.offsetWidth
    root.classList.add('is-open')
    input.focus()
  }

  close(): void {
    const root = this.root
    if (!root) return
    this.root = null
    root.classList.remove('is-open')
    root.classList.add('is-closing')
    setTimeout(() => root.remove(), 160)
    this.opener?.focus?.({ preventScroll: true })
  }

  private onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close(); return }
    if (e.key === 'ArrowDown') { e.preventDefault(); this.move(1) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); this.move(-1) }
    else if (e.key === 'Enter') { e.preventDefault(); this.runAt(this.idx) }
    else if (e.key === 'Tab') { e.preventDefault(); this.move(e.shiftKey ? -1 : 1) }
  }

  private move(d: number): void {
    if (!this.shown.length) return
    this.idx = (this.idx + d + this.shown.length) % this.shown.length
    this.paintActive(true)
  }

  private paintActive(scroll: boolean): void {
    const rows = this.root?.querySelectorAll<HTMLElement>('.cmdk__row') ?? []
    rows.forEach((r, i) => {
      const on = i === this.idx
      r.classList.toggle('is-active', on)
      r.setAttribute('aria-selected', String(on))
      if (on && scroll) r.scrollIntoView({ block: 'nearest' })
    })
    const active = rows[this.idx]
    this.root?.querySelector('#cmdk-input')?.setAttribute('aria-activedescendant', active?.id ?? '')
  }

  private runAt(i: number): void {
    const c = this.shown[i]
    if (!c) return
    if (c.id !== 'web') this.remember(c.id)
    this.close()
    // let the palette fade before the action opens its own panel
    setTimeout(() => { void c.run() }, 60)
  }

  private render(): void {
    const list = this.root?.querySelector<HTMLElement>('#cmdk-list')
    if (!list) return
    this.shown = this.compute()
    if (!this.shown.length) {
      list.innerHTML = `<div class="cmdk__empty">${icon(Globe, 22)}<p>No matches</p></div>`
      return
    }
    let html = '', last = ''
    this.shown.forEach((c, i) => {
      if (c.group !== last) { html += `<div class="cmdk__group" role="presentation">${escapeHtml(c.group)}</div>`; last = c.group }
      const ico = c.site ? `<span class="cmdk__ico cmdk__ico--site">${faviconImg(c.site, c.title, 'cmdk__fav', 64, c.group === 'Bookmarks')}</span>` : `<span class="cmdk__ico">${icon(c.node ?? Bookmark, 17)}</span>`
      html += `<div class="cmdk__row" id="cmdk-r${i}" role="option" aria-selected="false" data-i="${i}">${ico}<span class="cmdk__title">${escapeHtml(c.title)}</span>${c.hint ? `<kbd class="cmdk__hint">${escapeHtml(c.hint)}</kbd>` : ''}</div>`
    })
    list.innerHTML = html
    hydrateFavicons(list)
    list.querySelectorAll<HTMLElement>('.cmdk__row').forEach(r => {
      r.addEventListener('mousemove', () => { const i = Number(r.dataset.i); if (i !== this.idx) { this.idx = i; this.paintActive(false) } })
      r.addEventListener('click', () => this.runAt(Number(r.dataset.i)))
    })
    this.paintActive(false)
  }
}

/** Icons used by the app when it registers its base commands. */
export const PaletteIcons = { StickyNote, ListChecks, Timer, History, Focus, Keyboard, Bookmark, ImageIcon, Sparkles, Settings: Settings2 }
