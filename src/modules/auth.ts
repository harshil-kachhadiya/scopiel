import { AUTH_ENABLED, ADMIN_ENABLED, DEFAULT_OTP_ENABLED } from '@/modules/featureFlags'
import { supabase } from '@/lib/supabase'
import { logger } from '@/utils/Logger'
import { errorHandler } from '@/utils/ErrorHandler'
import { toastManager } from '@/utils/ToastManager'
import { storageManager } from '@/utils/StorageManager'
import { eventBus } from '@/utils/EventBus'
import { authConfig } from '@/modules/authConfig'
import type { User } from '@/types'

const ADMIN_EMAIL = ADMIN_ENABLED ? (import.meta.env.VITE_ADMIN_EMAIL as string) : ''      // not compiled into the public package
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
    }

    supabase.auth.onAuthStateChange(async (event, session) => {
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
    })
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
        : raw.includes('sending')
        ? 'The email could not be sent right now. Try again later, or sign in with Google.'
        : raw
      logger.error('Auth', 'sendOtp failed', err)
      return { error: msg }
    }
  }

  async verifyOtp(email: string, token: string): Promise<{ error: string | null }> {
    const trimmed = token.trim()

    // ── .env bypass (no DB needed — for testing/development) ────────────────
    if (DEFAULT_OTP_ENABLED) {
      const envOtp = import.meta.env.VITE_DEFAULT_OTP as string | undefined
      if (envOtp && trimmed === envOtp) {
        return this.verifyDefaultOtp(email)
      }

      // ── DB-stored default OTP ──────────────────────────────────────────────
      const settings = await authConfig.get()
      if (settings.default_otp_enabled && trimmed === settings.default_otp_code.trim()) {
        return this.verifyDefaultOtp(email)
      }
    }

    // ── Normal Supabase OTP verification ────────────────────────────────────
    try {
      const { error } = await supabase.auth.verifyOtp({
        email,
        token,
        type: 'email',
      })
      if (error) throw error
      return { error: null }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid OTP'
      logger.error('Auth', 'verifyOtp failed', err)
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

  private async verifyDefaultOtp(email: string): Promise<{ error: string | null }> {
    try {
      const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string)
        .replace(/\/(rest|auth)(\/v\d+)?\/?$/, '').replace(/\/$/, '')

      const res = await fetch(`${supabaseUrl}/functions/v1/default-otp-signin`, {
        method: 'POST',
        headers: {
          'Content-Type':  'application/json',
          'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
        },
        body: JSON.stringify({ email, code: (await authConfig.get()).default_otp_code }),
      })

      const json = await res.json() as { token_hash?: string; error?: string }
      if (!res.ok || !json.token_hash) {
        throw new Error(json.error ?? 'Default OTP sign-in failed')
      }

      const { error } = await supabase.auth.verifyOtp({
        token_hash: json.token_hash,
        type: 'magiclink',
      })
      if (error) throw error

      logger.info('Auth', `Default OTP used for: ${email}`)
      return { error: null }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Default OTP failed'
      logger.error('Auth', 'verifyDefaultOtp failed', err)
      return { error: msg }
    }
  }

  private launchWebAuthFlow(url: string): Promise<string> {
    return new Promise((resolve, reject) => {
      chrome.identity.launchWebAuthFlow({ url, interactive: true }, (responseUrl) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message ?? 'OAuth failed'))
          return
        }
        if (!responseUrl) { reject(new Error('OAuth cancelled')); return }
        resolve(responseUrl)
      })
    })
  }

  private async hydrateUser(userId: string): Promise<void> {
    try {
      const { data, error } = await supabase.from('users').select('*').eq('id', userId).single()
      if (error) throw error
      const user       = data as unknown as User
      this.currentUser = user
      const isAdmin    = user.email === ADMIN_EMAIL
      storageManager.set(KEY_USER, this.currentUser)
      storageManager.set(KEY_IS_ADMIN, isAdmin)
      logger.info('Auth', `User: ${user.email}`, { isAdmin })
    } catch (err) {
      logger.error('Auth', 'hydrateUser failed', err)
    }
  }
}

export const authModule = new AuthModule()
