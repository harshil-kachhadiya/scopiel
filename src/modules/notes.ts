import { storageManager } from '@/utils/StorageManager'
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
  content_html: string   // full rich-text HTML — stored as-is in Supabase
  position:     number
  created_at:   string
  updated_at:   string
}

// ─── Storage keys ─────────────────────────────────────────────────────────────
const KEY_FOLDERS      = 'scopiel_note_folders'
const KEY_NOTES        = 'scopiel_notes_v2'
const KEY_ACTIVE_NOTE  = 'scopiel_active_note'
const KEY_LOCAL_UID    = 'scopiel_local_uid'
const KEY_LEGACY       = 'scopiel_notes'
const KEY_PINNED       = 'scopiel_pinned_note'
export const MAX_PINNED = 6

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

// ─── Module ───────────────────────────────────────────────────────────────────

class NotesModule {
  private folders: NoteFolder[] = []
  private notes:   Note[]       = []

  init(): void {
    this.folders = storageManager.get<NoteFolder[]>(KEY_FOLDERS) ?? []
    this.notes   = storageManager.get<Note[]>(KEY_NOTES) ?? []

    // Migrate from v1 (single plain-text note)
    if (this.notes.length === 0) {
      const legacy = storageManager.get<string>(KEY_LEGACY)
      if (legacy?.trim()) {
        const migrated: Note = {
          id: crypto.randomUUID(), user_id: localUserId(),
          folder_id: null, title: 'My Notes',
          content_html: legacy.replace(/\n/g, '<br>'),
          position: 0, created_at: now(), updated_at: now(),
        }
        this.notes = [migrated]
        this.persist()
      }
    }

    if (this.notes.length === 0) this.createNote(null, false)

    logger.debug('Notes', `${this.folders.length} folders, ${this.notes.length} notes`)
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
    this.persist()
    queueSync('note_folders', 'upsert', folder as unknown as Record<string, unknown>)
    return folder
  }

  renameFolder(id: string, name: string): void {
    const f = this.folders.find(f => f.id === id)
    if (!f) return
    f.name = name; f.updated_at = now()
    this.persist()
    queueSync('note_folders', 'upsert', f as unknown as Record<string, unknown>)
  }

  deleteFolder(id: string): void {
    // Move notes in folder to root first
    this.notes.forEach(n => { if (n.folder_id === id) { n.folder_id = null; n.updated_at = now() } })
    this.folders = this.folders.filter(f => f.id !== id)
    this.persist()
    // Hard delete folder from Supabase
    queueSync('note_folders', 'delete', { id })
  }

  // ─── Notes ─────────────────────────────────────────────────────────────────

  getNotesInFolder(folderId: string | null): Note[] {
    return this.notes.filter(n => n.folder_id === folderId).sort((a, b) => a.position - b.position)
  }

  getAllNotes(): Note[] {
    return [...this.notes].sort((a, b) => a.position - b.position)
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

  createNote(folderId: string | null, sync = true): Note {
    const note: Note = {
      id: crypto.randomUUID(), user_id: localUserId(),
      folder_id: folderId, title: 'Untitled', content_html: '',
      position: this.notes.filter(n => n.folder_id === folderId).length,
      created_at: now(), updated_at: now(),
    }
    this.notes.push(note)
    this.persist()
    if (sync) queueSync('notes', 'upsert', note as unknown as Record<string, unknown>)      // the automatic first note stays local until you write in it
    return note
  }

  updateNote(id: string, changes: Partial<Pick<Note, 'title' | 'content_html'>>): void {
    const note = this.notes.find(n => n.id === id)
    if (!note) return
    Object.assign(note, changes, { updated_at: now() })
    this.persist()
    // Queue sync with full HTML content — Supabase stores exactly as-is
    queueSync('notes', 'upsert', note as unknown as Record<string, unknown>)
  }

  deleteNote(id: string): void {
    this.notes = this.notes.filter(n => n.id !== id)
    this.persist()
    // HARD DELETE — no soft delete for notes (user explicitly deleted it)
    queueSync('notes', 'delete', { id })
  }

  moveNote(noteId: string, toFolderId: string | null): void {
    const note = this.notes.find(n => n.id === noteId)
    if (!note) return
    note.folder_id = toFolderId; note.updated_at = now()
    this.persist()
    queueSync('notes', 'upsert', note as unknown as Record<string, unknown>)
  }

  exportNote(id: string): void {
    const note = this.getNoteById(id)
    if (!note) return
    const div  = document.createElement('div')
    div.innerHTML = note.content_html
    const blob = new Blob([div.innerText], { type: 'text/plain;charset=utf-8' })
    const url  = URL.createObjectURL(blob)
    const a    = Object.assign(document.createElement('a'), {
      href: url, download: `${note.title.replace(/[^a-z0-9]/gi,'-').toLowerCase()}.txt`
    })
    a.click()
    URL.revokeObjectURL(url)
  }

  /** Download the note as a standalone, editable .html file (keeps colours, highlights, lists, links). */
  exportNoteHtml(id: string): void {
    const note = this.getNoteById(id)
    if (!note) return
    const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    const title = esc(note.title || 'Untitled')
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
  body { max-width: 780px; margin: 48px auto; padding: 0 24px; font: 16px/1.7 system-ui, -apple-system, 'Segoe UI', sans-serif; color: #1a1a22; }
  h1,h2,h3 { line-height: 1.25; } a { color: #5b4bff; }
  blockquote { margin: 1em 0; padding: .2em 1em; border-left: 4px solid #c9c4ff; color: #55556a; }
  pre { padding: 12px 14px; background: #f3f2fb; border-radius: 8px; overflow: auto; }
</style>
</head>
<body>
<h1>${title}</h1>
<div contenteditable="true">${note.content_html}</div>
</body>
</html>`
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
    const url  = URL.createObjectURL(blob)
    const a    = Object.assign(document.createElement('a'), {
      href: url, download: `${(note.title || 'note').replace(/[^a-z0-9]/gi, '-').toLowerCase()}.html`,
    })
    a.click()
    URL.revokeObjectURL(url)
  }

  async copyNote(id: string): Promise<void> {
    const note = this.getNoteById(id)
    if (!note) return
    const div = document.createElement('div')
    div.innerHTML = note.content_html
    await navigator.clipboard.writeText(div.innerText)
  }

  // Called by syncManager on sign-in to migrate user_id to real auth UUID
  migrateUserId(realUserId: string): void {
    let changed = false
    this.notes.forEach(n => {
      if (n.user_id !== realUserId) { n.user_id = realUserId; changed = true }
    })
    this.folders.forEach(f => {
      if (f.user_id !== realUserId) { f.user_id = realUserId; changed = true }
    })
    if (changed) this.persist()
  }

  private persist(): void {
    storageManager.set(KEY_FOLDERS, this.folders)
    storageManager.set(KEY_NOTES,   this.notes)
    window.dispatchEvent(new CustomEvent('scopiel:notes-changed'))
  }
}

export const notesModule = new NotesModule()
