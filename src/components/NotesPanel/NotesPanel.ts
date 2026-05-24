import { notesModule } from '@/modules/notes'
import { toastManager } from '@/utils/ToastManager'
import type { Note, NoteFolder } from '@/modules/notes'

const KEY_COLLAPSED = 'scopiel_collapsed_folders'

function getCollapsed(): Set<string> {
  return new Set(JSON.parse(localStorage.getItem(KEY_COLLAPSED) ?? '[]') as string[])
}
function toggleCollapsed(id: string): boolean {
  const set = getCollapsed()
  set.has(id) ? set.delete(id) : set.add(id)
  localStorage.setItem(KEY_COLLAPSED, JSON.stringify([...set]))
  return set.has(id)
}

export class NotesPanel {
  private readonly el:  HTMLElement
  private activeNoteId: string | null = null
  private saveTimer:    ReturnType<typeof setTimeout> | null = null
  private dragNoteId:   string | null = null
  private focusMode     = false   // expands editor, hides file tree

  constructor() {
    this.el = document.createElement('div')
    this.el.className = 'notes-panel-v2'
    this.activeNoteId = notesModule.getActiveNoteId()
    this.render()
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }
  getElement(): HTMLElement        { return this.el }

  // ─── Main render ──────────────────────────────────────────────────────────

  private render(): void {
    const folders   = notesModule.getFolders()
    const allNotes  = notesModule.getAllNotes()
    const rootNotes = notesModule.getNotesInFolder(null)

    if (!this.activeNoteId || !notesModule.getNoteById(this.activeNoteId)) {
      this.activeNoteId = allNotes[0]?.id ?? null
    }

    const activeNote = this.activeNoteId ? notesModule.getNoteById(this.activeNoteId) : null

    this.el.innerHTML = `
      <div class="notes-layout ${this.focusMode ? 'notes-layout--focus' : ''}">

        <!-- ── EDITOR (top section) ── -->
        <div class="notes-editor-pane">
          ${activeNote
            ? this.renderEditor(activeNote)
            : `<div class="notes-empty-state">
                 <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true" style="opacity:.3">
                   <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                   <polyline points="14 2 14 8 20 8"/>
                 </svg>
                 <p>Create your first note below.</p>
               </div>`
          }
        </div>

        <!-- ── FILE TREE (bottom section, hidden in focus mode) ── -->
        <aside class="notes-sidebar ${this.focusMode ? 'notes-sidebar--hidden' : ''}">
          <div class="notes-sidebar__header">
            <span class="notes-sidebar__title">Files</span>
            <div style="display:flex;gap:2px">
              <button class="btn btn--icon" id="new-note-btn" data-tooltip="New note  [+]" aria-label="New note">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
                  <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
                </svg>
              </button>
              <button class="btn btn--icon" id="new-folder-btn" data-tooltip="New folder" aria-label="New folder">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
                  <line x1="12" y1="11" x2="12" y2="17"/><line x1="9" y1="14" x2="15" y2="14"/>
                </svg>
              </button>
            </div>
          </div>

          <div class="notes-tree" id="notes-tree">
            ${rootNotes.map(n => this.noteItem(n)).join('')}
            ${folders.map(f => this.folderSection(f)).join('')}
          </div>
        </aside>

      </div>
    `

    this.wire()
    if (activeNote) this.updateWordCount()
  }

  // ─── Editor HTML ──────────────────────────────────────────────────────────

  private renderEditor(note: Note): string {
    const folder = note.folder_id ? notesModule.getFolders().find(f => f.id === note.folder_id) : null
    return `
      <div class="notes-editor-header">
        ${this.focusMode
          ? `<button class="btn btn--icon notes-back-btn" id="back-from-focus" data-tooltip="Back to files" aria-label="Back to files">
               <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                 <polyline points="15 18 9 12 15 6"/>
               </svg>
             </button>`
          : ''
        }
        <div class="notes-breadcrumb">
          ${folder ? `<span class="notes-bc-folder">${folder.icon} ${folder.name}</span><span class="notes-bc-sep">›</span>` : ''}
          <input class="notes-title-input" id="note-title" type="text"
                 value="${note.title.replace(/"/g, '&quot;')}"
                 placeholder="Untitled" aria-label="Note title" />
        </div>
        <div class="notes-actions">
          ${!this.focusMode
            ? `<button class="btn btn--icon" id="expand-note" data-tooltip="Focus mode" aria-label="Expand to focus mode">
                 <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                   <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>
                 </svg>
               </button>`
            : ''
          }
          <button class="btn btn--icon" id="copy-note" data-tooltip="Copy text" aria-label="Copy">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <rect x="9" y="9" width="13" height="13" rx="2"/>
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
            </svg>
          </button>
          <button class="btn btn--icon" id="export-note" data-tooltip="Export .txt" aria-label="Export">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
              <polyline points="7 10 12 15 17 10"/>
              <line x1="12" y1="15" x2="12" y2="3"/>
            </svg>
          </button>
          <button class="btn btn--icon" id="delete-note" data-tooltip="Delete note" aria-label="Delete"
                  style="color:var(--color-error)">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <polyline points="3 6 5 6 21 6"/>
              <path d="M19 6l-1 14H6L5 6"/>
              <path d="M10 11v6M14 11v6"/>
            </svg>
          </button>
        </div>
      </div>

      <div
        class="notes-rich-editor"
        id="notes-editor"
        contenteditable="true"
        spellcheck="true"
        data-placeholder="Start writing or paste from anywhere — formatting preserved."
        aria-label="Note content"
        aria-multiline="true"
      >${note.content_html}</div>

      <div class="notes-editor-footer">
        <span id="notes-word-count" class="notes-word-count"></span>
        <span id="notes-save-status" class="notes-save-status">Saved</span>
      </div>
    `
  }

  // ─── Tree items ───────────────────────────────────────────────────────────

  private noteItem(note: Note, indent = false): string {
    const active = note.id === this.activeNoteId
    return `
      <div class="note-item ${active ? 'note-item--active' : ''} ${indent ? 'note-item--indent' : ''}"
           data-note-id="${note.id}" draggable="true" role="button" tabindex="0"
           aria-label="${note.title || 'Untitled'}">
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor"
             stroke-width="2" aria-hidden="true" style="flex-shrink:0;opacity:.45">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
          <polyline points="14 2 14 8 20 8"/>
        </svg>
        <span class="note-item__title">${note.title || 'Untitled'}</span>
        <div class="note-item__actions">
          <button class="btn btn--icon note-expand-btn" data-expand="${note.id}"
                  aria-label="Focus view" data-tooltip="Focus">
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
              <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>
            </svg>
          </button>
          <button class="btn btn--icon note-delete-item-btn" data-del-note="${note.id}"
                  aria-label="Delete" data-tooltip="Delete">
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true" style="color:var(--color-error)">
              <polyline points="3 6 5 6 21 6"/>
              <path d="M19 6l-1 14H6L5 6"/>
            </svg>
          </button>
        </div>
      </div>
    `
  }

  private folderSection(folder: NoteFolder): string {
    const notes     = notesModule.getNotesInFolder(folder.id)
    const collapsed = getCollapsed().has(folder.id)
    return `
      <div class="folder-section" data-folder-id="${folder.id}">
        <div class="folder-header folder-header--toggle" data-toggle-folder="${folder.id}"
             aria-expanded="${!collapsed}">
          <svg class="folder-chevron ${collapsed ? 'folder-chevron--collapsed' : ''}"
               width="10" height="10" viewBox="0 0 24 24" fill="none"
               stroke="currentColor" stroke-width="2.5" aria-hidden="true">
            <polyline points="6 9 12 15 18 9"/>
          </svg>
          <span class="folder-header__icon">${folder.icon}</span>
          <span class="folder-header__name" contenteditable="false"
                data-folder-name="${folder.id}">${folder.name}</span>
          <div class="folder-header__actions">
            <button class="btn btn--icon folder-add-note" data-folder-id="${folder.id}"
                    aria-label="New note in ${folder.name}" data-tooltip="New note here">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                   stroke-width="2.5" aria-hidden="true">
                <line x1="12" y1="5" x2="12" y2="19"/>
                <line x1="5" y1="12" x2="19" y2="12"/>
              </svg>
            </button>
            <button class="btn btn--icon folder-delete-btn" data-del-folder="${folder.id}"
                    aria-label="Delete folder" data-tooltip="Delete folder">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                   stroke-width="2.5" aria-hidden="true" style="color:var(--color-error)">
                <polyline points="3 6 5 6 21 6"/>
                <path d="M19 6l-1 14H6L5 6"/>
              </svg>
            </button>
          </div>
        </div>
        <div class="folder-notes ${collapsed ? 'folder-notes--collapsed' : ''}"
             data-folder-target="${folder.id}">
          ${notes.map(n => this.noteItem(n, true)).join('')}
          ${notes.length === 0
            ? `<div class="folder-empty" data-folder-target="${folder.id}">Empty folder</div>`
            : ''}
        </div>
      </div>
    `
  }

  // ─── Wire ─────────────────────────────────────────────────────────────────

  private wire(): void {
    // Note selection
    this.el.querySelectorAll<HTMLElement>('[data-note-id]').forEach(item => {
      item.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).closest('.note-item__actions')) return
        this.saveNow()
        this.activeNoteId = item.dataset.noteId!
        notesModule.setActiveNote(this.activeNoteId)
        this.render()
      })
      item.addEventListener('dragstart', () => { this.dragNoteId = item.dataset.noteId! })
      item.addEventListener('dragend',   () => { this.dragNoteId = null })
    })

    // Note: expand to focus mode
    this.el.querySelectorAll<HTMLButtonElement>('[data-expand]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation()
        this.saveNow()
        this.activeNoteId = btn.dataset.expand!
        notesModule.setActiveNote(this.activeNoteId)
        this.focusMode = true
        this.render()
      })
    })

    // Note: delete from tree
    this.el.querySelectorAll<HTMLButtonElement>('[data-del-note]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation()
        const id = btn.dataset.delNote!
        notesModule.deleteNote(id)
        if (this.activeNoteId === id) {
          const remaining = notesModule.getAllNotes()
          this.activeNoteId = remaining[0]?.id ?? null
          if (this.activeNoteId) notesModule.setActiveNote(this.activeNoteId)
          this.focusMode = false
        }
        this.render()
      })
    })

    // Folder: collapse toggle
    this.el.querySelectorAll<HTMLElement>('[data-toggle-folder]').forEach(header => {
      header.addEventListener('click', (e) => {
        const target = e.target as HTMLElement
        if (target.closest('.folder-header__name') || target.closest('.folder-header__actions')) return
        const folderId      = header.dataset.toggleFolder!
        const isNowCollapsed = toggleCollapsed(folderId)
        const zone   = this.el.querySelector<HTMLElement>(`[data-folder-target="${folderId}"]`)
        const chevron = header.querySelector('.folder-chevron')
        zone?.classList.toggle('folder-notes--collapsed', isNowCollapsed)
        chevron?.classList.toggle('folder-chevron--collapsed', isNowCollapsed)
        header.setAttribute('aria-expanded', String(!isNowCollapsed))
      })
    })

    // Folder: rename on double-click
    this.el.querySelectorAll<HTMLElement>('[data-folder-name]').forEach(nameEl => {
      nameEl.addEventListener('dblclick', () => {
        nameEl.contentEditable = 'true'; nameEl.focus(); this.selectAll(nameEl)
      })
      nameEl.addEventListener('blur', () => {
        nameEl.contentEditable = 'false'
        notesModule.renameFolder(nameEl.dataset.folderName!, nameEl.textContent?.trim() || 'Folder')
      })
      nameEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); (nameEl as HTMLElement).blur() } })
    })

    // Folder: delete
    this.el.querySelectorAll<HTMLButtonElement>('[data-del-folder]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation()
        notesModule.deleteFolder(btn.dataset.delFolder!)
        this.render()
      })
    })

    // Folder: add note inside
    this.el.querySelectorAll<HTMLButtonElement>('.folder-add-note').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation()
        const note = notesModule.createNote(btn.dataset.folderId!)
        this.saveNow()
        this.activeNoteId = note.id
        this.render()
      })
    })

    // Drop onto folder
    this.el.querySelectorAll<HTMLElement>('[data-folder-target]').forEach(zone => {
      zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('folder-notes--drag-over') })
      zone.addEventListener('dragleave', () => zone.classList.remove('folder-notes--drag-over'))
      zone.addEventListener('drop', () => {
        zone.classList.remove('folder-notes--drag-over')
        if (!this.dragNoteId) return
        notesModule.moveNote(this.dragNoteId, zone.dataset.folderTarget || null)
        this.render()
      })
    })

    // Tree: new note at root
    this.el.querySelector('#new-note-btn')?.addEventListener('click', () => {
      this.saveNow()
      const note = notesModule.createNote(null)
      this.activeNoteId = note.id
      // keep focusMode as-is — new note doesn't change focus state
      this.render()
    })

    // Tree: new folder
    this.el.querySelector('#new-folder-btn')?.addEventListener('click', () => {
      const folder = notesModule.createFolder()
      this.render()
      const nameEl = this.el.querySelector<HTMLElement>(`[data-folder-name="${folder.id}"]`)
      if (nameEl) { nameEl.contentEditable = 'true'; nameEl.focus(); this.selectAll(nameEl) }
    })

    // Editor: expand to focus mode button
    this.el.querySelector('#expand-note')?.addEventListener('click', () => {
      this.focusMode = true
      this.render()
    })

    // Editor: back from focus mode
    this.el.querySelector('#back-from-focus')?.addEventListener('click', () => {
      this.focusMode = false
      this.render()
    })

    // Editor: auto-save + word count
    const editor    = this.el.querySelector<HTMLDivElement>('#notes-editor')
    const titleInput = this.el.querySelector<HTMLInputElement>('#note-title')

    editor?.addEventListener('input', () => {
      this.scheduleSave()
      this.updateWordCount()
      this.updateSaveStatus('Saving…')
    })

    titleInput?.addEventListener('input', () => {
      if (!this.activeNoteId) return
      notesModule.updateNote(this.activeNoteId, { title: titleInput.value })
      const sideLabel = this.el.querySelector<HTMLElement>(`[data-note-id="${this.activeNoteId}"] .note-item__title`)
      if (sideLabel) sideLabel.textContent = titleInput.value || 'Untitled'
    })

    // Editor actions
    this.el.querySelector('#copy-note')?.addEventListener('click', async () => {
      this.saveNow()
      await notesModule.copyNote(this.activeNoteId!)
      toastManager.success('Copied to clipboard.')
    })

    this.el.querySelector('#export-note')?.addEventListener('click', () => {
      this.saveNow()
      notesModule.exportNote(this.activeNoteId!)
      toastManager.success('Downloaded as .txt')
    })

    this.el.querySelector('#delete-note')?.addEventListener('click', () => {
      if (!this.activeNoteId) return
      notesModule.deleteNote(this.activeNoteId)
      const remaining = notesModule.getAllNotes()
      this.activeNoteId = remaining[0]?.id ?? null
      if (this.activeNoteId) notesModule.setActiveNote(this.activeNoteId)
      this.focusMode = false
      this.render()
    })
  }

  // ─── Auto-save ────────────────────────────────────────────────────────────

  private scheduleSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer)
    this.saveTimer = setTimeout(() => this.saveNow(), 1500)
  }

  private saveNow(): void {
    if (!this.activeNoteId) return
    const editor = this.el.querySelector<HTMLDivElement>('#notes-editor')
    if (!editor) return
    notesModule.updateNote(this.activeNoteId, { content_html: editor.innerHTML })
    this.updateSaveStatus('Saved')
  }

  private updateSaveStatus(msg: string): void {
    const el = this.el.querySelector('#notes-save-status')
    if (el) el.textContent = msg
  }

  private updateWordCount(): void {
    const editor = this.el.querySelector<HTMLDivElement>('#notes-editor')
    const el     = this.el.querySelector('#notes-word-count')
    if (!editor || !el) return
    const text  = editor.innerText.trim()
    const words = text ? text.split(/\s+/).length : 0
    el.textContent = `${text.length.toLocaleString()} chars · ${words} words`
  }

  private selectAll(el: HTMLElement): void {
    const range = document.createRange()
    range.selectNodeContents(el)
    const sel = window.getSelection()
    sel?.removeAllRanges()
    sel?.addRange(range)
  }
}
