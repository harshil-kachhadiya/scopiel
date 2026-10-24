import { notesModule } from '@/modules/notes'
import { icon } from '@/utils/icons'
import { userPrefs } from '@/modules/userPrefs'
import { Pin, X, FolderOpen } from 'lucide'

/** Card colours: background, text. Picked per note from its id so a note keeps its colour. */
const COLORS: Array<[string, string]> = [
  ['#d9f94a', '#141414'], ['#ff7a1a', '#ffffff'], ['#a78bfa', '#1b1035'], ['#bfe3ff', '#0f2a44'],
  ['#ffd23f', '#141414'], ['#1c1f2a', '#ffffff'], ['#ffb3d1', '#3a0f25'],
]
const hash = (id: string): number => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)

/** Pinned notes on the home screen: a fan of overlapping coloured cards. Click one to open that note. */
export class PinnedNote {
  private readonly el = document.createElement('div')

  constructor() {
    this.el.className = 'pinned-stack'
    this.el.hidden = true
    this.el.setAttribute('aria-label', 'Pinned notes')
    window.addEventListener('scopiel:notes-changed', () => this.render())
    window.addEventListener('scopiel:prefs-changed', () => this.render())
    this.render()
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }

  private render(): void {
    const notes = notesModule.getPinnedNotes()
    const style = userPrefs.get().pinStyle
    this.el.hidden = notes.length === 0 || style === 'off'
    this.el.replaceChildren()
    this.el.className = (style === 'folder' ? 'pinned-folder' : 'pinned-stack') + (userPrefs.get().pinLook === 'glass' ? ' pin--glass' : '')
    this.el.style.removeProperty('--w')
    if (this.el.hidden) return
    if (style === 'folder') { this.renderFolder(notes); return }
    notes.forEach((n, i) => {
      const [bg, fg] = COLORS[hash(n.id) % COLORS.length]
      const card = document.createElement('div')
      card.className = 'pinned-card'
      card.tabIndex = 0
      card.setAttribute('role', 'button')
      card.style.cssText = `--bg:${bg};--fg:${fg};--x:${i * 38}px;--r:${(i % 2 ? 1 : -1) * (3 + (i * 2) % 6)}deg;--y:${(i % 3) * 8}px;--z:${i + 1}`

      const doc = new DOMParser().parseFromString(n.content_html.replace(/<\/(p|div|h[1-6]|li)>|<br\s*\/?>/gi, '$&\n'), 'text/html')
      const text = (doc.body.textContent ?? '').replace(/\n{2,}/g, '\n').trim()

      const head = document.createElement('span'); head.className = 'pinned-card__head'
      const title = document.createElement('span'); title.textContent = n.title || 'Untitled'
      head.innerHTML = icon(Pin, 12); head.appendChild(title)
      const body = document.createElement('span'); body.className = 'pinned-card__body'
      body.textContent = text || 'Empty note'
      const off = document.createElement('button'); off.type = 'button'; off.className = 'pinned-card__off'
      off.setAttribute('aria-label', 'Unpin'); off.innerHTML = icon(X, 13)
      off.addEventListener('click', (e) => { e.stopPropagation(); notesModule.togglePin(n.id) })

      const open = (): void => { window.dispatchEvent(new CustomEvent('scopiel:open-note', { detail: n.id })) }
      card.addEventListener('click', open)
      card.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open() } })
      card.append(head, body, off)
      this.el.appendChild(card)
    })
    this.el.style.setProperty('--w', `${190 + Math.max(0, notes.length - 1) * 38}px`)
  }

  private preview(html: string): string {
    const doc = new DOMParser().parseFromString(html.replace(/<\/(p|div|h[1-6]|li)>|<br\s*\/?>/gi, '$&\n'), 'text/html')
    return (doc.body.textContent ?? '').replace(/\n{2,}/g, '\n').trim()
  }

  /** Folder style: a glass folder; hover it and the pinned notes rise out as white cards. */
  private renderFolder(notes: ReturnType<typeof notesModule.getPinnedNotes>): void {
    const cards = document.createElement('div'); cards.className = 'pf-cards'
    notes.forEach((n, i) => {
      const card = document.createElement('div')
      card.className = 'pf-card'; card.tabIndex = 0; card.setAttribute('role', 'button')
      card.style.cssText = `--bg:${COLORS[hash(n.id) % COLORS.length][0]};--i:${i};--tilt:${(i % 2 ? 1 : -1) * 1.6}deg`
      const title = document.createElement('span'); title.className = 'pf-card__title'; title.textContent = n.title || 'Untitled'
      const body = document.createElement('span'); body.className = 'pf-card__body'; body.textContent = this.preview(n.content_html) || 'Empty note'
      const off = document.createElement('button'); off.type = 'button'; off.className = 'pf-card__off'
      off.setAttribute('aria-label', 'Unpin'); off.innerHTML = icon(X, 12)
      off.addEventListener('click', (e) => { e.stopPropagation(); notesModule.togglePin(n.id) })
      const open = (): void => { window.dispatchEvent(new CustomEvent('scopiel:open-note', { detail: n.id })) }
      card.addEventListener('click', open)
      card.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open() } })
      card.append(title, body, off)
      cards.appendChild(card)
    })
    const folder = document.createElement('div'); folder.className = 'pf-folder'
    folder.innerHTML = '<span class="pf-folder__back"></span><span class="pf-folder__front"></span>'
    const label = document.createElement('div'); label.className = 'pf-label'
    label.innerHTML = `<span class="pf-label__name">${icon(FolderOpen, 13)}Pinned notes</span><span class="pf-label__count">${notes.length} ${notes.length === 1 ? 'note' : 'notes'}</span>`
    this.el.tabIndex = 0
    this.el.append(cards, folder, label)
  }
}
