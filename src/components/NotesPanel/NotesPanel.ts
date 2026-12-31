import { notesModule, MAX_PINNED, SORTS } from '@/modules/notes'
import type { Note, NoteFolder, Sort } from '@/modules/notes'
import { appSettings } from '@/modules/appSettings'
import { expiry, keptFor, shortTime } from '@/modules/noteExpiry'
import { storageManager } from '@/utils/StorageManager'
import { toastManager } from '@/utils/ToastManager'
import { openMenu } from '@/utils/menu'
import { showTipOnce } from '@/utils/tip'
import { icon } from '@/utils/icons'
import { escapeHtml } from '@/utils/domHelpers'
import { ArrowUpDown, Check, ChevronDown, ChevronLeft, Download, Ellipsis, FileText, FileUp, Folder, FolderMinus, FolderPlus, Hourglass, NotebookPen, Pencil, Pin, PinOff, Plus, Search, SearchX, Trash, X } from 'lucide'
import { NoteCard } from './NoteCard'

const KEY_COLLAPSED = 'scopiel_collapsed_folders'
const collapsed = (): Set<string> => new Set(storageManager.get<string[]>(KEY_COLLAPSED) ?? [])

/** Today: the time. Before that: the day. */
function when(iso: string): string {
  const d = new Date(iso), now = new Date()
  const days = Math.round((new Date(now.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000)
  if (days <= 0) return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  if (days === 1) return 'Yesterday'
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) })
}

/** The list of notes: search, pinned notes, folders and the rest. A note opens beside it. */
export class NotesPanel {
  private readonly el = document.createElement('div')
  private readonly tree: HTMLElement
  private readonly search: HTMLInputElement
  private card: NoteCard | null = null
  private dragged: string | null = null
  private drawing = 0
  private left = expiry()               // how long each note has left, if notes are deleted automatically

  constructor() {
    this.el.className = 'notes-panel'
    this.el.innerHTML = `
      <div class="panel-header">
        <button class="btn btn--icon drawer-back-btn" data-do="back" aria-label="Close panel" data-tooltip="Close">${icon(ChevronLeft, 18)}</button>
        <span class="panel-title">Notes</span><span class="notes-total"></span>
        <div class="panel-header__actions">
          <button class="btn btn--icon" data-do="menu" data-tooltip="Sort and more" aria-label="Sort and more" aria-haspopup="menu">${icon(ArrowUpDown, 17)}</button>
          <button class="btn btn--icon" data-do="new-folder" data-tooltip="New folder" aria-label="New folder">${icon(FolderPlus, 18)}</button>
          <button class="btn btn--icon" data-do="new-note" data-tooltip="New note" aria-label="New note">${icon(Plus, 18, { stroke: 2.25 })}</button>
        </div>
      </div>
      <label class="notes-search">${icon(Search, 15)}<input type="search" placeholder="Search notes" aria-label="Search notes" autocomplete="off" spellcheck="false" />
        <button type="button" class="btn btn--icon" data-do="clear-search" aria-label="Clear search" hidden>${icon(X, 14)}</button></label>
      <div class="notes-tree"></div>
    `
    this.tree = this.el.querySelector('.notes-tree')!
    this.search = this.el.querySelector('.notes-search input')!
    this.draw()
    this.wire()
  }

  mount(target: HTMLElement): void {
    target.append(this.el)
    // However the list was closed (arrow, key, dock, another panel), the open note closes with it
    const drawer = target.closest('.drawer')
    if (!drawer) return
    const isOpen = (): boolean => drawer.classList.contains('drawer--open')
    let open = isOpen()
    new MutationObserver(() => {
      const was = open
      open = isOpen()
      if (was && !open) this.card?.close()
    }).observe(drawer, { attributes: true, attributeFilter: ['class'] })
  }

  // ─── Drawing the list ──────────────────────────────────────────────────────

  private draw(): void {
    if (this.tree.querySelector('[contenteditable="true"]')) return          // a folder is being renamed; drawn again after that
    const notes = notesModule.getNotes(), folders = notesModule.getFolders()
    const focused = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('.notes-tree [data-note], .notes-tree [data-folder]')
    this.el.querySelector('.notes-total')!.textContent = notes.length ? String(notes.length) : ''

    this.left = expiry()
    const query = this.search.value.trim().toLowerCase()
    this.el.querySelector<HTMLElement>('[data-do="clear-search"]')!.hidden = !query
    if (query) {
      const hits = this.find(notes, query)
      this.tree.innerHTML = hits.length
        ? `<div class="notes-heading">${hits.length} ${hits.length === 1 ? 'note' : 'notes'} found</div>${hits.map(n => this.row(n, query)).join('')}`
        : `<div class="empty-state notes-empty"><div class="empty-state__icon">${icon(SearchX, 26)}</div><p>No note contains “${escapeHtml(this.search.value.trim())}”.</p></div>`
    } else {
      const pinned = notes.filter(n => notesModule.isPinned(n.id)), rest = notes.filter(n => !pinned.includes(n))
      const kept = keptFor()
      const loose = rest.filter(n => !folders.some(f => f.id === n.folder_id))
      this.tree.innerHTML = !notes.length && !folders.length
        ? `<div class="empty-state notes-empty"><div class="empty-state__icon">${icon(NotebookPen, 28)}</div><p>No notes yet. Capture your first thought.</p><button class="btn btn--ghost" data-do="new-note">${icon(Plus, 16)} New note</button></div>`
        : (pinned.length ? `<div class="notes-heading">Pinned</div>${pinned.map(n => this.row(n)).join('')}` : '')
          + (folders.length ? `<div class="notes-heading">Folders</div>${folders.map(f => this.folder(f, rest.filter(n => n.folder_id === f.id), notes.filter(n => n.folder_id === f.id).length)).join('')}` : '')
          + `<div class="notes-group" data-drop="">${pinned.length || folders.length ? '<div class="notes-heading">Notes</div>' : ''}${kept ? `<button type="button" class="notes-keep" data-do="keep-settings" data-tooltip="Change this in Settings">${icon(Hourglass, 13)}<span>Deleted ${kept} after the last change. Notes in folders and pinned notes stay.</span></button>` : ''}${loose.map(n => this.row(n)).join('') || '<div class="folder-empty">Notes without a folder show up here</div>'}</div>`
    }
    const again = focused && this.tree.querySelector<HTMLElement>(focused.dataset.note ? `[data-note="${focused.dataset.note}"]` : `[data-folder="${focused.dataset.folder}"]`)
    again?.focus({ preventScroll: true })
  }

  /** Only the times that are left; the list itself stays as it is. */
  private countDown(): void {
    const marks = document.hidden ? [] : [...this.tree.querySelectorAll<HTMLElement>('[data-left]')]
    if (marks.length) this.left = expiry()
    for (const m of marks) {
      const note = notesModule.getNoteById(m.closest<HTMLElement>('[data-note]')!.dataset.note!), left = note && this.left(note)
      if (left != null) m.querySelector('span')!.textContent = shortTime(left)
    }
  }

  /** Every word must occur, in the title or the text. Titles first. */
  private find(notes: Note[], query: string): Note[] {
    const words = query.split(/\s+/)
    const inTitle = (n: Note): boolean => words.every(w => notesModule.titleOf(n).toLowerCase().includes(w))
    const hits = notes.filter(n => { const all = `${notesModule.titleOf(n)}\n${notesModule.textOf(n)}`.toLowerCase(); return words.every(w => all.includes(w)) })
    return [...hits.filter(inTitle), ...hits.filter(n => !inTitle(n))]
  }

  private row(n: Note, query = ''): string {
    const title = notesModule.titleOf(n), text = notesModule.textOf(n)
    const mark = (s: string): string => {
      if (!query) return escapeHtml(s)
      const words = query.split(/\s+/).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      return s.split(new RegExp(`(${words.join('|')})`, 'i')).map((p, i) => (i % 2 ? `<mark>${escapeHtml(p)}</mark>` : escapeHtml(p))).join('')
    }
    const at = query ? text.toLowerCase().indexOf(query.split(/\s+/)[0]) : 0
    const from = at > 40 ? text.lastIndexOf(' ', at - 25) + 1 : 0
    const own = from || !text.startsWith(title) ? text.slice(from, from + 140) : text.slice(title.length, title.length + 140)        // not the title a second time
    const folder = query ? notesModule.getFolders().find(f => f.id === n.folder_id)?.name : ''
    const left = this.left(n)
    const stamp = when(notesModule.getSort() === 'created' ? n.created_at : n.updated_at)
    return `
      <div class="note-row" data-note="${n.id}" role="button" tabindex="0" draggable="true">
        <span class="note-row__icon">${icon(notesModule.isPinned(n.id) ? Pin : FileText, 16)}</span>
        <span class="note-row__main">
          <span class="note-row__title">${mark(title)}</span>
          <span class="note-row__meta"><time>${stamp}</time>${left === null ? '' : `<span class="note-row__left" data-left data-tooltip="Deleted automatically. Put it in a folder or pin it to keep it.">${icon(Hourglass, 11)}<span>${shortTime(left)}</span></span>`}${folder ? `<span class="note-row__folder">${icon(Folder, 11)}${escapeHtml(folder)}</span>` : ''}<span class="note-row__text">${mark((from ? '…' : '') + own.replace(/\s+/g, ' ').trim())}</span></span>
        </span>
        <span class="note-row__actions">
          <button class="btn btn--icon" data-do="note-menu" aria-label="More for this note" data-tooltip="Move, pin, download" aria-haspopup="menu">${icon(Ellipsis, 15)}</button>
          <button class="btn btn--icon note-row__del" data-do="delete-note" aria-label="Delete note" data-tooltip="Delete note">${icon(Trash, 14)}</button>
        </span>
      </div>`
  }

  private folder(f: NoteFolder, notes: Note[], count: number): string {
    const shut = collapsed().has(f.id)
    return `
      <div class="folder-section" data-drop="${f.id}">
        <div class="folder-row" data-folder="${f.id}" role="button" tabindex="0" aria-expanded="${!shut}">
          <span class="folder-chevron">${icon(ChevronDown, 14)}</span>
          <span class="folder-row__icon">${icon(Folder, 16)}</span>
          <span class="folder-row__name">${escapeHtml(f.name)}</span>
          <span class="folder-row__count">${count}</span>
          <span class="folder-row__actions">
            <button class="btn btn--icon" data-do="new-here" aria-label="New note in this folder" data-tooltip="New note here">${icon(Plus, 14, { stroke: 2.25 })}</button>
            <button class="btn btn--icon" data-do="folder-menu" aria-label="More for this folder" data-tooltip="Rename, delete" aria-haspopup="menu">${icon(Ellipsis, 15)}</button>
          </span>
        </div>
        <div class="folder-notes" ${shut ? 'hidden' : ''}>${notes.map(n => this.row(n)).join('') || `<div class="folder-empty">${count ? 'Its notes are pinned above' : 'Empty. Drag a note here.'}</div>`}</div>
      </div>`
  }

  // ─── Clicks and keys ───────────────────────────────────────────────────────

  private wire(): void {
    window.addEventListener('scopiel:open-note', e => { const n = notesModule.getNoteById((e as CustomEvent<string>).detail); if (n) this.open(n) })
    const redraw = (): void => { cancelAnimationFrame(this.drawing); this.drawing = requestAnimationFrame(() => this.draw()) }
    window.addEventListener('scopiel:notes-changed', redraw)
    window.addEventListener('scopiel:prefs-changed', redraw)
    setInterval(() => this.countDown(), 20_000)
    this.search.addEventListener('input', () => this.draw())
    this.search.addEventListener('keydown', e => {
      if (e.key === 'Escape' && this.search.value) { e.preventDefault(); e.stopPropagation(); this.search.value = ''; this.draw() }
      if (e.key === 'Enter') this.tree.querySelector<HTMLElement>('[data-note]')?.click()
    })

    this.el.addEventListener('click', e => {
      const t = e.target as HTMLElement
      if (t.closest('[contenteditable="true"]')) return
      const what = t.closest<HTMLElement>('[data-do]')
      const note = t.closest<HTMLElement>('[data-note]')?.dataset.note, folder = t.closest<HTMLElement>('[data-folder]')?.dataset.folder
      if (what) { this.act(what.dataset.do!, what, note, folder); return }
      if (note) { const n = notesModule.getNoteById(note); if (n) this.open(n) } else if (folder) this.toggle(folder)
    })
    this.tree.addEventListener('keydown', e => {
      const row = e.target as HTMLElement
      if (!row.matches('[data-note], [data-folder]')) return
      if (e.key === 'Enter' || e.key === ' ') row.click()
      else if (e.key === 'Delete' && row.dataset.note) this.remove(row.dataset.note)
      else if (e.key === 'F2' && row.dataset.folder) this.rename(row.dataset.folder)
      else return
      e.preventDefault()
    })
    this.tree.addEventListener('dblclick', e => { const f = (e.target as HTMLElement).closest('.folder-row__name')?.closest<HTMLElement>('[data-folder]'); if (f) this.rename(f.dataset.folder!) })
    this.tree.addEventListener('contextmenu', e => {
      const row = (e.target as HTMLElement).closest<HTMLElement>('[data-note], [data-folder]')
      if (!row) return
      e.preventDefault()
      if (row.dataset.note) this.noteMenu(row.dataset.note, e.clientX, e.clientY); else this.folderMenu(row.dataset.folder!, e.clientX, e.clientY)
    })

    // Drag a note into a folder, or out of one
    const zone = (e: DragEvent): HTMLElement | null => (this.dragged ? (e.target as HTMLElement).closest<HTMLElement>('[data-drop]') : null)
    const light = (z: HTMLElement | null): void => this.tree.querySelectorAll('[data-drop]').forEach(d => d.classList.toggle('is-drop', d === z))
    this.tree.addEventListener('dragstart', e => { this.dragged = (e.target as HTMLElement).closest<HTMLElement>('[data-note]')?.dataset.note ?? null })
    this.tree.addEventListener('dragend', () => { this.dragged = null; light(null) })
    this.tree.addEventListener('dragover', e => { const z = zone(e); if (z) e.preventDefault(); light(z) })
    this.tree.addEventListener('drop', e => {
      const z = zone(e), n = this.dragged && notesModule.getNoteById(this.dragged)
      if (!z || !n) return
      e.preventDefault()
      const to = z.dataset.drop || null
      if (n.folder_id !== to) this.move(n.id, to)
    })
    // Files: drop .md files on the list to add them
    this.el.addEventListener('dragover', e => { if (!this.dragged && e.dataTransfer?.types.includes('Files')) e.preventDefault() })
    this.el.addEventListener('drop', e => { if (!this.dragged && e.dataTransfer?.files.length) { e.preventDefault(); void this.importFiles([...e.dataTransfer.files], (e.target as HTMLElement).closest<HTMLElement>('[data-drop]')?.dataset.drop || null) } })
  }

  private act(what: string, button: HTMLElement, note?: string, folder?: string): void {
    const at = button.getBoundingClientRect()
    switch (what) {
      case 'back': { const d = this.el.closest<HTMLElement>('.drawer'); d?.classList.remove('drawer--open'); if (d) d.hidden = true; break }
      case 'menu': this.mainMenu(at.left, at.bottom + 6); break
      case 'new-note': this.open(notesModule.createNote(null), true); break
      case 'new-here': if (folder) { if (collapsed().has(folder)) this.toggle(folder); this.open(notesModule.createNote(folder), true) } break
      case 'new-folder': { const f = notesModule.createFolder(); this.search.value = ''; this.draw(); this.rename(f.id, true); break }
      case 'keep-settings': void import('@/components/Settings/Settings').then(m => m.openSettings('general')); break
      case 'clear-search': this.search.value = ''; this.draw(); this.search.focus(); break
      case 'delete-note': if (note) this.remove(note); break
      case 'note-menu': if (note) this.noteMenu(note, at.left, at.bottom + 6); break
      case 'folder-menu': if (folder) this.folderMenu(folder, at.left, at.bottom + 6); break
    }
  }

  private open(note: Note, isNew = false): void {
    if (this.card?.id === note.id) return
    this.card?.destroy()
    this.card = new NoteCard(note, { close: () => { this.card = null; if (isNew) this.tipLater('note', `[data-note="${note.id}"]`) }, delete: () => this.remove(note.id) })
    this.card.open()
  }

  /** Deleting is immediate and permanent, so always offer the way back. */
  private remove(id: string): void {
    if (this.card?.id === id) { this.card.destroy(); this.card = null }       // also saves what was just typed, so Undo brings that back too
    if (!notesModule.getNoteById(id)) return                                   // it was empty and is gone already
    toastManager.undo('Note deleted', notesModule.deleteNote(id))
  }

  private toggle(folder: string): void {
    const set = collapsed()
    if (!set.delete(folder)) set.add(folder)
    storageManager.set(KEY_COLLAPSED, [...set])
    this.draw()
  }

  /** After the list was drawn again. An empty note is gone by then and gets no tip. */
  private tipLater(name: 'note' | 'folder', row: string): void {
    setTimeout(() => { if (!this.card) showTipOnce(name, () => this.tree.querySelector<HTMLElement>(row)) }, 300)
  }

  private rename(folder: string, isNew = false): void {
    const name = this.tree.querySelector<HTMLElement>(`[data-folder="${folder}"] .folder-row__name`)
    if (!name) return
    const was = name.textContent ?? ''
    name.contentEditable = 'plaintext-only'
    name.setAttribute('contenteditable', 'true')
    name.focus()
    window.getSelection()?.selectAllChildren(name)
    name.addEventListener('keydown', e => {
      e.stopPropagation()
      if (e.key === 'Escape') name.textContent = was
      if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); name.blur() }
    })
    name.addEventListener('blur', () => {
      name.contentEditable = 'false'
      const next = (name.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 80) || was
      if (next !== was) notesModule.renameFolder(folder, next)
      this.draw()
      if (isNew) this.tipLater('folder', `[data-folder="${folder}"]`)
    }, { once: true })
  }

  private move(note: string, folder: string | null): void {
    notesModule.moveNote(note, folder)
    const name = notesModule.getFolders().find(f => f.id === folder)?.name
    const now = notesModule.getNoteById(note), kept = !name && now && expiry()(now) !== null ? keptFor() : null
    toastManager.info(name ? `Moved to “${name}”` : kept ? `Moved out of the folder. It will be deleted in ${kept}.` : 'Moved out of the folder')
  }

  // ─── Menus ─────────────────────────────────────────────────────────────────

  private mainMenu(x: number, y: number): void {
    const now = notesModule.getSort(), folders = notesModule.getFolders(), shut = collapsed()
    const allShut = folders.length > 0 && folders.every(f => shut.has(f.id))
    openMenu(x, y, [
      'Sort by',
      ...(Object.entries(SORTS) as Array<[Sort, string]>).map(([sort, label]) => ({ label, ico: sort === now ? Check : undefined, checked: sort === now, run: () => { notesModule.setSort(sort); this.draw() } })),
      null,
      ...(folders.length ? [{ label: allShut ? 'Open all folders' : 'Close all folders', ico: FolderMinus, run: () => { storageManager.set(KEY_COLLAPSED, allShut ? [] : folders.map(f => f.id)); this.draw() } }] : []),
      { label: 'Add .md files…', ico: FileUp, run: () => {
        const input = Object.assign(document.createElement('input'), { type: 'file', multiple: true, accept: '.md,.markdown,.txt,text/markdown,text/plain' })
        input.addEventListener('change', () => void this.importFiles([...input.files ?? []], null))
        input.click()
      } },
    ])
  }

  private noteMenu(id: string, x: number, y: number): void {
    const note = notesModule.getNoteById(id)
    if (!note) return
    const pinned = notesModule.isPinned(id), folders = notesModule.getFolders()
    openMenu(x, y, [
      { label: pinned ? 'Unpin from home screen' : 'Pin to home screen', ico: pinned ? PinOff : Pin, run: () => { if (!notesModule.togglePin(id) && !pinned) toastManager.info(`You can pin up to ${MAX_PINNED} notes. Unpin one first.`) } },
      { label: 'Download as .md file', ico: Download, run: () => notesModule.exportNote(id) },
      ...(folders.length ? [null, 'Move to', ...[{ id: null, name: 'No folder' }, ...folders].map(f => ({ label: f.name, ico: note.folder_id === f.id ? Check : f.id ? Folder : FileText, checked: note.folder_id === f.id, run: () => { if (note.folder_id !== f.id) this.move(id, f.id) } }))] : []),
      null,
      { label: 'Delete note', ico: Trash, danger: true, run: () => this.remove(id) },
    ])
  }

  private folderMenu(id: string, x: number, y: number): void {
    openMenu(x, y, [
      { label: 'New note here', ico: Plus, run: () => this.open(notesModule.createNote(id), true) },
      { label: 'Rename folder', ico: Pencil, run: () => this.rename(id) },
      { label: 'Delete folder', ico: Trash, danger: true, run: () => {
        const inside = notesModule.getNotes().filter(n => n.folder_id === id && !notesModule.isPinned(n.id)).length, kept = inside ? keptFor() : null
        toastManager.undo(kept ? `Folder deleted. Its notes will be deleted in ${kept} unless you move or pin them.` : 'Folder deleted. Its notes are kept.', notesModule.deleteFolder(id))
      } },
    ])
  }

  private async importFiles(files: File[], folder: string | null): Promise<void> {
    const wanted = files.filter(f => /\.(md|markdown|txt)$/i.test(f.name))
    if (!wanted.length) { toastManager.info('Only .md and .txt files can be added.'); return }
    const { max_note_words: max } = await appSettings.get()
    const { notes, tooLarge } = await notesModule.importFiles(wanted, folder, max)
    if (notes.length) toastManager.success(notes.length === 1 ? `Added “${notesModule.titleOf(notes[0])}”` : `${notes.length} notes added`)
    if (tooLarge.length) toastManager.warning(`Not added, longer than ${max.toLocaleString()} words: ${tooLarge.slice(0, 3).join(', ')}${tooLarge.length > 3 ? ` and ${tooLarge.length - 3} more` : ''}`, { duration: 9000 })
  }
}
