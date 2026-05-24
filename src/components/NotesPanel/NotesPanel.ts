import { notesModule } from '@/modules/notes'
import { toastManager } from '@/utils/ToastManager'
import type { Note, NoteFolder } from '@/modules/notes'

// ─── Collapse state ───────────────────────────────────────────────────────────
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

// ─── Component ───────────────────────────────────────────────────────────────

type Mode = 'browse' | 'edit'

export class NotesPanel {
  private readonly el:  HTMLElement
  private activeNoteId: string | null = null
  private saveTimer:    ReturnType<typeof setTimeout> | null = null
  private dragNoteId:   string | null = null
  private mode:         Mode = 'browse'

  constructor() {
    this.el = document.createElement('div')
    this.el.className = 'notes-panel-v2'
    this.render()
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }
  getElement(): HTMLElement        { return this.el }

  // ─── Render ───────────────────────────────────────────────────────────────

  private render(): void {
    const folders   = notesModule.getFolders()
    const allNotes  = notesModule.getAllNotes()
    const rootNotes = notesModule.getNotesInFolder(null)

    // Validate active note still exists
    if (this.activeNoteId && !notesModule.getNoteById(this.activeNoteId)) {
      this.activeNoteId = null
      this.mode = 'browse'
    }

    this.el.innerHTML = this.mode === 'browse'
      ? this.renderBrowse(rootNotes, folders)
      : this.renderEdit()

    this.wire()
  }

  // ─── Browse mode (sidebar) ────────────────────────────────────────────────

  private renderBrowse(rootNotes: Note[], folders: NoteFolder[]): string {
    return `
      <div class="notes-layout notes-layout--browse">
        <aside class="notes-sidebar">

          <div class="notes-sidebar__header">
            <span class="notes-sidebar__title">Notes</span>
            <div style="display:flex;gap:2px">
              <button class="btn btn--icon" id="new-note-btn"
                      data-tooltip="New note" aria-label="New note">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none"
                     stroke="currentColor" stroke-width="2.5" aria-hidden="true">
                  <line x1="12" y1="5" x2="12" y2="19"/>
                  <line x1="5" y1="12" x2="19" y2="12"/>
                </svg>
              </button>
              <button class="btn btn--icon" id="new-folder-btn"
                      data-tooltip="New folder" aria-label="New folder">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none"
                     stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
                  <line x1="12" y1="11" x2="12" y2="17"/>
                  <line x1="9" y1="14" x2="15" y2="14"/>
                </svg>
              </button>
            </div>
          </div>

          <div class="notes-tree" id="notes-tree">
            ${rootNotes.length === 0 && folders.length === 0
              ? `<div class="notes-empty-state">
                   <p>No notes yet.</p>
                   <p style="font-size:10px;opacity:.6">Click + to create one.</p>
                 </div>`
              : ''
            }
            ${rootNotes.map(n => this.noteRow(n)).join('')}
            ${folders.map(f => this.folderSection(f)).join('')}
          </div>

        </aside>
      </div>
    `
  }

  // ─── Edit mode (full-height editor) ───────────────────────────────────────

  private renderEdit(): string {
    const note = this.activeNoteId ? notesModule.getNoteById(this.activeNoteId) : null
    if (!note) { this.mode = 'browse'; return this.renderBrowse(notesModule.getNotesInFolder(null), notesModule.getFolders()) }

    const folder = note.folder_id
      ? notesModule.getFolders().find(f => f.id === note.folder_id)
      : null

    return `
      <div class="notes-layout notes-layout--edit">
        <div class="notes-editor-pane">

          <div class="notes-editor-header">
            <button class="btn btn--icon notes-back-btn" id="back-btn"
                    data-tooltip="Back to notes" aria-label="Back to notes list">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
                   stroke="currentColor" stroke-width="2" aria-hidden="true">
                <polyline points="15 18 9 12 15 6"/>
              </svg>
            </button>

            <div class="notes-breadcrumb">
              ${folder ? `<span class="notes-bc-folder">${folder.icon} ${folder.name}</span><span class="notes-bc-sep">›</span>` : ''}
              <input class="notes-title-input" id="note-title" type="text"
                     value="${note.title.replace(/"/g, '&quot;')}"
                     placeholder="Untitled" aria-label="Note title" />
            </div>

            <div class="notes-actions">
              <button class="btn btn--icon" id="copy-note"
                      data-tooltip="Copy text" aria-label="Copy">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none"
                     stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <rect x="9" y="9" width="13" height="13" rx="2"/>
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
                </svg>
              </button>
              <button class="btn btn--icon" id="export-note"
                      data-tooltip="Export .txt" aria-label="Export">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none"
                     stroke="currentColor" stroke-width="2" aria-hidden="true">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                  <polyline points="7 10 12 15 17 10"/>
                  <line x1="12" y1="15" x2="12" y2="3"/>
                </svg>
              </button>
              <button class="btn btn--icon" id="delete-note"
                      data-tooltip="Delete note" aria-label="Delete"
                      style="color:var(--color-error)">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none"
                     stroke="currentColor" stroke-width="2" aria-hidden="true">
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
            data-placeholder="Start writing… Paste from anywhere — formatting preserved."
            aria-label="Note content"
            aria-multiline="true"
          >${note.content_html}</div>

          <div class="notes-editor-footer">
            <span id="notes-word-count" class="notes-word-count"></span>
            <span id="notes-save-status" class="notes-save-status">Saved</span>
          </div>

        </div>
      </div>
    `
  }

  // ─── Tree items ───────────────────────────────────────────────────────────

  private noteRow(note: Note, indent = false): string {
    return `
      <div class="note-row ${indent ? 'note-row--indent' : ''}"
           data-open-note="${note.id}" role="button" tabindex="0"
           draggable="true" data-note-id="${note.id}"
           aria-label="Open ${note.title || 'Untitled'}">
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none"
             stroke="currentColor" stroke-width="2" aria-hidden="true"
             style="flex-shrink:0;opacity:.4">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
          <polyline points="14 2 14 8 20 8"/>
        </svg>
        <span class="note-row__title">${note.title || 'Untitled'}</span>
        <button class="btn btn--icon note-row__del" data-del-note="${note.id}"
                aria-label="Delete" data-tooltip="Delete note"
                style="opacity:0;flex-shrink:0;padding:2px">
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none"
               stroke="currentColor" stroke-width="2.5" aria-hidden="true"
               style="color:var(--color-error)">
            <polyline points="3 6 5 6 21 6"/>
            <path d="M19 6l-1 14H6L5 6"/>
          </svg>
        </button>
      </div>
    `
  }

  private folderSection(folder: NoteFolder): string {
    const notes     = notesModule.getNotesInFolder(folder.id)
    const collapsed = getCollapsed().has(folder.id)
    return `
      <div class="folder-section" data-folder-id="${folder.id}">
        <div class="folder-row" data-toggle-folder="${folder.id}"
             aria-expanded="${!collapsed}" role="button" tabindex="0">
          <svg class="folder-chevron ${collapsed ? 'folder-chevron--collapsed' : ''}"
               width="10" height="10" viewBox="0 0 24 24" fill="none"
               stroke="currentColor" stroke-width="2.5" aria-hidden="true">
            <polyline points="6 9 12 15 18 9"/>
          </svg>
          <span class="folder-row__icon">${folder.icon}</span>
          <span class="folder-row__name" contenteditable="false"
                data-folder-name="${folder.id}">${folder.name}</span>
          <div class="folder-row__actions">
            <button class="btn btn--icon" data-add-to-folder="${folder.id}"
                    aria-label="Add note" data-tooltip="New note here"
                    style="padding:2px">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none"
                   stroke="currentColor" stroke-width="2.5" aria-hidden="true">
                <line x1="12" y1="5" x2="12" y2="19"/>
                <line x1="5" y1="12" x2="19" y2="12"/>
              </svg>
            </button>
            <button class="btn btn--icon" data-del-folder="${folder.id}"
                    aria-label="Delete folder" data-tooltip="Delete folder"
                    style="padding:2px">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none"
                   stroke="currentColor" stroke-width="2.5" aria-hidden="true"
                   style="color:var(--color-error)">
                <polyline points="3 6 5 6 21 6"/>
                <path d="M19 6l-1 14H6L5 6"/>
              </svg>
            </button>
          </div>
        </div>
        <div class="folder-notes ${collapsed ? 'folder-notes--collapsed' : ''}"
             data-folder-target="${folder.id}">
          ${notes.map(n => this.noteRow(n, true)).join('')}
          ${notes.length === 0
            ? `<div class="folder-empty" data-folder-target="${folder.id}">Empty</div>`
            : ''}
        </div>
      </div>
    `
  }

  // ─── Wire ─────────────────────────────────────────────────────────────────

  private wire(): void {
    if (this.mode === 'browse') this.wireBrowse()
    else                        this.wireEdit()
  }

  private wireBrowse(): void {
    // Open note → switch to edit mode
    this.el.querySelectorAll<HTMLElement>('[data-open-note]').forEach(row => {
      row.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).closest('[data-del-note]')) return
        this.activeNoteId = row.dataset.openNote!
        notesModule.setActiveNote(this.activeNoteId)
        this.mode = 'edit'
        this.render()
      })

      // Show/hide delete button on hover
      const del = row.querySelector<HTMLButtonElement>('[data-del-note]')
      row.addEventListener('mouseenter', () => { if (del) del.style.opacity = '1' })
      row.addEventListener('mouseleave', () => { if (del) del.style.opacity = '0' })

      // Drag for folder drop
      row.addEventListener('dragstart', () => { this.dragNoteId = row.dataset.noteId! })
      row.addEventListener('dragend',   () => { this.dragNoteId = null })
    })

    // Delete note from sidebar
    this.el.querySelectorAll<HTMLButtonElement>('[data-del-note]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation()
        notesModule.deleteNote(btn.dataset.delNote!)
        this.render()
      })
    })

    // Folder: collapse / expand only — no navigation
    this.el.querySelectorAll<HTMLElement>('[data-toggle-folder]').forEach(row => {
      row.addEventListener('click', (e) => {
        const target = e.target as HTMLElement
        // Only collapse/expand — never navigate
        if (target.closest('[data-folder-name]') || target.closest('.folder-row__actions')) return
        const id            = row.dataset.toggleFolder!
        const isNowCollapsed = toggleCollapsed(id)
        const zone   = this.el.querySelector<HTMLElement>(`[data-folder-target="${id}"]`)
        const chevron = row.querySelector('.folder-chevron')
        zone?.classList.toggle('folder-notes--collapsed', isNowCollapsed)
        chevron?.classList.toggle('folder-chevron--collapsed', isNowCollapsed)
        row.setAttribute('aria-expanded', String(!isNowCollapsed))
      })
    })

    // Folder: rename inline
    this.el.querySelectorAll<HTMLElement>('[data-folder-name]').forEach(name => {
      name.addEventListener('dblclick', () => {
        name.contentEditable = 'true'; name.focus(); this.selectAll(name)
      })
      name.addEventListener('blur', () => {
        name.contentEditable = 'false'
        notesModule.renameFolder(name.dataset.folderName!, name.textContent?.trim() || 'Folder')
      })
      name.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); (name as HTMLElement).blur() }
        e.stopPropagation() // don't let rename keystrokes close the drawer
      })
    })

    // Folder: add note inside
    this.el.querySelectorAll<HTMLButtonElement>('[data-add-to-folder]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation()
        const note = notesModule.createNote(btn.dataset.addToFolder!)
        this.activeNoteId = note.id
        this.mode = 'edit'
        this.render()
      })
    })

    // Folder: delete
    this.el.querySelectorAll<HTMLButtonElement>('[data-del-folder]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation()
        notesModule.deleteFolder(btn.dataset.delFolder!)
        this.render()
      })
    })

    // Drop onto folder zone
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

    // New note at root
    this.el.querySelector('#new-note-btn')?.addEventListener('click', () => {
      const note = notesModule.createNote(null)
      this.activeNoteId = note.id
      this.mode = 'edit'
      this.render()
    })

    // New folder
    this.el.querySelector('#new-folder-btn')?.addEventListener('click', () => {
      const folder = notesModule.createFolder()
      this.render()
      const nameEl = this.el.querySelector<HTMLElement>(`[data-folder-name="${folder.id}"]`)
      if (nameEl) { nameEl.contentEditable = 'true'; nameEl.focus(); this.selectAll(nameEl) }
    })

    // Folder row: show/hide actions on hover
    this.el.querySelectorAll<HTMLElement>('.folder-row').forEach(row => {
      const actions = row.querySelector<HTMLElement>('.folder-row__actions')
      if (!actions) return
      row.addEventListener('mouseenter', () => (actions.style.opacity = '1'))
      row.addEventListener('mouseleave', () => (actions.style.opacity = '0'))
    })
  }

  private wireEdit(): void {
    // ← Back to browse mode (drawer stays open)
    this.el.querySelector('#back-btn')?.addEventListener('click', () => {
      this.saveNow()
      this.mode = 'browse'
      this.render()
    })

    const editor     = this.el.querySelector<HTMLDivElement>('#notes-editor')
    const titleInput = this.el.querySelector<HTMLInputElement>('#note-title')

    // Auto-save
    editor?.addEventListener('input', () => {
      this.scheduleSave()
      this.updateWordCount()
      this.updateSaveStatus('Saving…')
    })

    titleInput?.addEventListener('input', () => {
      if (!this.activeNoteId) return
      notesModule.updateNote(this.activeNoteId, { title: titleInput.value })
    })

    this.el.querySelector('#copy-note')?.addEventListener('click', async () => {
      this.saveNow()
      await notesModule.copyNote(this.activeNoteId!)
      toastManager.success('Copied.')
    })

    this.el.querySelector('#export-note')?.addEventListener('click', () => {
      this.saveNow()
      notesModule.exportNote(this.activeNoteId!)
      toastManager.success('Downloaded as .txt')
    })

    this.el.querySelector('#delete-note')?.addEventListener('click', () => {
      if (!this.activeNoteId) return
      notesModule.deleteNote(this.activeNoteId)
      this.activeNoteId = null
      this.mode = 'browse'
      this.render()
    })

    if (this.activeNoteId) this.updateWordCount()
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────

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
