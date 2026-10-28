import { supabase } from '@/lib/supabase'

export interface AuthSettings {
  email_otp_enabled:   boolean
  google_enabled:      boolean
  default_otp_enabled: boolean
  default_otp_code:    string
  updated_at:          string
  bypass_available:    boolean        // the admin switched the access code on (the code itself never reaches the app)
}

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
    // The sign-in options are fixed in the app; only the access-code box depends on the admin's switch
    if (this.cached) return this.cached
    let bypass = false
    try { const { data } = await (supabase as any).rpc('bypass_available'); bypass = data === true } catch { /* offline: no access-code box */ }
    this.cached = { ...DEFAULTS, bypass_available: bypass }
    setTimeout(() => { this.cached = null }, CACHE_TTL)
    return this.cached
  }

  invalidateCache(): void {
    this.cached = null
  }
}

export const authConfig = new AuthConfigModule()
