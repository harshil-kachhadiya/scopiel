import { notesModule } from '@/modules/notes'
import { toastManager } from '@/utils/ToastManager'
import { icon } from '@/utils/icons'
import {
  ChevronLeft, ChevronDown, ChevronsDownUp, ChevronsUpDown, Plus, FolderPlus, Folder, FileText, Trash, Copy, Download, X, Check, Loader,
  Bold, Italic, Underline, List, ListOrdered, NotebookPen,
} from 'lucide'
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

          <div class="notes-sidebar__header panel-header">
            <button class="btn btn--icon drawer-back-btn" id="notes-back" aria-label="Close panel" data-tooltip="Close">${icon(ChevronLeft, 18)}</button>
            <span class="notes-sidebar__title panel-title">Notes</span>
            <div class="panel-header__actions">
              <button class="btn btn--icon" id="fold-all-btn" ${folders.length ? '' : 'hidden'}
                      data-tooltip="Collapse all" aria-label="Collapse all folders">${icon(ChevronsDownUp, 18)}</button>
              <button class="btn btn--icon" id="new-note-btn"
                      data-tooltip="New note" aria-label="New note">${icon(Plus, 18, { stroke: 2.25 })}</button>
              <button class="btn btn--icon" id="new-folder-btn"
                      data-tooltip="New folder" aria-label="New folder">${icon(FolderPlus, 18)}</button>
            </div>
          </div>

          <div class="notes-tree" id="notes-tree">
            ${rootNotes.length === 0 && folders.length === 0
              ? `<div class="empty-state notes-empty-state"><div class="empty-state__icon">${icon(NotebookPen, 28)}</div><p>No notes yet. Capture your first thought.</p><button class="btn btn--ghost" id="empty-new-note">${icon(Plus, 16)} New note</button></div>`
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
        <span class="note-row__icon">${icon(FileText, 16)}</span>
        <span class="note-row__title">${note.title || 'Untitled'}</span>
        <button class="btn btn--icon note-row__del" data-del-note="${note.id}"
                aria-label="Delete note" data-tooltip="Delete note">${icon(Trash, 14)}</button>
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
          <span class="folder-chevron ${collapsed ? 'folder-chevron--collapsed' : ''}">${icon(ChevronDown, 14)}</span>
          <span class="folder-row__icon">${icon(Folder, 16)}</span>
          <span class="folder-row__name" contenteditable="false"
                data-folder-name="${folder.id}">${folder.name}</span>
          <div class="folder-row__actions">
            <button class="btn btn--icon" data-add-to-folder="${folder.id}"
                    aria-label="Add note" data-tooltip="New note here">${icon(Plus, 14, { stroke: 2.25 })}</button>
            <button class="btn btn--icon" data-del-folder="${folder.id}"
                    aria-label="Delete folder" data-tooltip="Delete folder">${icon(Trash, 14)}</button>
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
      row.addEventListener('keydown', (e) => {
        if ((e.key === 'Enter' || e.key === ' ') && e.target === row) { e.preventDefault(); row.click() }
      })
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

    // Collapse all / Expand all
    const foldBtn = this.el.querySelector<HTMLButtonElement>('#fold-all-btn')
    const rows    = () => [...this.el.querySelectorAll<HTMLElement>('[data-toggle-folder]')]
    const syncFoldBtn = () => {
      if (!foldBtn) return
      const allCollapsed = rows().length > 0 && rows().every(r => r.getAttribute('aria-expanded') === 'false')
      foldBtn.innerHTML = icon(allCollapsed ? ChevronsUpDown : ChevronsDownUp, 18)
      foldBtn.dataset.tooltip = allCollapsed ? 'Expand all' : 'Collapse all'
      foldBtn.setAttribute('aria-label', allCollapsed ? 'Expand all folders' : 'Collapse all folders')
    }
    foldBtn?.addEventListener('click', () => {
      const collapse = !(rows().length > 0 && rows().every(r => r.getAttribute('aria-expanded') === 'false'))
      const ids: string[] = []
      rows().forEach(row => {
        const id = row.dataset.toggleFolder!
        if (collapse) ids.push(id)
        this.el.querySelector<HTMLElement>(`[data-folder-target="${id}"]`)?.classList.toggle('folder-notes--collapsed', collapse)
        row.querySelector('.folder-chevron')?.classList.toggle('folder-chevron--collapsed', collapse)
        row.setAttribute('aria-expanded', String(!collapse))
      })
      localStorage.setItem(KEY_COLLAPSED, JSON.stringify(ids))
      syncFoldBtn()
    })
    // Keep the button in step when a single folder is toggled
    this.el.querySelectorAll<HTMLElement>('[data-toggle-folder]').forEach(row =>
      row.addEventListener('click', () => queueMicrotask(syncFoldBtn)))
    syncFoldBtn()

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

    // Back button + empty-state CTA
    this.el.querySelector('#notes-back')?.addEventListener('click', () => {
      const drawer = this.el.closest('.drawer') as HTMLElement | null
      if (!drawer) return
      drawer.classList.remove('drawer--open')
      drawer.hidden = true
    })
    this.el.querySelector('#empty-new-note')?.addEventListener('click', () => {
      this.el.querySelector<HTMLButtonElement>('#new-note-btn')?.click()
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
          ${folder ? `<span class="note-card__folder">${icon(Folder, 14)}<span>${folder.name}</span></span><span class="note-card__sep">/</span>` : ''}
          <input class="note-card__title" id="nc-title" type="text"
                 value="${note.title.replace(/"/g, '&quot;')}"
                 placeholder="Untitled" aria-label="Note title" />
        </div>
        <div class="note-card__actions">
          <button class="btn btn--icon" id="nc-copy"   data-tooltip="Copy text"   aria-label="Copy">${icon(Copy, 16)}</button>
          <button class="btn btn--icon" id="nc-export" data-tooltip="Export .txt" aria-label="Export">${icon(Download, 16)}</button>
          <button class="btn btn--icon note-card__delete" id="nc-delete" data-tooltip="Delete note" aria-label="Delete note">${icon(Trash, 16)}</button>
          <span class="note-card__divider" aria-hidden="true"></span>
          <button class="btn btn--icon note-card__close-btn" id="nc-close" aria-label="Close note" data-tooltip="Close">${icon(X, 18)}</button>
        </div>
      </div>

      <div class="note-toolbar" role="toolbar" aria-label="Formatting">
        <button type="button" class="note-tool" data-cmd="bold"                aria-label="Bold" data-tooltip="Bold">${icon(Bold, 16)}</button>
        <button type="button" class="note-tool" data-cmd="italic"              aria-label="Italic" data-tooltip="Italic">${icon(Italic, 16)}</button>
        <button type="button" class="note-tool" data-cmd="underline"           aria-label="Underline" data-tooltip="Underline">${icon(Underline, 16)}</button>
        <span class="note-card__divider" aria-hidden="true"></span>
        <button type="button" class="note-tool" data-cmd="insertUnorderedList" aria-label="Bulleted list" data-tooltip="Bulleted list">${icon(List, 16)}</button>
        <button type="button" class="note-tool" data-cmd="insertOrderedList"   aria-label="Numbered list" data-tooltip="Numbered list">${icon(ListOrdered, 16)}</button>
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
        <span id="nc-status" class="note-status note-status--saved">${icon(Check, 14, { stroke: 2.5 })}<span>Saved</span></span>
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

    this.card.querySelectorAll<HTMLButtonElement>('.note-tool').forEach(btn => {
      // mousedown + preventDefault keeps the editor selection intact
      btn.addEventListener('mousedown', (e) => e.preventDefault())
      btn.addEventListener('click', () => {
        editor.focus()
        document.execCommand(btn.dataset.cmd!)
        this.scheduleSave(); this.updateWordCount(); this.setStatus('Saving…')
      })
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
    const el = this.card.querySelector<HTMLElement>('#nc-status')
    if (!el) return
    const saving = msg !== 'Saved'
    el.className = `note-status ${saving ? 'note-status--saving' : 'note-status--saved'}`
    el.innerHTML = `${saving ? icon(Loader, 14) : icon(Check, 14, { stroke: 2.5 })}<span>${msg}</span>`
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
