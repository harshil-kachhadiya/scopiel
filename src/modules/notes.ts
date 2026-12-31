import { storageManager } from '@/utils/StorageManager'
import { userPrefs } from '@/modules/userPrefs'
import { toastManager } from '@/utils/ToastManager'
import { htmlToMarkdown, markdownForFile, markdownToText, withoutPictures, countWords } from '@/utils/markdown'
import { logger } from '@/utils/Logger'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface NoteFolder {
  id:       string
  user_id:  string
  name:     string
  icon:     string
  position: number
  updated_at: string
}

export interface Note {
  id:           string
  user_id:      string
  folder_id:    string | null
  title:        string
  content_md:   string   // Markdown text; see utils/markdown.ts
  content_html?: string  // how notes were stored up to version 1.74. Left as it was, in case it is ever needed; no longer read once content_md is there
  position:     number
  created_at:   string
  updated_at:   string
}

// ─── Storage ──────────────────────────────────────────────────────────────────
// Notes are in IndexedDB (store 'notes', one row each). localStorage holds about 5 MB for the whole app,
// and one pasted screenshot can be more than 1 MB.
const KEY_FOLDERS      = 'scopiel_note_folders'
const KEY_NOTES_OLD    = 'scopiel_notes_v2'       // where all notes were kept before, as one list in localStorage
const KEY_ACTIVE_NOTE  = 'scopiel_active_note'
const KEY_LOCAL_UID    = 'scopiel_local_uid'
const KEY_LEGACY       = 'scopiel_notes'
const KEY_PINNED       = 'scopiel_pinned_note'
const KEY_SORT         = 'scopiel_notes_sort'
export const MAX_PINNED = 6
/** Pictures included. The database refuses more than 5,000,000 characters (docs/schema/10_notes_sync_renewal.sql). */
export const MAX_NOTE_CHARS = 4_500_000

export const SORTS = { edited: 'Last edited', created: 'Newest first', title: 'Title A to Z' } as const
export type Sort = keyof typeof SORTS

function localUserId(): string {
  const existing = storageManager.get<string>(KEY_LOCAL_UID)
  if (existing) return existing
  const id = crypto.randomUUID()
  storageManager.set(KEY_LOCAL_UID, id)
  return id
}

function now(): string { return new Date().toISOString() }

// Lazy import to avoid circular deps
async function queueSync(table: string, op: 'upsert' | 'delete', payload: Record<string, unknown>) {
  const { syncManager } = await import('@/modules/syncManager')
  syncManager.enqueue(table, op, payload).catch(() => {})
}

const asMarkdown = (n: Note): Note => (typeof n.content_md === 'string' ? n : { ...n, content_md: htmlToMarkdown(n.content_html ?? '') })

/** Held by the tab that has this note open (NoteCard), so that no other tab deletes it meanwhile. */
export const openLock = (id: string): string => `scopiel-note-open-${id}`

/** Nothing was ever written in it. */
export const isBlank = (n: Note): boolean => (!n.title.trim() || n.title === 'Untitled') && !n.content_md.trim()

// ─── Module ───────────────────────────────────────────────────────────────────

class NotesModule {
  private folders: NoteFolder[] = []
  private notes:   Note[]       = []
  private loading: Promise<void> | null = null
  private writes:  Promise<unknown> = Promise.resolve()       // saves run one after the other, so an older one never lands last
  private waiting = new Map<string, Note | null>()            // not in storage yet: the note as it should become, or null if deleted
  private warnedAt = 0
  private texts = new Map<string, { md: string; text: string }>()
  private otherTabs = new BroadcastChannel('scopiel-notes')

  constructor() { this.otherTabs.onmessage = () => { if (this.loading) void this.loading.then(() => this.refresh()) } }

  /** Loads the notes, once. Anything that needs them before they are on screen (sync, backup) waits for this. */
  init(): Promise<void> { return (this.loading ??= this.load()) }

  private async load(): Promise<void> {
    void navigator.storage?.persist?.().catch(() => {})       // ask Chrome to keep this data even when the disk is nearly full
    await this.moveOldNotes()
    await this.refresh()
    if (!this.notes.length) {
      const first = this.blankNote()                          // something to write in; not queued for sync until you do
      this.notes.push(first)
      storageManager.idbPut('notes', first).catch(() => {})
    }
    logger.debug('Notes', `${this.folders.length} folders, ${this.notes.length} notes`)
  }

  /** Moves notes out of localStorage: the list, or the single plain text of the first version. Removed there only once safely stored here. */
  private async moveOldNotes(): Promise<void> {
    const text = storageManager.get<string>(KEY_LEGACY)?.trim()
    const old = storageManager.get<Note[]>(KEY_NOTES_OLD) ?? (text ? [{ ...this.blankNote(), title: 'My Notes', content_md: text }] : null)
    if (!old) return
    try {
      await storageManager.idbPutNewer('notes', old)
      storageManager.remove(KEY_NOTES_OLD)
      storageManager.remove(KEY_LEGACY)
    } catch (err) {
      logger.error('Notes', 'Could not move the notes to the larger storage', err)
      old.forEach(n => this.waiting.set(n.id, asMarkdown(n)))             // still shown; the next new tab tries again
    }
  }

  /** Notes were changed in storage by something else (sync): read them again, here and in the other open tabs. */
  async changedInStorage(): Promise<void> {
    await this.refresh()
    this.otherTabs.postMessage('changed')
  }

  /** Reads storage again. Changes made here that are not stored yet are kept. */
  async refresh(): Promise<void> {
    const stored = await storageManager.idbGetAll<Note>('notes').catch(err => {
      logger.error('Notes', 'Could not read the notes', err)
      return this.notes
    })
    const older = stored.filter(n => typeof n.content_md !== 'string').map(asMarkdown)
    if (older.length) await storageManager.idbPutAll('notes', older).catch(err => logger.warn('Notes', 'Will convert the older notes again next time', err))
    const converted = new Map(older.map(n => [n.id, n]))
    const mine = [...this.waiting.values()].filter((n): n is Note => !!n).map(n => ({ ...n }))
    this.folders = storageManager.get<NoteFolder[]>(KEY_FOLDERS) ?? []
    this.notes = [...stored.map(n => converted.get(n.id) ?? n).filter(n => !this.waiting.has(n.id)), ...mine]
    window.dispatchEvent(new CustomEvent('scopiel:notes-changed'))
  }

  // ─── Folders ───────────────────────────────────────────────────────────────

  getFolders(): NoteFolder[] {
    return [...this.folders].sort((a, b) => a.position - b.position)
  }

  createFolder(name = 'New Folder', icon = 'folder'): NoteFolder {
    const folder: NoteFolder = {
      id: crypto.randomUUID(), user_id: localUserId(),
      name, icon, position: this.folders.length, updated_at: now(),
    }
    this.folders.push(folder)
    this.saveFolders()
    queueSync('note_folders', 'upsert', folder as unknown as Record<string, unknown>)
    return folder
  }

  renameFolder(id: string, name: string): void {
    const f = this.folders.find(f => f.id === id)
    if (!f) return
    f.name = name; f.updated_at = now()
    this.saveFolders()
    queueSync('note_folders', 'upsert', f as unknown as Record<string, unknown>)
  }

  /** Deletes a folder for good; its notes move to the top level. Returns how to undo that. */
  deleteFolder(id: string): () => void {
    const folder = this.folders.find(f => f.id === id)
    if (!folder) return () => {}
    // Move notes in folder to root first
    const inside = this.notes.filter(n => n.folder_id === id)
    inside.forEach(n => { n.folder_id = null; n.updated_at = now() })
    this.folders = this.folders.filter(f => f !== folder)
    this.saveFolders()
    // The account moves them to the top by itself. Their new time matters only if notes there are deleted after a while.
    if (inside.length) void this.save(inside).then(ok => { if (ok && userPrefs.get().notesExpire) for (const n of inside) queueSync('notes', 'upsert', { id: n.id }) })
    // Hard delete folder from Supabase
    queueSync('note_folders', 'delete', { id })

    return () => {
      const back = { ...folder, updated_at: now() }
      this.folders.push(back)
      this.saveFolders()
      queueSync('note_folders', 'upsert', back as unknown as Record<string, unknown>)      // before its notes: they refer to it
      for (const { id: noteId } of inside) if (this.getNoteById(noteId)?.folder_id === null) this.moveNote(noteId, id)
    }
  }

  // ─── Notes ─────────────────────────────────────────────────────────────────

  /** All notes, in the chosen order. */
  getNotes(): Note[] {
    const sort = this.getSort()
    const by: Record<Sort, (a: Note, b: Note) => number> = {
      edited:  (a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at),
      created: (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
      title:   (a, b) => this.titleOf(a).localeCompare(this.titleOf(b), undefined, { numeric: true, sensitivity: 'base' }),
    }
    return [...this.notes].sort(by[sort])
  }

  getSort(): Sort { const s = storageManager.get<Sort>(KEY_SORT); return s && s in SORTS ? s : 'edited' }
  setSort(sort: Sort): void { storageManager.set(KEY_SORT, sort) }

  /** The words of a note without Markdown signs and pictures. Kept, because the list asks for it again and again. */
  textOf(note: Note): string {
    const known = this.texts.get(note.id)
    if (known?.md === note.content_md) return known.text
    const text = markdownToText(withoutPictures(note.content_md)).replace(/\n{2,}/g, '\n').trim()
    this.texts.set(note.id, { md: note.content_md, text })
    return text
  }

  /** The title, or the first line of a note that was not given one. */
  titleOf(note: Note): string {
    const title = note.title.trim()
    return (title && title !== 'Untitled' ? title : this.textOf(note).split('\n', 1)[0].slice(0, 80)) || 'Untitled'
  }

  getNoteById(id: string): Note | undefined {
    return this.notes.find(n => n.id === id)
  }

  /** Notes pinned to the home screen, oldest pin first. */
  getPinnedNotes(): Note[] {
    return this.pinnedIds().map(id => this.notes.find(n => n.id === id)).filter((n): n is Note => !!n)
  }

  isPinned(id: string): boolean { return this.pinnedIds().includes(id) }

  /** Pin or unpin a note. Returns the new state; pinning is refused (returns false) once MAX_PINNED are shown. */
  togglePin(id: string): boolean {
    const ids = this.pinnedIds()
    const at = ids.indexOf(id)
    if (at >= 0) ids.splice(at, 1)
    else if (ids.length >= MAX_PINNED) return false
    else ids.push(id)
    storageManager.set(KEY_PINNED, ids)
    const note = this.getNoteById(id)
    if (at >= 0 && note && !note.folder_id && userPrefs.get().notesExpire) { note.updated_at = now(); void this.saveAndSync(note) }      // no longer kept by its pin: its time starts now
    window.dispatchEvent(new CustomEvent('scopiel:notes-changed'))
    return at < 0
  }

  private pinnedIds(): string[] {
    const raw = storageManager.get<string[] | string>(KEY_PINNED)
    return (Array.isArray(raw) ? raw : raw ? [raw] : []).filter(id => this.notes.some(n => n.id === id))
  }

  getActiveNoteId(): string | null {
    return storageManager.get<string>(KEY_ACTIVE_NOTE) ?? this.notes[0]?.id ?? null
  }

  setActiveNote(id: string): void {
    storageManager.set(KEY_ACTIVE_NOTE, id)
  }

  private blankNote(folderId: string | null = null): Note {
    return {
      id: crypto.randomUUID(), user_id: localUserId(),
      folder_id: folderId, title: 'Untitled', content_md: '',
      position: this.notes.filter(n => n.folder_id === folderId).length,
      created_at: now(), updated_at: now(),
    }
  }

  createNote(folderId: string | null, from: Partial<Pick<Note, 'title' | 'content_md' | 'created_at' | 'updated_at'>> = {}): Note {
    const note = { ...this.blankNote(folderId), ...from }
    this.notes.push(note)
    void this.saveAndSync(note)
    return note
  }

  /**
   * Saves a change to a note. Resolves to false if it could not be stored on this device.
   * If the note is gone (deleted on another device while it is open here), writing in it brings it back.
   */
  updateNote(from: Note, changes: Partial<Pick<Note, 'title' | 'content_md'>>): Promise<boolean> {
    const note = this.getNoteById(from.id) ?? this.putBack(from)
    Object.assign(note, changes, { updated_at: now() })
    return this.saveAndSync(note)
  }

  /** Deletes a note for good, here and on the account. Returns how to undo that. */
  deleteNote(id: string): () => void {
    const note = this.getNoteById(id)
    if (!note) return () => {}
    this.notes = this.notes.filter(n => n !== note)
    // HARD DELETE — no soft delete for notes (user explicitly deleted it). Queued after the save, like edits: the last one queued counts.
    void this.save([], [id]).then(() => queueSync('notes', 'delete', { id }))

    return () => this.restore(note)
  }

  /**
   * Deletes notes whose time is up (modules/noteExpiry.ts). On the account a note goes only if it is still the copy known here:
   * one that was changed on another computer in the meantime stays, and comes back with the next sync. Returns how to undo it.
   */
  async expire(old: Note[]): Promise<() => void> {
    this.notes = this.notes.filter(n => !old.includes(n))
    if (await this.save([], old.map(n => n.id))) for (const n of old) queueSync('notes', 'delete', { id: n.id, unchanged_since: n.updated_at })
    return () => old.forEach(n => this.restore(n))
  }

  private restore(note: Note): void {
    if (this.getNoteById(note.id)) return
    const back = this.putBack(note)
    back.updated_at = now()
    void this.saveAndSync(back)
  }

  /** Into the list again; at the top level if its folder no longer exists. */
  private putBack(note: Note): Note {
    const back = { ...note, folder_id: this.folders.some(f => f.id === note.folder_id) ? note.folder_id : null }
    this.notes.push(back)
    return back
  }

  moveNote(noteId: string, toFolderId: string | null): void {
    const note = this.notes.find(n => n.id === noteId)
    if (!note) return
    note.folder_id = toFolderId; note.updated_at = now()
    void this.saveAndSync(note)
  }

  /** Downloads the note as a .md file. */
  exportNote(id: string): void {
    const note = this.getNoteById(id)
    if (!note) return
    const name = this.titleOf(note).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '') || 'note'
    const url  = URL.createObjectURL(new Blob([markdownForFile(note.content_md)], { type: 'text/markdown;charset=utf-8' }))
    Object.assign(document.createElement('a'), { href: url, download: `${name}.md` }).click()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  }

  /** Makes a note of each .md or .txt file. Returns the notes, and the names of files that are too large. */
  async importFiles(files: File[], folderId: string | null, maxWords: number): Promise<{ notes: Note[]; tooLarge: string[] }> {
    const notes: Note[] = [], tooLarge: string[] = []
    for (const file of files) {
      const text = file.size > MAX_NOTE_CHARS * 4 ? null : (await file.text()).replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').trimEnd()
      if (text === null || text.length > MAX_NOTE_CHARS || countWords(withoutPictures(text)) > maxWords) { tooLarge.push(file.name); continue }
      notes.push(this.createNote(folderId, { title: file.name.replace(/\.(md|markdown|txt)$/i, '').slice(0, 200) || 'Untitled', content_md: text }))
    }
    return { notes, tooLarge }
  }

  private saveFolders(): void {
    storageManager.set(KEY_FOLDERS, this.folders)
    this.otherTabs.postMessage('changed')
    window.dispatchEvent(new CustomEvent('scopiel:notes-changed'))
  }

  private async saveAndSync(note: Note): Promise<boolean> {
    const ok = await this.save([note])
    if (ok) queueSync('notes', 'upsert', { id: note.id })     // just the id: sync sends the stored copy, so big notes are not copied into the queue
    return ok
  }

  /** Stores and/or removes notes on this device. Resolves to false, after telling the person, if that was not possible. */
  private save(put: Note[], remove: string[] = []): Promise<boolean> {
    const copies = put.map(n => ({ ...n }))                   // as they are now, not as they are when their turn comes
    const changes: Array<[string, Note | null]> = [...copies.map((n): [string, Note] => [n.id, n]), ...remove.map((id): [string, null] => [id, null])]
    for (const [id, change] of changes) this.waiting.set(id, change)

    const job = this.writes.then(async () => {
      if (copies.length) await storageManager.idbPutAll('notes', copies)
      if (remove.length) await storageManager.idbDelete('notes', ...remove)
      for (const [id, change] of changes) if (this.waiting.get(id) === change) this.waiting.delete(id)
      this.otherTabs.postMessage('changed')
      return true
    })
    this.writes = job.catch(() => {})
    window.dispatchEvent(new CustomEvent('scopiel:notes-changed'))
    return job.catch(err => { this.warnNotSaved(err); return false })
  }

  private warnNotSaved(err: unknown): void {
    logger.error('Notes', 'Could not save on this device', err)
    if (Date.now() - this.warnedAt < 10_000) return
    this.warnedAt = Date.now()
    toastManager.error('Your note could not be saved on this computer. Copy it somewhere safe before you close this tab.', { duration: 12_000 })
  }
}

export const notesModule = new NotesModule()
