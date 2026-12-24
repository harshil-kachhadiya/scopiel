import { storageManager } from '@/utils/StorageManager'

/**
 * Backup: export everything the user created or set up to one JSON file, and import it back
 * (on this or another computer). Only an allowlist of keys is ever read or written, every value is
 * validated, and note HTML is cleaned, so a damaged or hostile file cannot do anything but add data.
 */

const FORMAT = 1
const MAX_BYTES = 25 * 1024 * 1024

/** Stored as JSON in localStorage. Account, payment, cache and sign-in data are deliberately not here. */
const KEYS = {
  notes:        'scopiel_notes_v2',
  folders:      'scopiel_note_folders',
  activeNote:   'scopiel_active_note',
  pinnedNotes:  'scopiel_pinned_note',
  collapsed:    'scopiel_collapsed_folders',
  shortcuts:    'scopiel_quick_links',
  pinnedMarks:  'scopiel_pinned_bookmarks',
  topLinks:     'scopiel_top_links',
  engines:      'scopiel_custom_engines',
  enginesSeeded:'scopiel_engines_seeded',
  engine:       'scopiel_search_engine',
  pinnedEngines:'scopiel_pinned_engines',
  newTab:       'scopiel_search_newtab',
  engineMenu:   'scopiel_engine_menu_style',
  prefs:        'scopiel_prefs',
  pomoSettings: 'scopiel_pomodoro_settings',
  pomoLog:      'scopiel_pomodoro_log',
  wallpaper:    'scopiel_wallpaper',
  savedWalls:   'scopiel_saved_wallpapers',
  dailyWall:    'scopiel_daily_wallpaper',
  themeMode:    'scopiel_theme_mode',
} as const
type Slot = keyof typeof KEYS

/** Lists whose items carry an id: "add to current" merges these by id, everything else is kept as it is. */
const MERGEABLE: Slot[] = ['notes', 'folders', 'shortcuts', 'engines', 'topLinks']
const MAX_SHORTCUTS = 8

export interface BackupFile {
  app: 'SCOPIEL'
  format: number
  appVersion: string
  exportedAt: string
  data: { local: Partial<Record<Slot, unknown>>; todos: unknown[] }
}

export interface BackupPreview {
  exportedAt: string
  appVersion: string
  notes: number
  folders: number
  tasks: number
  shortcuts: number
  engines: number
  hasSettings: boolean
}

export class BackupError extends Error {}

// ─── Export ───────────────────────────────────────────────────────────────────

export async function buildBackup(): Promise<BackupFile> {
  const local: Partial<Record<Slot, unknown>> = {}
  for (const slot of Object.keys(KEYS) as Slot[]) {
    const v = storageManager.get<unknown>(KEYS[slot])
    if (v !== undefined && v !== null) local[slot] = v
  }
  const todos = await storageManager.idbGetAll<unknown>('todos')
  return {
    app: 'SCOPIEL', format: FORMAT, appVersion: typeof chrome !== 'undefined' && chrome.runtime?.getManifest ? chrome.runtime.getManifest().version : '', exportedAt: new Date().toISOString(),
    data: { local, todos },
  }
}

/** Builds the backup and downloads it as a file. Returns the file name. */
export async function exportBackup(): Promise<string> {
  const file = await buildBackup()
  const name = `scopiel-backup-${new Date().toISOString().slice(0, 10)}.json`
  const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url; a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
  return name
}

// ─── Reading and checking a file ──────────────────────────────────────────────

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown): v is string => typeof v === 'string'

/** Notes are the user's own HTML, but a file can come from anywhere: strip anything that could run or load. */
export function cleanHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  doc.querySelectorAll('script, style, iframe, frame, object, embed, link, meta, base, form, svg, math').forEach(n => n.remove())
  doc.body.querySelectorAll('*').forEach(el => {
    for (const attr of [...el.attributes]) {
      const n = attr.name.toLowerCase(), v = attr.value.trim().toLowerCase()
      if (n.startsWith('on') || n === 'srcdoc' || n === 'formaction') el.removeAttribute(attr.name)
      else if ((n === 'href' || n === 'src' || n === 'xlink:href' || n === 'action') && /^(javascript|data|vbscript):/.test(v) && !(n === 'src' && /^data:image\/(png|jpe?g|gif|webp);/.test(v))) el.removeAttribute(attr.name)
    }
  })
  return doc.body.innerHTML
}

const safeUrl = (u: unknown): string | null => {
  if (!str(u)) return null
  try { const p = new URL(u); return p.protocol === 'http:' || p.protocol === 'https:' ? u : null } catch { return null }
}

function cleanShortcut(v: unknown, depth = 0): Record<string, unknown> | null {
  if (!isObj(v) || !str(v.id) || !str(v.title)) return null
  const base: Record<string, unknown> = { id: v.id, title: v.title.slice(0, 40), color: str(v.color) ? v.color.slice(0, 16) : '#7c6eff' }
  if (Array.isArray(v.items) && depth < 2) {          // group → group → apps
    const items = v.items.map(i => cleanShortcut(i, depth + 1)).filter((i): i is Record<string, unknown> => !!i)
    return { ...base, url: '', items, ...(v.keep === true ? { keep: true } : {}) }
  }
  const url = safeUrl(v.url)
  if (!url) return null
  const search = safeUrl(v.searchUrl)
  return { ...base, url, ...(search ? { searchUrl: search } : {}) }
}

/** Returns the cleaned value for a slot, or undefined to skip it. */
function clean(slot: Slot, v: unknown): unknown {
  switch (slot) {
    case 'notes':
      return Array.isArray(v) ? v.filter(n => isObj(n) && str(n.id) && str(n.title) && str(n.content_html))
        .map(n => ({ ...(n as object), content_html: cleanHtml((n as { content_html: string }).content_html) })) : undefined
    case 'folders':
      return Array.isArray(v) ? v.filter(f => isObj(f) && str(f.id) && str(f.name)) : undefined
    case 'shortcuts': {
      if (!Array.isArray(v)) return undefined
      return v.map(s => cleanShortcut(s)).filter(Boolean)
    }
    case 'topLinks':
      return Array.isArray(v) ? v.filter(l => isObj(l) && str(l.id) && str(l.title) && !!safeUrl(l.url)) : undefined
    case 'engines':
      return Array.isArray(v) ? v.filter(e => isObj(e) && str(e.id) && str(e.name) && !!safeUrl(String(e.search_url) + 'x')) : undefined
    case 'prefs': case 'pomoSettings':
      return isObj(v) ? v : undefined
    case 'activeNote': case 'engine': case 'engineMenu': case 'themeMode':
      return str(v) ? v.slice(0, 120) : undefined
    case 'pinnedNotes':
      return str(v) || (Array.isArray(v) && v.every(str)) ? v : undefined
    case 'newTab': case 'enginesSeeded':
      return typeof v === 'boolean' ? v : undefined
    default:
      // plain lists / small objects (collapsed folders, pinned engines/bookmarks, wallpaper choice, log...)
      return Array.isArray(v) || isObj(v) || str(v) ? v : undefined
  }
}

export function parseBackup(text: string): { file: BackupFile; preview: BackupPreview } {
  if (text.length > MAX_BYTES) throw new BackupError('That file is too large to be a SCOPIEL backup.')
  let raw: unknown
  try { raw = JSON.parse(text) } catch { throw new BackupError('That file is not a valid backup (it could not be read).') }
  if (!isObj(raw) || raw.app !== 'SCOPIEL' || !isObj(raw.data)) throw new BackupError('That does not look like a SCOPIEL backup file.')
  if (typeof raw.format !== 'number' || raw.format > FORMAT) throw new BackupError('This backup was made by a newer version of SCOPIEL. Update the extension and try again.')

  const src = isObj(raw.data.local) ? raw.data.local : {}
  const local: Partial<Record<Slot, unknown>> = {}
  for (const slot of Object.keys(KEYS) as Slot[]) {
    if (!(slot in src)) continue
    const v = clean(slot, src[slot])
    if (v !== undefined) local[slot] = v
  }
  const todos = (Array.isArray(raw.data.todos) ? raw.data.todos : []).filter(t => isObj(t) && str(t.id) && str(t.title))
  const count = (s: Slot) => (Array.isArray(local[s]) ? (local[s] as unknown[]).length : 0)
  const file: BackupFile = { app: 'SCOPIEL', format: FORMAT, appVersion: str(raw.appVersion) ? raw.appVersion : '', exportedAt: str(raw.exportedAt) ? raw.exportedAt : '', data: { local, todos } }
  return {
    file,
    preview: {
      exportedAt: file.exportedAt, appVersion: file.appVersion,
      notes: count('notes'), folders: count('folders'), tasks: todos.length, shortcuts: count('shortcuts'), engines: count('engines'),
      hasSettings: 'prefs' in local || 'pomoSettings' in local || 'wallpaper' in local,
    },
  }
}

// ─── Applying ─────────────────────────────────────────────────────────────────

export type ImportMode = 'replace' | 'merge'

/** Writes the backup into storage. The caller reloads the page afterwards so every part starts from the new data. */
export async function applyBackup(file: BackupFile, mode: ImportMode): Promise<{ added: number }> {
  let added = 0
  const incoming = file.data.local

  for (const slot of Object.keys(incoming) as Slot[]) {
    const key = KEYS[slot]
    const value = incoming[slot]
    if (mode === 'replace') { storageManager.set(key, value); continue }

    // merge: add what is missing; never touch settings, pins or the current choices
    if (!MERGEABLE.includes(slot)) continue
    const current = storageManager.get<Array<{ id: string }>>(key) ?? []
    const have = new Set(current.map(i => i.id))
    let fresh = (value as Array<{ id: string }>).filter(i => !have.has(i.id))
    if (slot === 'shortcuts') fresh = fresh.slice(0, Math.max(0, MAX_SHORTCUTS - current.length))
    if (fresh.length) { storageManager.set(key, [...current, ...fresh]); added += fresh.length }
  }

  // tasks live in IndexedDB
  if (mode === 'replace') await storageManager.idbClear('todos')
  const have = mode === 'merge' ? new Set((await storageManager.idbGetAll<{ id: string }>('todos')).map(t => t.id)) : new Set<string>()
  for (const t of file.data.todos as Array<{ id: string }>) {
    if (have.has(t.id)) continue
    await storageManager.idbPut('todos', t)
    added++
  }
  return { added }
}
