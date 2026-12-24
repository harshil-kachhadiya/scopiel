import { AUTH_ENABLED } from '@/modules/featureFlags'
import { supabase, readSavedLogin } from '@/lib/supabase'
import type { AuthChangeEvent, Session } from '@supabase/supabase-js'
import { logger } from '@/utils/Logger'
import { errorHandler } from '@/utils/ErrorHandler'
import { toastManager } from '@/utils/ToastManager'
import { storageManager } from '@/utils/StorageManager'
import { eventBus } from '@/utils/EventBus'
import { authConfig } from '@/modules/authConfig'
import type { User } from '@/types'

const KEY_USER         = 'scopiel_user'
const KEY_IS_ADMIN     = 'scopiel_is_admin'
const KEY_SKIPPED      = 'scopiel_auth_skipped'

class AuthModule {
  private currentUser: User | null = null
  private _ready: Promise<void> = Promise.resolve()

  /** Resolves once the session has been read and user hydrated (or confirmed absent). */
  get ready(): Promise<void> { return this._ready }

  async init(): Promise<void> {
    this._ready = this._doInit()
    return this._ready
  }

  private async _doInit(): Promise<void> {
    let { data: { session } } = await supabase.auth.getSession()
    if (!session) session = await this.recoverSavedLogin()

    if (session?.user) {
      await this.hydrateUser(session.user.id)
      // Notify components that a session was restored from storage
      if (this.currentUser) {
        eventBus.emit('auth:signed-in', { user: this.currentUser })
      }
    } else if (this.currentUser) {
      eventBus.emit('auth:signed-in', { user: this.currentUser })      // offline start: the saved login is still valid, carry on
    }

    // Supabase holds its session lock while it waits for this callback, and every Supabase request needs that same lock.
    // Loading the profile in here would wait for itself forever (sign-in stuck on "Opening Google…"), so only queue the work.
    supabase.auth.onAuthStateChange((event, session) => {
      this.authWork = this.authWork
        .then(() => new Promise<void>(r => setTimeout(r, 0)))
        .then(() => this.onAuthChange(event, session))
        .catch(err => logger.error('Auth', `handling ${event} failed`, err))
    })
  }

  /** Handling of auth events, one after another. Sign-in waits for it, so the button keeps its loading state until the app is ready. */
  private authWork: Promise<void> = Promise.resolve()

  private async onAuthChange(event: AuthChangeEvent, session: Session | null): Promise<void> {
    logger.info('Auth', `state → ${event}`)

    if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && session?.user) {
      await this.hydrateUser(session.user.id)
      if (event === 'SIGNED_IN') {
        eventBus.emit('auth:signed-in', { user: this.currentUser! })
        const name = this.currentUser?.display_name?.split(' ')[0] ?? 'there'
        toastManager.success(`Welcome back, ${name}!`)
      }
    }

    if (event === 'SIGNED_OUT') {
      this.currentUser = null
      storageManager.remove(KEY_USER)
      storageManager.remove(KEY_IS_ADMIN)
      eventBus.emit('auth:signed-out')
    }
  }

  // ─── Email OTP ──────────────────────────────────────────────────────────────

  async sendOtp(email: string): Promise<{ error: string | null }> {
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: true },
      })
      if (error) throw error
      logger.info('Auth', `OTP sent to ${email}`)
      return { error: null }
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err)
      const msg = raw.includes('rate limit')
        ? 'Too many codes were requested. Wait a while and try again, or sign in with Google.'
        : /sending|hook/i.test(raw)          // "hook": the custom-email function (its SMTP settings or secret) failed
        ? 'The email could not be sent right now. Try again later, or sign in with Google.'
        : raw
      logger.error('Auth', 'sendOtp failed', err)
      return { error: msg }
    }
  }

  async verifyOtp(email: string, token: string): Promise<{ error: string | null }> {
    const trimmed = token.trim()

    // ── .env bypass (no DB needed — for testing/development) ────────────────
    // ── Normal Supabase OTP verification ────────────────────────────────────
    try {
      const { error } = await supabase.auth.verifyOtp({
        email,
        token,
        type: 'email',
      })
      if (error) throw error
      await this.authWork
      return { error: null }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid OTP'
      logger.error('Auth', 'verifyOtp failed', err)
      return { error: msg }
    }
  }

  // ─── Admin access code ──────────────────────────────────────────────────────
  // Checked on the server: the switch must be on, the code must match, and the email must be on the admin's list.

  async signInWithAccessCode(email: string, code: string): Promise<{ error: string | null }> {
    try {
      const { data, error } = await supabase.functions.invoke('bypass-signin', { body: { email, code } })
      const token = (data as { token_hash?: string } | null)?.token_hash
      if (error || !token) throw new Error('That access code did not work.')
      const { error: vErr } = await supabase.auth.verifyOtp({ token_hash: token, type: 'magiclink' })
      if (vErr) throw vErr
      await this.authWork
      return { error: null }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Access code sign-in failed.'
      logger.warn('Auth', 'signInWithAccessCode failed', err)
      return { error: msg }
    }
  }

  // ─── Google OAuth (PKCE) ────────────────────────────────────────────────────

  async signInWithGoogle(): Promise<{ error: string | null }> {
    if (!AUTH_ENABLED) return { error: 'Sign-in is not available in this version.' }
    try {
      if (typeof chrome === 'undefined' || !chrome.identity) throw new Error('Sign-in works inside the installed extension.')
      // Supabase runs the Google sign-in itself (PKCE). The Google client secret lives only in the Supabase dashboard.
      const redirectTo = chrome.identity.getRedirectURL()
      const { data, error: startError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
      })
      if (startError || !data?.url) throw startError ?? new Error('Could not start Google sign-in.')

      const callback = new URL(await this.launchWebAuthFlow(data.url))
      const code = callback.searchParams.get('code')
      if (!code) throw new Error(callback.searchParams.get('error_description') ?? 'Google did not return a sign-in code.')

      const { error } = await supabase.auth.exchangeCodeForSession(code)
      if (error) throw error
      await this.authWork
      return { error: null }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.'
      logger.error('Auth', 'signInWithGoogle failed', err)
      return { error: msg }
    }
  }

  async signOut(): Promise<void> {
    try {
      const { error } = await supabase.auth.signOut()
      if (error) throw error
    } catch (err) {
      errorHandler.handle(err, { module: 'Auth', action: 'signOut' })
    }
  }

  async updateProfile(displayName: string): Promise<{ error: string | null }> {
    try {
      const userId = this.currentUser?.id
      if (!userId) throw new Error('Not signed in')
      const { error } = await supabase.from('users').update({ display_name: displayName }).eq('id', userId)
      if (error) throw error
      this.currentUser!.display_name = displayName
      storageManager.set(KEY_USER, this.currentUser)
      eventBus.emit('auth:profile-updated', { user: this.currentUser! })
      logger.info('Auth', `Profile updated: ${displayName}`)
      return { error: null }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Profile update failed'
      logger.error('Auth', 'updateProfile failed', err)
      return { error: msg }
    }
  }

  getUser(): User | null         { return this.currentUser }
  isAuthenticated(): boolean     { return this.currentUser !== null }
  isAdmin(): boolean             { return storageManager.get<boolean>(KEY_IS_ADMIN) ?? false }
  setSkipped(v: boolean): void   { storageManager.set(KEY_SKIPPED, v) }
  hasSkipped(): boolean          { return storageManager.get<boolean>(KEY_SKIPPED) ?? false }

  // ─── Private ────────────────────────────────────────────────────────────────

  private launchWebAuthFlow(url: string): Promise<string> {
    return new Promise((resolve, reject) => {
      // The Google window only finishes when Google sends the browser back to this extension's own return address.
      // If that address is not allowed in Supabase, the window just stays open, so stop waiting after a while.
      const timer = setTimeout(() => reject(new Error(
        `Google sign-in did not finish. Close the Google window and try again. If it keeps happening, add ${chrome.identity.getRedirectURL()} to the Redirect URLs in Supabase (Authentication, URL Configuration).`,
      )), 120_000)
      chrome.identity.launchWebAuthFlow({ url, interactive: true }, (responseUrl) => {
        clearTimeout(timer)
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message ?? 'OAuth failed'))
          return
        }
        if (!responseUrl) { reject(new Error('OAuth cancelled')); return }
        resolve(responseUrl)
      })
    })
  }

  /**
   * After Chrome restarts the saved login is expired and has to be refreshed. If that one request fails because the network
   * is not ready yet, Supabase reports "no session" although the login is still saved. Keep trying for a while, and only
   * give up (show sign-in) when the server says the login is really invalid. If we stay offline, carry on as the saved user.
   */
  private async recoverSavedLogin(): Promise<Session | null> {
    let saved: { refresh_token?: string; user?: { id?: string } } | null = null
    try { saved = JSON.parse((await readSavedLogin()) ?? 'null') } catch { /* unreadable: treat as signed out */ }
    if (!saved?.refresh_token) return null

    for (let attempt = 0; attempt < 5; attempt++) {
      const { data, error } = await supabase.auth.refreshSession({ refresh_token: saved.refresh_token })
      if (data.session) { logger.info('Auth', 'saved login recovered'); return data.session }
      const status = (error as { status?: number } | null)?.status
      const definitive = typeof status === 'number' && status >= 400 && status < 500 && status !== 429 && status !== 408
      logger.warn('Auth', `saved login refresh failed (${status ?? 'network'})`, error)
      if (definitive) return null                       // the server refused it: really signed out
      await new Promise(r => setTimeout(r, 1500 * (attempt + 1)))
    }
    // Still offline / server unreachable: keep the user signed in with the last saved profile
    const cached = storageManager.get<User>(KEY_USER)
    if (cached && cached.id === saved.user?.id) {
      this.currentUser = cached
      logger.warn('Auth', 'offline: continuing as saved user')
    }
    return null
  }

  /**
   * Loads the profile row. A valid session must never look "signed out" just because this one request failed
   * (slow network, token refreshing in another tab): retry once, then fall back to the last saved profile or the session's own details.
   */
  private async hydrateUser(userId: string): Promise<void> {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const { data, error } = await supabase.from('users').select('*').eq('id', userId).single()
        if (error) throw error
        const user       = data as unknown as User
        this.currentUser = user
        storageManager.set(KEY_USER, this.currentUser)
        storageManager.set(KEY_IS_ADMIN, user.is_admin === true)      // set by the owner in the database (users.is_admin)
        logger.info('Auth', `User: ${user.email}`, { isAdmin: user.is_admin === true })
        return
      } catch (err) {
        logger.warn('Auth', `hydrateUser attempt ${attempt + 1} failed`, err)
        if (attempt === 0) await new Promise(r => setTimeout(r, 1200))
      }
    }
    const saved = storageManager.get<User>(KEY_USER)
    if (saved?.id === userId) { this.currentUser = saved; return }
    const { data: { session } } = await supabase.auth.getSession()
    const u = session?.user
    if (u && u.id === userId) {
      const meta = (u.user_metadata ?? {}) as Record<string, string | undefined>
      this.currentUser = {
        id: u.id, email: u.email ?? '', display_name: meta.full_name ?? meta.name ?? null, avatar_url: meta.avatar_url ?? meta.picture ?? null,
        is_admin: false, created_at: u.created_at, updated_at: u.created_at,
      }
    }
  }
}

export const authModule = new AuthModule()
