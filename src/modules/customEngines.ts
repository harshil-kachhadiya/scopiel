import { storageManager } from '@/utils/StorageManager'
import { userPrefs } from '@/modules/userPrefs'
import type { SearchEngine } from '@/components/SearchBar/SearchBar'

/**
 * Custom search engines. They are stored on this device (instant, works offline) and follow the account
 * like notes and tasks do: see syncManager.ts.
 */

export interface CustomEngineRow {
  id:         string
  user_id?:   string
  name:       string
  search_url: string
  icon:       string
  position:   number
  created_at?: string
  updated_at?: string
  starter?:    boolean         // made by this device on its first run, not by the person
}

const KEY_LOCAL  = 'scopiel_custom_engines'
const KEY_SEEDED = 'scopiel_engines_seeded'

/**
 * Whatever search engine the person chose in Chrome (chrome.search). It is what everyone starts with and cannot be removed:
 * the Chrome Web Store requires a new tab page to respect that choice.
 */
export const CHROME_ENGINE: SearchEngine = { id: 'chrome', name: 'Chrome default', searchUrl: '', icon: '' }

/** First-run starter engines. They are ordinary engines: the user can edit or delete each one. */
const STARTERS: Array<Pick<CustomEngineRow, 'name' | 'search_url' | 'icon'>> = [
  { name: 'Google',  search_url: 'https://www.google.com/search?q=', icon: 'G' },
  { name: 'YouTube', search_url: 'https://www.youtube.com/results?search_query=', icon: 'Y' },
  { name: 'ChatGPT', search_url: 'https://chatgpt.com/?q=',          icon: 'C' },
]
const KEY_PINNED = 'scopiel_pinned_engines'
const KEY_LAST   = 'scopiel_search_engine'

function rowToEngine(row: CustomEngineRow): SearchEngine {
  return {
    id:         `custom_${row.id}`,
    name:       row.name,
    searchUrl:  row.search_url,
    icon:       row.icon,
    isCustom:   true,
    dbId:       row.id,
  }
}

// Lazy import to avoid a circular one
async function queueSync(op: 'upsert' | 'delete', row: CustomEngineRow): Promise<void> {
  const { syncManager } = await import('@/modules/syncManager')
  await syncManager.enqueue('custom_search_engines', op, { ...row }).catch(() => {})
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
      id: crypto.randomUUID(), ...st, position: i - STARTERS.length, starter: true, created_at: new Date().toISOString(),
    }))
    storageManager.set(KEY_LOCAL, [...seeds, ...existing])
  }
  private writeLocal(rows: CustomEngineRow[]): void {
    storageManager.set(KEY_LOCAL, rows)
  }

  /** The person's engines, in their order. The same engine added on two devices is shown once. */
  listLocal(): SearchEngine[] {
    const rows = this.readLocal().sort((a, b) => a.position - b.position)
    return rows.filter((r, i) => rows.findIndex(o => o.name === r.name && o.search_url === r.search_url) === i).map(rowToEngine)
  }

  /** Sync replaced these engines by the account's copy (null: removed). Pins and the default engine follow. */
  renamed(swap: Map<string, string | null>): void {
    const to = (id: string): string | null => { const m = /^custom_(.+)$/.exec(id); return m && swap.has(m[1]) ? (swap.get(m[1]) ? `custom_${swap.get(m[1])}` : null) : id }
    const pinned = storageManager.get<string[]>(KEY_PINNED)
    if (pinned) storageManager.set(KEY_PINNED, [...new Set(pinned.map(to).filter(Boolean))])
    const last = storageManager.get<string>(KEY_LAST)
    if (last && to(last) !== last) storageManager.set(KEY_LAST, to(last) ?? CHROME_ENGINE.id)
    const start = userPrefs.get().defaultEngineId
    if (start && to(start) !== start) userPrefs.set('defaultEngineId', to(start) ?? '')
  }

  async add(
    name: string,
    searchUrl: string,
    icon: string,
    position: number,
  ): Promise<{ engine: SearchEngine | null; error: string | null }> {
    const row: CustomEngineRow = {
      id: crypto.randomUUID(), name, search_url: searchUrl, icon, position,
      created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    }
    this.writeLocal([...this.readLocal(), row])
    void queueSync('upsert', row)
    return { engine: rowToEngine(row), error: null }
  }

  async update(dbId: string, changes: { name: string; search_url: string }): Promise<{ engine: SearchEngine | null; error: string | null }> {
    const rows = this.readLocal()
    const row = rows.find(r => r.id === dbId)
    if (!row) return { engine: null, error: 'That engine no longer exists.' }
    row.name = changes.name
    row.search_url = changes.search_url
    row.icon = changes.name.charAt(0).toUpperCase()
    row.updated_at = new Date().toISOString()
    delete row.starter
    this.writeLocal(rows)
    void queueSync('upsert', row)
    return { engine: rowToEngine(row), error: null }
  }

  async remove(dbId: string): Promise<{ error: string | null }> {
    const row = this.readLocal().find(r => r.id === dbId)
    this.writeLocal(this.readLocal().filter(r => r.id !== dbId))
    if (row) void queueSync('delete', row)
    return { error: null }
  }
}

export const customEngines = new CustomEnginesModule()
