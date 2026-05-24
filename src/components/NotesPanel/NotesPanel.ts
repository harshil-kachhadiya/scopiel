import { notesModule } from '@/modules/notes'
import { toastManager } from '@/utils/ToastManager'

export class NotesPanel {
  private readonly el: HTMLElement
  private previewMode = false

  constructor() {
    this.el = document.createElement('div')
    this.el.className = 'notes-panel'
    this.render()
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }
  getElement(): HTMLElement        { return this.el }

  private render(): void {
    this.el.innerHTML = `
      <div class="panel-header">
        <button class="btn btn--icon drawer-back-btn" aria-label="Close panel">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
               stroke="currentColor" stroke-width="2" aria-hidden="true">
            <polyline points="15 18 9 12 15 6"/>
          </svg>
        </button>
        <h3 class="panel-title">Notes</h3>
        <div style="display:flex;gap:var(--space-2)">
          <button class="btn btn--icon" id="notes-preview-btn"
                  aria-label="Toggle preview" title="Preview">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
                 stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
              <circle cx="12" cy="12" r="3"/>
            </svg>
          </button>
          <button class="btn btn--icon" id="notes-copy-btn"
                  aria-label="Copy to clipboard" title="Copy">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
                 stroke="currentColor" stroke-width="2" aria-hidden="true">
              <rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
            </svg>
          </button>
          <button class="btn btn--icon" id="notes-export-btn"
                  aria-label="Export as .txt" title="Export .txt">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
                 stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
              <polyline points="7 10 12 15 17 10"/>
              <line x1="12" y1="15" x2="12" y2="3"/>
            </svg>
          </button>
        </div>
      </div>

      <div class="notes-body">
        <textarea
          class="notes-textarea ${this.previewMode ? 'notes-textarea--hidden' : ''}"
          id="notes-textarea"
          placeholder="Start writing…&#10;&#10;Markdown supported: **bold**, *italic*, ## heading, - list"
          aria-label="Notes"
          spellcheck="true"
        >${notesModule.getContent()}</textarea>

        <div class="notes-preview ${this.previewMode ? '' : 'notes-preview--hidden'}"
             id="notes-preview"
             aria-live="polite">
          ${notesModule.renderMarkdown() || '<p class="notes-preview-empty">Nothing to preview yet.</p>'}
        </div>
      </div>

      <div class="notes-footer">
        <span class="notes-count" id="notes-count">
          ${notesModule.charCount().toLocaleString()} chars
          · ${notesModule.wordCount()} words
        </span>
        <span class="notes-save-status" id="notes-save-status">Saved</span>
      </div>
    `

    this.wireEvents()
  }

  private wireEvents(): void {
    const textarea   = this.el.querySelector<HTMLTextAreaElement>('#notes-textarea')!
    const preview    = this.el.querySelector<HTMLElement>('#notes-preview')!
    const count      = this.el.querySelector<HTMLElement>('#notes-count')!
    const status     = this.el.querySelector<HTMLElement>('#notes-save-status')!
    const previewBtn = this.el.querySelector<HTMLButtonElement>('#notes-preview-btn')!

    // Auto-save on input
    textarea.addEventListener('input', () => {
      notesModule.setContent(textarea.value)
      count.textContent = `${notesModule.charCount().toLocaleString()} chars · ${notesModule.wordCount()} words`
      status.textContent = 'Saving…'
      status.style.color = 'var(--color-text-muted)'
      setTimeout(() => { status.textContent = 'Saved'; status.style.color = '' }, 2200)
      if (this.previewMode) preview.innerHTML = notesModule.renderMarkdown()
    })

    // Tab key inserts 2 spaces
    textarea.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        e.preventDefault()
        const s = textarea.selectionStart
        textarea.value = textarea.value.slice(0, s) + '  ' + textarea.value.slice(textarea.selectionEnd)
        textarea.selectionStart = textarea.selectionEnd = s + 2
        notesModule.setContent(textarea.value)
      }
    })

    // Preview toggle
    previewBtn.addEventListener('click', () => {
      this.previewMode = !this.previewMode
      textarea.classList.toggle('notes-textarea--hidden', this.previewMode)
      preview.classList.toggle('notes-preview--hidden', !this.previewMode)
      if (this.previewMode) preview.innerHTML = notesModule.renderMarkdown()
        || '<p class="notes-preview-empty">Nothing to preview yet.</p>'
      previewBtn.style.color = this.previewMode ? 'var(--color-accent-primary)' : ''
    })

    // Copy
    this.el.querySelector('#notes-copy-btn')!.addEventListener('click', async () => {
      await notesModule.copyToClipboard()
      toastManager.success('Copied to clipboard.')
    })

    // Export
    this.el.querySelector('#notes-export-btn')!.addEventListener('click', () => {
      notesModule.exportTxt()
      toastManager.success('Downloaded as .txt')
    })

    // Back / close
    this.el.querySelector('.drawer-back-btn')?.addEventListener('click', () => {
      const drawer = this.el.closest('.drawer') as HTMLElement | null
      if (!drawer) return
      drawer.classList.remove('drawer--open')
      drawer.hidden = true
    })
  }
}
