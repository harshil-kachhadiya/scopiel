import { PinnedNote } from '@/components/PinnedNote/PinnedNote'
import { AgeCountdown } from '@/components/AgeCountdown/AgeCountdown'
import { AUTH_ENABLED } from '@/modules/featureFlags'
import { AccessGate } from '@/components/AccessGate/AccessGate'
import { SpotifyCard } from '@/components/SpotifyCard/SpotifyCard'
import { SPOTIFY_FEATURE } from '@/modules/spotify'
import { authModule } from '@/modules/auth'
import { accessModule } from '@/modules/access'
import { wallpaperModule, onUserWallpaperRestored } from '@/modules/wallpaper'
import { themeEngine } from '@/modules/themeEngine'
import { wallpaperAdaptive } from '@/modules/wallpaperAdaptive'
import { bookmarksModule } from '@/modules/bookmarks'
import { todoModule } from '@/modules/todo'
import { pomodoroModule } from '@/modules/pomodoro'
import { eventBus } from '@/utils/EventBus'
import { storageManager } from '@/utils/StorageManager'
import { logger } from '@/utils/Logger'
import { ClockWidget } from '@/components/ClockWidget/ClockWidget'
import { WeatherWidget } from '@/components/WeatherWidget/WeatherWidget'
import { BookmarkSearch } from '@/components/BookmarkSearch/BookmarkSearch'
import { TodoPanel } from '@/components/TodoPanel/TodoPanel'
import { PomodoroWidget } from '@/components/PomodoroWidget/PomodoroWidget'
import { SearchBar } from '@/components/SearchBar/SearchBar'
import { QuickLinks } from '@/components/QuickLinks/QuickLinks'
import { NotesPanel } from '@/components/NotesPanel/NotesPanel'
import { SoundPlayer } from '@/components/SoundPlayer/SoundPlayer'
import { HistoryPanel } from '@/components/HistoryPanel/HistoryPanel'
import { notesModule } from '@/modules/notes'
import { noteExpiry } from '@/modules/noteExpiry'
import { soundModule } from '@/modules/sound'
import { syncManager } from '@/modules/syncManager'
import { addStarters } from '@/modules/starters'
import { subscriptionModule } from '@/modules/subscription'
import { UserAvatar } from '@/components/UserAvatar/UserAvatar'
import { GmailButton } from '@/components/GmailButton/GmailButton'
import { TopLinks } from '@/components/TopLinks/TopLinks'
import { Launchpad } from '@/components/Launchpad/Launchpad'
import { registerPalette, PaletteIcons as PI } from '@/components/CommandPalette/CommandPalette'
import { userPrefs } from '@/modules/userPrefs'
import { applyDailyWallpaper } from '@/modules/dailyWallpaper'
import { Bookmark, ChevronRight, Focus, Keyboard, Timer, History, Image as ImageIcon, ListChecks, Settings2, StickyNote, X } from 'lucide'
import type { IconNode } from 'lucide'
import { icon } from '@/utils/icons'

/** Rarely used panels load on demand, keeping the first paint small. */
const openSettings  = (): void => { void import('@/components/Settings/Settings').then(m => m.openSettings()) }
const openShortcuts = (): void => { void import('@/components/ShortcutsModal/ShortcutsModal').then(m => m.openShortcuts()) }
const openWelcome   = (force = false): void => { void import('@/components/Welcome/Welcome').then(m => m.openWelcome(force)) }
const isOnboarded   = (): boolean => storageManager.get<boolean>('scopiel_onboarded') === true

/** Run after the first paint, when the browser is idle (falls back to a short timer). */
const idle = (fn: () => void, timeout = 400): void => {
  const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, o: { timeout: number }) => number }).requestIdleCallback
  ric ? ric(fn, { timeout }) : setTimeout(fn, 60)
}

/** Static buttons in index.html get their Lucide icon injected here. */
const STATIC_ICONS: Array<[id: string, node: IconNode, size: number]> = [
  ['focus-btn',    Focus,      20],
  ['focus-exit',   X,          22],
  ['history-btn',  History,    20],
  ['notes-btn',    StickyNote, 20],
  ['todo-btn',     ListChecks, 20],
  ['settings-btn', Settings2,  20],
  ['wallpaper-btn-icon', ImageIcon, 18],
  ['wallpaper-btn-chevron', ChevronRight, 16],
  ['bookmarks-btn', Bookmark, 20],
  ['shortcuts-btn', Keyboard, 20],
  ['settings-gear', Settings2, 20],
]

const ZONE_HINTS = {
  left:   { label: 'Open notes',   node: StickyNote },
  right:  { label: 'Open tasks',   node: ListChecks },
  rightLow: { label: 'Open timer', node: Timer },
  bottom: { label: 'Open history', node: History },
} as const

/** Elements that must never trigger edge-zone clicks / the cursor hint. */
const INTERACTIVE_SELECTOR =
  'a,button,input,textarea,select,label,[contenteditable],[data-note-id],.btn,.card,.search-bar,' +
  '.pinned-stack,.pinned-folder,.age-countdown,.spotify-card,.bookmark-card,.ql-card-btn,.sound-player,.bottom-bar,.header-bar,.drawer,.history-panel,' +
  '.modal-overlay,.modal,.ua-dropdown,.search-engine-dropdown,.ctx-menu,' +
  '.bookmark-ctx-menu,.ql-ctx,.toast,.note-card-overlay,.focus-overlay,.weather-widget,[role="button"],' +
  '.settings,.cmdk,.ql-folder-overlay,.stylepanel,.welcome,.lpad,.erad,.wpx-preview,.once-tip'

/** Something is open on top of the page: a click closes it and does nothing else. */
const OVERLAY_SELECTOR =
  '.modal-overlay,.settings,.cmdk,.ql-folder-overlay,.stylepanel,.welcome,.lpad.is-on,.erad.is-open,.wpx-preview,.note-card-overlay,' +
  '.ctx-menu,.ua-dropdown,.search-engine-dropdown,.focus-overlay.focus--active'

export class App {
  private bookmarkSearch: BookmarkSearch | null = null
  private historyPanel: HistoryPanel | null = null
  private soundPlayer:   SoundPlayer   | null = null

  async init(): Promise<void> {
    this.hydrateStaticIcons()

    // 1. Wallpaper + theme first — prevents FOUC
    onUserWallpaperRestored((e) => { themeEngine.applyForWallpaper(e); wallpaperAdaptive.apply(e); this.paintWallpaperThumb() })
    eventBus.on('wallpaper:changed', () => this.paintWallpaperThumb())
    wallpaperModule.init()
    this.paintWallpaperThumb()
    themeEngine.init()
    themeEngine.applyForWallpaper(wallpaperModule.getCurrent())
    wallpaperAdaptive.init(wallpaperModule.getCurrent())
    void applyDailyWallpaper()

    // 2. The visible page first: search, clock, sign-in button, controls
    this.mountSearch()
    this.mountClock()
    this.wireSettingsButton()
    this.mountUserAvatar()
    this.mountGmail()

    // 3. Everything else after the first paint — panels, history, bookmarks, weather, sync
    idle(() => {
      void notesModule.init().then(() => { this.mountNotes(); this.mountPinnedNote(); noteExpiry.init() })
      void bookmarksModule.init()
      todoModule.init().then(() => this.mountProductivity()).catch(() => {})
      document.getElementById('clock-mount')?.insertAdjacentElement('afterend', new AgeCountdown().element)   // sits right under the time
      if (SPOTIFY_FEATURE) new SpotifyCard().mount(document.getElementById('app')!)
      this.mountHistoryPanel()
      this.mountWeather()
      syncManager.init()
      subscriptionModule.check().catch(() => {})
    }, 250)

    // Auth is quick (local session) and decides the account button, so it starts right away
    setTimeout(() => {
      authModule.init()
        .then(() => this.promptAuthIfNeeded())
        .catch(() => this.promptAuthIfNeeded())
        .finally(() => this.showWelcomeWhenReady())
    }, 0)

    // 4. Interactions
    this.registerKeyboardShortcuts()
    new Launchpad()
    registerPalette(() => [
      { id: 'o-notes',    title: 'Open notes',          group: 'Open', node: PI.StickyNote, keywords: 'write note folder',    hint: 'N', run: () => this.toggleDrawer('notes-drawer') },
      { id: 'o-tasks',    title: 'Open tasks',          group: 'Open', node: PI.ListChecks, keywords: 'todo list checklist',  hint: 'T', run: () => this.toggleDrawer('tasks-drawer') },
      { id: 'o-timer',    title: 'Open Pomodoro timer', group: 'Open', node: PI.Timer,      keywords: 'focus pomodoro clock', hint: 'R', run: () => this.toggleDrawer('timer-drawer') },
      { id: 'o-history',  title: 'Open history',        group: 'Open', node: PI.History,    keywords: 'browsing intelligence visited', hint: 'H', run: () => this.togglePanel('history-panel', 'history-panel--open') },
      { id: 'o-bookmark', title: 'Search bookmarks',    group: 'Open', node: PI.Bookmark,   keywords: 'find saved',           hint: '/', run: () => this.openBookmarks() },
      { id: 'o-focus',    title: 'Enter focus mode',    group: 'Open', node: PI.Focus,      keywords: 'distraction free zen fullscreen clock quote', hint: 'F', run: () => eventBus.emit('focus-mode:entered') },
      { id: 'o-keys',     title: 'Show keyboard shortcuts', group: 'Open', node: PI.Keyboard, keywords: 'help keys',         hint: '?', run: () => openShortcuts() },
      { id: 'o-tour',     title: 'Replay the welcome tour', group: 'Open', node: PI.Sparkles, keywords: 'onboarding intro help', run: () => openWelcome(true) },
      { id: 'o-settings', title: 'Open settings',      group: 'Open', node: PI.Settings, keywords: 'preferences options clock greeting gestures daily wallpaper', hint: 'Ctrl ,', run: () => openSettings() },
      { id: 'o-style',    title: 'Change wallpaper style',  group: 'Open', node: PI.ImageIcon, keywords: 'background theme appearance', run: () => document.getElementById('wallpaper-btn')?.click() },
    ])
    this.registerBottomBarButtons()
    this.registerFocusMode()
    this.registerClickOutside()
    this.registerZoneHint()
    this.observeChrome()

    logger.info('App', 'SP-2 initialized')
  }

  // ─── SP-2 Mounts ────────────────────────────────────────────────────────────

  private hydrateStaticIcons(): void {
    for (const [id, node, size] of STATIC_ICONS) {
      const el = document.getElementById(id)
      if (el) el.innerHTML = icon(node, size)
    }
  }

  private mountSearch(): void {
    const mount = document.getElementById('search-mount')
    if (!mount) return
    const wrap = document.createElement('div')
    wrap.className = 'hero-search-stack'
    new SearchBar().mount(wrap)
    new QuickLinks().mount(wrap)
    mount.appendChild(wrap)
  }

  private mountClock(): void {
    const mount = document.getElementById('clock-mount')
    if (!mount) return
    new ClockWidget().mount(mount)
  }

  private mountWeather(): void {
    const mount = document.getElementById('weather-mount')
    if (!mount) return
    new WeatherWidget().mount(mount)
  }

  private openBookmarks(): void {
    this.bookmarkSearch ??= new BookmarkSearch()
    this.bookmarkSearch.open()
  }

  private mountProductivity(): void {
    const todoMount = document.getElementById('todo-mount')
    const pomMount  = document.getElementById('pomodoro-mount')
    if (pomMount)  new PomodoroWidget().mount(pomMount)
    if (todoMount) new TodoPanel().mount(todoMount)
  }

  private mountGmail(): void {
    const mount = document.getElementById('gmail-mount')
    if (!mount) return
    new GmailButton().mount(mount)
    new TopLinks().mount(mount)
  }

  private mountUserAvatar(): void {
    const mount = document.getElementById('user-avatar-mount')
    if (!mount) return
    new UserAvatar().mount(mount)
  }

  private mountPinnedNote(): void {
    const mount = document.getElementById('app')
    if (!mount) return
    new PinnedNote().mount(mount)       // opens just the note — the Notes sidebar stays closed
  }

  private mountNotes(): void {
    const mount = document.getElementById('notes-panel-mount')
    if (!mount) return
    new NotesPanel().mount(mount)
  }

  private mountSoundPlayer(): void {
    const mount = document.getElementById('sound-player-mount')
    if (!mount) return
    this.soundPlayer = new SoundPlayer()
    this.soundPlayer.mount(mount)
  }

  private mountHistoryPanel(): void {
    const mount = document.getElementById('history-mount')
    if (!mount) return
    this.historyPanel = new HistoryPanel()
    this.historyPanel.mount(mount)
  }

  /** The Wallpaper button shows a preview of what is currently applied. */
  private paintWallpaperThumb(): void {
    const el = document.getElementById('wallpaper-btn-thumb')
    if (!el) return
    const { thumb, background } = wallpaperModule.getCurrent()
    el.style.background = thumb ? `url("${thumb}") center/cover no-repeat` : background
  }

  private wireSettingsButton(): void {
    document.getElementById('wallpaper-btn')?.addEventListener('click', async (e) => {
      e.stopPropagation()
      const { toggleStylePanel } = await import('@/components/StylePanel/StylePanel')
      toggleStylePanel(document.getElementById('wallpaper-btn')!)
    })
    document.getElementById('shortcuts-btn')?.addEventListener('click', () => openShortcuts())
    document.getElementById('settings-gear')?.addEventListener('click', () => openSettings())
    document.getElementById('bookmarks-btn')?.addEventListener('click', () => this.openBookmarks())
  }

  // ─── Theme (stored) ─────────────────────────────────────────────────────────

  private applyStoredTheme(): void {
    const settings = storageManager.get<{ theme_mode: string }>('scopiel_settings')
    if (settings?.theme_mode === 'light') {
      document.documentElement.setAttribute('data-theme', 'light')
    }
  }

  // ─── Auth nudge ─────────────────────────────────────────────────────────────

  /**
   * First visit only: show the welcome tour once the person is signed in and nothing else is open. Someone who only signs in
   * again, or on another computer, has seen it: the account knows, so wait for its answer first.
   * Checking for the sign-in screen alone is not enough: it opens after a server call, so on a slower connection
   * the tour got there first and was then locked by AccessGate, with none of its buttons working.
   */
  private showWelcomeWhenReady(): void {
    if (isOnboarded()) return
    const uid = () => authModule.getUser()?.id
    // Used on this computer before, with an account that is not brand new: the tour was here already, only never finished
    const since = Date.parse(authModule.getUser()?.created_at ?? '')
    if (AUTH_ENABLED && syncManager.met(uid()) && Date.now() - since > 3600_000) { storageManager.set('scopiel_onboarded', true); return }
    const CHECK_MS = 400
    let signedInFor = 0        // checks since sign-in: do not wait for the access answer forever (offline)
    let calm = 0               // checks in a row with nothing in the way
    const timer = setInterval(() => {
      if (isOnboarded()) { clearInterval(timer); return }
      const signedIn = !AUTH_ENABLED || authModule.isAuthenticated()
      signedInFor = signedIn ? signedInFor + 1 : 0
      const accessKnown = !AUTH_ENABLED || accessModule.get().checkedAt > 0 || signedInFor > 15
      const accountKnown = !AUTH_ENABLED || syncManager.met(uid())
      const free = signedIn && accessKnown && accountKnown && accessModule.allowed() && !document.querySelector('.modal-overlay, .settings, .cmdk, .ql-folder-overlay')
      calm = free ? calm + 1 : 0
      if (calm >= 2) { clearInterval(timer); void addStarters().then(() => openWelcome()) }       // the account was compared by now: someone who has notes gets no starters
    }, CHECK_MS)
  }

  /** Signed out -> sign-in screen; trial over -> payment screen; trial ending -> notice. See AccessGate. */
  private async promptAuthIfNeeded(): Promise<void> {
    if (!AUTH_ENABLED) return
    new AccessGate().start()
  }

  // ─── Keyboard shortcuts ─────────────────────────────────────────────────────

  private registerKeyboardShortcuts(): void {
    document.addEventListener('keydown', (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      // Ctrl + .  → shortcut list, from anywhere (the Windows key itself is reserved by the OS)
      if ((e.ctrlKey || e.metaKey) && (e.key === '.' || e.key === ',') && document.querySelector('.modal-overlay, .welcome')) { e.preventDefault(); return }      // sign-in, payment or another window is waiting
      if ((e.ctrlKey || e.metaKey) && e.key === '.') { e.preventDefault(); openShortcuts(); return }
      if ((e.ctrlKey || e.metaKey) && e.key === ',') { e.preventDefault(); openSettings(); return }
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable) return
      if (target.closest?.('.note-card')) return      // on a button of an open note: N would close the note you are writing in
      // Plain keys only: Ctrl/Cmd/Alt + a letter belongs to the browser (Ctrl+R reload, Ctrl+F find, Ctrl+P print...)
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
      // A dialog is open (Settings, palette, group, tour...): letters must not open panels behind it
      if (document.querySelector('.settings, .modal-overlay, .ql-folder-overlay, .cmdk, .welcome')) return

      if (!userPrefs.get().letterKeys && e.key !== '?' && e.key !== '/') return      // single letters are switched off in Settings

      switch (e.key.toLowerCase()) {
        case 'f':  e.preventDefault(); eventBus.emit('focus-mode:entered'); break
        case 'n':  e.preventDefault(); this.toggleDrawer('notes-drawer');   break
        case 't':  e.preventDefault(); this.toggleDrawer('tasks-drawer'); break
        case 'r':  e.preventDefault(); this.toggleDrawer('timer-drawer'); break
        case 'h':  e.preventDefault(); this.togglePanel('history-panel', 'history-panel--open'); break
        case '/':  e.preventDefault(); this.openBookmarks(); break
        case '?':  e.preventDefault(); openShortcuts(); break
        case 'p':  e.preventDefault(); {
          const s = pomodoroModule.getState()
          if (s.status === 'running') pomodoroModule.pause()
          else if (s.status === 'paused') pomodoroModule.resume()
          else pomodoroModule.start()
          break
        }
      }
    })
  }

  // ─── Bottom bar ─────────────────────────────────────────────────────────────

  private registerBottomBarButtons(): void {
    document.getElementById('notes-btn')?.addEventListener('click',
      () => this.toggleDrawer('notes-drawer'))
    document.getElementById('todo-btn')?.addEventListener('click',
      () => this.toggleDrawer('tasks-drawer'))
    document.getElementById('history-btn')?.addEventListener('click',
      () => this.togglePanel('history-panel', 'history-panel--open'))
    document.getElementById('focus-btn')?.addEventListener('click',
      () => eventBus.emit('focus-mode:entered'))
  }

  // ─── Focus mode ─────────────────────────────────────────────────────────────

  private registerFocusMode(): void {
    const QUOTES = [
      'The present moment is the only time over which we have dominion.',
      'Clarity comes from engagement, not thought.',
      'One task. One moment. One breath.',
      'Deep work is a superpower in an age of distraction.',
      'What you do with this hour is what you do with your life.',
      'Slow down to speed up.',
      'Focus is the new IQ.',
      'Do less. Do it better. Know why.',
      'The quality of your attention determines the quality of your life.',
      'Create space. Think clearly. Do meaningful work.',
    ]

    const overlay  = document.getElementById('focus-overlay')!
    const quoteEl  = document.getElementById('focus-quote')!
    const clockEl  = document.getElementById('focus-clock')
    let isActive   = false
    let clockTimer: ReturnType<typeof setInterval> | null = null
    let returnFocusTo: HTMLElement | null = null

    const updateFocusClock = () => {
      if (!clockEl) return
      const now  = new Date()
      const h    = now.getHours()
      const m    = String(now.getMinutes()).padStart(2, '0')
      const { clock24, clockAmPm } = userPrefs.get()
      const hour = clock24 ? String(h).padStart(2, '0') : h % 12 || 12
      const ampm = clock24 || !clockAmPm ? '' : ` <span class="focus-clock__ampm">${h < 12 ? 'AM' : 'PM'}</span>`
      const days = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday']
      const mons = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
      clockEl.innerHTML = `
        <div class="focus-clock__time">${hour}:${m}${ampm}</div>
        <div class="focus-clock__date">${days[now.getDay()]}, ${now.getDate()} ${mons[now.getMonth()]}</div>
      `
    }

    const UI_IDS = ['notes-drawer','tasks-drawer','timer-drawer','history-panel','bottom-bar','header-bar','bookmarks-mount','search-mount','clock-mount','weather-mount','gmail-mount','theme-toggle-mount','sound-player-mount','user-avatar-mount','age-countdown','spotify-card']

    const enter = () => {
      if (isActive) return
      isActive = true
      quoteEl.textContent = QUOTES[Math.floor(Math.random() * QUOTES.length)]
      updateFocusClock()
      clockTimer = setInterval(updateFocusClock, 1000)
      returnFocusTo = document.activeElement as HTMLElement | null
      overlay.hidden = false
      overlay.setAttribute('aria-hidden', 'false')
      requestAnimationFrame(() => {
        overlay.classList.add('focus--active')
        overlay.focus({ preventScroll: true })
      })
      UI_IDS.forEach(id => {
        const el = document.getElementById(id)
        if (el) el.style.opacity = '0'
      })
    }

    const exit = () => {
      if (!isActive) return
      isActive = false
      if (clockTimer) { clearInterval(clockTimer); clockTimer = null }
      overlay.classList.remove('focus--active')
      let hidden = false
      const hide = () => {
        if (hidden || isActive) return
        hidden = true
        overlay.hidden = true
        overlay.setAttribute('aria-hidden', 'true')
      }
      overlay.addEventListener('transitionend', hide, { once: true })
      setTimeout(hide, 600) // fallback when transitions are disabled
      returnFocusTo?.focus?.({ preventScroll: true })
      returnFocusTo = null
      UI_IDS.forEach(id => {
        const el = document.getElementById(id)
        if (el) el.style.opacity = ''
      })
      eventBus.emit('focus-mode:exited')
    }

    overlay.addEventListener('click', exit)
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isActive) exit() })
    eventBus.on('focus-mode:entered', enter)
    eventBus.on('pomodoro:session-complete', ({ type }) => { if (type === 'work') exit() })
  }

  // ─── Zone hint (contextual cursor chip near the screen edges) ───────────────

  private registerZoneHint(): void {
    const hint = document.createElement('div')
    hint.className = 'zone-hint'
    hint.setAttribute('aria-hidden', 'true')
    hint.innerHTML = `<span class="zone-hint__icon"></span><span class="zone-hint__label"></span>`
    document.body.appendChild(hint)
    const hintIcon  = hint.querySelector<HTMLElement>('.zone-hint__icon')!
    const hintLabel = hint.querySelector<HTMLElement>('.zone-hint__label')!

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let rafId = 0
    let targetX = 0
    let targetY = 0
    let currentX = 0
    let currentY = 0
    let visible = false
    let zone: keyof typeof ZONE_HINTS | null = null

    const LERP = reduceMotion ? 1 : 0.2

    const animate = () => {
      rafId = requestAnimationFrame(animate)
      if (!visible) return
      currentX += (targetX - currentX) * LERP
      currentY += (targetY - currentY) * LERP
      hint.style.transform = `translate(${currentX}px, ${currentY}px)`
    }
    rafId = requestAnimationFrame(animate)
    window.addEventListener('pagehide', () => cancelAnimationFrame(rafId))

    const setZone = (next: keyof typeof ZONE_HINTS) => {
      if (zone === next) return
      zone = next
      hintIcon.innerHTML = icon(ZONE_HINTS[next].node, 14)
      hintLabel.textContent = ZONE_HINTS[next].label
    }

    const show = (x: number, y: number) => {
      // Keep the chip on-screen near the right edge
      const w = hint.offsetWidth || 120
      targetX = x + 18 + w > window.innerWidth ? x - 18 - w : x + 18
      targetY = y - 14
      if (!visible) {
        currentX = targetX
        currentY = targetY
        visible = true
        hint.classList.add('zone-hint--visible')
      }
    }

    const hide = () => {
      if (!visible) return
      visible = false
      hint.classList.remove('zone-hint--visible')
    }

    document.addEventListener('mousemove', (e) => {
      const xRatio = e.clientX / window.innerWidth
      const yRatio = e.clientY / window.innerHeight

      const target = e.target as HTMLElement
      if (!userPrefs.get().edgeZones || target.closest(INTERACTIVE_SELECTOR) || document.querySelector(OVERLAY_SELECTOR)) { hide(); return }

      const inLeft   = xRatio < 0.18
      const inRight  = xRatio > 0.82
      const inBottom = yRatio > 0.85

      if (inRight)       setZone(yRatio < 0.5 ? 'right' : 'rightLow')
      else if (inBottom) setZone('bottom')
      else if (inLeft)   setZone('left')

      if (inLeft || inRight || inBottom) {
        show(e.clientX, e.clientY)
      } else {
        hide()
      }
    }, { passive: true })

    document.documentElement.addEventListener('mouseleave', hide)
  }

  // ─── Click outside to close ─────────────────────────────────────────────────

  private registerClickOutside(): void {
    let overlayAtPress = false
    document.addEventListener('mousedown', () => { overlayAtPress = !!document.querySelector(OVERLAY_SELECTOR) }, true)
    document.addEventListener('click', (e) => {
      // Panels re-render on click (Pause, Add task…), detaching the clicked node before this
      // handler runs. The event path is captured at dispatch, so it still includes the panel.
      const path = e.composedPath()
      const within = (el: Element | null | undefined): boolean => !!el && path.includes(el)

      // Close drawers if click is outside them and not on their trigger buttons
      const drawerMap: Record<string, string> = {
        'notes-drawer':        'notes-btn',
        'tasks-drawer':        'todo-btn',
        'timer-drawer':        'todo-btn',
      }
      // If click is inside a floating note card, any modal or a message (its Undo button), never close any drawer
      const OVERLAY_SEL = '.toast-container, .once-tip, .note-card-overlay, .modal-overlay, .ql-modal-overlay, .ua-dropdown, .search-engine-dropdown, .ctx-menu, .bookmark-ctx-menu, .ql-ctx'
      const insideNoteCard = path.some(n => n instanceof Element && n.matches(OVERLAY_SEL))

      for (const [drawerId, btnId] of Object.entries(drawerMap)) {
        if (insideNoteCard) continue                              // ← fix
        const drawer = document.getElementById(drawerId)
        if (!drawer?.classList.contains('drawer--open')) continue
        const btn = document.getElementById(btnId)
        if (!within(drawer) && !within(btn)) {
          this.closeDrawer(drawerId)
        }
      }

      // Close history panel
      const hist = document.getElementById('history-panel')
      if (hist?.classList.contains('history-panel--open')) {
        const histBtn = document.getElementById('history-btn')
        if (!within(hist) && !within(histBtn)) {
          hist.classList.remove('history-panel--open')
          hist.hidden = true
        }
      }

      // ── Edge zones — left 20% opens notes, right 20% opens tasks ──────────
      // Only trigger when clicking on background (not on any interactive element)
      // An overlay that closed on this very click counts too: it was open when the button went down.
      const isInteractive = overlayAtPress || path.some(n => n instanceof Element && n.matches(INTERACTIVE_SELECTOR)) || !!document.querySelector(OVERLAY_SELECTOR)
      if (!isInteractive && userPrefs.get().edgeZones) {
        const xRatio = e.clientX / window.innerWidth
        const yRatio = e.clientY / window.innerHeight

        // Right edge → top half opens Tasks, bottom half opens the Timer
        if (xRatio > 0.82) {
          if (!this.hasOpenDrawer()) this.toggleDrawer(yRatio < 0.5 ? 'tasks-drawer' : 'timer-drawer')
        }
        // Bottom 15% → history panel
        else if (yRatio > 0.85) {
          this.togglePanel('history-panel', 'history-panel--open')
        }
        // Left edge → notes (only when no drawer is open)
        else if (xRatio < 0.18 && !this.hasOpenDrawer()) {
          this.toggleDrawer('notes-drawer')
        }
      }
    })
  }

  private hasOpenDrawer(): boolean {
    return ['notes-drawer','tasks-drawer','timer-drawer'].some(
      id => document.getElementById(id)?.classList.contains('drawer--open')
    )
  }

  // ─── Dock state: pressed buttons + keep controls reachable beside drawers ───

  private observeChrome(): void {
    const sync = () => {
      const notes = document.getElementById('notes-drawer')?.classList.contains('drawer--open') ?? false
      const tasks = (document.getElementById('tasks-drawer')?.classList.contains('drawer--open') ?? false)
                 || (document.getElementById('timer-drawer')?.classList.contains('drawer--open') ?? false)
      const hist  = document.getElementById('history-panel')?.classList.contains('history-panel--open') ?? false
      const set = (id: string, on: boolean) => {
        const b = document.getElementById(id)
        b?.classList.toggle('dock__btn--active', on)
        b?.setAttribute('aria-pressed', String(on))
      }
      set('notes-btn', notes)
      set('todo-btn', tasks)
      set('history-btn', hist)
      document.body.classList.toggle('has-drawer-left', notes)
      document.body.classList.toggle('has-drawer-right', tasks)
    }
    const observer = new MutationObserver(sync)
    ;['notes-drawer', 'tasks-drawer', 'timer-drawer', 'history-panel'].forEach(id => {
      const el = document.getElementById(id)
      if (el) observer.observe(el, { attributes: true, attributeFilter: ['class', 'hidden'] })
    })
    sync()

    // Escape closes whatever panel is open (unless the user is typing or a dialog is up)
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      const t = e.target as HTMLElement
      // An empty search box does not block Escape: it lets go of focus and the open panel closes
      const idleSearch = t.id === 'search-input' && !(t as HTMLInputElement).value
      if (!idleSearch && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      if (document.querySelector('.modal-overlay, .note-card-overlay')) return
      if (idleSearch) t.blur()
      const hist = document.getElementById('history-panel')
      if (hist?.classList.contains('history-panel--open')) {
        hist.classList.remove('history-panel--open')
        hist.hidden = true
        return
      }
      if (this.hasOpenDrawer()) this.closeAllDrawers()
    })
  }

  // ─── Helpers ────────────────────────────────────────────────────────────────

  private closeDrawer(id: string): void {
    const el = document.getElementById(id)
    if (!el) return
    el.classList.remove('drawer--open')
    el.hidden = true
  }

  private closeAllDrawers(): void {
    ['notes-drawer', 'tasks-drawer', 'timer-drawer'].forEach(id => this.closeDrawer(id))
  }

  private toggleDrawer(id: string): void {
    const el   = document.getElementById(id)
    if (!el) return
    const open = el.classList.contains('drawer--open')

    // Close all other drawers first — only one open at a time
    this.closeAllDrawers()

    if (!open) {
      el.hidden = false
      void el.offsetWidth                  // commit the closed position, then slide in (no frame callback needed)
      el.classList.add('drawer--open')
    }
  }

  private togglePanel(id: string, cls: string): void {
    const el = document.getElementById(id)
    if (!el) return
    const open = el.classList.contains(cls)
    if (!open && id === 'history-panel') this.historyPanel?.refresh()
    el.hidden = open
    el.classList.toggle(cls, !open)
  }
}
