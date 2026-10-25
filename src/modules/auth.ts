import { AUTH_ENABLED, DEFAULT_OTP_ENABLED } from '@/modules/featureFlags'
import { supabase } from '@/lib/supabase'
import { logger } from '@/utils/Logger'
import { errorHandler } from '@/utils/ErrorHandler'
import { toastManager } from '@/utils/ToastManager'
import { storageManager } from '@/utils/StorageManager'
import { eventBus } from '@/utils/EventBus'
import { authConfig } from '@/modules/authConfig'
import type { User } from '@/types'

const ADMIN_EMAIL = AUTH_ENABLED ? (import.meta.env.VITE_ADMIN_EMAIL as string) : ''      // not compiled into the public package while accounts are off
const GOOGLE_CLIENT_ID    = import.meta.env.VITE_GOOGLE_CLIENT_ID    as string
// Read only when sign-in is enabled, so the secret is not compiled into the public package while it is off
const GOOGLE_CLIENT_SECRET = AUTH_ENABLED ? (import.meta.env.VITE_GOOGLE_CLIENT_SECRET as string) : ''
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
        ? 'Email rate limit reached. Wait 1 hour or use the bypass code.'
        : raw.includes('sending')
        ? 'Email sending failed. SMTP not configured — use bypass code instead.'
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
      if (!GOOGLE_CLIENT_ID || GOOGLE_CLIENT_ID === 'undefined') {
        throw new Error('Google sign-in is not configured (missing Client ID).')
      }

      const redirectUri   = `https://${chrome.runtime.id}.chromiumapp.org/`
      const codeVerifier  = this.randomString(96)
      const codeChallenge = await this.sha256Base64URL(codeVerifier)

      const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth')
      authUrl.searchParams.set('client_id',             GOOGLE_CLIENT_ID)
      authUrl.searchParams.set('redirect_uri',          redirectUri)
      authUrl.searchParams.set('response_type',         'code')
      authUrl.searchParams.set('scope',                 'openid email profile')
      authUrl.searchParams.set('code_challenge',        codeChallenge)
      authUrl.searchParams.set('code_challenge_method', 'S256')
      authUrl.searchParams.set('access_type',           'offline')
      authUrl.searchParams.set('prompt',                'select_account')

      const callbackUrl = await this.launchWebAuthFlow(authUrl.toString())
      const code        = new URL(callbackUrl).searchParams.get('code')
      if (!code) throw new Error('No authorization code returned from Google.')

      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id:     GOOGLE_CLIENT_ID,
          client_secret: GOOGLE_CLIENT_SECRET,
          redirect_uri:  redirectUri,
          grant_type:    'authorization_code',
          code_verifier: codeVerifier,
        }),
      })

      if (!tokenRes.ok) {
        const e = await tokenRes.json().catch(() => ({})) as Record<string, string>
        throw new Error(e.error_description ?? `Token exchange failed (${tokenRes.status})`)
      }

      const tokens  = await tokenRes.json() as { id_token?: string }
      const idToken = tokens.id_token
      if (!idToken) throw new Error('Google did not return an ID token.')

      const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: idToken })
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

  private randomString(len: number): string {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~'
    return [...crypto.getRandomValues(new Uint8Array(len))].map(b => chars[b % chars.length]).join('')
  }

  private async sha256Base64URL(text: string): Promise<string> {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
    return btoa(String.fromCharCode(...new Uint8Array(buf)))
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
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
