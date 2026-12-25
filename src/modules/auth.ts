import { AUTH_ENABLED } from '@/modules/featureFlags'
import { supabase, readSavedLogin, forgetSavedLogin } from '@/lib/supabase'
import { account } from '@/modules/account'
import type { AuthChangeEvent, Session } from '@supabase/supabase-js'
import { logger } from '@/utils/Logger'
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
    const { data: { session } } = await supabase.auth.getSession()
    if (session?.user) {
      await this.hydrateUser(session.user.id)
      // Notify components that a session was restored from storage
      if (this.currentUser) {
        eventBus.emit('auth:signed-in', { user: this.currentUser })
      }
    } else await this.recoverSavedLogin()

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

    // Supabase says SIGNED_IN again each time the tab gets focus; only a real sign-in counts
    if (event === 'SIGNED_IN' && session?.user && session.user.id !== this.currentUser?.id) {
      await this.hydrateUser(session.user.id)
      if (!this.currentUser) return
      eventBus.emit('auth:signed-in', { user: this.currentUser })
      toastManager.success(`Welcome, ${this.currentUser.display_name?.split(' ')[0] ?? 'there'}!`)
    }

    if (event === 'SIGNED_OUT') this.signedOut()
  }

  private signedOut(): void {
    if (!this.currentUser) return
    this.currentUser = null
    storageManager.remove(KEY_USER)
    storageManager.remove(KEY_IS_ADMIN)
    account.forget()
    eventBus.emit('auth:signed-out')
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
    try {
      const { error } = await supabase.auth.verifyOtp({
        email,
        token: token.trim(),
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

  /** Signs out on this computer only. Changes that are still waiting are sent first, unless the account was just deleted. */
  async signOut(deleted = false): Promise<void> {
    const { syncManager } = await import('@/modules/syncManager')
    const sent = deleted || await syncManager.sendEverything()
    const { error } = await supabase.auth.signOut({ scope: 'local' }).catch(err => ({ error: err as Error }))
    if (error) {                                                 // offline: the server cannot be told, but this computer can forget the login
      logger.warn('Auth', 'signed out without the server', error)
      await forgetSavedLogin()
    }
    await this.authWork
    this.signedOut()
    if (deleted) return
    if (sent) toastManager.success('You are signed out.')
    else toastManager.warning('You are signed out. Some changes could not be sent yet: they are kept on this computer and sent when you sign in again.', { duration: 9000 })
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
   * After Chrome restarts the saved login is expired and has to be renewed. If that one request fails because the network
   * is not ready yet, Supabase reports "no session" although the login is still saved. Carry on as the saved person right away,
   * keep trying in the background, and only show the sign-in screen when the server says the login is really not valid.
   */
  private async recoverSavedLogin(): Promise<void> {
    let saved: { refresh_token?: string; user?: { id?: string } } | null = null
    try { saved = JSON.parse((await readSavedLogin()) ?? 'null') } catch { /* unreadable: treat as signed out */ }
    if (!saved?.refresh_token) return
    const cached = storageManager.get<User>(KEY_USER)
    if (cached && cached.id === saved.user?.id) {
      this.currentUser = cached
      eventBus.emit('auth:signed-in', { user: cached })
      void this.renewLogin()
    } else await this.renewLogin()
  }

  private async renewLogin(): Promise<void> {
    for (let attempt = 0; ; attempt++) {
      // Read again each time: another tab may have renewed it already, which makes the older token useless
      const saved = JSON.parse((await readSavedLogin().catch(() => null)) ?? 'null') as { refresh_token?: string } | null
      const { data, error } = saved?.refresh_token ? await supabase.auth.refreshSession({ refresh_token: saved.refresh_token }) : { data: { session: null }, error: { status: 400 } }
      if (data.session?.user) {
        logger.info('Auth', 'saved login renewed')
        await this.hydrateUser(data.session.user.id)
        if (this.currentUser) eventBus.emit('auth:signed-in', { user: this.currentUser })
        return
      }
      const status = (error as { status?: number } | null)?.status
      logger.warn('Auth', `renewing the saved login failed (${status ?? 'network'})`, error)
      if (typeof status === 'number' && status >= 400 && status < 500 && status !== 429 && status !== 408) { this.signedOut(); return }      // refused: really signed out
      if (!this.currentUser && attempt >= 4) return
      await new Promise(r => setTimeout(r, Math.min(60_000, 1500 * 2 ** attempt)))
    }
  }

  /**
   * Loads the profile. The saved one is used at once and renewed in the background, so a new tab does not wait for the server.
   * A valid session must never look "signed out" just because a request failed: then the session's own details are used.
   */
  private async hydrateUser(userId: string): Promise<void> {
    const saved = storageManager.get<User>(KEY_USER)
    if (saved?.id === userId) {
      this.currentUser = saved
      void this.profile(userId).then(user => {
        if (!user || this.currentUser?.id !== userId) return
        const changed = JSON.stringify(user) !== JSON.stringify(this.currentUser)
        this.keep(user)
        if (changed) eventBus.emit('auth:profile-updated', { user })
      })
      return
    }
    const user = await this.profile(userId) ?? (await new Promise(r => setTimeout(r, 1200)), await this.profile(userId))
    if (user) { this.keep(user); return }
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

  private keep(user: User): void {
    this.currentUser = user
    storageManager.set(KEY_USER, user)
    storageManager.set(KEY_IS_ADMIN, user.is_admin === true)      // set by the owner in the database (users.is_admin)
  }

  private async profile(userId: string): Promise<User | null> {
    const state = await account.load()
    if (state?.uid === userId && state.user) return state.user
    if (!account.old) return null
    const { data, error } = await supabase.from('users').select('*').eq('id', userId).single()
    if (error) logger.warn('Auth', 'could not load the profile', error)
    return (data as unknown as User) ?? null
  }
}

export const authModule = new AuthModule()
