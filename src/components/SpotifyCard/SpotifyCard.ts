import { spotify, spotifyConfigured, SpotifyError } from '@/modules/spotify'
import type { SpotifyAction, SpotifyLiked, SpotifyPlaylist } from '@/modules/spotify'
import { userPrefs } from '@/modules/userPrefs'
import { toastManager } from '@/utils/ToastManager'
import { icon } from '@/utils/icons'
import { AudioLines, Heart, ListMusic, Pause, Play, SkipBack, SkipForward, ExternalLink } from 'lucide'

type Tab = 'now' | 'playlists' | 'liked'

const fmt = (ms: number): string => {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text !== undefined) e.textContent = text
  return e
}

/**
 * The Spotify card (home screen, bottom right), shown when "Use Spotify" is on in Settings:
 *   not set up → how to start · signed out → "Sign in with Spotify" · signed in → now playing, your playlists, Liked Songs.
 */
export class SpotifyCard {
  private readonly el = document.createElement('section')
  private ticker: ReturnType<typeof setInterval> | null = null
  private tab: Tab = 'now'
  private lastKey = ''
  private playlists: SpotifyPlaylist[] | null = null
  private liked: SpotifyLiked[] | null = null
  private listError: Partial<Record<Tab, string>> = {}
  private loading: Partial<Record<Tab, boolean>> = {}

  constructor() {
    this.el.id = 'spotify-card'
    this.el.className = 'spotify-card'
    this.el.hidden = true
    this.el.setAttribute('role', 'region')
    this.el.setAttribute('aria-label', 'Spotify')
    window.addEventListener('scopiel:spotify-changed', () => this.sync())
    window.addEventListener('scopiel:prefs-changed', () => this.sync())
    this.sync()
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }

  private mode(): 'off' | 'setup' | 'signin' | 'in' {
    if (!userPrefs.get().spotifyOn) return 'off'
    if (!spotifyConfigured()) return 'setup'
    return spotify.isConnected() ? 'in' : 'signin'
  }

  private sync(): void {
    const mode = this.mode()
    if (mode === 'off') { this.el.hidden = true; this.stopTicker(); spotify.stop(); this.lastKey = ''; return }
    if (mode === 'in') spotify.start(); else { spotify.stop(); this.playlists = null; this.liked = null; this.listError = {} }

    const t = spotify.state.track
    const key = mode === 'in' ? `in|${this.tab}|${t?.id ?? ''}|${this.playlists ? 'p' : ''}${this.liked ? 'l' : ''}|${Object.values(this.listError).join('')}|${JSON.stringify(this.loading)}` : mode
    if (key !== this.lastKey || this.el.hidden) { this.lastKey = key; this.build(mode) }
    this.el.hidden = false
    if (mode === 'in') this.paint()
  }

  // ─── Building ──────────────────────────────────────────────────────────────

  private build(mode: 'setup' | 'signin' | 'in'): void {
    this.stopTicker()
    this.el.classList.toggle('spotify-card--cta', mode !== 'in')
    if (mode === 'setup') return this.buildCta('Spotify', 'Add your Spotify Client ID in Settings to enable sign-in.', 'Open Settings', () => void import('@/components/Settings/Settings').then(m => m.openSettings('home')))
    if (mode === 'signin') return this.buildCta('Connect Spotify', 'Sign in to see what you are playing, your playlists and Liked Songs, right on your home screen.', 'Sign in with Spotify', async (btn) => {
      btn.disabled = true
      try { await spotify.connect(); toastManager.success('Spotify connected.') }
      catch (e) { toastManager.info(e instanceof SpotifyError ? e.message : 'Could not connect to Spotify.') }
      btn.disabled = false
    })

    const tabs = h('div', 'spotify-card__tabs'); tabs.setAttribute('role', 'tablist')
    const mk = (id: Tab, label: string) => {
      const b = h('button', `spotify-card__tab${this.tab === id ? ' is-on' : ''}`, label)
      b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(this.tab === id))
      b.addEventListener('click', () => { this.tab = id; this.lastKey = ''; this.loadTab(id); this.sync() })
      return b
    }
    tabs.append(mk('now', 'Now playing'), mk('playlists', 'Playlists'), mk('liked', 'Liked'))
    const body = h('div', 'spotify-card__body')
    this.el.replaceChildren(tabs, body)
    if (this.tab === 'now') this.buildNow(body)
    else this.buildList(body, this.tab)
    if (this.tab !== 'now') this.loadTab(this.tab)
  }

  private buildCta(title: string, text: string, label: string, onClick: (btn: HTMLButtonElement) => void | Promise<void>): void {
    const head = h('div', 'spotify-card__cta-head')
    head.innerHTML = icon(AudioLines, 20)
    head.append(h('strong', '', title))
    const p = h('p', 'spotify-card__cta-text', text)
    const btn = h('button', 'spotify-card__signin', label); btn.type = 'button'
    btn.addEventListener('click', () => void onClick(btn))
    this.el.replaceChildren(head, p, btn)
  }

  private buildNow(body: HTMLElement): void {
    const t = spotify.state.track
    if (!t) {
      const empty = h('div', 'spotify-card__empty')
      empty.append(h('strong', '', 'Nothing playing'), h('span', '', 'Start something in Spotify, or pick a playlist.'))
      const go = h('button', 'spotify-card__link', 'Browse your playlists'); go.type = 'button'
      go.addEventListener('click', () => { this.tab = 'playlists'; this.lastKey = ''; this.loadTab('playlists'); this.sync() })
      empty.append(go)
      body.append(empty)
      return
    }
    const a = h('a', 'spotify-card__art'); a.href = t.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.setAttribute('aria-label', `Open ${t.name} in Spotify`)
    if (t.art) { const img = document.createElement('img'); img.src = t.art; img.alt = ''; img.draggable = false; a.appendChild(img) }
    const meta = h('div', 'spotify-card__meta')
    const name = h('a', 'spotify-card__name', t.name); name.href = t.url; name.target = '_blank'; name.rel = 'noopener noreferrer'; name.title = t.name
    meta.append(name, Object.assign(h('span', 'spotify-card__artist', t.artists), { title: t.artists }))
    const like = h('button', 'spotify-card__like'); like.type = 'button'; like.hidden = t.isEpisode
    like.addEventListener('click', () => this.run(() => spotify.toggleLike()))
    const head = h('div', 'spotify-card__head'); head.append(a, meta, like)

    const bar = h('div', 'spotify-card__bar'); bar.innerHTML = '<span></span>'
    const times = h('div', 'spotify-card__times'); times.innerHTML = '<span data-t="now">0:00</span><span data-t="len">0:00</span>'
    const ctl = h('div', 'spotify-card__ctl')
    ctl.innerHTML = `
      <button type="button" data-act="previous" aria-label="Previous song">${icon(SkipBack, 18, { fill: true })}</button>
      <button type="button" class="spotify-card__play" data-act="toggle"></button>
      <button type="button" data-act="next" aria-label="Next song">${icon(SkipForward, 18, { fill: true })}</button>`
    ctl.querySelectorAll<HTMLButtonElement>('[data-act]').forEach(b => b.addEventListener('click', () => {
      const act = b.dataset.act!
      const action: SpotifyAction = act === 'toggle' ? (spotify.state.playing ? 'pause' : 'play') : (act as SpotifyAction)
      this.run(() => spotify.control(action))
    }))
    const open = h('a', 'spotify-card__open'); open.href = t.url; open.target = '_blank'; open.rel = 'noopener noreferrer'
    open.innerHTML = `<span>Spotify</span>${icon(ExternalLink, 12)}`
    const foot = h('div', 'spotify-card__foot'); foot.append(ctl, open)
    body.append(head, bar, times, foot)
  }

  private buildList(body: HTMLElement, tab: 'playlists' | 'liked'): void {
    const err = this.listError[tab]
    const data = tab === 'playlists' ? this.playlists : this.liked
    if (err) {
      const e = h('div', 'spotify-card__empty'); e.append(h('span', '', err))
      if (/Reconnect/.test(err)) {
        const b = h('button', 'spotify-card__link', 'Reconnect Spotify'); b.type = 'button'
        b.addEventListener('click', async () => { spotify.disconnect(); this.listError = {}; try { await spotify.connect() } catch (x) { toastManager.info(x instanceof SpotifyError ? x.message : 'Could not connect.') } })
        e.append(b)
      }
      body.append(e); return
    }
    if (!data) { body.append(h('div', 'spotify-card__empty', this.loading[tab] === false ? '' : 'Loading…')); return }
    if (!data.length) { body.append(h('div', 'spotify-card__empty', tab === 'playlists' ? 'No playlists yet.' : 'No liked songs yet.')); return }

    const list = h('ul', 'spotify-card__list')
    for (const item of data) {
      const li = h('li'), b = h('button', 'spotify-card__row'); b.type = 'button'
      const thumb = h('span', 'spotify-card__thumb')
      if (item.image) { const img = document.createElement('img'); img.src = item.image; img.alt = ''; img.draggable = false; img.loading = 'lazy'; thumb.appendChild(img) } else thumb.innerHTML = icon(ListMusic, 16)
      const txt = h('span', 'spotify-card__rowtext')
      const isPl = tab === 'playlists'
      const pl = item as SpotifyPlaylist, lk = item as SpotifyLiked
      txt.append(h('span', 'spotify-card__rowname', item.name),
        h('span', 'spotify-card__rowsub', isPl ? `${pl.count != null ? pl.count + ' songs' : 'Playlist'}${pl.owner ? ' · ' + pl.owner : ''}` : lk.artists))
      const go = h('span', 'spotify-card__rowplay'); go.innerHTML = icon(Play, 14, { fill: true })
      b.append(thumb, txt, go)
      b.setAttribute('aria-label', `Play ${item.name}`)
      b.addEventListener('click', () => this.playFromList(isPl ? { contextUri: pl.uri } : { uri: lk.uri }, item.name, item.url))
      li.append(b); list.append(li)
    }
    body.append(list)
  }

  private async playFromList(target: { contextUri?: string; uri?: string }, name: string, url: string): Promise<void> {
    try { await spotify.playItem(target); toastManager.info(`Playing ${name}`); this.tab = 'now'; this.lastKey = ''; this.sync() }
    catch (e) {
      if (e instanceof SpotifyError && (e.kind === 'premium' || e.kind === 'device')) { toastManager.info(e.message); window.open(url, '_blank', 'noopener,noreferrer') }
      else toastManager.info(e instanceof SpotifyError ? e.message : 'Spotify could not do that right now.')
    }
  }

  private async loadTab(tab: Tab): Promise<void> {
    if (tab === 'now' || this.loading[tab] || (tab === 'playlists' ? this.playlists : this.liked)) return
    this.loading[tab] = true; delete this.listError[tab]
    try {
      if (tab === 'playlists') this.playlists = await spotify.playlists(); else this.liked = await spotify.liked()
    } catch (e) { this.listError[tab] = e instanceof SpotifyError ? e.message : 'Could not load that list.' }
    this.loading[tab] = false
    this.lastKey = ''; this.sync()
  }

  // ─── Now-playing updates ───────────────────────────────────────────────────

  private paint(): void {
    if (this.tab !== 'now') return
    const s = spotify.state, t = s.track
    if (!t) return
    const like = this.el.querySelector<HTMLButtonElement>('.spotify-card__like')
    if (like) {
      const on = !!s.liked
      like.classList.toggle('is-on', on)
      like.innerHTML = icon(Heart, 18, { fill: on })
      like.setAttribute('aria-pressed', String(on))
      like.setAttribute('aria-label', on ? 'Remove from Liked Songs' : 'Save to Liked Songs')
      like.setAttribute('data-tooltip', on ? 'Remove from Liked Songs' : 'Save to Liked Songs')
    }
    const play = this.el.querySelector<HTMLButtonElement>('.spotify-card__play')
    if (play) { play.innerHTML = icon(s.playing ? Pause : Play, 20, { fill: true }); play.setAttribute('aria-label', s.playing ? 'Pause' : 'Play') }
    this.el.classList.toggle('is-playing', s.playing)
    const len = this.el.querySelector('[data-t="len"]'); if (len) len.textContent = fmt(t.durationMs)
    if (s.playing) this.startTicker(); else { this.stopTicker(); this.tick() }
  }

  private tick(): void {
    const s = spotify.state
    if (!s.track) return
    const p = spotify.progress()
    const fill = this.el.querySelector<HTMLElement>('.spotify-card__bar span')
    if (fill) fill.style.width = `${s.track.durationMs ? (p / s.track.durationMs) * 100 : 0}%`
    const now = this.el.querySelector('[data-t="now"]'); if (now) now.textContent = fmt(p)
  }

  private startTicker(): void { if (!this.ticker) { this.tick(); this.ticker = setInterval(() => this.tick(), 500) } }
  private stopTicker(): void { if (this.ticker) { clearInterval(this.ticker); this.ticker = null } }

  private async run(fn: () => Promise<void>): Promise<void> {
    try { await fn() } catch (e) { toastManager.info(e instanceof SpotifyError ? e.message : 'Spotify could not do that right now.') }
  }
}
