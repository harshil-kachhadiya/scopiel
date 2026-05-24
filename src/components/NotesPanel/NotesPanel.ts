import { notesModule } from '@/modules/notes'
import { toastManager } from '@/utils/ToastManager'
import type { Note, NoteFolder } from '@/modules/notes'

const KEY_COLLAPSED = 'scopiel_collapsed_folders'

function getCollapsed(): Set<string> {
  return new Set(JSON.parse(localStorage.getItem(KEY_COLLAPSED) ?? '[]') as string[])
}
function toggleCollapsed(id: string): boolean {
  const set = getCollapsed()
  if (set.has(id)) set.delete(id); else set.add(id)
  localStorage.setItem(KEY_COLLAPSED, JSON.stringify([...set]))
  return set.has(id)
}

export class NotesPanel {
  private readonly el:    HTMLElement
  private activeNoteId:   string | null = null
  private saveTimer:      ReturnType<typeof setTimeout> | null = null
  private dragNoteId:     string | null = null

  constructor() {
    this.el = document.createElement('div')
    this.el.className = 'notes-panel-v2'
    this.activeNoteId = notesModule.getActiveNoteId()
    this.render()
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }
  getElement(): HTMLElement        { return this.el }

  // ─── Main render ─────────────────────────────────────────────────────────

  private render(): void {
    const folders = notesModule.getFolders()
    const allNotes = notesModule.getAllNotes()
    const rootNotes = notesModule.getNotesInFolder(null)

    if (!this.activeNoteId || !notesModule.getNoteById(this.activeNoteId)) {
      this.activeNoteId = allNotes[0]?.id ?? null
    }

    const activeNote = this.activeNoteId ? notesModule.getNoteById(this.activeNoteId) : null

    this.el.innerHTML = `
      <div class="notes-layout">

        <!-- TOP: Editor (fixed height) -->
        <div class="notes-editor-pane">
          ${activeNote
            ? `
              <div class="notes-editor-header">
                <input class="notes-title-input" id="note-title" type="text"
                       value="${activeNote.title.replace(/"/g, '&quot;')}"
                       placeholder="Untitled" aria-label="Note title" />
                <div style="display:flex;gap:var(--space-1)">
                  <button class="btn btn--icon" id="copy-note" data-tooltip="Copy text" aria-label="Copy">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                  </button>
                  <button class="btn btn--icon" id="export-note" data-tooltip="Export .txt" aria-label="Export">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                  </button>
                  <button class="btn btn--icon" id="delete-note" data-tooltip="Delete note" aria-label="Delete" style="color:var(--color-error)">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg>
                  </button>
                </div>
              </div>
              <div
                class="notes-rich-editor"
                id="notes-editor"
                contenteditable="true"
                spellcheck="true"
                data-placeholder="Paste or write here…&#10;&#10;Formatting from ChatGPT/web is preserved automatically."
                aria-label="Note content"
                aria-multiline="true"
              >${activeNote.content_html}</div>
              <div class="notes-editor-footer">
                <span id="notes-word-count" class="notes-word-count"></span>
                <span id="notes-save-status" class="notes-save-status">Saved</span>
              </div>
            `
            : `<div class="empty-state"><div class="empty-state__icon">📝</div>Create your first note.</div>`
          }
        </div>

        <!-- BOTTOM: Folder + file tree -->
        <aside class="notes-sidebar">
          <div class="notes-sidebar__header">
            <span class="notes-sidebar__title">Files</span>
            <div style="display:flex;gap:var(--space-1)">
              <button class="btn btn--icon" id="new-note-btn" data-tooltip="New note" aria-label="New note">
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

  // ─── Tree items ──────────────────────────────────────────────────────────

  private noteItem(note: Note, indent = false): string {
    const active = note.id === this.activeNoteId
    return `
      <div class="note-item ${active ? 'note-item--active' : ''} ${indent ? 'note-item--indent' : ''}"
           data-note-id="${note.id}" draggable="true"
           role="button" tabindex="0" aria-label="${note.title}">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
             aria-hidden="true" style="flex-shrink:0;opacity:.5">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
          <polyline points="14 2 14 8 20 8"/>
        </svg>
        <span class="note-item__title">${note.title || 'Untitled'}</span>
        <!-- Focus / expand button — visible on hover -->
        <button class="note-focus-btn btn btn--icon" data-focus-note="${note.id}"
                aria-label="Open note in focus view" data-tooltip="Focus view"
                style="opacity:0;flex-shrink:0;padding:2px">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor"
               stroke-width="2" aria-hidden="true">
            <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>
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
        <div class="folder-header folder-header--toggle" data-toggle-folder="${folder.id}"
             aria-expanded="${!collapsed}">
          <!-- Collapse chevron -->
          <svg class="folder-chevron ${collapsed ? 'folder-chevron--collapsed' : ''}"
               width="10" height="10" viewBox="0 0 24 24" fill="none"
               stroke="currentColor" stroke-width="2.5" aria-hidden="true">
            <polyline points="6 9 12 15 18 9"/>
          </svg>
          <span class="folder-header__icon">${folder.icon}</span>
          <span class="folder-header__name" contenteditable="false"
                data-folder-name="${folder.id}">${folder.name}</span>
          <button class="btn btn--icon folder-add-note" data-folder-id="${folder.id}"
                  aria-label="New note in ${folder.name}" data-tooltip="New note here"
                  style="opacity:0;margin-left:auto;flex-shrink:0">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                 stroke-width="2.5" aria-hidden="true">
              <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
            </svg>
          </button>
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

  // ─── Wire events ─────────────────────────────────────────────────────────

  private wire(): void {
    // ── Note item: select + drag + hover (show focus btn) ──────────────────
    this.el.querySelectorAll<HTMLElement>('[data-note-id]').forEach(item => {
      const focusBtn = item.querySelector<HTMLButtonElement>('.note-focus-btn')

      item.addEventListener('click', (e) => {
        // Don't select if focus button was clicked
        if ((e.target as HTMLElement).closest('.note-focus-btn')) return
        this.saveNow()
        this.activeNoteId = item.dataset.noteId!
        notesModule.setActiveNote(this.activeNoteId)
        this.render()
      })

      item.addEventListener('mouseenter', () => { if (focusBtn) focusBtn.style.opacity = '1' })
      item.addEventListener('mouseleave', () => { if (focusBtn) focusBtn.style.opacity = '0' })

      // Drag note
      item.addEventListener('dragstart', () => { this.dragNoteId = item.dataset.noteId! })
      item.addEventListener('dragend',   () => { this.dragNoteId = null })
    })

    // ── Focus view button ─────────────────────────────────────────────────
    this.el.querySelectorAll<HTMLButtonElement>('[data-focus-note]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation()
        const note = notesModule.getNoteById(btn.dataset.focusNote!)
        if (note) this.openFocusCard(note)
      })
    })

    // ── Folder collapse toggle ────────────────────────────────────────────
    this.el.querySelectorAll<HTMLElement>('[data-toggle-folder]').forEach(header => {
      header.addEventListener('click', (e) => {
        // Don't trigger if clicking folder-name (editable) or add button
        const target = e.target as HTMLElement
        if (target.closest('.folder-header__name') || target.closest('.folder-add-note')) return

        const folderId   = header.dataset.toggleFolder!
        const isNowCollapsed = toggleCollapsed(folderId)
        const notesZone  = this.el.querySelector<HTMLElement>(`[data-folder-target="${folderId}"]`)
        const chevron    = header.querySelector('.folder-chevron')

        if (notesZone)  notesZone.classList.toggle('folder-notes--collapsed', isNowCollapsed)
        if (chevron)    chevron.classList.toggle('folder-chevron--collapsed', isNowCollapsed)
        header.setAttribute('aria-expanded', String(!isNowCollapsed))
      })
    })

    // Drop on folder
    this.el.querySelectorAll<HTMLElement>('[data-folder-target]').forEach(zone => {
      zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('folder-notes--drag-over') })
      zone.addEventListener('dragleave', () => zone.classList.remove('folder-notes--drag-over'))
      zone.addEventListener('drop', () => {
        zone.classList.remove('folder-notes--drag-over')
        if (!this.dragNoteId) return
        const folderId = zone.dataset.folderTarget!
        notesModule.moveNote(this.dragNoteId, folderId || null)
        this.render()
      })
    })

    // New note
    this.el.querySelector('#new-note-btn')?.addEventListener('click', () => {
      const note = notesModule.createNote(null)
      this.activeNoteId = note.id
      this.render()
    })

    // New folder
    this.el.querySelector('#new-folder-btn')?.addEventListener('click', () => {
      const folder = notesModule.createFolder()
      this.render()
      // Focus folder name for immediate rename
      const nameEl = this.el.querySelector<HTMLElement>(`[data-folder-name="${folder.id}"]`)
      if (nameEl) { nameEl.contentEditable = 'true'; nameEl.focus(); this.selectAll(nameEl) }
    })

    // Folder add-note buttons
    this.el.querySelectorAll<HTMLButtonElement>('.folder-add-note').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation()
        const note = notesModule.createNote(btn.dataset.folderId!)
        this.activeNoteId = note.id
        this.render()
      })
    })

    // Show folder add button on hover
    this.el.querySelectorAll<HTMLElement>('.folder-header').forEach(header => {
      const btn = header.querySelector<HTMLButtonElement>('.folder-add-note')
      header.addEventListener('mouseenter', () => { if (btn) btn.style.opacity = '1' })
      header.addEventListener('mouseleave', () => { if (btn) btn.style.opacity = '0' })
    })

    // Folder rename on double-click
    this.el.querySelectorAll<HTMLElement>('[data-folder-name]').forEach(nameEl => {
      nameEl.addEventListener('dblclick', () => {
        nameEl.contentEditable = 'true'
        nameEl.focus()
        this.selectAll(nameEl)
      })
      nameEl.addEventListener('blur', () => {
        nameEl.contentEditable = 'false'
        const folderId = nameEl.dataset.folderName!
        notesModule.renameFolder(folderId, nameEl.textContent?.trim() || 'Folder')
      })
      nameEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); (nameEl as HTMLElement).blur() }
      })
    })

    // Editor
    const editor    = this.el.querySelector<HTMLDivElement>('#notes-editor')
    const titleInput = this.el.querySelector<HTMLInputElement>('#note-title')

    if (editor && this.activeNoteId) {
      // Auto-save on input
      editor.addEventListener('input', () => {
        this.scheduleSave()
        this.updateWordCount()
        this.updateSaveStatus('Saving…')
      })

      // Paste: allow rich text (do NOT preventDefault — browser handles rich paste natively)
      // This preserves font, color, bold, italic from clipboard automatically

      editor.addEventListener('focus', () => {
        // If placeholder showing, ensure cursor works
      })
    }

    if (titleInput && this.activeNoteId) {
      titleInput.addEventListener('input', () => {
        notesModule.updateNote(this.activeNoteId!, { title: titleInput.value })
        // Update sidebar label without full re-render
        const sidebarItem = this.el.querySelector<HTMLElement>(`[data-note-id="${this.activeNoteId}"] .note-item__title`)
        if (sidebarItem) sidebarItem.textContent = titleInput.value || 'Untitled'
      })
    }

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
    el.textContent = `${text.length} chars · ${words} words`
  }

  private selectAll(el: HTMLElement): void {
    const range = document.createRange()
    range.selectNodeContents(el)
    const sel = window.getSelection()
    sel?.removeAllRanges()
    sel?.addRange(range)
  }

  // ─── Focus card (full-screen note view) ──────────────────────────────────

  private openFocusCard(note: Note): void {
    document.querySelector('.note-focus-overlay')?.remove()

    const overlay = document.createElement('div')
    overlay.className = 'note-focus-overlay'
    overlay.setAttribute('role', 'dialog')
    overlay.setAttribute('aria-modal', 'true')
    overlay.setAttribute('aria-label', note.title)

    overlay.innerHTML = `
      <div class="note-focus-card">
        <div class="note-focus-card__header">
          <h2 class="note-focus-card__title">${note.title || 'Untitled'}</h2>
          <div style="display:flex;gap:var(--space-2);align-items:center">
            <span class="note-focus-card__meta">
              ${new Date(note.updated_at).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' })}
            </span>
            <button class="btn btn--icon note-focus-card__export" aria-label="Export" data-tooltip="Export .txt">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                <polyline points="7 10 12 15 17 10"/>
                <line x1="12" y1="15" x2="12" y2="3"/>
              </svg>
            </button>
            <button class="btn btn--icon note-focus-card__close" aria-label="Close focus view">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
              </svg>
            </button>
          </div>
        </div>
        <div class="note-focus-card__divider"></div>
        <div class="note-focus-card__body">${note.content_html || '<p style="color:var(--color-text-muted);font-style:italic">This note is empty.</p>'}</div>
      </div>
    `

    document.body.appendChild(overlay)
    requestAnimationFrame(() => overlay.classList.add('note-focus-overlay--visible'))

    const close = () => {
      overlay.classList.remove('note-focus-overlay--visible')
      overlay.addEventListener('transitionend', () => overlay.remove(), { once: true })
    }

    overlay.querySelector('.note-focus-card__close')?.addEventListener('click', close)
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close() })
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close() }, { once: true })

    overlay.querySelector('.note-focus-card__export')?.addEventListener('click', () => {
      notesModule.exportNote(note.id)
      toastManager.success('Downloaded as .txt')
    })
  }
}
