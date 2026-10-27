import { supabase } from '@/lib/supabase'
import { storageManager } from '@/utils/StorageManager'
import { logger } from '@/utils/Logger'
import { ADMIN_ENABLED } from '@/modules/featureFlags'

export interface AuthSettings {
  email_otp_enabled:   boolean
  google_enabled:      boolean
  default_otp_enabled: boolean
  default_otp_code:    string
  updated_at:          string
  bypass_available:    boolean        // the admin switched the access code on (the code itself never reaches the app)
}

const CACHE_KEY = 'scopiel_auth_settings'
const CACHE_TTL = 5 * 60 * 1000 // 5 minutes

const DEFAULTS: AuthSettings = {
  email_otp_enabled:   true,
  google_enabled:      true,
  default_otp_enabled: false,
  default_otp_code:    '000000',
  updated_at:          new Date().toISOString(),
  bypass_available:    false,
}

class AuthConfigModule {
  private cached: AuthSettings | null = null

  async get(): Promise<AuthSettings> {
    // The sign-in options are fixed in the app now (no auth_settings table to read)
    if (!ADMIN_ENABLED) {
      if (this.cached) return this.cached
      let bypass = false
      try { const { data } = await (supabase as any).rpc('bypass_available'); bypass = data === true } catch { /* offline: no access-code box */ }
      this.cached = { ...DEFAULTS, bypass_available: bypass }
      setTimeout(() => { this.cached = null }, CACHE_TTL)
      return this.cached
    }
    // Return in-memory cache first
    if (this.cached) return this.cached

    // Try localStorage cache
    const local = storageManager.get<{ data: AuthSettings; ts: number }>(CACHE_KEY)
    if (local && Date.now() - local.ts < CACHE_TTL) {
      this.cached = local.data
      return this.cached
    }

    // Fetch from Supabase
    try {
      const { data, error } = await supabase
        .from('auth_settings')
        .select('*')
        .eq('id', 1)
        .single()

      if (error) throw error

      this.cached = data as AuthSettings
      storageManager.set(CACHE_KEY, { data: this.cached, ts: Date.now() })
      logger.debug('AuthConfig', 'Loaded from Supabase', this.cached)
      return this.cached

    } catch (err) {
      logger.warn('AuthConfig', 'Failed to load — using defaults', err)
      return DEFAULTS
    }
  }

  async update(settings: Partial<Omit<AuthSettings, 'updated_at'>>): Promise<{ error: string | null }> {
    try {
      const { error } = await supabase
        .from('auth_settings')
        .update({ ...settings, updated_at: new Date().toISOString() })
        .eq('id', 1)

      if (error) throw error

      // Invalidate cache
      this.cached = null
      storageManager.remove(CACHE_KEY)

      logger.info('AuthConfig', 'Settings updated', settings)
      return { error: null }

    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Update failed'
      return { error: msg }
    }
  }

  invalidateCache(): void {
    this.cached = null
    storageManager.remove(CACHE_KEY)
  }
}

export const authConfig = new AuthConfigModule()
