import { storageManager } from '@/utils/StorageManager'
import { logger } from '@/utils/Logger'

const KEY_NOTES = 'scopiel_notes'

class NotesModule {
  private content  = ''
  private saveTimer: ReturnType<typeof setTimeout> | null = null

  init(): void {
    this.content = storageManager.get<string>(KEY_NOTES) ?? ''
    logger.debug('Notes', `Loaded ${this.content.length} chars`)
  }

  getContent(): string { return this.content }

  setContent(text: string): void {
    this.content = text
    if (this.saveTimer) clearTimeout(this.saveTimer)
    this.saveTimer = setTimeout(() => {
      storageManager.set(KEY_NOTES, this.content)
      logger.debug('Notes', 'Auto-saved')
    }, 2000)
  }

  saveNow(): void {
    if (this.saveTimer) { clearTimeout(this.saveTimer); this.saveTimer = null }
    storageManager.set(KEY_NOTES, this.content)
  }

  exportTxt(): void {
    const blob = new Blob([this.content], { type: 'text/plain;charset=utf-8' })
    const url  = URL.createObjectURL(blob)
    const a    = document.createElement('a')
    a.href     = url
    a.download = `scopiel-notes-${new Date().toISOString().slice(0, 10)}.txt`
    a.click()
    URL.revokeObjectURL(url)
    logger.info('Notes', 'Exported as .txt')
  }

  async copyToClipboard(): Promise<void> {
    await navigator.clipboard.writeText(this.content)
  }

  charCount(): number { return this.content.length }
  wordCount(): number {
    return this.content.trim() ? this.content.trim().split(/\s+/).length : 0
  }

  renderMarkdown(): string {
    return this.content
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/^#{3}\s+(.+)$/gm, '<h3>$1</h3>')
      .replace(/^#{2}\s+(.+)$/gm, '<h2>$1</h2>')
      .replace(/^#{1}\s+(.+)$/gm, '<h1>$1</h1>')
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g,     '<em>$1</em>')
      .replace(/`(.+?)`/g,       '<code>$1</code>')
      .replace(/^[-*]\s+(.+)$/gm,'<li>$1</li>')
      .replace(/(<li>.*<\/li>)/s, '<ul>$1</ul>')
      .replace(/\n\n/g, '</p><p>')
      .replace(/^([^<\n].+)$/gm,  '$1<br>')
  }
}

export const notesModule = new NotesModule()
