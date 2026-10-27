import { supabase } from '@/lib/supabase'
import { storageManager } from '@/utils/StorageManager'
import { logger } from '@/utils/Logger'
import type { SearchEngine } from '@/components/SearchBar/SearchBar'

/**
 * Custom search engines — local-first.
 * They are stored on this device (instant, works offline and signed out) and, when you
 * are signed in, mirrored to Supabase on a best-effort basis so they follow you across devices.
 * A slow or failing network can never block adding or removing an engine.
 */

export interface CustomEngineRow {
  id:         string
  user_id?:   string
  name:       string
  search_url: string
  icon:       string
  position:   number
  created_at?: string
}

const KEY_LOCAL  = 'scopiel_custom_engines'
const KEY_SEEDED = 'scopiel_engines_seeded'

/** First-run starter engines. They are ordinary engines: the user can delete either one. */
const STARTERS: Array<Pick<CustomEngineRow, 'name' | 'search_url' | 'icon'>> = [
  { name: 'Google',  search_url: 'https://www.google.com/search?q=', icon: 'G' },
  { name: 'ChatGPT', search_url: 'https://chatgpt.com/?q=',          icon: 'C' },
]
const NET_TIMEOUT = 6000

function rowToEngine(row: CustomEngineRow): SearchEngine {
  return {
    id:         `custom_${row.id}`,
    name:       row.name,
    searchUrl:  row.search_url,
    suggestUrl: null,
    icon:       row.icon,
    isCustom:   true,
    dbId:       row.id,
  }
}

function withTimeout<T>(p: PromiseLike<T>, ms = NET_TIMEOUT): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Network timeout')), ms)
    Promise.resolve(p).then(v => { clearTimeout(t); resolve(v) }, e => { clearTimeout(t); reject(e) })
  })
}

class CustomEnginesModule {
  private readLocal(): CustomEngineRow[] {
    this.seedStarters()
    return storageManager.get<CustomEngineRow[]>(KEY_LOCAL) ?? []
  }

  /** Runs once per device. Deleting the starters later never brings them back. */
  private seedStarters(): void {
    if (storageManager.get<boolean>(KEY_SEEDED)) return
    storageManager.set(KEY_SEEDED, true)
    const existing = storageManager.get<CustomEngineRow[]>(KEY_LOCAL) ?? []
    const seeds: CustomEngineRow[] = STARTERS.map((st, i) => ({
      id: crypto.randomUUID(), ...st, position: i - STARTERS.length, created_at: new Date().toISOString(),
    }))
    storageManager.set(KEY_LOCAL, [...seeds, ...existing])
  }
  private writeLocal(rows: CustomEngineRow[]): void {
    storageManager.set(KEY_LOCAL, rows)
  }

  /** Engines stored on this device — available immediately, no network. */
  listLocal(): SearchEngine[] {
    return this.readLocal().sort((a, b) => a.position - b.position).map(rowToEngine)
  }

  /** Local engines merged with any synced ones from the cloud (when signed in). */
  async list(): Promise<SearchEngine[]> {
    const local = this.readLocal()
    try {
      const { data: { user } } = await withTimeout(supabase.auth.getUser())
      if (user) {
        const { data, error } = await withTimeout(
          supabase.from('custom_search_engines').select('*').order('position', { ascending: true }),
        )
        if (error) throw error
        const known = new Set(local.map(r => r.id))
        const sameEngine = new Set(local.map(r => `${r.name}|${r.search_url}`))      // each device seeds its own Google/ChatGPT
        const merged = [...local]
        for (const row of (data as CustomEngineRow[])) if (!known.has(row.id) && !sameEngine.has(`${row.name}|${row.search_url}`)) merged.push(row)
        if (merged.length !== local.length) this.writeLocal(merged)
        return merged.sort((a, b) => a.position - b.position).map(rowToEngine)
      }
    } catch (err) {
      logger.debug('CustomEngines', 'Cloud list skipped', err)
    }
    return local.sort((a, b) => a.position - b.position).map(rowToEngine)
  }

  async add(
    name: string,
    searchUrl: string,
    icon: string,
    position: number,
  ): Promise<{ engine: SearchEngine | null; error: string | null }> {
    const row: CustomEngineRow = {
      id: crypto.randomUUID(), name, search_url: searchUrl, icon, position,
      created_at: new Date().toISOString(),
    }
    this.writeLocal([...this.readLocal(), row])
    void this.pushToCloud(row)          // fire-and-forget
    return { engine: rowToEngine(row), error: null }
  }

  async update(dbId: string, changes: { name: string; search_url: string }): Promise<{ engine: SearchEngine | null; error: string | null }> {
    const rows = this.readLocal()
    const row = rows.find(r => r.id === dbId)
    if (!row) return { engine: null, error: 'That engine no longer exists.' }
    row.name = changes.name
    row.search_url = changes.search_url
    row.icon = changes.name.charAt(0).toUpperCase()
    this.writeLocal(rows)
    void this.updateInCloud(row)        // fire-and-forget
    return { engine: rowToEngine(row), error: null }
  }

  private async updateInCloud(row: CustomEngineRow): Promise<void> {
    try {
      const { data: { user } } = await withTimeout(supabase.auth.getUser())
      if (!user) return
      await withTimeout(supabase.from('custom_search_engines').update({ name: row.name, search_url: row.search_url, icon: row.icon }).eq('id', row.id))
    } catch (err) {
      logger.debug('CustomEngines', 'Cloud sync (update) skipped', err)
    }
  }

  async remove(dbId: string): Promise<{ error: string | null }> {
    this.writeLocal(this.readLocal().filter(r => r.id !== dbId))
    void this.deleteFromCloud(dbId)     // fire-and-forget
    return { error: null }
  }

  private async pushToCloud(row: CustomEngineRow): Promise<void> {
    try {
      const { data: { user } } = await withTimeout(supabase.auth.getUser())
      if (!user) return
      const { error } = await withTimeout(
        supabase.from('custom_search_engines').insert({ ...row, user_id: user.id }),
      )
      if (error) throw error
    } catch (err) {
      logger.debug('CustomEngines', 'Cloud sync (add) skipped', err)
    }
  }

  private async deleteFromCloud(dbId: string): Promise<void> {
    try {
      const { data: { user } } = await withTimeout(supabase.auth.getUser())
      if (!user) return
      await withTimeout(supabase.from('custom_search_engines').delete().eq('id', dbId))
    } catch (err) {
      logger.debug('CustomEngines', 'Cloud sync (delete) skipped', err)
    }
  }
}

export const customEngines = new CustomEnginesModule()
