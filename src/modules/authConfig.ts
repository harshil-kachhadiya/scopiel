import { supabase } from '@/lib/supabase'

export interface AuthSettings {
  email_otp_enabled:   boolean
  google_enabled:      boolean
  default_otp_enabled: boolean
  default_otp_code:    string
  updated_at:          string
  bypass_available:    boolean        // the admin switched the access code on (the code itself never reaches the app)
  premium:             boolean | null // the admin's Premium switch. Off: everything is free. Null: not known (offline)
}

const CACHE_TTL = 5 * 60 * 1000 // 5 minutes

const DEFAULTS: AuthSettings = {
  email_otp_enabled:   true,
  google_enabled:      true,
  default_otp_enabled: false,
  default_otp_code:    '000000',
  updated_at:          new Date().toISOString(),
  bypass_available:    false,
  premium:             null,
}

class AuthConfigModule {
  private cached: AuthSettings | null = null

  async get(): Promise<AuthSettings> {
    // The sign-in options are fixed in the app; the access-code box and the line about the price depend on the admin's switches
    if (this.cached) return this.cached
    const ask = (name: string): Promise<unknown> => (supabase as any).rpc(name).then((r: { data: unknown }) => r.data, () => null)       // offline: null
    const [bypass, premium] = await Promise.all([ask('bypass_available'), ask('premium_on')])
    this.cached = { ...DEFAULTS, bypass_available: bypass === true, premium: typeof premium === 'boolean' ? premium : null }
    setTimeout(() => { this.cached = null }, CACHE_TTL)
    return this.cached
  }

  invalidateCache(): void {
    this.cached = null
  }
}

export const authConfig = new AuthConfigModule()
