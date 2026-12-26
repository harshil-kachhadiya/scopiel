import { supabase } from '@/lib/supabase'
import { storageManager, isNewer } from '@/utils/StorageManager'
import { eventBus } from '@/utils/EventBus'
import { logger } from '@/utils/Logger'
import { toastManager } from '@/utils/ToastManager'
import { account } from '@/modules/account'
import type { Kind } from '@/modules/account'
import { accessModule } from '@/modules/access'
import { todoModule } from '@/modules/todo'
import { customEngines } from '@/modules/customEngines'
import { notesModule, isBlank } from '@/modules/notes'
import type { Note } from '@/modules/notes'
import type { SyncQueueEntry } from '@/types'

/**
 * Keeps this device and the account the same.
 *  - Every change made here goes into a queue (IndexedDB) and is sent right away, or later when offline.
 *  - A new tab asks for the state of the account (account.ts). Only lists whose mark changed are compared, by id and date,
 *    and only rows that differ are sent or fetched. The newest edit of a row wins.
 *  - Deletes are real deletes. A row the account had before and has no more was deleted on another device.
 */

const KEY_LAST_SYNC = 'scopiel_last_sync'
const KEY_META      = 'scopiel_sync_meta'       // { storageKey: ISO time it last changed on this device }
const KEY_DIRTY     = 'scopiel_sync_dirty'      // settings waiting to be sent
const KEY_USER      = 'scopiel_sync_user'
const KEY_HASH      = 'scopiel_sync_hash'       // what each setting looked like when it was last sent or fetched (so a write of the same value is not an edit)
const KEY_ERROR     = 'scopiel_sync_error'      // the last problem, shown in Settings so a failing sync is never silent
const KEY_KNOWN     = 'scopiel_sync_known'      // ids this device has seen on the account, per list: tells "deleted elsewhere" from "new here"
const KEY_SEEN      = 'scopiel_sync_seen'       // the mark each list had when it was last compared
const KEY_REFUSED   = 'scopiel_sync_refused'    // { row id: updated_at }: the account does not accept these rows; tried again once they change
const KEY_RELOAD    = 'scopiel_sync_reloaded'   // when sync last reloaded the page
const KEY_TOUR      = 'scopiel_onboarded'       // the welcome tour was shown
const GAP_MS        = 60_000                    // an automatic sync at most this often, all tabs together
const FULL_MS       = 24 * 3600_000             // compare everything once a day, whatever the marks say
const POLL_MS       = 5 * 60_000                // a tab that stays open looks for changes from other devices

type Row = { id: string; updated_at: string; [column: string]: any }

/** Settings that follow the account (one row each in user_data). Per-device things (active note, pinned engines) are not here. */
const SYNC_KEYS = [
  'scopiel_quick_links', 'scopiel_top_links', 'scopiel_prefs', 'scopiel_pomodoro_settings', 'scopiel_wallpaper', 'scopiel_saved_wallpapers',
  'scopiel_daily_wallpaper', 'scopiel_theme_mode', 'scopiel_pinned_note', 'scopiel_collapsed_folders',
  'scopiel_pinned_bookmarks', 'scopiel_search_newtab', 'scopiel_engine_menu_style', 'scopiel_pomodoro_log',
  KEY_TOUR,
]

/** A wallpaper you uploaded only exists on this device, so that choice is not synced. */
function syncable(key: string, value: unknown): boolean {
  return !(key === 'scopiel_wallpaper' && (value as { type?: string } | null)?.type === 'custom')
}

/** Lists: where they are kept here, and the columns the table really has (in-memory extras like `subtasks` are left out). */
interface List {
  table:   string
  columns: string[]
  read():  Promise<Row[]>
  put(rows: Row[]): Promise<void>          // never replaces a newer copy
  remove(ids: string[]): Promise<void>
}
const inDb = (store: 'notes' | 'todos') => ({
  read:   () => storageManager.idbGetAll<Row>(store),
  put:    (rows: Row[]) => storageManager.idbPutNewer(store, rows),
  remove: (ids: string[]) => storageManager.idbDelete(store, ...ids),
})
const inSettings = (key: string) => {
  const read = (): Row[] => storageManager.get<Row[]>(key) ?? []
  return {
    read:   async () => read().map(r => ({ ...r, updated_at: r.updated_at ?? r.created_at ?? new Date(0).toISOString() })),
    put:    async (rows: Row[]) => {
      const all = new Map(read().map(r => [r.id, r]))
      for (const r of rows) { const have = all.get(r.id); if (!have?.updated_at || !isNewer(have.updated_at, r.updated_at)) all.set(r.id, r) }
      storageManager.set(key, [...all.values()])
    },
    remove: async (ids: string[]) => { storageManager.set(key, read().filter(r => !ids.includes(r.id))) },
  }
}
const LISTS: Record<Exclude<Kind, 'settings'>, List> = {
  folders: { table: 'note_folders', columns: ['id', 'user_id', 'name', 'icon', 'position', 'created_at', 'updated_at'], ...inSettings('scopiel_note_folders') },
  notes:   { table: 'notes', columns: ['id', 'user_id', 'folder_id', 'title', 'content_md', 'position', 'created_at', 'updated_at'], ...inDb('notes') },
  todos:   { table: 'todos', columns: ['id', 'user_id', 'parent_id', 'title', 'is_done', 'priority', 'tag_name', 'tag_color', 'due_date', 'created_at', 'updated_at'], ...inDb('todos') },
  engines: { table: 'custom_search_engines', columns: ['id', 'user_id', 'name', 'search_url', 'icon', 'position', 'created_at', 'updated_at'], ...inSettings('scopiel_custom_engines') },
}
const listOf = (table: string): List | undefined => Object.values(LISTS).find(l => l.table === table)

/** Groups rows into uploads of a sensible size: pictures can make a single note megabytes large. */
function uploads(rows: Row[]): Row[][] {
  const groups: Row[][] = []
  let size = Infinity
  for (const r of rows) {
    const more = 300 + (r.content_md?.length ?? 0)
    if (size + more > 4_000_000 || groups[groups.length - 1].length >= 200) { groups.push([]); size = 0 }
    groups[groups.length - 1].push(r)
    size += more
  }
  return groups
}

interface DbError { message?: string; code?: string; hint?: string }
/** The database will never accept this row as it is: broken data, too large, or not allowed. (23503, a missing parent, can still come.) */
const isRefusal = (e: DbError): boolean => /^(22|23502|23514|42501)/.test(e.code ?? '')

class SyncManager {
  private online   = navigator.onLine
  private applying = false                  // true while values from the account are being written here (must not count as edits)
  private pushTimer: ReturnType<typeof setTimeout> | null = null
  private errors: string[] = []
  private pending = false                   // something is waiting in the queue
  private retryMs = 20_000
  private retryAt = 0
  private touched = false                   // the person has used this tab: do not reload it under their hands
  private flushing: Promise<void> | null = null

  /** Remember what went wrong, in words a person can act on. */
  private fail(where: string, err: unknown): void {
    const e = err as DbError
    const outdated = /^(PGRST20[245]|42703|42P01)$/.test(e?.code ?? '')
    const text = outdated ? `${where}: the Startnook database is older than this version. Run docs/schema/10_notes_sync_renewal.sql in Supabase. (${e.message})`
      : `${where}: ${e?.message ?? String(err)}${e?.code ? ` (${e.code})` : ''}${e?.hint ? ` — ${e.hint}` : ''}`
    this.errors.push(text)
    logger.error('Sync', text, err)
  }

  getLastError(): string | null {
    const refused = Object.keys(this.refused()).length
    return storageManager.get<string>(KEY_ERROR) ?? (refused ? `${refused === 1 ? 'One item was' : `${refused} items were`} not accepted by your account and ${refused === 1 ? 'is' : 'are'} only on this computer.` : null)
  }
  getLastSync(): string | null { return storageManager.get<string>(KEY_LAST_SYNC) ?? null }

  /** The settings of this account were compared with this computer at least once, so it knows what was done on the person's other devices. */
  met(uid: string | undefined): boolean {
    const seen = storageManager.get<{ full: number; marks: Partial<Record<Kind, string>> }>(KEY_SEEN)
    return !!uid && !!seen && (seen.marks.settings !== undefined || seen.full > 0) && storageManager.get<string>(KEY_USER) === uid
  }

  init(): void {
    window.addEventListener('online',  () => { this.online = true; this.retryAt = 0; void this.syncAll() })
    window.addEventListener('offline', () => { this.online = false })
    for (const type of ['keydown', 'pointerdown'] as const) window.addEventListener(type, () => { this.touched = true }, { capture: true, once: true })

    // Fully automatic: failed sends are retried (less and less often), and changes made on your other devices are picked up
    setInterval(() => { if (this.pending && Date.now() >= this.retryAt) void this.flush() }, 20_000)
    setInterval(() => { if (!document.hidden) void this.syncAll() }, POLL_MS)
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void this.syncAll() })

    // Every local change to a synced setting is stamped and sent a moment later
    storageManager.onChange = (key) => this.markChanged(key)
    eventBus.on('auth:signed-in', () => { void this.syncAll() })
    void this.syncAll()                      // the login may have been restored before this started listening
    logger.debug('Sync', `Initialized — online: ${this.online}`)
  }

  // ─── Whole-account sync ─────────────────────────────────────────────────────

  private async userId(): Promise<string | null> {
    const { data: { session } } = await supabase.auth.getSession()
    return session?.user?.id ?? null
  }

  /**
   * Sends what is waiting, then fetches what changed on the account. Only one tab does this at a time.
   * `ask`: also when the last time was a moment ago, and after another sync that is busy now. Resolves to true only if the account was asked and this computer now has the same, settings included.
   */
  async syncAll(ask = false): Promise<boolean> {
    if (!this.online) return false
    const uid = await this.userId()
    if (!uid) return false
    let same = false
    await navigator.locks.request('scopiel-sync', { ifAvailable: !ask }, async lock => {
      if (!lock) return
      const before = storageManager.get<string>(KEY_USER)
      if (before && before !== uid) { await this.startClean(uid); return }
      storageManager.set(KEY_USER, uid)
      const seen = storageManager.get<{ at: number; full: number; marks: Partial<Record<Kind, string>> }>(KEY_SEEN)
      const age = seen ? Date.now() - seen.at : Infinity
      if (!ask && age >= 0 && age < GAP_MS) { if (await this.anythingWaiting()) await this.flush(); return }

      this.errors = []
      eventBus.emit('sync:started')
      const state = await account.load(ask ? 0 : undefined)                   // before sending: a change that comes in meanwhile is seen next time
      if (!state && !account.old) return                                      // offline after all
      await this.flush()

      const full = !state || !seen || Date.now() - seen.full > FULL_MS
      if (full) storageManager.remove(KEY_REFUSED)                            // once a day, try those again too
      const marks = { ...seen?.marks }
      const compare = async (kind: Kind, work: () => Promise<boolean>): Promise<boolean> => {
        const dirty = kind === 'settings' && !!storageManager.get<string[]>(KEY_DIRTY)?.length
        if (!full && !dirty && marks[kind] === state.marks[kind]) return false
        try { const changed = await work(); if (state) marks[kind] = state.marks[kind]; return changed }
        catch (err) { delete marks[kind]; this.fail(NAMES[kind], err); return false }
      }
      const folders = await compare('folders', () => this.syncFolders(uid))          // first: notes point at them
      const [notes, todos, settings, engines] = await Promise.all([
        compare('notes',    async () => { await notesModule.init(); return this.syncList('notes', uid, n => isBlank(n as unknown as Note)) }),
        compare('todos',    () => this.syncList('todos', uid)),
        compare('settings', () => this.syncSettings(uid)),
        compare('engines',  () => this.syncEngines(uid)),
      ])
      storageManager.set(KEY_SEEN, { at: Date.now(), full: full && !this.errors.length ? Date.now() : seen?.full ?? 0, marks })
      this.finish()

      if (folders || notes) await notesModule.changedInStorage()
      if (todos) await todoModule.changedInStorage()
      if (engines) window.dispatchEvent(new CustomEvent('scopiel:engines-changed'))
      if (settings) this.showSettings(!before)
      same = !this.errors.length && !settings                                  // new settings may reload the page
    }).catch(err => { this.fail('Sync', err); this.finish() })
    return same
  }

  /** A backup was restored: rows `before` that are not in `now` go from the account too, and `now` counts as new, also what was deleted once. */
  async replaced(table: string, before: string[], now: string[]): Promise<void> {
    const kind = (Object.keys(LISTS) as Array<keyof typeof LISTS>).find(k => LISTS[k].table === table)!
    const known = this.known(kind)
    const gone = [...new Set([...before, ...(before.length ? known : [])])].filter(id => !now.includes(id))
    if (gone.length) await storageManager.idbPutAll('sync_queue', gone.map(id => ({ table, operation: 'delete', payload: { id }, queued_at: new Date().toISOString() })))
    this.setKnown(kind, [...known].filter(id => !now.includes(id)))
    storageManager.remove(KEY_SEEN)                                            // compare everything with the next sync
  }

  /** The account is gone. What is on this computer stays, and belongs to whichever account signs in next. */
  async accountDeleted(): Promise<void> {
    if (this.pushTimer) clearTimeout(this.pushTimer)
    await storageManager.idbClear('sync_queue')
    for (const key of [KEY_USER, KEY_META, KEY_DIRTY, KEY_HASH, KEY_KNOWN, KEY_SEEN, KEY_REFUSED, KEY_ERROR, KEY_LAST_SYNC]) storageManager.remove(key)
  }

  private finish(): void {
    if (this.errors.length) { storageManager.set(KEY_ERROR, this.errors[0]); eventBus.emit('sync:error', { error: new Error(this.errors[0]) }); return }
    storageManager.remove(KEY_ERROR)
    storageManager.set(KEY_LAST_SYNC, new Date().toISOString())
    eventBus.emit('sync:completed')
  }

  /** Someone else signed in on this computer: what belongs to the previous account is on that account, and must not get mixed into this one. */
  private async startClean(uid: string): Promise<void> {
    for (const store of ['notes', 'todos', 'sync_queue', 'notes_backup'] as const) await storageManager.idbClear(store)
    const keep = /^scopiel_(user|is_admin|onboarded|access|account_state|local_uid|app_settings|logs?|user_wallpapers.*)$/
    storageManager.onChange = null
    for (const key of Object.keys(localStorage)) if (key.startsWith('scopiel_') && !keep.test(key)) localStorage.removeItem(key)
    storageManager.set(KEY_USER, uid)
    location.reload()
  }

  /** Settings are read when a page opens. Show new ones right away if this tab was not used yet; otherwise the next new tab has them. */
  private showSettings(firstTime: boolean): void {
    const last = Number(localStorage.getItem(KEY_RELOAD) ?? 0)
    if (Date.now() - last < 15_000) return                                    // never in a loop
    const busy = (): boolean => !!document.querySelector('.welcome, .settings') || (!firstTime && this.touched)
    if (busy() && firstTime) { setTimeout(() => this.showSettings(true), 2000); return }      // the tour is open: when it is done
    if (busy()) { toastManager.info('Settings from your other device will show in your next new tab.'); return }
    localStorage.setItem(KEY_RELOAD, String(Date.now()))
    location.reload()
  }

  // ─── Sending rows ──────────────────────────────────────────────────────────

  private refused(): Record<string, string> { return storageManager.get<Record<string, string>>(KEY_REFUSED) ?? {} }

  /** Sends rows. Ones the database refuses are set aside, with a message, so they never hold up the others. Returns the ids that arrived. */
  private async send(list: List, rows: Row[], uid: string): Promise<string[]> {
    const sent: string[] = []
    const table = () => (supabase as any).from(list.table)
    // Rows made before sign-in carry this device's local id; the account's rules only accept the real user id
    const asSent = (r: Row): Record<string, unknown> => Object.fromEntries(list.columns.filter(c => c in r || c === 'user_id').map(c => [c, c === 'user_id' ? uid : r[c]]))
    for (const group of uploads(rows)) {
      const { error } = await table().upsert(group.map(asSent))
      if (!error) { sent.push(...group.map(r => r.id)); continue }
      if (!isRefusal(error)) throw error
      if (error.code === '42501') { await accessModule.refresh(true); if (!accessModule.allowed()) throw error }       // the plan ended: nothing wrong with the rows, send them once it is renewed
      for (const row of group) {                                               // find the one(s) it is about
        const { error: e } = group.length > 1 ? await table().upsert(asSent(row)) : { error }
        if (!e) { sent.push(row.id); continue }
        if (!isRefusal(e)) throw e
        await this.setAside(list, row, e)
      }
    }
    if (sent.length) {
      const refused = this.refused()
      if (sent.some(id => id in refused)) storageManager.set(KEY_REFUSED, Object.fromEntries(Object.entries(refused).filter(([id]) => !sent.includes(id))))
    }
    return sent
  }

  private async setAside(list: List, row: Row, err: DbError): Promise<void> {
    const before = this.refused()
    storageManager.set(KEY_REFUSED, { ...before, [row.id]: row.updated_at })
    const name = String(row.title ?? row.name ?? '').slice(0, 60) || 'Untitled'
    this.fail(`“${name}” could not be saved to your account and is only on this computer`, err)
    if (!(row.id in before)) toastManager.warning(`“${name}” is saved on this computer, but could not be saved to your account.`, { duration: 9000 })
  }

  // ─── Queue ──────────────────────────────────────────────────────────────────

  async enqueue(table: string, operation: 'upsert' | 'delete', payload: Record<string, unknown>): Promise<void> {
    const entry: SyncQueueEntry = { table, operation, payload, queued_at: new Date().toISOString() }
    await storageManager.idbPut('sync_queue', entry)
    this.pending = true; this.retryAt = 0
    await this.flush()
  }

  private queue(): Promise<Array<SyncQueueEntry & { id: number }>> { return storageManager.idbGetAll('sync_queue') }
  private async anythingWaiting(): Promise<boolean> { return (this.pending = (await this.queue()).length > 0) }

  /** What still has to be sent, per table: ids deleted here, and ids changed here. */
  private async waiting(table: string): Promise<{ deleted: Set<string>; changed: Set<string> }> {
    const deleted = new Set<string>(), changed = new Set<string>()
    for (const e of await this.queue()) if (e.table === table) {
      const id = e.payload.id as string
      ;(e.operation === 'delete' ? deleted : changed).add(id); (e.operation === 'delete' ? changed : deleted).delete(id)
    }
    return { deleted, changed }
  }

  /** Sends every queued change. A change made while this is busy is sent too. */
  flush(): Promise<void> {
    if (this.flushing) return this.flushing.then(() => (this.pending && !this.retryAt ? this.flush() : undefined))
    return (this.flushing = this.sendQueue().finally(() => { this.flushing = null }))
  }

  private async sendQueue(): Promise<void> {
    if (!this.online) return
    const uid = await this.userId()
    if (!uid || (storageManager.get<string>(KEY_USER) ?? uid) !== uid) return
    if (!accessModule.allowed()) return                                        // the plan ended: the account does not accept changes. They wait here until it is renewed.
    // One tab at a time, or an older version of a row could arrive last
    await navigator.locks.request('scopiel-sync-send', async () => {
      const errors = this.errors.length
      let failing = false
      for (;;) {
        const queue = await this.queue()
        if (!queue.length) { failing = false; break }
        // Several edits of the same row: only the last one counts. Its place in the line stays, so a folder goes before its notes.
        const latest = new Map<string, SyncQueueEntry & { id: number }>()
        const done: number[] = []
        for (const entry of queue) {
          const key = `${entry.table}|${entry.payload.id}`, earlier = latest.get(key)
          if (earlier) done.push(earlier.id)
          latest.set(key, entry)
        }
        let sent = 0
        for (const entry of latest.values()) {
          const list = listOf(entry.table)
          try {
            if (list && entry.operation === 'delete') {
              let gone = (supabase as any).from(entry.table).delete().eq('id', entry.payload.id)      // for good: not hidden or marked
              if (entry.payload.unchanged_since) gone = gone.lte('updated_at', entry.payload.unchanged_since)
              const { error } = await gone
              if (error) throw error
            } else if (list) {
              // Send the row as it is stored now. Not stored any more = deleted, nothing to send.
              const row = entry.table === 'notes' || entry.table === 'todos' ? await storageManager.idbGet<Row>(entry.table, entry.payload.id as string) : entry.payload as Row
              if (row) await this.send(list, [row], uid)
            }
            done.push(entry.id); sent++
          } catch (err) {
            this.fail(`Saving to ${entry.table}`, err)
            if (!(err as DbError).code) break                                  // the server cannot be reached: the others would fail too
          }
        }
        if (done.length) await storageManager.idbDelete('sync_queue', ...done)
        if (latest.size === sent) this.errors.length = errors                  // what failed in an earlier round has arrived now
        if (!sent) { failing = true; break }                                   // everything left is failing: try again later, not in a tight loop
      }
      await this.anythingWaiting()
      this.retryMs = failing ? Math.min(this.retryMs * 2, 30 * 60_000) : 20_000
      this.retryAt = failing ? Date.now() + this.retryMs : 0
      if (this.errors.length > errors) storageManager.set(KEY_ERROR, this.errors[this.errors.length - 1])
      else if (!failing) { storageManager.remove(KEY_ERROR); storageManager.set(KEY_LAST_SYNC, new Date().toISOString()) }
    })
  }

  /** Before signing out: sends everything that is still waiting. False if that was not possible. */
  async sendEverything(): Promise<boolean> {
    if (this.pushTimer) clearTimeout(this.pushTimer)
    const all = async (): Promise<boolean> => { await this.flush(); await this.pushSettings(); return !(await this.anythingWaiting()) && !storageManager.get<string[]>(KEY_DIRTY)?.length }
    return Promise.race([all().catch(() => false), new Promise<boolean>(r => setTimeout(() => r(false), 6000))])
  }

  // ─── Comparing a list ───────────────────────────────────────────────────────

  private known(kind: Kind): Set<string> { return new Set(storageManager.get<Partial<Record<Kind, string[]>>>(KEY_KNOWN)?.[kind] ?? []) }
  private setKnown(kind: Kind, ids: Iterable<string>): void {
    storageManager.set(KEY_KNOWN, { ...storageManager.get<Record<string, string[]>>(KEY_KNOWN), [kind]: [...new Set(ids)] })
  }

  /**
   * Makes a list the same here and on the account. Returns whether anything changed here.
   * `drop`: rows made here that are not worth sending if the account already has rows (the empty note of a new device).
   */
  private async syncList(kind: Exclude<Kind, 'settings'>, uid: string, drop?: (row: Row) => boolean): Promise<boolean> {
    const list = LISTS[kind], table = () => (supabase as any).from(list.table)
    const remote = new Map<string, string>()
    for (let page = 0; ; page++) {                                             // the server answers at most 1,000 rows at a time
      const { data, error } = await table().select('id,updated_at').eq('user_id', uid).order('id').range(page * 1000, page * 1000 + 999)
      if (error) throw error
      for (const r of data as Row[]) remote.set(r.id, r.updated_at)
      if (data.length < 1000) break
    }
    const waiting = await this.waiting(list.table)
    const known = this.known(kind), local = await list.read(), refused = this.refused()

    const gone = local.filter(r => !remote.has(r.id) && !waiting.changed.has(r.id) && (known.has(r.id) || (remote.size > 0 && !!drop?.(r))))
    if (gone.length) await list.remove(gone.map(r => r.id))

    const push = local.filter(r => !gone.includes(r) && !waiting.changed.has(r.id) && refused[r.id] !== r.updated_at
      && (!remote.has(r.id) ? !(remote.size === 0 && !!drop?.(r)) : isNewer(r.updated_at, remote.get(r.id)!)))
    if (kind === 'todos') push.sort((a, b) => Number(!!a.parent_id) - Number(!!b.parent_id))       // tasks before their subtasks
    const sent = push.length && accessModule.allowed() ? await this.send(list, push, uid) : []

    const here = new Map(local.map(r => [r.id, r.updated_at]))
    const pull = [...remote].filter(([id, at]) => !waiting.deleted.has(id) && (!here.has(id) || isNewer(at, here.get(id)!))).map(([id]) => id)
    const step = kind === 'notes' ? 20 : 100
    for (let i = 0; i < pull.length; i += step) {
      const { data, error } = await table().select('*').in('id', pull.slice(i, i + step))
      if (error) throw error
      await list.put(data)
    }

    this.setKnown(kind, [...remote.keys(), ...sent])
    logger.info('Sync', `${kind}: ${sent.length} sent, ${pull.length} fetched, ${gone.length} removed`)
    return pull.length + gone.length > 0
  }

  private async syncFolders(uid: string): Promise<boolean> {
    const changed = await this.syncList('folders', uid)
    if (changed) {                                                             // notes of a folder that was deleted elsewhere: the account has moved them to the top
      const folders = new Set((await LISTS.folders.read()).map(f => f.id))
      const lost = (await LISTS.notes.read()).filter(n => n.folder_id && !folders.has(n.folder_id))
      if (lost.length) await storageManager.idbPutAll('notes', lost.map(n => ({ ...n, folder_id: null })))
    }
    return changed
  }

  /** Every device starts with its own Google and ChatGPT. The account's copy of the same engine replaces the one made here. */
  private async syncEngines(uid: string): Promise<boolean> {
    const mine = await LISTS.engines.read(), known = this.known('engines')
    const { data, error } = await (supabase as any).from('custom_search_engines').select('id,name,search_url').eq('user_id', uid)
    if (error) throw error
    const remote = data as Row[]
    const swap = new Map<string, string | null>()
    for (const e of mine) {
      if (known.has(e.id) || remote.some(r => r.id === e.id)) continue
      const same = remote.find(r => r.name === e.name && r.search_url === e.search_url)
      if (same) swap.set(e.id, same.id); else if (e.starter && remote.length) swap.set(e.id, null)
    }
    if (swap.size) { await LISTS.engines.remove([...swap.keys()]); customEngines.renamed(swap) }
    return (await this.syncList('engines', uid)) || swap.size > 0
  }

  // ─── Synced settings (user_data) ───────────────────────────────────────────

  private meta(): Record<string, string> { return storageManager.get<Record<string, string>>(KEY_META) ?? {} }
  private sig(key: string): string { return JSON.stringify(storageManager.get<unknown>(key) ?? null) }

  private remember(keys: string[]): void {
    const h = storageManager.get<Record<string, string>>(KEY_HASH) ?? {}
    for (const key of keys) h[key] = this.sig(key)
    storageManager.set(KEY_HASH, h)
  }

  private markChanged(key: string): void {
    if (this.applying || !SYNC_KEYS.includes(key)) return
    // The app rewrites many settings at start-up with the same value. That is not an edit and must not look newer than the account's copy.
    if ((storageManager.get<Record<string, string>>(KEY_HASH) ?? {})[key] === this.sig(key)) return
    storageManager.set(KEY_META, { ...this.meta(), [key]: new Date().toISOString() })
    storageManager.set(KEY_DIRTY, [...new Set([...(storageManager.get<string[]>(KEY_DIRTY) ?? []), key])])
    if (this.pushTimer) clearTimeout(this.pushTimer)
    this.pushTimer = setTimeout(() => { void this.pushSettings().catch(err => { this.fail(NAMES.settings, err); this.finish() }) }, 2500)
  }

  private async pushSettings(): Promise<void> {
    const uid = this.online && accessModule.allowed() ? await this.userId() : null
    const dirty = storageManager.get<string[]>(KEY_DIRTY) ?? []
    if (!uid || !dirty.length || (storageManager.get<string>(KEY_USER) ?? uid) !== uid) return
    const meta = this.meta(), as = new Map(dirty.map(k => [k, this.sig(k)]))
    const has = (k: string): boolean => { const v = storageManager.get<unknown>(k); return v !== undefined && v !== null }
    const rows = dirty.filter(k => has(k) && syncable(k, storageManager.get(k))).map(key => ({ user_id: uid, key, value: storageManager.get<unknown>(key), updated_at: meta[key] ?? new Date().toISOString() }))
    const removed = dirty.filter(k => !has(k))                                 // removed here: the row is deleted too, not kept empty
    const table = () => (supabase as any).from('user_data')
    if (rows.length) {
      let { error } = await table().upsert(rows)
      if (error && isRefusal(error) && rows.length > 1) {                      // one of them is refused (too large): the others still go
        error = null
        for (const r of rows) { const { error: e } = await table().upsert(r); if (e && !isRefusal(e)) throw e; if (e) this.fail(`${NAMES.settings} (${r.key})`, e) }
      }
      if (error && !isRefusal(error)) throw error
      if (error) this.fail(`${NAMES.settings} (${rows[0].key})`, error)
    }
    if (removed.length) {
      const { error } = await table().delete().eq('user_id', uid).in('key', removed)
      if (error) throw error
    }
    this.remember(rows.map(r => r.key))
    storageManager.set(KEY_DIRTY, (storageManager.get<string[]>(KEY_DIRTY) ?? []).filter(k => as.get(k) !== this.sig(k)))      // changed again meanwhile: goes next time
    storageManager.set(KEY_LAST_SYNC, new Date().toISOString())
  }

  /** Returns whether a setting was replaced with a newer one from the account. */
  private async syncSettings(uid: string): Promise<boolean> {
    const { data, error } = await (supabase as any).from('user_data').select('key,value,updated_at').eq('user_id', uid)
    if (error) throw error
    const remote = new Map((data as Array<{ key: string; value: unknown; updated_at: string }>).map(r => [r.key, r]))
    const meta = this.meta(), dirty = new Set(storageManager.get<string[]>(KEY_DIRTY) ?? [])
    const fetched: string[] = []
    let applied = 0
    // New on this computer, but the account has settings that were not sent from here: this person used Startnook before
    const returning = !this.met(uid) && [...remote.values()].some(r => Date.parse(r.updated_at) !== Date.parse(meta[r.key] ?? ''))
    this.applying = true
    try {
      if (returning) storageManager.set(KEY_TOUR, true)
      for (const key of SYNC_KEYS) {
        const r = remote.get(key), at = meta[key]
        const local = storageManager.get<unknown>(key)
        if (key === KEY_TOUR) {                                                // only ever goes from "not seen" to "seen", and never reloads the page
          if (r) { storageManager.set(key, true); meta[key] = r.updated_at; dirty.delete(key); fetched.push(key) }
          else if (local) { meta[key] ??= new Date().toISOString(); dirty.add(key) }
          continue
        }
        if (r && (!at || isNewer(r.updated_at, at))) {
          if (r.value === null) { if (local !== undefined) { storageManager.remove(key); applied++ } }
          else if (JSON.stringify(local) !== JSON.stringify(r.value)) { storageManager.set(key, r.value); applied++ }
          meta[key] = r.updated_at; dirty.delete(key)
          fetched.push(key)
        } else if (!r && local !== undefined && at && !dirty.has(key)) {
          storageManager.remove(key); delete meta[key]; applied++              // it was on the account before: removed on another device
        } else if (local !== undefined && syncable(key, local) && (!r || (at && isNewer(at, r.updated_at)))) {
          meta[key] ??= new Date().toISOString()
          dirty.add(key)
        }
      }
    } finally { this.applying = false }
    this.remember(fetched)
    storageManager.set(KEY_META, meta)
    storageManager.set(KEY_DIRTY, [...dirty])
    await this.pushSettings()
    return applied > 0
  }
}

const NAMES: Record<Kind, string> = { notes: 'Notes', folders: 'Folders', todos: 'Tasks', engines: 'Search engines', settings: 'Settings' }

export const syncManager = new SyncManager()
