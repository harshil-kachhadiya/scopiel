import { notesModule, MAX_PINNED, isBlank, openLock } from '@/modules/notes'
import type { Note } from '@/modules/notes'
import { appSettings } from '@/modules/appSettings'
import { expiry, keptFor } from '@/modules/noteExpiry'
import { toastManager } from '@/utils/ToastManager'
import { markdownToHtml } from '@/utils/markdown'
import { icon } from '@/utils/icons'
import { escapeHtml } from '@/utils/domHelpers'
import { Check, CircleHelp, Copy, Download, Hourglass, Loader, Maximize2, Minimize2, Pin, PinOff, Trash, TriangleAlert, X } from 'lucide'
import { NoteEditor } from './NoteEditor'
import { FormatBar } from './FormatBar'

const HELP: Array<[string, string]> = [
  ['# Title', 'Heading (## and ### are smaller)'], ['- item', 'Bulleted list'], ['1. item', 'Numbered list'], ['[ ] task', 'To-do with a box to tick'],
  ['> text', 'Quote'], ['---', 'Line across the page, then Enter'], ['```', 'Code block, then Enter'], ['| a | b |', 'Table: next line | --- | --- |, then Enter'],
  ['**bold**', 'Bold'], ['*italic*', 'Italic'], ['~~old~~', 'Crossed out'], ['`code`', 'Code in a sentence'], ['[text](https://…)', 'Link'],
  ['Tab', 'Move a list item in; Shift + Tab: out'], ['Ctrl + Enter', 'Tick a to-do'], ['Ctrl + Z', 'Undo'],
]

/** One open note, beside the list of notes. */
export class NoteCard {
  private readonly overlay = document.createElement('div')
  private readonly card = document.createElement('div')
  private readonly editor: NoteEditor
  private readonly listening = new AbortController()        // everything on document and window ends with the card
  private saveTimer: ReturnType<typeof setTimeout> | undefined
  private unsaved = false             // typed since the last save. Just opening a note must not count as an edit: it would beat a newer copy from another device
  private shown: string               // which copy of the note is on screen (its updated_at)
  private maxWords = 10_000
  private letGo = (): void => {}      // of the lock that keeps this note from being deleted automatically

  constructor(private note: Note, private readonly on: { close: () => void; delete: () => void }) {
    this.shown = note.updated_at
    this.overlay.className = 'note-card-overlay'
    this.card.className = 'note-card'
    this.card.setAttribute('role', 'dialog')
    this.card.setAttribute('aria-label', notesModule.titleOf(note))
    const button = (id: string, label: string, node: Parameters<typeof icon>[0], cls = ''): string =>
      `<button class="btn btn--icon ${cls}" data-do="${id}" data-tooltip="${label}" aria-label="${label}">${icon(node, 16)}</button>`

    this.card.innerHTML = `
      <div class="note-card__header">
        <select class="note-select" aria-label="Folder" data-tooltip="Move to a folder"></select>
        <input class="note-card__title" type="text" maxlength="200" value="${escapeHtml(note.title === 'Untitled' ? '' : note.title)}" placeholder="Untitled" aria-label="Note title" />
        <div class="note-card__actions">
          ${button('pin', 'Pin to home screen', Pin)}
          ${button('copy', 'Copy as Markdown', Copy)}
          ${button('export', 'Download as .md file', Download)}
          ${button('delete', 'Delete note', Trash, 'note-card__delete')}
          <span class="note-card__divider" aria-hidden="true"></span>
          ${button('full', 'Full screen', Maximize2)}
          ${button('close', 'Close', X)}
        </div>
      </div>
      <div class="note-card__footer">
        <span class="note-count"></span>
        <span class="note-keep" data-tooltip="Put it in a folder or pin it to keep it" hidden></span>
        <button type="button" class="note-help-btn" data-do="help" aria-expanded="false">${icon(CircleHelp, 14)}<span>Markdown</span></button>
        <span class="note-status note-status--saved" role="status">${icon(Check, 14, { stroke: 2.5 })}<span>Saved</span></span>
      </div>
      <div class="note-help" hidden><div class="note-pop__title">Type these signs, they turn into formatting</div><dl>${HELP.map(([sign, what]) => `<div><dt><code>${escapeHtml(sign)}</code></dt><dd>${escapeHtml(what)}</dd></div>`).join('')}</dl></div>
    `
    this.editor = new NoteEditor(note.content_md, () => this.maxWords, () => this.touched(), () => this.showCount())
    this.card.querySelector('.note-card__footer')!.before(this.editor.page)
    const bar = new FormatBar(this.editor, this.overlay, this.listening.signal)
    this.card.querySelector('.note-count')!.after(bar.paintBadge)
    this.overlay.append(this.card, bar.el)
    this.showFolders(); this.showPin(); this.showKeep(); this.showCount()
    this.wire()
    void navigator.locks.request(openLock(note.id), { mode: 'shared' }, () => new Promise<void>(done => { if (this.listening.signal.aborted) done(); else this.letGo = done }))
    void appSettings.get().then(s => { this.maxWords = s.max_note_words ?? this.maxWords; this.showCount() })
  }

  get id(): string { return this.note.id }

  open(): void {
    const drawer = document.getElementById('notes-drawer')
    const left = drawer?.classList.contains('drawer--open') ? drawer.getBoundingClientRect().right : 0      // list closed (opened from a pinned note): use the full width
    this.overlay.style.setProperty('--note-left', `${left}px`)
    document.body.append(this.overlay)
    requestAnimationFrame(() => {
      this.overlay.classList.add('note-card-overlay--visible')
      this.editor.focus()
    })
  }

  close(): void {
    this.finish()
    this.overlay.classList.remove('note-card-overlay--visible')
    setTimeout(() => this.overlay.remove(), 300)             // after it faded out
    this.on.close()
  }

  /** Closes at once, because another note opens or this one is deleted. */
  destroy(): void { this.finish(); this.overlay.remove() }

  private finish(): void {
    this.listening.abort()
    document.getElementById('notes-drawer')?.classList.remove('drawer--tucked')
    void this.saveNow().finally(() => this.letGo())
    const now = notesModule.getNoteById(this.note.id)
    if (now && isBlank(now) && notesModule.getNotes().length > 1) notesModule.deleteNote(now.id)      // opened and left empty
  }

  private wire(): void {
    const { signal } = this.listening
    const title = this.card.querySelector<HTMLInputElement>('.note-card__title')!
    title.addEventListener('input', () => this.touched())
    title.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); this.editor.focus() } })

    const folder = this.card.querySelector<HTMLSelectElement>('.note-select')!
    folder.addEventListener('change', () => { void this.saveNow().then(() => notesModule.moveNote(this.note.id, folder.value || null)) })

    this.card.addEventListener('click', e => {
      const what = (e.target as HTMLElement).closest<HTMLElement>('[data-do]')?.dataset.do
      const help = this.card.querySelector<HTMLElement>('.note-help')!
      if (what !== 'help' && !help.hidden && !help.contains(e.target as Node)) this.toggleHelp()
      if (what === 'help') this.toggleHelp()
      else if (what === 'close') this.close()
      else if (what === 'delete') this.on.delete()
      else if (what === 'full') this.toggleFull()
      else if (what === 'pin') this.togglePin()
      else if (what === 'export') void this.saveNow().then(() => { notesModule.exportNote(this.note.id); toastManager.success('Downloaded as a .md file') })
      else if (what === 'copy') void this.copyAll()
    })
    this.overlay.addEventListener('mousedown', e => { if (e.target === this.overlay) this.close() })
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('.ctx-menu')) return
      if (!this.card.querySelector<HTMLElement>('.note-help')!.hidden) this.toggleHelp()
      else if (this.overlay.classList.contains('note-card-overlay--full')) this.toggleFull()          // small again first
      else this.close()
    }, { signal })
    document.addEventListener('visibilitychange', () => { if (document.hidden) void this.saveNow() }, { signal })      // the tab is being closed or left: do not wait for the timer
    window.addEventListener('scopiel:notes-changed', () => this.changedElsewhere(), { signal })
    window.addEventListener('scopiel:prefs-changed', () => this.showKeep(), { signal })
  }

  // ─── Header buttons ────────────────────────────────────────────────────────

  private showFolders(): void {
    const folder = this.card.querySelector<HTMLSelectElement>('.note-select')!
    const now = notesModule.getNoteById(this.note.id)?.folder_id ?? ''
    folder.replaceChildren(new Option('No folder', ''), ...notesModule.getFolders().map(f => new Option(f.name, f.id)))
    folder.value = now
    folder.hidden = folder.options.length < 2
  }

  private showPin(): void {
    const on = notesModule.isPinned(this.note.id), b = this.card.querySelector<HTMLElement>('[data-do="pin"]')!
    b.innerHTML = icon(on ? PinOff : Pin, 16)
    b.setAttribute('aria-pressed', String(on))
    b.dataset.tooltip = on ? 'Unpin from home screen' : 'Pin to home screen'
  }

  /** Says so if this note will be deleted automatically. */
  private showKeep(): void {
    const el = this.card.querySelector<HTMLElement>('.note-keep')!, now = notesModule.getNoteById(this.note.id)
    el.hidden = !now || expiry()(now) === null
    if (!el.hidden) el.innerHTML = `${icon(Hourglass, 13)}<span>Deleted ${keptFor()} after your last change</span>`
  }

  private togglePin(): void {
    const was = notesModule.isPinned(this.note.id)
    const on = notesModule.togglePin(this.note.id)
    if (!was && !on) { toastManager.info(`You can pin up to ${MAX_PINNED} notes. Unpin one first.`); return }
    toastManager.info(on ? 'Pinned to your home screen' : 'Unpinned')
  }

  private toggleFull(): void {
    const full = this.overlay.classList.toggle('note-card-overlay--full'), b = this.card.querySelector<HTMLElement>('[data-do="full"]')!
    b.innerHTML = icon(full ? Minimize2 : Maximize2, 16)
    b.dataset.tooltip = full ? 'Leave full screen' : 'Full screen'
    b.setAttribute('aria-pressed', String(full))
    document.getElementById('notes-drawer')?.classList.toggle('drawer--tucked', full)                  // the list hides in full screen
  }

  private toggleHelp(): void {
    const help = this.card.querySelector<HTMLElement>('.note-help')!
    help.hidden = !help.hidden
    this.card.querySelector('[data-do="help"]')!.setAttribute('aria-expanded', String(!help.hidden))
  }

  private async copyAll(): Promise<void> {
    const md = this.editor.getMarkdown()
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([md], { type: 'text/plain' }), 'text/html': new Blob([markdownToHtml(md)], { type: 'text/html' }) })])
      toastManager.success('Copied')
    } catch { toastManager.error('Could not copy. Select the text and press Ctrl + C.') }
  }

  // ─── Saving ────────────────────────────────────────────────────────────────

  private touched(): void {
    this.unsaved = true
    this.setStatus('Saving…')
    clearTimeout(this.saveTimer)
    this.saveTimer = setTimeout(() => void this.saveNow(), 1200)
  }

  /** Saves what changed since the last save. The footer says "Saved" only once it is really stored. */
  private async saveNow(): Promise<void> {
    clearTimeout(this.saveTimer)
    if (!this.unsaved) return
    this.unsaved = false
    const saving = notesModule.updateNote(this.note, {
      title: this.card.querySelector<HTMLInputElement>('.note-card__title')!.value.trim() || 'Untitled',
      content_md: this.editor.getMarkdown(),
    })
    this.note = notesModule.getNoteById(this.note.id) ?? this.note
    this.shown = this.note.updated_at
    const saved = await saving
    if (saved && this.unsaved) return           // more was typed meanwhile; that save will report
    if (!saved) this.unsaved = true             // tried again with the next change, or when the note is closed
    this.setStatus(saved ? 'Saved' : 'Not saved')
  }

  /** The list of notes changed: maybe this note, on another device or in another tab. Shows that copy, unless you are writing in this one. */
  private changedElsewhere(): void {
    this.showFolders(); this.showPin(); this.showKeep()
    const now = notesModule.getNoteById(this.note.id)
    if (!now || this.unsaved || now.updated_at === this.shown) return
    this.note = now
    this.shown = now.updated_at
    this.card.querySelector<HTMLInputElement>('.note-card__title')!.value = now.title === 'Untitled' ? '' : now.title
    if (now.content_md !== this.editor.getMarkdown()) this.editor.load(now.content_md)
  }

  private setStatus(msg: 'Saving…' | 'Saved' | 'Not saved'): void {
    const el = this.card.querySelector<HTMLElement>('.note-status')!
    const [state, glyph] = msg === 'Saved' ? ['saved', icon(Check, 14, { stroke: 2.5 })]
      : msg === 'Saving…' ? ['saving', icon(Loader, 14)] : ['failed', icon(TriangleAlert, 14)]
    el.className = `note-status note-status--${state}`
    el.innerHTML = `${glyph}<span>${msg}</span>`
  }

  private showCount(): void {
    const el = this.card.querySelector<HTMLElement>('.note-count')
    if (!el) return
    const words = this.editor?.words ?? 0
    el.textContent = `${words.toLocaleString()} / ${this.maxWords.toLocaleString()} words`
    el.classList.toggle('note-count--full', words >= this.maxWords)
    el.classList.toggle('note-count--near', words >= this.maxWords * 0.9 && words < this.maxWords)
  }
}
