import { notesModule, MAX_PINNED } from '@/modules/notes'
import { toastManager } from '@/utils/ToastManager'
import { noteColorByCode, NOTE_COLORS } from '@/modules/noteColors'
import type { NoteColor } from '@/modules/noteColors'
import { icon } from '@/utils/icons'
import {
  ChevronLeft, ChevronDown, ChevronsDownUp, ChevronsUpDown, Plus, FolderPlus, Folder, FileText, Trash, Copy, Download, X, Check, Loader,
  Bold, Italic, Underline, List, ListOrdered, NotebookPen,
  Maximize2, Minimize2, Strikethrough, Highlighter, Palette, Link as LinkIcon, Eraser,
  AlignLeft, AlignCenter, AlignRight, FileCode, Pin, PinOff,
} from 'lucide'
import type { Note, NoteFolder } from '@/modules/notes'
import { linkify, openLinksInNewTab } from '@/utils/autolink'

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
    window.addEventListener('scopiel:open-note', (e) => {
      const n = notesModule.getNoteById((e as CustomEvent<string>).detail)
      if (n) this.openNoteCard(n)
    })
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
          <button class="btn btn--icon" id="nc-expand" data-tooltip="Full screen" aria-label="Toggle full screen">${icon(Maximize2, 16)}</button>
          <button class="btn btn--icon" id="nc-pin" data-tooltip="${notesModule.isPinned(note.id) ? 'Unpin from home screen' : 'Pin to home screen'}" aria-label="Pin to home screen" aria-pressed="${notesModule.isPinned(note.id)}">${icon(notesModule.isPinned(note.id) ? PinOff : Pin, 16)}</button>
          <button class="btn btn--icon" id="nc-copy"   data-tooltip="Copy text"   aria-label="Copy">${icon(Copy, 16)}</button>
          <button class="btn btn--icon" id="nc-export-html" data-tooltip="Export .html" aria-label="Export as HTML">${icon(FileCode, 16)}</button>
          <button class="btn btn--icon" id="nc-export" data-tooltip="Export .txt" aria-label="Export as text">${icon(Download, 16)}</button>
          <button class="btn btn--icon note-card__delete" id="nc-delete" data-tooltip="Delete note" aria-label="Delete note">${icon(Trash, 16)}</button>
          <span class="note-card__divider" aria-hidden="true"></span>
          <button class="btn btn--icon note-card__close-btn" id="nc-close" aria-label="Close note" data-tooltip="Close">${icon(X, 18)}</button>
        </div>
      </div>

      <div class="note-toolbar" role="toolbar" aria-label="Formatting">
        <select class="note-select" id="nc-block" aria-label="Text style" data-tooltip="Text style">
          <option value="P">Paragraph</option>
          <option value="H1">Heading 1</option>
          <option value="H2">Heading 2</option>
          <option value="H3">Heading 3</option>
          <option value="BLOCKQUOTE">Quote</option>
          <option value="PRE">Code</option>
        </select>
        <select class="note-select note-select--sm" id="nc-size" aria-label="Font size" data-tooltip="Font size">
          <option value="3">Normal</option>
          <option value="2">Small</option>
          <option value="4">Large</option>
          <option value="5">X-Large</option>
          <option value="6">Huge</option>
        </select>
        <span class="note-card__divider" aria-hidden="true"></span>
        <button type="button" class="note-tool" data-cmd="bold"          aria-label="Bold" data-tooltip="Bold">${icon(Bold, 16)}</button>
        <button type="button" class="note-tool" data-cmd="italic"        aria-label="Italic" data-tooltip="Italic">${icon(Italic, 16)}</button>
        <button type="button" class="note-tool" data-cmd="underline"     aria-label="Underline" data-tooltip="Underline">${icon(Underline, 16)}</button>
        <button type="button" class="note-tool" data-cmd="strikeThrough" aria-label="Strikethrough" data-tooltip="Strikethrough">${icon(Strikethrough, 16)}</button>
        <span class="note-card__divider" aria-hidden="true"></span>
        <button type="button" class="note-tool note-tool--color" id="nc-color" aria-label="Text colour" aria-haspopup="true" data-tooltip="Text colour  [Alt + letter]">${icon(Palette, 16)}<i class="note-tool__bar" id="nc-color-bar"></i></button>
        <button type="button" class="note-tool note-tool--color" id="nc-hilite" aria-label="Highlight" aria-haspopup="true" data-tooltip="Highlight  [Alt + Shift + letter]">${icon(Highlighter, 16)}<i class="note-tool__bar" id="nc-hilite-bar"></i></button>
        <span class="note-card__divider" aria-hidden="true"></span>
        <button type="button" class="note-tool" data-cmd="insertUnorderedList" aria-label="Bulleted list" data-tooltip="Bulleted list">${icon(List, 16)}</button>
        <button type="button" class="note-tool" data-cmd="insertOrderedList"   aria-label="Numbered list" data-tooltip="Numbered list">${icon(ListOrdered, 16)}</button>
        <span class="note-card__divider" aria-hidden="true"></span>
        <button type="button" class="note-tool" data-cmd="justifyLeft"   aria-label="Align left" data-tooltip="Align left">${icon(AlignLeft, 16)}</button>
        <button type="button" class="note-tool" data-cmd="justifyCenter" aria-label="Align centre" data-tooltip="Align centre">${icon(AlignCenter, 16)}</button>
        <button type="button" class="note-tool" data-cmd="justifyRight"  aria-label="Align right" data-tooltip="Align right">${icon(AlignRight, 16)}</button>
        <span class="note-card__divider" aria-hidden="true"></span>
        <button type="button" class="note-tool" id="nc-link" aria-label="Insert link" aria-haspopup="true" data-tooltip="Link">${icon(LinkIcon, 16)}</button>
        <button type="button" class="note-tool" data-cmd="removeFormat" aria-label="Clear formatting" data-tooltip="Clear formatting">${icon(Eraser, 16)}</button>
        <div class="note-pop" id="nc-pop" hidden></div>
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
    const left   = drawer?.classList.contains('drawer--open') ? drawer.getBoundingClientRect().right : 0   // sidebar closed (opened from a pinned note) → use the full width
    this.overlay.style.setProperty('--note-left', `${left}px`)
    this.overlay.style.left = ''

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

  private untuck(): void { document.getElementById('notes-drawer')?.classList.remove('drawer--tucked') }

  close(): void {
    this.untuck()
    this.saveNow()
    this.overlay.classList.remove('note-card-overlay--visible')
    this.overlay.addEventListener('transitionend', () => {
      this.overlay.remove()
      document.removeEventListener('keydown', this.escHandler); if (this.altKeys) document.removeEventListener('keydown', this.altKeys, true)
      this.onClose()
    }, { once: true })
  }

  // Instant destroy — used when a new card opens (no animation needed)
  destroy(): void {
    this.untuck()
    this.saveNow()
    this.overlay.remove()
    document.removeEventListener('keydown', this.escHandler); if (this.altKeys) document.removeEventListener('keydown', this.altKeys, true)
  }

  private altKeys: ((e: KeyboardEvent) => void) | null = null

  private escHandler = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return
    if (this.overlay.classList.contains('note-card-overlay--full')) {
      this.card.querySelector<HTMLButtonElement>('#nc-expand')?.click()   // small screen first
      return
    }
    this.close()
  }

  private wireCard(): void {
    const editor = this.card.querySelector<HTMLDivElement>('#nc-editor')!
    const title  = this.card.querySelector<HTMLInputElement>('#nc-title')!

    // Links: existing URLs become real links, and every link opens in a new tab
    linkify(editor, false)
    openLinksInNewTab(editor)

    editor.addEventListener('input', (e) => {
      // Turn a finished URL into a link once the user types a space / Enter, or pastes
      const ie = e as InputEvent
      if (ie.inputType === 'insertFromPaste' || ie.inputType === 'insertParagraph' ||
          ie.inputType === 'insertLineBreak' || (ie.inputType === 'insertText' && /\s/.test(ie.data ?? ''))) {
        linkify(editor)
      }
      this.scheduleSave(); this.updateWordCount(); this.setStatus('Saving…')
    })
    editor.addEventListener('blur', () => { if (linkify(editor, false)) this.scheduleSave() })

    title.addEventListener('input', () => {
      notesModule.updateNote(this.note.id, { title: title.value })
    })

    // ── Rich formatting ──────────────────────────────────────────────────────
    const changed = () => { this.scheduleSave(); this.updateWordCount(); this.setStatus('Saving…') }
    // Emit CSS-styled spans (colour, size, highlight) so the saved note is clean, editable HTML
    editor.addEventListener('focus', () => document.execCommand('styleWithCSS', false, 'true'))

    let saved: Range | null = null
    const saveSel = () => {
      const sel = window.getSelection()
      if (sel && sel.rangeCount && editor.contains(sel.anchorNode)) saved = sel.getRangeAt(0).cloneRange()
    }
    const restoreSel = () => {
      editor.focus()
      if (!saved) return
      const sel = window.getSelection()!
      sel.removeAllRanges(); sel.addRange(saved)
    }
    const run = (cmd: string, value?: string) => {
      restoreSel()
      document.execCommand('styleWithCSS', false, 'true')
      document.execCommand(cmd, false, value)
      changed()
    }

    const pop = this.card.querySelector<HTMLElement>('#nc-pop')!
    const closePop = () => { pop.hidden = true; pop.innerHTML = ''; pop.dataset.kind = '' }
    const placePop = (anchor: HTMLElement) => {
      const tb = this.card.querySelector<HTMLElement>('.note-toolbar')!
      const a = anchor.getBoundingClientRect(), t = tb.getBoundingClientRect()
      pop.style.left = `${Math.max(8, Math.min(a.left - t.left, t.width - pop.offsetWidth - 8))}px`
      pop.style.top  = `${a.bottom - t.top + 6}px`
    }

    const openColorPop = (kind: 'color' | 'hilite', anchor: HTMLElement) => {
      if (pop.dataset.kind === kind && !pop.hidden) { closePop(); return }
      saveSel()
      const keys = kind === 'color' ? 'Alt + ' : 'Alt + Shift + '
      pop.innerHTML = `
        <div class="note-pop__title">${kind === 'color' ? 'Text colour' : 'Highlight'}</div>
        <div class="note-pop__grid">
          ${NOTE_COLORS.map(c => {
            const tip = `${c.name}${kind === 'color' ? '' : ' highlight'}  ·  ${keys}${c.key}`
            return `<button type="button" class="note-swatch" data-c="${c.code}" style="--sw:${kind === 'color' ? c.text : c.mark}" aria-label="${tip}" data-tooltip="${tip}"></button>`
          }).join('')}
        </div>
        <div class="note-pop__row">
          <button type="button" class="note-pop__btn" data-c="${kind === 'color' ? 'default' : 'none'}">${kind === 'color' ? 'Default colour' : 'No highlight'}</button>
          <label class="note-pop__custom" data-tooltip="Pick any colour">
            <input type="color" value="${kind === 'color' ? '#3b82f6' : '#fef08a'}" aria-label="Custom colour" />
            <span>Custom</span>
          </label>
        </div>`
      pop.dataset.kind = kind; pop.hidden = false
      placePop(anchor)
      const apply = (code: string) => {
        const named = noteColorByCode(code)
        const c = named ? (kind === 'color' ? named.text : named.mark) : code
        if (kind === 'hilite' && named) { run('hiliteColor', named.mark); run('foreColor', named.onMark); this.card.querySelector<HTMLElement>('#nc-hilite-bar')!.style.background = named.mark; return }
        if (kind === 'color') {
          if (c === 'default') {                       // back to the theme text colour, keep other formatting
            restoreSel()
            const sel = window.getSelection()
            if (sel && !sel.isCollapsed) {
              const box = document.createElement('div')
              box.appendChild(sel.getRangeAt(0).cloneContents())
              document.execCommand('insertHTML', false, `<span style="color:var(--color-text-primary)">${box.innerHTML}</span>`)
              changed()
            }
          }
          else if (c !== 'default') { run('foreColor', c); this.card.querySelector<HTMLElement>('#nc-color-bar')!.style.background = c }
        } else {
          if (c === 'none') run('hiliteColor', 'transparent')
          else { run('hiliteColor', c); this.card.querySelector<HTMLElement>('#nc-hilite-bar')!.style.background = c }
        }
      }
      pop.querySelectorAll<HTMLButtonElement>('[data-c]').forEach(b => {
        b.addEventListener('mousedown', e => e.preventDefault())
        b.addEventListener('click', () => { apply(b.dataset.c!); closePop() })
      })
      const custom = pop.querySelector<HTMLInputElement>('input[type="color"]')!
      custom.addEventListener('change', () => { apply(custom.value); closePop() })
    }
    const colorBtn = this.card.querySelector<HTMLElement>('#nc-color')!
    const hiliteBtn = this.card.querySelector<HTMLElement>('#nc-hilite')!
    ;[colorBtn, hiliteBtn].forEach(b => {
      b.addEventListener('mousedown', e => e.preventDefault())
      b.addEventListener('click', () => openColorPop(b === colorBtn ? 'color' : 'hilite', b))
    })

    // Link popover
    const linkBtn = this.card.querySelector<HTMLElement>('#nc-link')!
    linkBtn.addEventListener('mousedown', e => e.preventDefault())
    linkBtn.addEventListener('click', () => {
      if (pop.dataset.kind === 'link' && !pop.hidden) { closePop(); return }
      saveSel()
      pop.innerHTML = `
        <div class="note-pop__title">Link</div>
        <form class="note-pop__form" id="nc-link-form">
          <input class="input" id="nc-link-url" type="url" placeholder="https://example.com" autocomplete="off" />
          <button class="btn btn--primary" type="submit">Add</button>
        </form>`
      pop.dataset.kind = 'link'; pop.hidden = false
      placePop(linkBtn)
      const url = pop.querySelector<HTMLInputElement>('#nc-link-url')!
      url.focus()
      pop.querySelector('#nc-link-form')!.addEventListener('submit', (e) => {
        e.preventDefault()
        const v = url.value.trim()
        if (!/^https?:\/\//i.test(v)) { url.setCustomValidity('Enter a full http(s) address'); url.reportValidity(); return }
        restoreSel()
        const sel = window.getSelection()
        if (sel && sel.isCollapsed) document.execCommand('insertHTML', false, `<a href="${v.replace(/"/g, '&quot;')}">${v.replace(/</g, '&lt;')}</a>&nbsp;`)
        else document.execCommand('createLink', false, v)
        linkify(editor)
        closePop(); changed()
      })
    })

    // Block style + size
    const blockSel = this.card.querySelector<HTMLSelectElement>('#nc-block')!
    blockSel.addEventListener('mousedown', saveSel)
    blockSel.addEventListener('change', () => { run('formatBlock', `<${blockSel.value.toLowerCase()}>`); })
    const sizeSel = this.card.querySelector<HTMLSelectElement>('#nc-size')!
    sizeSel.addEventListener('mousedown', saveSel)
    sizeSel.addEventListener('change', () => run('fontSize', sizeSel.value))

    // ── Colour shortcuts: Alt + letter = text colour, Alt + Shift + letter = highlight ────────────
    //    With text selected the colour is applied at once. With nothing selected, holding the keys
    //    "arms" paint mode: whatever you select next (mouse or Shift + arrows) is coloured, until you let go.
    const badge = document.createElement('div')
    badge.className = 'note-paint'
    badge.hidden = true
    this.card.querySelector('.note-card__footer')?.prepend(badge)

    let armed: { color: NoteColor; mark: boolean } | null = null
    const setArmed = (a: typeof armed) => {
      armed = a
      badge.hidden = !a
      if (a) badge.innerHTML = `<i style="background:${a.mark ? a.color.mark : a.color.text}"></i>${a.mark ? 'Highlight' : 'Text'} ${a.color.name.toLowerCase()} — select text`
    }
    const selectionInEditor = (): Selection | null => {
      const sel = window.getSelection()
      return sel && sel.rangeCount && !sel.isCollapsed && editor.contains(sel.anchorNode) ? sel : null
    }
    const paint = (color: NoteColor, mark: boolean): boolean => {
      if (!selectionInEditor()) return false
      document.execCommand('styleWithCSS', false, 'true')
      if (mark) {
        document.execCommand('hiliteColor', false, color.mark)
        document.execCommand('foreColor', false, color.onMark)
        enforce('backgroundColor', color.mark); enforce('color', color.onMark)
      } else {
        document.execCommand('foreColor', false, color.text)
        enforce('color', color.text)
      }
      changed()
      return true
    }
    /** Links, code, bold etc. have their own colour rules, so a colour set only on an outer wrapper would not show on them. */
    const enforce = (prop: 'color' | 'backgroundColor', value: string) => {
      const sel = window.getSelection()
      if (!sel || !sel.rangeCount) return
      editor.querySelectorAll<HTMLElement>('a, code, mark, b, strong, i, em, u, s, strike, font').forEach(el => {
        // only when every piece of text inside the element is selected (a half-selected link keeps its own colour)
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
        let n: Node | null, any = false, all = true
        while ((n = walker.nextNode())) { any = true; if (!sel.containsNode(n, false)) { all = false; break } }
        if (any && all) el.style[prop] = value
      })
    }
    const clearPaint = () => {
      if (!selectionInEditor()) return
      document.execCommand('styleWithCSS', false, 'true')
      document.execCommand('hiliteColor', false, 'transparent')
      document.execCommand('foreColor', false, getComputedStyle(editor).color)
      changed()
    }

    /** Alt + X: strip every inline style (colour, highlight, bold, italic, underline, strike, size) and headings. */
    const makeNormal = () => {
      const sel = window.getSelection()
      const had = !!selectionInEditor()
      if (!had) {                                   // nothing selected → the whole note
        editor.focus()
        const all = document.createRange(); all.selectNodeContents(editor)
        sel?.removeAllRanges(); sel?.addRange(all)
      }
      document.execCommand('styleWithCSS', false, 'false')
      document.execCommand('removeFormat')
      // removeFormat leaves styled <span>/<font> wrappers behind in some cases — unwrap any that remain inside the range
      const range = sel && sel.rangeCount ? sel.getRangeAt(0) : null
      if (range) {
        editor.querySelectorAll<HTMLElement>('span[style], font, b, strong, i, em, u, s, strike, mark').forEach(el => {
          if (!range.intersectsNode(el)) return
          const parent = el.parentNode
          if (!parent) return
          while (el.firstChild) parent.insertBefore(el.firstChild, el)
          parent.removeChild(el)
        })
      }
      document.execCommand('formatBlock', false, '<p>')
      if (!had) { sel?.removeAllRanges(); const end = document.createRange(); end.selectNodeContents(editor); end.collapse(false); sel?.addRange(end) }
      changed()
      if (!had) toastManager.info('Whole note reset to normal — Ctrl + Z to undo')
    }

    this.altKeys = (e: KeyboardEvent) => {
      const altGr = e.ctrlKey && e.altKey && e.getModifierState?.('AltGraph')       // Right Alt on many layouts
      if (!e.altKey || e.metaKey || (e.ctrlKey && !altGr)) return
      if (!this.overlay.isConnected) return
      if (!(editor.contains(document.activeElement) || selectionInEditor())) return   // only while writing in this note
      // `code` is the physical key; fall back to the typed letter if the system leaves it empty (remote desktop, some IMEs)
      const code = e.code && e.code !== 'Unidentified' ? e.code : (/^[a-z]$/i.test(e.key) ? `Key${e.key.toUpperCase()}` : e.key === '0' ? 'Digit0' : '')
      if (code === 'KeyX' && !e.shiftKey) { e.preventDefault(); makeNormal(); return }
      if (code === 'Digit0') { e.preventDefault(); clearPaint(); return }
      const color = noteColorByCode(code)
      if (!color) return
      e.preventDefault()                                    // never type a special character or open a browser menu
      const mark = e.shiftKey
      if (!paint(color, mark)) setArmed({ color, mark })
    }
    document.addEventListener('keydown', this.altKeys, true)
    // Finish a selection while armed → colour it; stay armed while the keys are still held.
    const paintArmed = () => { if (armed && selectionInEditor()) paint(armed.color, armed.mark) }
    document.addEventListener('mouseup', () => { if (armed) setTimeout(paintArmed, 0) })
    editor.addEventListener('keyup', (e) => {
      if (armed && e.shiftKey && /Arrow|Home|End/.test(e.key)) paintArmed()
      if (e.key === 'Alt' || (armed && e.code === armed.color.code)) setArmed(null)
    })
    editor.addEventListener('blur', () => setArmed(null))
    window.addEventListener('blur', () => setArmed(null))

    // Close popovers on outside click / Esc
    document.addEventListener('mousedown', (e) => {
      if (!pop.hidden && !pop.contains(e.target as Node) && !(e.target as HTMLElement).closest('#nc-color, #nc-hilite, #nc-link')) closePop()
    })
    pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closePop(); editor.focus() } })

    // Reflect the style under the caret in the dropdown
    document.addEventListener('selectionchange', () => {
      const sel = window.getSelection()
      if (!sel || !editor.contains(sel.anchorNode)) return
      let n: Node | null = sel.anchorNode
      let tag = 'P'
      while (n && n !== editor) {
        if (n instanceof HTMLElement && /^(H1|H2|H3|BLOCKQUOTE|PRE)$/.test(n.tagName)) { tag = n.tagName; break }
        n = n.parentNode
      }
      if (blockSel.value !== tag) blockSel.value = tag
    })

    // Full screen / small screen
    const expandBtn = this.card.querySelector<HTMLButtonElement>('#nc-expand')!
    const applyFull = (full: boolean) => {
      this.overlay.classList.toggle('note-card-overlay--full', full)
      expandBtn.innerHTML = icon(full ? Minimize2 : Maximize2, 16)
      expandBtn.dataset.tooltip = full ? 'Small screen' : 'Full screen'
      expandBtn.setAttribute('aria-pressed', String(full))
      document.getElementById('notes-drawer')?.classList.toggle('drawer--tucked', full)   // sidebar hides in full screen
      closePop()
    }
    applyFull(false)                                   // notes always open in the small size
    expandBtn.addEventListener('click', () => {
      applyFull(!this.overlay.classList.contains('note-card-overlay--full'))
    })
    this.card.querySelector('#nc-export-html')?.addEventListener('click', () => {
      this.saveNow()
      notesModule.exportNoteHtml(this.note.id)
      toastManager.success('Downloaded as .html')
    })

    this.card.querySelectorAll<HTMLButtonElement>('.note-tool').forEach(btn => {
      // mousedown + preventDefault keeps the editor selection intact
      btn.addEventListener('mousedown', (e) => e.preventDefault())
      btn.addEventListener('click', () => {
        if (!btn.dataset.cmd) return
        editor.focus()
        document.execCommand('styleWithCSS', false, 'true')
        document.execCommand(btn.dataset.cmd)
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

    this.card.querySelector('#nc-pin')?.addEventListener('click', (e) => {
      const btn = e.currentTarget as HTMLElement
      const was = notesModule.isPinned(this.note.id)
      const on = notesModule.togglePin(this.note.id)
      if (!was && !on) { toastManager.info(`You can pin up to ${MAX_PINNED} notes — unpin one first`); return }
      btn.innerHTML = icon(on ? PinOff : Pin, 16)
      btn.setAttribute('aria-pressed', String(on))
      btn.setAttribute('data-tooltip', on ? 'Unpin from home screen' : 'Pin to home screen')
      toastManager.info(on ? 'Pinned to your home screen' : 'Unpinned')
    })
    this.card.querySelector('#nc-delete')?.addEventListener('click', () => {
      this.untuck()
      notesModule.deleteNote(this.note.id)
      this.onClose()
      this.overlay.remove()
      document.removeEventListener('keydown', this.escHandler); if (this.altKeys) document.removeEventListener('keydown', this.altKeys, true)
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
