import { supabase } from '@/lib/supabase'
import { storageManager } from '@/utils/StorageManager'
import { logger } from '@/utils/Logger'

export interface AppSettings {
  max_custom_engines: number
  max_pinned_engines: number
  max_top_links:      number
  updated_at:         string
}

const CACHE_KEY = 'scopiel_app_settings'
const CACHE_TTL = 5 * 60 * 1000

const DEFAULTS: AppSettings = {
  max_custom_engines: 10,
  max_pinned_engines: 3,
  max_top_links:      10,
  updated_at:         new Date().toISOString(),
}

class AppSettingsModule {
  private cached: AppSettings | null = null

  async get(): Promise<AppSettings> {
    if (this.cached) return this.cached

    const local = storageManager.get<{ data: AppSettings; ts: number }>(CACHE_KEY)
    if (local && Date.now() - local.ts < CACHE_TTL) {
      this.cached = local.data
      return this.cached
    }

    try {
      // app_settings is a key / value table: one row per limit
      const { data, error } = await supabase.from('app_settings').select('key, value, updated_at')
      if (error) throw error

      const rows = (data ?? []) as { key: string; value: string; updated_at: string }[]
      const num = (key: string, fallback: number): number => {
        const n = parseInt(rows.find(r => r.key === key)?.value ?? '', 10)
        return Number.isFinite(n) && n > 0 ? n : fallback
      }
      this.cached = {
        max_custom_engines: num('max_custom_engines', DEFAULTS.max_custom_engines),
        max_pinned_engines: num('max_pinned_engines', DEFAULTS.max_pinned_engines),
        max_top_links:      num('max_top_links', DEFAULTS.max_top_links),
        updated_at:         rows.map(r => r.updated_at).sort().pop() ?? DEFAULTS.updated_at,
      }
      storageManager.set(CACHE_KEY, { data: this.cached, ts: Date.now() })
      return this.cached

    } catch (err) {
      logger.warn('AppSettings', 'Failed to load — using defaults', err)
      return DEFAULTS
    }
  }

  invalidateCache(): void {
    this.cached = null
    storageManager.remove(CACHE_KEY)
  }
}

export const appSettings = new AppSettingsModule()
