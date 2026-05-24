import { storageManager } from '@/utils/StorageManager'
import { logger } from '@/utils/Logger'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface NoteFolder {
  id:       string
  name:     string
  icon:     string
  position: number
}

export interface Note {
  id:           string
  folder_id:    string | null
  title:        string
  content_html: string   // rich text HTML — preserves paste formatting
  position:     number
  created_at:   string
  updated_at:   string
}

// ─── Storage keys ─────────────────────────────────────────────────────────────
const KEY_FOLDERS     = 'scopiel_note_folders'
const KEY_NOTES       = 'scopiel_notes_v2'
const KEY_ACTIVE_NOTE = 'scopiel_active_note'
const KEY_LEGACY      = 'scopiel_notes'   // migrate plain text from v1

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
          id: crypto.randomUUID(), folder_id: null,
          title: 'My Notes',
          content_html: legacy.replace(/\n/g, '<br>'),
          position: 0,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }
        this.notes = [migrated]
        this.persist()
        logger.info('Notes', 'Migrated v1 note to v2')
      }
    }

    // Ensure at least one default note
    if (this.notes.length === 0) this.createNote(null)

    logger.debug('Notes', `${this.folders.length} folders, ${this.notes.length} notes`)
  }

  // ─── Folders ───────────────────────────────────────────────────────────────

  getFolders(): NoteFolder[] {
    return [...this.folders].sort((a, b) => a.position - b.position)
  }

  createFolder(name = 'New Folder', icon = '📁'): NoteFolder {
    const folder: NoteFolder = {
      id: crypto.randomUUID(),
      name, icon,
      position: this.folders.length,
    }
    this.folders.push(folder)
    this.persist()
    return folder
  }

  renameFolder(id: string, name: string): void {
    const f = this.folders.find(f => f.id === id)
    if (f) { f.name = name; this.persist() }
  }

  deleteFolder(id: string): void {
    // Move notes in this folder to root
    this.notes.forEach(n => { if (n.folder_id === id) n.folder_id = null })
    this.folders = this.folders.filter(f => f.id !== id)
    this.persist()
  }

  reorderFolders(ids: string[]): void {
    ids.forEach((id, i) => {
      const f = this.folders.find(f => f.id === id)
      if (f) f.position = i
    })
    this.persist()
  }

  // ─── Notes ─────────────────────────────────────────────────────────────────

  getNotesInFolder(folderId: string | null): Note[] {
    return this.notes
      .filter(n => n.folder_id === folderId)
      .sort((a, b) => a.position - b.position)
  }

  getAllNotes(): Note[] {
    return [...this.notes].sort((a, b) => a.position - b.position)
  }

  getNoteById(id: string): Note | undefined {
    return this.notes.find(n => n.id === id)
  }

  getActiveNoteId(): string | null {
    return storageManager.get<string>(KEY_ACTIVE_NOTE) ?? this.notes[0]?.id ?? null
  }

  setActiveNote(id: string): void {
    storageManager.set(KEY_ACTIVE_NOTE, id)
  }

  createNote(folderId: string | null): Note {
    const existing = this.notes.filter(n => n.folder_id === folderId)
    const note: Note = {
      id: crypto.randomUUID(),
      folder_id: folderId,
      title: 'Untitled',
      content_html: '',
      position: existing.length,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }
    this.notes.push(note)
    this.persist()
    return note
  }

  updateNote(id: string, changes: Partial<Pick<Note, 'title' | 'content_html'>>): void {
    const note = this.notes.find(n => n.id === id)
    if (!note) return
    Object.assign(note, changes, { updated_at: new Date().toISOString() })
    this.persist()
  }

  deleteNote(id: string): void {
    this.notes = this.notes.filter(n => n.id !== id)
    this.persist()
  }

  moveNote(noteId: string, toFolderId: string | null): void {
    const note = this.notes.find(n => n.id === noteId)
    if (!note) return
    note.folder_id = toFolderId
    note.updated_at = new Date().toISOString()
    this.persist()
  }

  reorderNotes(folderId: string | null, orderedIds: string[]): void {
    orderedIds.forEach((id, i) => {
      const n = this.notes.find(n => n.id === id)
      if (n) n.position = i
    })
    this.persist()
  }

  exportNote(id: string): void {
    const note = this.getNoteById(id)
    if (!note) return
    // Strip HTML for text export
    const div  = document.createElement('div')
    div.innerHTML = note.content_html
    const text = div.innerText
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
    const url  = URL.createObjectURL(blob)
    const a    = document.createElement('a')
    a.href     = url
    a.download = `${note.title.replace(/[^a-z0-9]/gi, '-').toLowerCase()}.txt`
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

  private persist(): void {
    storageManager.set(KEY_FOLDERS, this.folders)
    storageManager.set(KEY_NOTES,   this.notes)
  }
}

export const notesModule = new NotesModule()
