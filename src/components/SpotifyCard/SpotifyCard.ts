import { spotify, spotifyConfigured, SpotifyError } from '@/modules/spotify'
import type { SpotifyAction } from '@/modules/spotify'
import { userPrefs } from '@/modules/userPrefs'
import { toastManager } from '@/utils/ToastManager'
import { icon } from '@/utils/icons'
import { Heart, Pause, Play, SkipBack, SkipForward, ExternalLink } from 'lucide'

const fmt = (ms: number): string => {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Now-playing card for the home screen: cover, song, like, play / pause / skip. Hidden when nothing is playing. */
export class SpotifyCard {
  private readonly el = document.createElement('section')
  private ticker: ReturnType<typeof setInterval> | null = null
  private trackId = ''

  constructor() {
    this.el.id = 'spotify-card'
    this.el.className = 'spotify-card'
    this.el.hidden = true
    this.el.setAttribute('role', 'region')
    this.el.setAttribute('aria-label', 'Spotify')
    window.addEventListener('scopiel:spotify-changed', () => this.sync())
    window.addEventListener('scopiel:prefs-changed', () => this.sync())
    if (spotifyConfigured() && spotify.isConnected()) spotify.start()
    this.sync()
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }

  private visible(): boolean {
    return spotifyConfigured() && spotify.isConnected() && userPrefs.get().spotifyCard && !!spotify.state.track
  }

  private sync(): void {
    const show = this.visible()
    if (!show) {
      this.el.hidden = true; this.trackId = ''; this.stopTicker()
      if (spotifyConfigured() && !spotify.isConnected()) spotify.stop()
      return
    }
    const s = spotify.state, t = s.track!
    if (this.trackId !== t.id || this.el.hidden || !this.el.firstChild) { this.trackId = t.id; this.build() }
    this.paint()
    this.el.hidden = false
    if (s.playing) this.startTicker(); else { this.stopTicker(); this.tick() }
  }

  private build(): void {
    const t = spotify.state.track!
    const a = document.createElement('a'); a.className = 'spotify-card__art'; a.href = t.url; a.target = '_blank'; a.rel = 'noopener noreferrer'
    a.setAttribute('aria-label', `Open ${t.name} in Spotify`)
    if (t.art) { const img = document.createElement('img'); img.src = t.art; img.alt = ''; img.draggable = false; a.appendChild(img) }

    const meta = document.createElement('div'); meta.className = 'spotify-card__meta'
    const name = document.createElement('a'); name.className = 'spotify-card__name'; name.href = t.url; name.target = '_blank'; name.rel = 'noopener noreferrer'; name.textContent = t.name; name.title = t.name
    const artist = document.createElement('span'); artist.className = 'spotify-card__artist'; artist.textContent = t.artists; artist.title = t.artists
    meta.append(name, artist)

    const like = document.createElement('button'); like.type = 'button'; like.className = 'spotify-card__like'; like.dataset.act = 'like'
    like.hidden = t.isEpisode
    const open = document.createElement('a'); open.className = 'spotify-card__open'; open.href = t.url; open.target = '_blank'; open.rel = 'noopener noreferrer'
    open.innerHTML = `<span>Spotify</span>${icon(ExternalLink, 12)}`

    const bar = document.createElement('div'); bar.className = 'spotify-card__bar'; bar.innerHTML = '<span></span>'
    const times = document.createElement('div'); times.className = 'spotify-card__times'; times.innerHTML = '<span data-t="now">0:00</span><span data-t="len">0:00</span>'

    const ctl = document.createElement('div'); ctl.className = 'spotify-card__ctl'
    ctl.innerHTML = `
      <button type="button" data-act="previous" aria-label="Previous song">${icon(SkipBack, 18, { fill: true })}</button>
      <button type="button" class="spotify-card__play" data-act="toggle"></button>
      <button type="button" data-act="next" aria-label="Next song">${icon(SkipForward, 18, { fill: true })}</button>`

    const head = document.createElement('div'); head.className = 'spotify-card__head'
    head.append(a, meta, like)
    const foot = document.createElement('div'); foot.className = 'spotify-card__foot'
    foot.append(ctl, open)
    this.el.replaceChildren(head, bar, times, foot)

    like.addEventListener('click', () => this.run(() => spotify.toggleLike()))
    ctl.querySelectorAll<HTMLButtonElement>('[data-act]').forEach(b => b.addEventListener('click', () => {
      const act = b.dataset.act!
      const action: SpotifyAction = act === 'toggle' ? (spotify.state.playing ? 'pause' : 'play') : (act as SpotifyAction)
      this.run(() => spotify.control(action))
    }))
  }

  private paint(): void {
    const s = spotify.state, t = s.track!
    const like = this.el.querySelector<HTMLButtonElement>('.spotify-card__like')
    if (like) {
      const on = !!s.liked
      like.classList.toggle('is-on', on)
      like.innerHTML = icon(Heart, 18, { fill: on })
      like.setAttribute('aria-pressed', String(on))
      like.setAttribute('aria-label', on ? 'Remove from Liked Songs' : 'Save to Liked Songs')
      like.setAttribute('data-tooltip', on ? 'Remove from Liked Songs' : 'Save to Liked Songs')
      like.hidden = t.isEpisode
    }
    const play = this.el.querySelector<HTMLButtonElement>('.spotify-card__play')
    if (play) {
      play.innerHTML = icon(s.playing ? Pause : Play, 20, { fill: true })
      play.setAttribute('aria-label', s.playing ? 'Pause' : 'Play')
    }
    this.el.classList.toggle('is-playing', s.playing)
    const len = this.el.querySelector('[data-t="len"]'); if (len) len.textContent = fmt(t.durationMs)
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
    try { await fn() } catch (e) {
      const msg = e instanceof SpotifyError ? e.message : 'Spotify could not do that right now.'
      toastManager.info(msg)
    }
  }
}
