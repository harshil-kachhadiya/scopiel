import { supabase } from '@/lib/supabase'
import { account } from '@/modules/account'
import { storageManager } from '@/utils/StorageManager'
import { logger } from '@/utils/Logger'

export interface AppSettings {
  max_custom_engines: number
  max_pinned_engines: number
  max_top_links:      number
  max_note_words:     number
}

const CACHE_KEY = 'scopiel_app_settings'
const CACHE_TTL = 5 * 60 * 1000

const DEFAULTS: AppSettings = {
  max_custom_engines: 10,
  max_pinned_engines: 3,
  max_top_links:      10,
  max_note_words:     10_000,
}

class AppSettingsModule {
  private cached: AppSettings | null = null

  /** The limits set by the admin. The last known ones are used at once; they are renewed with the account state. */
  async get(): Promise<AppSettings> {
    const limits = (account.known() ?? await account.load())?.limits
    if (limits) return this.read(limits)
    if (this.cached) return this.cached

    const local = storageManager.get<{ data: AppSettings; ts: number }>(CACHE_KEY)
    if (local && Date.now() - local.ts < CACHE_TTL) return (this.cached = { ...DEFAULTS, ...local.data })
    if (!account.old) return DEFAULTS                                     // signed out or offline

    try {
      // app_settings is a key / value table: one row per limit
      const { data, error } = await supabase.from('app_settings').select('key, value')
      if (error) throw error
      this.cached = this.read(Object.fromEntries((data as { key: string; value: string }[]).map(r => [r.key, r.value])))
      storageManager.set(CACHE_KEY, { data: this.cached, ts: Date.now() })
      return this.cached
    } catch (err) {
      logger.warn('AppSettings', 'Failed to load — using defaults', err)
      return DEFAULTS
    }
  }

  private read(values: Record<string, string>): AppSettings {
    const num = (key: keyof AppSettings): number => { const n = parseInt(values[key] ?? '', 10); return n > 0 ? n : DEFAULTS[key] }
    return { max_custom_engines: num('max_custom_engines'), max_pinned_engines: num('max_pinned_engines'), max_top_links: num('max_top_links'), max_note_words: num('max_note_words') }
  }
}

export const appSettings = new AppSettingsModule()
