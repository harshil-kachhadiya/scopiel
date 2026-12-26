import { storageManager } from '@/utils/StorageManager'
import { syncManager } from '@/modules/syncManager'
import { MAX_NOTE_CHARS } from '@/modules/notes'

/**
 * Backup: export everything the user created or set up to one JSON file, and import it back
 * (on this or another computer). Only an allowlist of keys is ever read or written, every value is
 * validated, and the HTML of older notes is cleaned, so a damaged or hostile file cannot do anything but add data.
 */

const FORMAT = 2                            // 2: notes are Markdown (content_md); files of format 1 have content_html
const MAX_BYTES = 200 * 1024 * 1024        // notes with many pictures get large

/** Stored as JSON in localStorage, except notes (IndexedDB). Account, payment, cache and sign-in data are deliberately not here. */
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
  app: 'SCOPIEL'                    // the extension's name until 1.76. Stays as it is, so every version can read every backup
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
    // Of a note converted to Markdown, the old HTML copy is not needed again
    const v = slot === 'notes' ? (await storageManager.idbGetAll<Record<string, unknown>>('notes')).map(({ content_html, ...n }) => (typeof n.content_md === 'string' ? n : { ...n, content_html }))
      : storageManager.get<unknown>(KEYS[slot])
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
  const d = new Date(), two = (n: number): string => String(n).padStart(2, '0')
  const name = `startnook-backup-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}.json`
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

/** Notes of older versions are HTML, and a file can come from anywhere: strip anything that could run or load. */
function cleanHtml(html: string): string {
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

const moment = (v: unknown): string => (str(v) && !Number.isNaN(Date.parse(v)) ? v : new Date().toISOString())
/** The columns every synced row has, with values the database accepts. */
const rowOf = (v: Record<string, unknown>): Record<string, unknown> => ({ ...v, position: Number.isInteger(v.position) ? v.position : 0, created_at: moment(v.created_at), updated_at: moment(v.updated_at) })

const safeUrl = (u: unknown): string | null => {
  if (!str(u)) return null
  try { const p = new URL(u); return p.protocol === 'http:' || p.protocol === 'https:' ? u : null } catch { return null }
}

function cleanShortcut(v: unknown, depth = 0): Record<string, unknown> | null {
  if (!isObj(v) || !str(v.id) || !str(v.title)) return null
  const base: Record<string, unknown> = { id: v.id, title: v.title.slice(0, 40), color: str(v.color) ? v.color.slice(0, 16) : '#7c6eff' }
  if (Array.isArray(v.items) && depth < 3) {          // three groups inside each other, then apps (MAX_DEPTH in QuickLinks)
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
      return Array.isArray(v) ? v.filter((n): n is Record<string, unknown> => isObj(n) && str(n.id) && str(n.title) && (str(n.content_md) ? n.content_md.length <= MAX_NOTE_CHARS : str(n.content_html)))
        .map(({ content_html, ...n }) => ({ ...rowOf(n), folder_id: str(n.folder_id) ? n.folder_id : null, ...(str(n.content_md) ? {} : { content_html: cleanHtml(content_html as string) }) })) : undefined
    case 'folders':
      return Array.isArray(v) ? v.filter((f): f is Record<string, unknown> => isObj(f) && str(f.id) && str(f.name)).map(rowOf) : undefined
    case 'shortcuts': {
      if (!Array.isArray(v)) return undefined
      return v.map(s => cleanShortcut(s)).filter(Boolean)
    }
    case 'topLinks':
      return Array.isArray(v) ? v.filter(l => isObj(l) && str(l.id) && str(l.title) && !!safeUrl(l.url)) : undefined
    case 'engines':
      return Array.isArray(v) ? v.filter((e): e is Record<string, unknown> => isObj(e) && str(e.id) && str(e.name) && !!safeUrl(String(e.search_url) + 'x')).map(rowOf) : undefined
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
  if (text.length > MAX_BYTES) throw new BackupError('That file is too large to be a Startnook backup.')
  let raw: unknown
  try { raw = JSON.parse(text) } catch { throw new BackupError('That file is not a valid backup (it could not be read).') }
  if (!isObj(raw) || raw.app !== 'SCOPIEL' || !isObj(raw.data)) throw new BackupError('That does not look like a Startnook backup file.')
  if (typeof raw.format !== 'number' || raw.format > FORMAT) throw new BackupError('This backup was made by a newer version of Startnook. Update the extension and try again.')

  const src = isObj(raw.data.local) ? raw.data.local : {}
  const local: Partial<Record<Slot, unknown>> = {}
  for (const slot of Object.keys(KEYS) as Slot[]) {
    if (!(slot in src)) continue
    const v = clean(slot, src[slot])
    if (v !== undefined) local[slot] = v
  }
  const todos = (Array.isArray(raw.data.todos) ? raw.data.todos : []).filter((t): t is Record<string, unknown> => isObj(t) && str(t.id) && str(t.title))
    .map(t => ({ ...t, parent_id: str(t.parent_id) ? t.parent_id : null, is_done: t.is_done === true, priority: Number.isInteger(t.priority) ? t.priority : 0, created_at: moment(t.created_at), updated_at: moment(t.updated_at) }))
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

type Item = { id: string; updated_at?: string; items?: Item[] }
const NO_SPACE = 'There is not enough space on this computer for that backup.'

/**
 * Writes the backup into storage. The caller reloads the page afterwards so every part starts from the new data.
 * What is restored counts as edited now: otherwise the next sync would see older rows and undo the restore.
 */
export async function applyBackup(file: BackupFile, mode: ImportMode): Promise<{ added: number }> {
  const incoming = file.data.local
  const stamp = new Date().toISOString()
  const fresh = <T extends Item>(rows: T[]): T[] => rows.map(r => ({ ...r, updated_at: stamp }))
  const todos = fresh(file.data.todos as Item[])
  const list = (slot: Slot): Item[] => (incoming[slot] as Item[] | undefined) ?? []
  let added = 0

  if (mode === 'replace') {
    // The big ones first: each is swapped in one step, so if they do not fit nothing has changed yet
    const before = { notes: await storageManager.idbGetAll<Item>('notes'), todos: await storageManager.idbGetAll<Item>('todos'), note_folders: storageManager.get<Item[]>(KEYS.folders) ?? [], custom_search_engines: storageManager.get<Item[]>(KEYS.engines) ?? [] }
    try {
      if (incoming.notes) await storageManager.idbReplaceAll('notes', fresh(list('notes')))
      await storageManager.idbReplaceAll('todos', todos)
    } catch { await storageManager.idbReplaceAll('notes', before.notes).catch(() => {}); throw new BackupError(NO_SPACE) }

    for (const slot of Object.keys(incoming) as Slot[]) {
      if (slot === 'notes') continue
      const value = slot === 'folders' || slot === 'engines' ? fresh(list(slot)) : incoming[slot]
      if (!storageManager.set(KEYS[slot], value)) throw new BackupError(NO_SPACE)
      added++
    }
    // What is not in the backup is gone here; delete it on the account too, or sync would bring it back
    const now: Record<keyof typeof before, Item[] | null> = { notes: incoming.notes ? list('notes') : null, todos, note_folders: incoming.folders ? list('folders') : null, custom_search_engines: incoming.engines ? list('engines') : null }
    for (const table of Object.keys(before) as Array<keyof typeof before>) {
      const rows = now[table]
      if (rows) await syncManager.replaced(table, before[table].map(r => r.id), rows.map(r => r.id))
    }
    return { added: added + todos.length + list('notes').length }
  }

  // merge: add what is missing; never touch settings, pins or the current choices
  for (const slot of MERGEABLE) {
    if (!incoming[slot]) continue
    const current = (slot === 'notes' ? await storageManager.idbGetAll<Item>('notes') : storageManager.get<Item[]>(KEYS[slot])) ?? []
    const have = new Set(current.flatMap(function ids(i: Item): string[] { return [i.id, ...(i.items ?? []).flatMap(ids)] }))       // apps inside groups too
    const missing = (items: Item[]): Item[] => items.filter(i => !have.has(i.id)).map(i => (i.items ? { ...i, items: missing(i.items) } : i)).filter(i => !i.items || i.items.length)
    let rows = missing(list(slot))
    if (slot === 'shortcuts') rows = rows.slice(0, Math.max(0, MAX_SHORTCUTS - current.length))
    if (!rows.length) continue
    if (slot === 'notes') await storageManager.idbPutAll('notes', fresh(rows)).catch(() => { throw new BackupError(NO_SPACE) })
    else if (!storageManager.set(KEYS[slot], [...current, ...(slot === 'folders' || slot === 'engines' ? fresh(rows) : rows)])) throw new BackupError(NO_SPACE)
    added += rows.length
  }
  const have = new Set((await storageManager.idbGetAll<Item>('todos')).map(t => t.id))
  const missing = todos.filter(t => !have.has(t.id))
  if (missing.length) await storageManager.idbPutAll('todos', missing).catch(() => { throw new BackupError(NO_SPACE) })
  for (const [table, rows] of [['notes', list('notes')], ['todos', todos], ['note_folders', list('folders')], ['custom_search_engines', list('engines')]] as const) await syncManager.replaced(table, [], rows.map(r => r.id))
  return { added: added + missing.length }
}
