import { supabase } from '@/lib/supabase'
import { storageManager } from '@/utils/StorageManager'
import { logger } from '@/utils/Logger'

export interface AppSettings {
  max_custom_engines: number
  max_pinned_engines: number
  updated_at:         string
}

const CACHE_KEY = 'scopiel_app_settings'
const CACHE_TTL = 5 * 60 * 1000

const DEFAULTS: AppSettings = {
  max_custom_engines: 5,
  max_pinned_engines: 3,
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
      const { data, error } = await supabase
        .from('app_settings')
        .select('*')
        .eq('id', 1)
        .single()

      if (error) throw error

      this.cached = data as AppSettings
      storageManager.set(CACHE_KEY, { data: this.cached, ts: Date.now() })
      return this.cached

    } catch (err) {
      logger.warn('AppSettings', 'Failed to load — using defaults', err)
      return DEFAULTS
    }
  }

  async update(settings: Partial<Omit<AppSettings, 'updated_at'>>): Promise<{ error: string | null }> {
    try {
      const { error } = await supabase
        .from('app_settings')
        .update({ ...settings, updated_at: new Date().toISOString() })
        .eq('id', 1)

      if (error) throw error

      this.cached = null
      storageManager.remove(CACHE_KEY)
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

export const appSettings = new AppSettingsModule()
