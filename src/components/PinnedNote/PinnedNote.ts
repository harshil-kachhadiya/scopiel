import { notesModule } from '@/modules/notes'
import { icon } from '@/utils/icons'
import { Pin } from 'lucide'

/** A small sticky card on the home screen showing the pinned note. Click it to open the note. */
export class PinnedNote {
  private readonly el = document.createElement('button')

  constructor(private readonly openNotes: () => void) {
    this.el.type = 'button'
    this.el.className = 'pinned-note'
    this.el.hidden = true
    this.el.addEventListener('click', () => {
      const n = notesModule.getPinnedNote()
      if (!n) return
      this.openNotes()
      window.dispatchEvent(new CustomEvent('scopiel:open-note', { detail: n.id }))
    })
    window.addEventListener('scopiel:notes-changed', () => this.render())
    this.render()
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }

  private render(): void {
    const n = notesModule.getPinnedNote()
    this.el.hidden = !n
    if (!n) return
    const doc = new DOMParser().parseFromString(n.content_html.replace(/<\/(p|div|h[1-6]|li)>|<br\s*\/?>/gi, '$&\n'), 'text/html')
    const text = (doc.body.textContent ?? '').replace(/\n{2,}/g, '\n').trim()
    this.el.innerHTML = ''
    const head = document.createElement('span'); head.className = 'pinned-note__head'
    head.innerHTML = icon(Pin, 13)
    const title = document.createElement('span'); title.textContent = n.title || 'Untitled'
    head.appendChild(title)
    const body = document.createElement('span'); body.className = 'pinned-note__body'
    body.textContent = text || 'Empty note — click to write'
    this.el.append(head, body)
  }
}
