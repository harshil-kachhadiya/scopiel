import { supabase } from '@/lib/supabase'
import { storageManager } from '@/utils/StorageManager'
import { eventBus } from '@/utils/EventBus'
import { logger } from '@/utils/Logger'
import { todoModule } from '@/modules/todo'
import { notesModule } from '@/modules/notes'
import type { Todo, SyncQueueEntry } from '@/types'

const KEY_LAST_SYNC = 'scopiel_last_sync'
const KEY_META      = 'scopiel_sync_meta'       // { storageKey: ISO time it last changed on this device }
const KEY_DIRTY     = 'scopiel_sync_dirty'      // keys waiting to be pushed
const KEY_USER      = 'scopiel_sync_user'
const KEY_HASH      = 'scopiel_sync_hash'       // what each synced setting looked like when it was last pushed/pulled (so a write of the same value is not an edit)
const KEY_RELOAD    = 'scopiel_sync_reloaded'   // when sync last reloaded the page
const MIN_GAP_MS    = 60 * 1000                 // an automatic sync at most this often (the browser re-announces the login on every tab focus)
const RELOAD_GAP_MS = 10 * 60 * 1000            // and a refresh at most this often
const KEY_ERROR     = 'scopiel_sync_error'      // the last problem, shown in Settings so a failing sync is never silent
const KEY_KNOWN     = 'scopiel_sync_known'      // ids this device has seen on the account, per kind: lets us tell "deleted elsewhere" from "new here"

type Kind = 'notes' | 'todos' | 'folders'
const knownIds = (kind: Kind): Set<string> => new Set((storageManager.get<Record<Kind, string[]>>(KEY_KNOWN) ?? { notes: [], todos: [], folders: [] })[kind] ?? [])
function rememberIds(kind: Kind, ids: Iterable<string>): void {
  const all = storageManager.get<Record<Kind, string[]>>(KEY_KNOWN) ?? { notes: [], todos: [], folders: [] }
  all[kind] = [...new Set(ids)]
  storageManager.set(KEY_KNOWN, all)
}

/** Settings that follow the account (one row each in user_data). Per-device things (active note, engine ids) are not here. */
const SYNC_KEYS = [
  'scopiel_quick_links', 'scopiel_top_links', 'scopiel_prefs', 'scopiel_pomodoro_settings', 'scopiel_wallpaper', 'scopiel_saved_wallpapers',
  'scopiel_daily_wallpaper', 'scopiel_theme_mode', 'scopiel_pinned_note', 'scopiel_collapsed_folders',
  'scopiel_pinned_bookmarks', 'scopiel_search_newtab', 'scopiel_engine_menu_style', 'scopiel_pomodoro_log',
]

/** The columns each table really has. Anything else on a local object (in-memory extras like `subtasks`) is left out. */
const COLUMNS: Record<string, string[]> = {
  notes:                 ['id', 'user_id', 'folder_id', 'title', 'content_html', 'position', 'created_at', 'updated_at'],
  note_folders:          ['id', 'user_id', 'name', 'icon', 'position', 'created_at', 'updated_at'],
  todos:                 ['id', 'user_id', 'parent_id', 'title', 'is_done', 'priority', 'tag_name', 'tag_color', 'due_date', 'created_at', 'updated_at'],
  custom_search_engines: ['id', 'user_id', 'name', 'search_url', 'icon', 'position', 'created_at'],
}
function pickColumns(table: string, row: Record<string, unknown>): Record<string, unknown> {
  const cols = COLUMNS[table]
  if (!cols) return row
  return Object.fromEntries(cols.filter(c => c in row).map(c => [c, row[c]]))
}

/** A wallpaper you uploaded only exists on this device, so that choice is not synced. */
function syncable(key: string, value: unknown): boolean {
  if (key === 'scopiel_wallpaper' && value && typeof value === 'object' && (value as { type?: string }).type === 'custom') return false
  return true
}

class SyncManager {
  private flushing = false
  private online   = navigator.onLine
  private applying = false                  // true while remote values are being written locally (must not count as edits)
  private pushTimer: ReturnType<typeof setTimeout> | null = null
  private syncing  = false
  private lastRun  = 0
  private errors: string[] = []
  private pending = false                 // something is waiting in the queue (retry timer watches this)

  /** Remember what went wrong, in words a person can act on (e.g. a missing table or a permission rule). */
  private fail(where: string, err: unknown): void {
    const e = err as { message?: string; code?: string; details?: string; hint?: string }
    const text = `${where}: ${e?.message ?? String(err)}${e?.code ? ` (${e.code})` : ''}${e?.hint ? ` — ${e.hint}` : ''}`
    this.errors.push(text)
    logger.error('Sync', text, err)
  }

  getLastError(): string | null { return storageManager.get<string>(KEY_ERROR) ?? null }

  init(): void {
    window.addEventListener('online',  () => { this.online = true;  this.flush(); this.schedulePush() })
    window.addEventListener('offline', () => { this.online = false })

    // Fully automatic: failed sends are retried, and changes made on your other devices are picked up
    setInterval(() => { if (this.pending && this.online) void this.flush() }, 20_000)
    const pullIfSignedIn = async (): Promise<void> => {
      if (document.hidden || !this.online) return
      const { data: { session } } = await supabase.auth.getSession()
      if (session?.user) void this.syncAll(session.user.id, session.user.email ?? '')
    }
    setInterval(() => { void pullIfSignedIn() }, 2 * 60_000)
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void pullIfSignedIn() })

    // Every local change to a synced setting is stamped and pushed a moment later
    storageManager.onChange = (key) => this.markChanged(key)
    eventBus.on('auth:signed-out', () => { storageManager.remove(KEY_META); storageManager.remove(KEY_DIRTY); storageManager.remove(KEY_KNOWN); storageManager.remove(KEY_HASH) })

    // Sync on auth sign-in
    // The browser re-announces the login whenever the tab gets focus; only a different account is worth syncing at once
    eventBus.on('auth:signed-in', async ({ user }) => { await this.syncAll(user.id, user.email, storageManager.get<string>(KEY_USER) !== user.id) })

    // The session may already have been restored before this started listening (the event would be missed)
    void supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) void this.syncAll(session.user.id, session.user.email ?? '', true)
    })

    logger.debug('Sync', `Initialized — online: ${this.online}`)
  }

  // ─── Whole-account sync ─────────────────────────────────────────────────────

  /** Pull everything from the account, merge, push what is newer here. Reloads the page if remote data changed what you see. */
  async syncAll(userId: string, label = '', force = false): Promise<{ pulled: number; error: string | null }> {
    if (this.syncing) return { pulled: 0, error: null }
    if (!force && Date.now() - this.lastRun < MIN_GAP_MS) return { pulled: 0, error: null }
    this.lastRun = Date.now()
    this.errors = []
    this.syncing = true
    eventBus.emit('sync:started')
    let pulled = 0
    try {
      logger.info('Sync', `Starting sync ${label}`)
      // A different account than last time: start its change history clean so nothing is mistaken for a newer edit
      if (storageManager.get<string>(KEY_USER) !== userId) { storageManager.remove(KEY_META); storageManager.remove(KEY_DIRTY); storageManager.remove(KEY_KNOWN); storageManager.remove(KEY_HASH); storageManager.set(KEY_USER, userId) }
      await this.flush()
      // A change that could not be sent yet (e.g. a delete) must not be undone by pulling the account's older copy
      if (this.pending) this.fail('Waiting to send changes', new Error('some changes are still waiting to be sent — retrying'))
      else pulled = await this.pullAndMerge(userId)
      await this.flush()
      if (!this.errors.length) storageManager.set(KEY_LAST_SYNC, new Date().toISOString())
      eventBus.emit('sync:completed')
    } catch (err) {
      this.fail('Sync', err)
      eventBus.emit('sync:error', { error: err as Error })
    } finally {
      this.syncing = false
    }
    const error = this.errors[0] ?? null
    if (error) storageManager.set(KEY_ERROR, error); else storageManager.remove(KEY_ERROR)
    if (pulled > 0 && !error) this.reloadSoon(force)          // with a problem, stay put so the message can be read
    return { pulled, error }
  }

  getLastSync(): string | null { return storageManager.get<string>(KEY_LAST_SYNC) ?? null }

  /** What was just pulled is written to storage; the screen reads storage at start, so show it with one reload. */
  private reloadSoon(force: boolean): void {
    // Refresh to show what arrived, but never in a loop (at most once every few minutes) and never while you are typing
    const last = Number(localStorage.getItem(KEY_RELOAD) ?? 0)
    if (!force && Date.now() - last < RELOAD_GAP_MS) return
    if (Date.now() - last < 15_000) return
    const editing = (): boolean => {
      if (document.querySelector('.welcome')) return true          // a reload would restart the tour
      const el = document.activeElement as HTMLElement | null
      return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable) && el.id !== 'search-input'
    }
    let tries = 0
    const go = (): void => {
      if (editing() && tries++ < 100) { setTimeout(go, 3000); return }
      localStorage.setItem(KEY_RELOAD, String(Date.now()))
      import('@/utils/ToastManager').then(m => m.toastManager.info('Updated from your account. Refreshing…')).catch(() => {})
      setTimeout(() => location.reload(), 900)
    }
    go()
  }

  // ─── Synced settings (user_data) ───────────────────────────────────────────

  private meta(): Record<string, string> { return storageManager.get<Record<string, string>>(KEY_META) ?? {} }

  private sig(key: string): string { return JSON.stringify(storageManager.get<unknown>(key) ?? null) }

  private remember(key: string): void {
    const h = storageManager.get<Record<string, string>>(KEY_HASH) ?? {}
    h[key] = this.sig(key)
    storageManager.set(KEY_HASH, h)
  }

  private markChanged(key: string): void {
    if (this.applying || !SYNC_KEYS.includes(key)) return
    // The app rewrites many settings at start-up with the same value. That is not an edit and must not look newer than the account's copy.
    if ((storageManager.get<Record<string, string>>(KEY_HASH) ?? {})[key] === this.sig(key)) return
    const m = this.meta(); m[key] = new Date().toISOString(); storageManager.set(KEY_META, m)
    const dirty = new Set(storageManager.get<string[]>(KEY_DIRTY) ?? []); dirty.add(key); storageManager.set(KEY_DIRTY, [...dirty])
    this.schedulePush()
  }

  private schedulePush(): void {
    if (!this.online) return
    if (this.pushTimer) clearTimeout(this.pushTimer)
    this.pushTimer = setTimeout(() => { void this.pushUserData() }, 2500)
  }

  private async pushUserData(): Promise<void> {
    const { data: { session } } = await supabase.auth.getSession()
    const userId = session?.user?.id
    if (!userId) return
    const dirty = storageManager.get<string[]>(KEY_DIRTY) ?? []
    if (!dirty.length) return
    const meta = this.meta()
    const rows = dirty.map(key => {
      const value = storageManager.get<unknown>(key)
      return value !== undefined && value !== null && syncable(key, value) ? { user_id: userId, key, value, updated_at: meta[key] ?? new Date().toISOString() } : null
    }).filter((r): r is NonNullable<typeof r> => !!r)
    // A setting you removed is removed from the database too (the row is deleted, not kept with an empty value)
    const removed = dirty.filter(key => { const v = storageManager.get<unknown>(key); return v === undefined || v === null })
    try {
      if (rows.length) {
        const { error } = await (supabase as any).from('user_data').upsert(rows)
        if (error) throw error
      }
      if (removed.length) {
        const { error } = await (supabase as any).from('user_data').delete().eq('user_id', userId).in('key', removed)
        if (error) throw error
      }
      for (const r of rows) this.remember(r.key)
      storageManager.set(KEY_DIRTY, dirty.filter(k => !rows.some(r => r.key === k) && !removed.includes(k) && syncable(k, storageManager.get(k)) ))
      storageManager.set(KEY_LAST_SYNC, new Date().toISOString())
    } catch (err) {
      this.fail('Saving settings (user_data)', err)
    }
  }

  /** Returns how many settings were replaced with newer remote values. */
  private async syncUserData(userId: string): Promise<number> {
    try {
      const { data, error } = await (supabase as any).from('user_data').select('key,value,updated_at').eq('user_id', userId)
      if (error) throw error
      const remote = new Map<string, { value: unknown; updated_at: string }>((data ?? []).map((r: any) => [r.key as string, r]))
      const meta = this.meta()
      const dirty = new Set(storageManager.get<string[]>(KEY_DIRTY) ?? [])
      let applied = 0

      const hashed: string[] = []
      this.applying = true
      try {
        for (const key of SYNC_KEYS) {
          const r = remote.get(key)
          const local = storageManager.get<unknown>(key)
          const localTs = meta[key]
          if (r && (!localTs || r.updated_at > localTs)) {
            if (r.value === null || r.value === undefined) { if (local !== undefined) { storageManager.remove(key); applied++ } }
            else if (JSON.stringify(local) !== JSON.stringify(r.value)) { storageManager.set(key, r.value); applied++ }
            meta[key] = r.updated_at
            hashed.push(key)
          } else if (!r && local !== undefined && localTs && !dirty.has(key)) {
            // It was on the account before and is gone: removed on another device. Remove it here too.
            storageManager.remove(key); delete meta[key]; applied++
          } else if (local !== undefined && syncable(key, local) && (!r || (localTs && localTs > r.updated_at))) {
            if (!localTs) meta[key] = new Date().toISOString()
            dirty.add(key)
          }
        }
      } finally {
        this.applying = false
      }
      for (const k of hashed) this.remember(k)
      storageManager.set(KEY_META, meta)
      storageManager.set(KEY_DIRTY, [...dirty])
      await this.pushUserData()
      logger.info('Sync', `Settings synced — ${applied} pulled`)
      return applied
    } catch (err) {
      this.fail('Reading settings (user_data)', err)
      return 0
    }
  }

  // ─── Enqueue ────────────────────────────────────────────────────────────────

  async enqueue(table: string, operation: 'upsert' | 'delete', payload: Record<string, unknown>): Promise<void> {
    const entry: SyncQueueEntry = {
      table,
      operation,
      payload,
      queued_at: new Date().toISOString(),
    }
    await storageManager.idbPut('sync_queue', entry)
    this.pending = true
    if (this.online) void this.flush()
  }

  // ─── Flush queue to Supabase ────────────────────────────────────────────────

  /**
   * Send every queued change to the account. Runs again until the queue is empty, so a change made while
   * a flush is in progress is never left waiting. Several edits of the same row collapse into the latest one.
   */
  async flush(): Promise<void> {
    if (this.flushing || !this.online) return
    const { data: { session } } = await supabase.auth.getSession()
    const user = session?.user
    if (!user) return

    this.flushing = true
    eventBus.emit('sync:started')
    try {
      for (let round = 0; round < 5; round++) {
        const queue = await storageManager.idbGetAll<SyncQueueEntry & { id: number }>('sync_queue')
        if (queue.length === 0) break
        logger.info('Sync', `Sending ${queue.length} queued changes`)

        // Same row edited many times: only the newest upsert matters; a delete cancels the upserts before it
        const latest = new Map<string, SyncQueueEntry & { id: number }>()
        const redundant: number[] = []
        for (const entry of queue) {
          const key = `${entry.table}|${(entry.payload as { id?: string }).id ?? entry.id}`
          const earlier = latest.get(key)
          if (earlier) redundant.push(earlier.id)
          latest.set(key, entry)
        }
        for (const id of redundant) await storageManager.idbDelete('sync_queue', id)

        let sent = 0
        for (const entry of latest.values()) {
          try {
            if (entry.operation === 'upsert') {
              // Rows made before sign-in carry this device's local id; the account's rules only accept the real user id
              const payload = pickColumns(entry.table, 'user_id' in entry.payload ? { ...entry.payload, user_id: user.id } : entry.payload)
              const { error } = await (supabase as any).from(entry.table).upsert(payload)
              if (error) throw error
            } else {
              // Deletes are permanent: the row is removed from the database, not hidden or marked
              const { error } = await (supabase as any).from(entry.table).delete().eq('id', (entry.payload as any).id)
              if (error) throw error
            }
            if (entry.id) await storageManager.idbDelete('sync_queue', entry.id)
            sent++
          } catch (err) {
            this.fail(`Saving to ${entry.table}`, err)
          }
        }
        if (!sent) break                    // everything left is failing: try again on the retry timer, not in a tight loop
      }
      if (!this.errors.length) storageManager.set(KEY_LAST_SYNC, new Date().toISOString())
      eventBus.emit('sync:completed')
    } catch (err) {
      this.fail('Sending changes', err)
      eventBus.emit('sync:error', { error: err as Error })
    } finally {
      this.flushing = false
    }
    const left = await storageManager.idbGetAll('sync_queue')
    this.pending = left.length > 0
    if (this.errors.length) storageManager.set(KEY_ERROR, this.errors[0]); else storageManager.remove(KEY_ERROR)
  }

  // ─── Pull & merge from Supabase ─────────────────────────────────────────────

  async pullAndMerge(userId: string): Promise<number> {
    if (!this.online) return 0
    logger.info('Sync', 'Pulling remote data')

    // Folders first: notes point at them
    const folders = await this.syncFolders(userId)
    const results = await Promise.allSettled([
      this.syncTodos(userId),
      this.syncNotes(userId),
      this.syncUserData(userId),
    ])
    return folders + results.reduce((n, r) => n + (r.status === 'fulfilled' && typeof r.value === 'number' ? r.value : 0), 0)
  }

  // ─── Note folders ───────────────────────────────────────────────────────────

  private async syncFolders(userId: string): Promise<number> {
    try {
      const KEY = 'scopiel_note_folders'
      type Folder = Record<string, any>
      const local: Folder[] = (storageManager.get<Folder[]>(KEY) ?? []).map(f => ({ ...f, user_id: userId }))
      const { data, error } = await (supabase as any).from('note_folders').select('*').eq('user_id', userId)
      if (error) throw error
      const remote = (data ?? []) as Folder[]
      const remoteMap = new Map<string, Folder>(remote.map(f => [f.id as string, f]))
      const localMap = new Map<string, Folder>(local.map(f => [f.id as string, f]))

      const knownF = knownIds('folders')
      const gone = local.filter(f => !remoteMap.has(f.id) && knownF.has(f.id))        // deleted on another device
      for (const f of gone) { local.splice(local.indexOf(f), 1); localMap.delete(f.id) }
      if (gone.length) storageManager.set(KEY, local)

      const push = local.filter(f => { const r = remoteMap.get(f.id); return !r || f.updated_at > r.updated_at })
      if (push.length) {
        const { error: e } = await (supabase as any).from('note_folders').upsert(push.map(f => pickColumns('note_folders', f)))
        if (e) throw e
      }
      let pulled = 0
      const merged = new Map(localMap)
      for (const r of remote) {
        const l = localMap.get(r.id)
        if (!l || r.updated_at > l.updated_at) { merged.set(r.id, r); pulled++ }
      }
      if (pulled) storageManager.set(KEY, [...merged.values()])
      rememberIds('folders', [...remoteMap.keys(), ...push.map(f => f.id)])
      return pulled + gone.length
    } catch (err) {
      this.fail('Folders (note_folders)', err)
      return 0
    }
  }

  // ─── Todos sync ─────────────────────────────────────────────────────────────

  private async syncTodos(userId: string): Promise<number> {
    try {
      // Get local todos (update user_id to real ID for first sync)
      const localTodos = (await storageManager.idbGetAll<Todo>('todos'))
        .map(t => ({ ...t, user_id: userId }))

      // Pull remote todos
      const { data: remoteTodos, error } = await (supabase as any)
        .from('todos').select('*').eq('user_id', userId)
      if (error) throw error

      const remoteMap = new Map<string, Todo>(
        (remoteTodos as Todo[]).map((t: Todo) => [t.id, t])
      )
      const localMap  = new Map<string, Todo>(localTodos.map(t => [t.id, t]))

      // Deleted on another device: it was on the account before and is gone now, so remove it here instead of uploading it again
      const known = knownIds('todos')
      let pulled = 0
      for (const local of [...localTodos]) {
        if (!remoteMap.has(local.id) && known.has(local.id)) {
          await storageManager.idbDelete('todos', local.id)
          localMap.delete(local.id); localTodos.splice(localTodos.indexOf(local), 1); pulled++
        }
      }

      const toUpsert: Todo[] = []

      // Local → remote: push newer local items
      for (const local of localTodos) {
        const remote = remoteMap.get(local.id)
        if (!remote || local.updated_at > remote.updated_at) {
          toUpsert.push(pickColumns('todos', { ...local, user_id: userId }) as unknown as Todo)
        }
      }

      // Remote → local: pull newer remote items
      for (const remote of (remoteTodos as Todo[])) {
        const local = localMap.get(remote.id)
        if (!local || remote.updated_at > local.updated_at) {
          await storageManager.idbPut('todos', remote)
          pulled++
        }
      }

      if (toUpsert.length) {
        const { error: upsertErr } = await (supabase as any).from('todos').upsert(toUpsert)
        if (upsertErr) throw upsertErr
      }

      rememberIds('todos', [...remoteMap.keys(), ...toUpsert.map(t => t.id)])
      await todoModule.init()
      logger.info('Sync', `Todos synced — ${toUpsert.length} pushed, ${pulled} pulled`)
      return pulled
    } catch (err) {
      this.fail('Tasks (todos)', err)
      return 0
    }
  }

  // ─── Notes sync (v2 — multi-note with full HTML content) ────────────────────

  private async syncNotes(userId: string): Promise<number> {
    try {
      const { notesModule } = await import('@/modules/notes')

      // Migrate local user_id to real auth UUID
      notesModule.migrateUserId(userId)

      // Pull remote notes
      const { data: remoteNotes, error } = await (supabase as any)
        .from('notes').select('*').eq('user_id', userId)
      if (error) throw error

      // A brand-new device always makes one empty "Untitled" note. If the account already has notes, drop it instead of syncing it.
      if ((remoteNotes ?? []).length) {
        const all = storageManager.get<Array<Record<string, any>>>('scopiel_notes_v2') ?? []
        const kept = all.filter(n => !(n.title === 'Untitled' && !String(n.content_html ?? '').replace(/<[^>]*>/g, '').trim()))
        if (kept.length !== all.length) storageManager.set('scopiel_notes_v2', kept)
      }
      let localNotes = (storageManager.get<ReturnType<typeof notesModule.getAllNotes>>('scopiel_notes_v2') ?? []).map(n => ({ ...n, user_id: userId }))
      const remoteIds = new Set(((remoteNotes ?? []) as Array<{ id: string }>).map(n => n.id))
      const knownNotes = knownIds('notes')
      let removed = 0
      const stillHere = localNotes.filter(n => remoteIds.has(n.id) || !knownNotes.has(n.id))      // gone from the account = deleted elsewhere
      if (stillHere.length !== localNotes.length) { removed = localNotes.length - stillHere.length; localNotes = stillHere; storageManager.set('scopiel_notes_v2', stillHere) }

      const remoteMap = new Map<string, typeof localNotes[0]>(
        ((remoteNotes ?? []) as typeof localNotes).map((n: any) => [n.id, n])
      )

      // Push local-newer notes to Supabase (content_html stored as-is with all styling)
      const toUpsert = localNotes.filter(local => {
        const remote = remoteMap.get(local.id)
        return !remote || local.updated_at > remote.updated_at
      })
      if (toUpsert.length) {
        const { error: upErr } = await (supabase as any).from('notes').upsert(toUpsert.map(n => pickColumns('notes', n as unknown as Record<string, unknown>)))
        if (upErr) throw upErr
      }

      // Pull remote-newer notes to local
      let pulled = 0
      for (const remote of (remoteNotes ?? [])) {
        const local = localNotes.find(n => n.id === (remote as any).id)
        if (!local || (remote as any).updated_at > local.updated_at) {
          notesModule.getAllNotes() // trigger re-read would need internal access
          // Direct storage update for pulled notes
          const allNotes = storageManager.get<typeof localNotes>('scopiel_notes_v2') ?? []
          const idx = allNotes.findIndex(n => n.id === (remote as any).id)
          if (idx >= 0) allNotes[idx] = remote as any
          else allNotes.push(remote as any)
          storageManager.set('scopiel_notes_v2', allNotes)
          pulled++
        }
      }

      rememberIds('notes', [...remoteIds, ...toUpsert.map(n => n.id)])
      logger.info('Sync', `Notes synced — ${toUpsert.length} pushed, ${pulled} pulled, ${removed} removed`)
      return pulled + removed
    } catch (err) {
      this.fail('Notes', err)
      return 0
    }
  }
}

export const syncManager = new SyncManager()
