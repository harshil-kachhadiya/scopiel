import { storageManager } from '@/utils/StorageManager'

/**
 * Spotify integration (Authorization Code flow with PKCE, so there is no client secret in the extension).
 * Shows what is playing, lets the user like the song, and controls playback.
 *   • Needs VITE_SPOTIFY_CLIENT_ID at build time; without it the feature stays hidden.
 *   • The redirect URI to register in the Spotify dashboard is chrome.identity.getRedirectURL()
 *     (https://<extension-id>.chromiumapp.org/).
 *   • Play / pause / skip need Spotify Premium (a Spotify rule); showing the song and liking it work for everyone.
 */

/** Spotify is switched off for now (needs a Premium developer account). Set to true, restore the two Spotify hosts in manifest.json, and rebuild to bring it back. */
export const SPOTIFY_FEATURE = false

const BUILD_CLIENT_ID = ((import.meta.env.VITE_SPOTIFY_CLIENT_ID as string | undefined) ?? '').trim()
const KEY = 'scopiel_spotify'
const KEY_CLIENT = 'scopiel_spotify_client_id'
const API = 'https://api.spotify.com/v1'
const SCOPES = [
  'user-read-currently-playing', 'user-read-playback-state', 'user-modify-playback-state',
  'user-library-read', 'user-library-modify', 'playlist-read-private', 'playlist-read-collaborative',
].join(' ')

/** The Client ID baked into the build wins; otherwise the one pasted in Settings. */
export const spotifyClientId = (): string => (BUILD_CLIENT_ID && BUILD_CLIENT_ID !== 'undefined' ? BUILD_CLIENT_ID : (storageManager.get<string>(KEY_CLIENT) ?? '').trim())
export const spotifyClientIdFromBuild = (): boolean => BUILD_CLIENT_ID !== '' && BUILD_CLIENT_ID !== 'undefined'
export const spotifyConfigured = (): boolean => spotifyClientId() !== ''
export function setSpotifyClientId(id: string): void {
  storageManager.set(KEY_CLIENT, id.trim())
  window.dispatchEvent(new CustomEvent('scopiel:spotify-changed'))
}
export const spotifyRedirectUri = (): string => (typeof chrome !== 'undefined' && chrome.identity?.getRedirectURL ? chrome.identity.getRedirectURL() : '')

interface Tokens { access: string; refresh: string; expiresAt: number }

export interface SpotifyTrack {
  id: string; uri: string; name: string; artists: string; album: string; art: string; url: string
  durationMs: number; isEpisode: boolean
}
export interface SpotifyPlaylist { id: string; uri: string; name: string; url: string; image: string; count: number | null; owner: string }
export interface SpotifyLiked { id: string; uri: string; name: string; artists: string; image: string; url: string }

export interface SpotifyState {
  connected: boolean
  track: SpotifyTrack | null
  playing: boolean
  progressMs: number          // at `fetchedAt`
  fetchedAt: number
  liked: boolean | null       // null = unknown / not applicable
}

export type SpotifyAction = 'play' | 'pause' | 'next' | 'previous'

export class SpotifyError extends Error {
  constructor(public readonly kind: 'premium' | 'device' | 'auth' | 'scope' | 'network' | 'other', message: string) { super(message) }
}

const b64url = (buf: ArrayBuffer): string => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const randomString = (n: number): string => {
  const a = crypto.getRandomValues(new Uint8Array(n))
  return Array.from(a, v => 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~'[v % 66]).join('')
}

class SpotifyModule {
  state: SpotifyState = { connected: false, track: null, playing: false, progressMs: 0, fetchedAt: 0, liked: null }
  private tokens: Tokens | null = storageManager.get<Tokens>(KEY) ?? null
  private timer: ReturnType<typeof setTimeout> | null = null
  private running = false
  private busyUntil = 0

  constructor() {
    this.state.connected = !!this.tokens
    document.addEventListener('visibilitychange', () => { if (this.running && !document.hidden) void this.poll() })
  }

  isConnected(): boolean { return !!this.tokens }

  // ─── Connect / disconnect ───────────────────────────────────────────────────

  async connect(): Promise<void> {
    if (!spotifyConfigured()) throw new SpotifyError('other', 'Add your Spotify Client ID in Settings first.')
    const verifier = randomString(96)
    const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
    const stateParam = randomString(16)
    const url = new URL('https://accounts.spotify.com/authorize')
    url.search = new URLSearchParams({
      client_id: spotifyClientId(), response_type: 'code', redirect_uri: spotifyRedirectUri(),
      code_challenge_method: 'S256', code_challenge: challenge, scope: SCOPES, state: stateParam,
    }).toString()

    const callback = await new Promise<string>((resolve, reject) => {
      chrome.identity.launchWebAuthFlow({ url: url.toString(), interactive: true }, (r) => {
        if (chrome.runtime.lastError || !r) reject(new SpotifyError('auth', chrome.runtime.lastError?.message ?? 'Sign-in was cancelled.'))
        else resolve(r)
      })
    })
    const params = new URL(callback).searchParams
    if (params.get('error')) throw new SpotifyError('auth', params.get('error') === 'access_denied' ? 'You cancelled the Spotify sign-in.' : 'Spotify sign-in failed.')
    if (params.get('state') !== stateParam) throw new SpotifyError('auth', 'Spotify sign-in could not be verified. Try again.')
    const code = params.get('code')
    if (!code) throw new SpotifyError('auth', 'Spotify did not return a code.')

    await this.tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: spotifyRedirectUri(), code_verifier: verifier })
    this.state.connected = true
    this.emit()
    this.start()
  }

  disconnect(): void {
    this.stop()
    this.tokens = null
    storageManager.remove(KEY)
    this.state = { connected: false, track: null, playing: false, progressMs: 0, fetchedAt: 0, liked: null }
    this.emit()
  }

  // ─── Polling ────────────────────────────────────────────────────────────────

  start(): void {
    if (!this.tokens || this.running) return
    this.running = true
    void this.poll()
  }

  stop(): void {
    this.running = false
    if (this.timer) { clearTimeout(this.timer); this.timer = null }
  }

  private schedule(ms: number): void {
    if (this.timer) clearTimeout(this.timer)
    if (!this.running) return
    this.timer = setTimeout(() => void this.poll(), ms)
  }

  async poll(): Promise<void> {
    if (!this.tokens || !this.running) return
    if (document.hidden) { this.schedule(15000); return }
    if (Date.now() < this.busyUntil) { this.schedule(this.busyUntil - Date.now()); return }
    try {
      const res = await this.api('/me/player/currently-playing?additional_types=episode')
      if (res.status === 204 || res.status === 202) { this.setNothing(); this.schedule(8000); return }
      if (res.status === 429) { this.busyUntil = Date.now() + (Number(res.headers.get('Retry-After')) || 10) * 1000; this.schedule(this.busyUntil - Date.now()); return }
      if (!res.ok) { this.schedule(15000); return }
      const j = await res.json() as { is_playing?: boolean; progress_ms?: number; item?: SpotifyItem | null }
      if (!j.item) { this.setNothing(); this.schedule(8000); return }

      const track = this.toTrack(j.item)
      const changed = this.state.track?.id !== track.id
      this.state = { ...this.state, connected: true, track, playing: !!j.is_playing, progressMs: j.progress_ms ?? 0, fetchedAt: Date.now(), liked: changed ? null : this.state.liked }
      this.emit()
      if (changed && !track.isEpisode) void this.loadLiked(track)
      this.schedule(j.is_playing ? 5000 : 10000)
    } catch (e) {
      if (e instanceof SpotifyError && e.kind === 'auth') return           // disconnected inside api()
      this.schedule(15000)
    }
  }

  private setNothing(): void {
    if (!this.state.track && !this.state.playing) return
    this.state = { ...this.state, track: null, playing: false, liked: null }
    this.emit()
  }

  private toTrack(item: SpotifyItem): SpotifyTrack {
    const isEpisode = item.type === 'episode'
    const images = isEpisode ? item.images ?? item.show?.images ?? [] : item.album?.images ?? []
    const art = (images.find(i => (i.width ?? 0) <= 300 && (i.width ?? 0) >= 100) ?? images[images.length - 1] ?? images[0])?.url ?? ''
    return {
      id: item.id, uri: item.uri, name: item.name, isEpisode,
      artists: isEpisode ? item.show?.name ?? '' : (item.artists ?? []).map(a => a.name).join(', '),
      album: isEpisode ? item.show?.name ?? '' : item.album?.name ?? '',
      art, url: item.external_urls?.spotify ?? 'https://open.spotify.com', durationMs: item.duration_ms ?? 0,
    }
  }

  private async loadLiked(track: SpotifyTrack): Promise<void> {
    try {
      const res = await this.api(`/me/library/contains?uris=${encodeURIComponent(track.uri)}`)
      if (!res.ok) return
      const arr = await res.json() as boolean[]
      if (this.state.track?.id === track.id) { this.state = { ...this.state, liked: !!arr[0] }; this.emit() }
    } catch { /* leave unknown */ }
  }

  // ─── Actions ────────────────────────────────────────────────────────────────

  /** Like or unlike the current song (optimistic; rolls back if Spotify refuses). */
  async toggleLike(): Promise<void> {
    const t = this.state.track
    if (!t || t.isEpisode) return
    const next = !this.state.liked
    this.state = { ...this.state, liked: next }; this.emit()
    try {
      const res = await this.api(`/me/library?uris=${encodeURIComponent(t.uri)}`, { method: next ? 'PUT' : 'DELETE' })
      if (!res.ok) throw new SpotifyError(res.status === 403 ? 'scope' : 'other', 'Could not update your library.')
    } catch (e) {
      this.state = { ...this.state, liked: !next }; this.emit()
      throw e instanceof SpotifyError ? e : new SpotifyError('network', 'Could not reach Spotify.')
    }
  }

  /** The user's playlists (needs the playlist scopes; older connections must reconnect). */
  async playlists(): Promise<SpotifyPlaylist[]> {
    const res = await this.api('/me/playlists?limit=30')
    if (res.status === 401 || res.status === 403) throw new SpotifyError('scope', 'Reconnect Spotify to see your playlists.')
    if (!res.ok) throw new SpotifyError('other', 'Could not load your playlists.')
    const j = await res.json() as { items?: Array<{ id: string; uri: string; name: string; images?: Array<{ url: string }>; tracks?: { total?: number }; items?: { total?: number }; owner?: { display_name?: string }; external_urls?: { spotify?: string } } | null> }
    return (j.items ?? []).filter((p): p is NonNullable<typeof p> => !!p).map(p => ({
      id: p.id, uri: p.uri, name: p.name, image: p.images?.[p.images.length - 1]?.url ?? p.images?.[0]?.url ?? '',
      count: p.tracks?.total ?? p.items?.total ?? null, owner: p.owner?.display_name ?? '',
      url: p.external_urls?.spotify ?? `https://open.spotify.com/playlist/${p.id}`,
    }))
  }

  /** The user's most recently liked songs. */
  async liked(): Promise<SpotifyLiked[]> {
    const res = await this.api('/me/tracks?limit=25')
    if (res.status === 401 || res.status === 403) throw new SpotifyError('scope', 'Reconnect Spotify to see your Liked Songs.')
    if (!res.ok) throw new SpotifyError('other', 'Liked Songs could not be loaded right now.')
    const j = await res.json() as { items?: Array<{ track?: { id: string; uri: string; name: string; artists?: Array<{ name: string }>; album?: { images?: Array<{ url: string }> }; external_urls?: { spotify?: string } } | null }> }
    return (j.items ?? []).map(i => i.track).filter((t): t is NonNullable<typeof t> => !!t).map(t => ({
      id: t.id, uri: t.uri, name: t.name, artists: (t.artists ?? []).map(a => a.name).join(', '),
      image: t.album?.images?.[t.album.images.length - 1]?.url ?? '', url: t.external_urls?.spotify ?? `https://open.spotify.com/track/${t.id}`,
    }))
  }

  /** Start a playlist or a song. Needs Premium and an open Spotify device. */
  async playItem(target: { contextUri?: string; uri?: string }): Promise<void> {
    const body = target.contextUri ? { context_uri: target.contextUri } : { uris: [target.uri] }
    let res: Response
    try { res = await this.api('/me/player/play', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) }
    catch (e) { if (e instanceof SpotifyError) throw e; throw new SpotifyError('network', 'Could not reach Spotify.') }
    if (!res.ok && res.status !== 204) {
      if (res.status === 403) throw new SpotifyError('premium', 'Playing from here needs Spotify Premium.')
      if (res.status === 404) throw new SpotifyError('device', 'Open Spotify on a device first, then try again.')
      throw new SpotifyError('other', 'Spotify could not start that right now.')
    }
    setTimeout(() => void this.poll(), 700)
  }

  async control(action: SpotifyAction): Promise<void> {
    const map: Record<SpotifyAction, [string, string]> = {
      play: ['PUT', '/me/player/play'], pause: ['PUT', '/me/player/pause'],
      next: ['POST', '/me/player/next'], previous: ['POST', '/me/player/previous'],
    }
    const [method, path] = map[action]
    // optimistic play/pause so the button reacts at once
    if (action === 'play' || action === 'pause') { this.state = { ...this.state, playing: action === 'play', progressMs: this.progress(), fetchedAt: Date.now() }; this.emit() }
    let res: Response
    try { res = await this.api(path, { method }) } catch (e) {
      if (e instanceof SpotifyError) throw e
      throw new SpotifyError('network', 'Could not reach Spotify.')
    }
    if (!res.ok && res.status !== 204) {
      void this.poll()
      if (res.status === 403) throw new SpotifyError('premium', 'Controlling playback needs Spotify Premium.')
      if (res.status === 404) throw new SpotifyError('device', 'Open Spotify on a device first, then try again.')
      throw new SpotifyError('other', 'Spotify could not do that right now.')
    }
    setTimeout(() => void this.poll(), 450)
  }

  /** Current position in ms, ticking locally between polls. */
  progress(now = Date.now()): number {
    const s = this.state
    if (!s.track) return 0
    const p = s.progressMs + (s.playing ? now - s.fetchedAt : 0)
    return Math.min(s.track.durationMs || p, Math.max(0, p))
  }

  // ─── HTTP + tokens ──────────────────────────────────────────────────────────

  private async api(path: string, init: RequestInit = {}, retry = true): Promise<Response> {
    const token = await this.accessToken()
    const res = await fetch(API + path, { ...init, headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) } })
    if (res.status === 401 && retry) { await this.refresh(); return this.api(path, init, false) }
    return res
  }

  private async accessToken(): Promise<string> {
    if (!this.tokens) throw new SpotifyError('auth', 'Not connected to Spotify.')
    if (this.tokens.expiresAt - Date.now() < 60_000) await this.refresh()
    return this.tokens!.access
  }

  private async refresh(): Promise<void> {
    if (!this.tokens) throw new SpotifyError('auth', 'Not connected to Spotify.')
    try {
      await this.tokenRequest({ grant_type: 'refresh_token', refresh_token: this.tokens.refresh })
    } catch (e) {
      if (e instanceof SpotifyError && e.kind === 'auth') this.disconnect()      // refresh token revoked
      throw e
    }
  }

  private async tokenRequest(body: Record<string, string>): Promise<void> {
    let res: Response
    try {
      res = await fetch('https://accounts.spotify.com/api/token', {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: spotifyClientId(), ...body }),
      })
    } catch { throw new SpotifyError('network', 'Could not reach Spotify.') }
    if (!res.ok) throw new SpotifyError(res.status === 400 || res.status === 401 ? 'auth' : 'other', 'Spotify sign-in expired. Connect again.')
    const j = await res.json() as { access_token: string; refresh_token?: string; expires_in: number }
    this.tokens = { access: j.access_token, refresh: j.refresh_token ?? this.tokens?.refresh ?? '', expiresAt: Date.now() + j.expires_in * 1000 }
    storageManager.set(KEY, this.tokens)
  }

  private emit(): void { window.dispatchEvent(new CustomEvent('scopiel:spotify-changed')) }
}

interface SpotifyItem {
  id: string; uri: string; name: string; type: 'track' | 'episode'; duration_ms?: number
  artists?: Array<{ name: string }>; album?: { name: string; images: Array<{ url: string; width?: number }> }
  show?: { name: string; images: Array<{ url: string; width?: number }> }; images?: Array<{ url: string; width?: number }>
  external_urls?: { spotify?: string }
}

export const spotify = new SpotifyModule()
