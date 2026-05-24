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

export class NotesPanel {
  private readonly el:  HTMLElement
  private dragNoteId:   string | null = null
  private activeCard:   NoteCard | null = null

  constructor() {
    this.el = document.createElement('div')
    this.el.className = 'notes-panel-v2'
    this.render()
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }
  getElement(): HTMLElement        { return this.el }

  // ─── Render sidebar (always visible) ─────────────────────────────────────

  private render(): void {
    const folders   = notesModule.getFolders()
    const rootNotes = notesModule.getNotesInFolder(null)

    this.el.innerHTML = `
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
              ? `<div class="notes-empty-state"><p>No notes yet.</p><p style="font-size:10px;opacity:.6">Click + to create one.</p></div>`
              : ''
            }
            ${rootNotes.map(n => this.noteRow(n)).join('')}
            ${folders.map(f => this.folderSection(f)).join('')}
          </div>

        </aside>
      </div>
    `

    this.wire()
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
                    aria-label="Add note" data-tooltip="New note here" style="padding:2px">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none"
                   stroke="currentColor" stroke-width="2.5" aria-hidden="true">
                <line x1="12" y1="5" x2="12" y2="19"/>
                <line x1="5" y1="12" x2="19" y2="12"/>
              </svg>
            </button>
            <button class="btn btn--icon" data-del-folder="${folder.id}"
                    aria-label="Delete folder" data-tooltip="Delete folder" style="padding:2px">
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

  // ─── Wire sidebar interactions ────────────────────────────────────────────

  private wire(): void {
    // Click note → open as card (sidebar stays visible)
    this.el.querySelectorAll<HTMLElement>('[data-open-note]').forEach(row => {
      row.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).closest('[data-del-note]')) return
        const note = notesModule.getNoteById(row.dataset.openNote!)
        if (note) this.openNoteCard(note)
      })
      const del = row.querySelector<HTMLButtonElement>('[data-del-note]')
      row.addEventListener('mouseenter', () => { if (del) del.style.opacity = '1' })
      row.addEventListener('mouseleave', () => { if (del) del.style.opacity = '0' })
      row.addEventListener('dragstart', () => { this.dragNoteId = row.dataset.noteId! })
      row.addEventListener('dragend',   () => { this.dragNoteId = null })
    })

    // Delete note
    this.el.querySelectorAll<HTMLButtonElement>('[data-del-note]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation()
        notesModule.deleteNote(btn.dataset.delNote!)
        this.render()
      })
    })

    // Folder: collapse/expand only
    this.el.querySelectorAll<HTMLElement>('[data-toggle-folder]').forEach(row => {
      row.addEventListener('click', (e) => {
        const t = e.target as HTMLElement
        if (t.closest('[data-folder-name]') || t.closest('.folder-row__actions')) return
        const id            = row.dataset.toggleFolder!
        const isNowCollapsed = toggleCollapsed(id)
        const zone   = this.el.querySelector<HTMLElement>(`[data-folder-target="${id}"]`)
        const chevron = row.querySelector('.folder-chevron')
        zone?.classList.toggle('folder-notes--collapsed', isNowCollapsed)
        chevron?.classList.toggle('folder-chevron--collapsed', isNowCollapsed)
        row.setAttribute('aria-expanded', String(!isNowCollapsed))
      })
    })

    // Folder: rename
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
        e.stopPropagation()
      })
    })

    // Folder: add note inside
    this.el.querySelectorAll<HTMLButtonElement>('[data-add-to-folder]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation()
        const note = notesModule.createNote(btn.dataset.addToFolder!)
        this.render()
        this.openNoteCard(note)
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

    // New note at root
    this.el.querySelector('#new-note-btn')?.addEventListener('click', () => {
      const note = notesModule.createNote(null)
      this.render()
      this.openNoteCard(note)
    })

    // New folder
    this.el.querySelector('#new-folder-btn')?.addEventListener('click', () => {
      const folder = notesModule.createFolder()
      this.render()
      const nameEl = this.el.querySelector<HTMLElement>(`[data-folder-name="${folder.id}"]`)
      if (nameEl) { nameEl.contentEditable = 'true'; nameEl.focus(); this.selectAll(nameEl) }
    })

    // Folder row hover actions
    this.el.querySelectorAll<HTMLElement>('.folder-row').forEach(row => {
      const actions = row.querySelector<HTMLElement>('.folder-row__actions')
      if (!actions) return
      row.addEventListener('mouseenter', () => (actions.style.opacity = '1'))
      row.addEventListener('mouseleave', () => (actions.style.opacity = '0'))
    })
  }

  // ─── Note card (floating, sidebar stays visible) ──────────────────────────

  private openNoteCard(note: Note): void {
    // Immediately destroy previous card (no animation — user opened a new one)
    if (this.activeCard) {
      this.activeCard.destroy()
      this.activeCard = null
    }

    this.activeCard = new NoteCard(note, () => {
      this.activeCard = null
      this.render() // refresh sidebar title after card closes
    })
    this.activeCard.open()
  }

  private selectAll(el: HTMLElement): void {
    const range = document.createRange()
    range.selectNodeContents(el)
    const sel = window.getSelection()
    sel?.removeAllRanges()
    sel?.addRange(range)
  }
}

// ─── NoteCard — floating card, positioned beside the sidebar ─────────────────

class NoteCard {
  private readonly overlay: HTMLElement
  private readonly card:    HTMLElement
  private saveTimer:        ReturnType<typeof setTimeout> | null = null
  private note:             Note
  private readonly onClose: () => void

  constructor(note: Note, onClose: () => void) {
    this.note    = note
    this.onClose = onClose

    // Overlay only covers the area to the RIGHT of the notes drawer
    this.overlay = document.createElement('div')
    this.overlay.className = 'note-card-overlay'

    this.card = document.createElement('div')
    this.card.className = 'note-card'
    this.card.setAttribute('role', 'dialog')
    this.card.setAttribute('aria-label', note.title || 'Untitled')

    const folder = note.folder_id
      ? notesModule.getFolders().find(f => f.id === note.folder_id)
      : null

    this.card.innerHTML = `
      <div class="note-card__header">
        <div class="note-card__breadcrumb">
          ${folder ? `<span class="note-card__folder">${folder.icon} ${folder.name}</span><span style="color:var(--color-text-muted);margin:0 4px">›</span>` : ''}
          <input class="note-card__title" id="nc-title" type="text"
                 value="${note.title.replace(/"/g, '&quot;')}"
                 placeholder="Untitled" aria-label="Note title" />
        </div>
        <div style="display:flex;gap:var(--space-2);align-items:center">
          <button class="btn btn--icon" id="nc-copy"   data-tooltip="Copy text"   aria-label="Copy">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
          </button>
          <button class="btn btn--icon" id="nc-export" data-tooltip="Export .txt" aria-label="Export">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          </button>
          <button class="btn btn--icon" id="nc-delete" data-tooltip="Delete note" aria-label="Delete" style="color:var(--color-error)">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg>
          </button>
          <button class="btn btn--icon note-card__close-btn" id="nc-close" aria-label="Close note">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
      </div>

      <div
        class="note-card__editor notes-rich-editor"
        id="nc-editor"
        contenteditable="true"
        spellcheck="true"
        data-placeholder="Start writing… Paste from anywhere — formatting preserved."
        aria-label="Note content"
        aria-multiline="true"
      >${note.content_html}</div>

      <div class="note-card__footer">
        <span id="nc-wordcount"></span>
        <span id="nc-status">Saved</span>
      </div>
    `

    this.overlay.appendChild(this.card)
    this.wireCard()
  }

  open(): void {
    // Position overlay to the right of the notes drawer
    const drawer = document.getElementById('notes-drawer')
    const left   = drawer ? drawer.getBoundingClientRect().right : 360
    this.overlay.style.left = `${left}px`

    document.body.appendChild(this.overlay)
    requestAnimationFrame(() => {
      this.overlay.classList.add('note-card-overlay--visible')
      this.card.querySelector<HTMLDivElement>('#nc-editor')?.focus()
    })
    this.updateWordCount()

    // Click overlay backdrop → close (but NOT clicking the card itself)
    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.close()
    })

    document.addEventListener('keydown', this.escHandler)
  }

  close(): void {
    this.saveNow()
    this.overlay.classList.remove('note-card-overlay--visible')
    this.overlay.addEventListener('transitionend', () => {
      this.overlay.remove()
      document.removeEventListener('keydown', this.escHandler)
      this.onClose()
    }, { once: true })
  }

  // Instant destroy — used when a new card opens (no animation needed)
  destroy(): void {
    this.saveNow()
    this.overlay.remove()
    document.removeEventListener('keydown', this.escHandler)
  }

  private escHandler = (e: KeyboardEvent) => {
    if (e.key === 'Escape') this.close()
  }

  private wireCard(): void {
    const editor = this.card.querySelector<HTMLDivElement>('#nc-editor')!
    const title  = this.card.querySelector<HTMLInputElement>('#nc-title')!

    editor.addEventListener('input', () => {
      this.scheduleSave(); this.updateWordCount(); this.setStatus('Saving…')
    })

    title.addEventListener('input', () => {
      notesModule.updateNote(this.note.id, { title: title.value })
    })

    this.card.querySelector('#nc-close')?.addEventListener('click', () => this.close())

    this.card.querySelector('#nc-copy')?.addEventListener('click', async () => {
      this.saveNow()
      await notesModule.copyNote(this.note.id)
      toastManager.success('Copied.')
    })

    this.card.querySelector('#nc-export')?.addEventListener('click', () => {
      this.saveNow()
      notesModule.exportNote(this.note.id)
      toastManager.success('Downloaded as .txt')
    })

    this.card.querySelector('#nc-delete')?.addEventListener('click', () => {
      notesModule.deleteNote(this.note.id)
      this.onClose()
      this.overlay.remove()
      document.removeEventListener('keydown', this.escHandler)
    })
  }

  private scheduleSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer)
    this.saveTimer = setTimeout(() => this.saveNow(), 1500)
  }

  private saveNow(): void {
    const editor = this.card.querySelector<HTMLDivElement>('#nc-editor')
    if (editor) {
      notesModule.updateNote(this.note.id, { content_html: editor.innerHTML })
      this.setStatus('Saved')
    }
  }

  private setStatus(msg: string): void {
    const el = this.card.querySelector('#nc-status')
    if (el) el.textContent = msg
  }

  private updateWordCount(): void {
    const editor = this.card.querySelector<HTMLDivElement>('#nc-editor')
    const el     = this.card.querySelector('#nc-wordcount')
    if (!editor || !el) return
    const text  = editor.innerText.trim()
    const words = text ? text.split(/\s+/).length : 0
    el.textContent = `${text.length.toLocaleString()} chars · ${words} words`
  }
}
