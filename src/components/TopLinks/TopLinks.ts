import { topLinks, TOP_LINKS_EVENT } from '@/modules/topLinks'
import type { TopLink } from '@/modules/topLinks'
import { userPrefs } from '@/modules/userPrefs'
import { Modal } from '@/components/Modal/Modal'
import { faviconImg, hydrateFavicons, escapeHtml } from '@/utils/domHelpers'
import { toastManager } from '@/utils/ToastManager'
import { icon } from '@/utils/icons'
import { storageManager } from '@/utils/StorageManager'
import { openMenu } from '@/utils/menu'
import { ExternalLink, Pencil, Plus, Trash2 } from 'lucide'

const KEY_TIP = 'scopiel_top_links_tip'          // the tip about dragging and right-clicking was shown

/** The user's shortcuts in the top bar, and a + to add one. Plain links: click opens here, middle-click opens a new tab, right-click edits or removes, dragging changes the order. */
export class TopLinks {
  private readonly el = document.createElement('nav')
  private readonly plus = document.createElement('button')
  private dragging = false
  private closeTip = (): void => {}

  constructor() {
    this.el.className = 'top-links'
    this.el.setAttribute('aria-label', 'Your shortcuts')
    this.plus.type = 'button'
    this.plus.className = 'btn btn--icon header-btn top-link-add'
    this.plus.setAttribute('aria-label', 'Add a shortcut to the top bar')
    this.plus.dataset.tooltip = 'Add a shortcut'
    this.plus.innerHTML = icon(Plus, 20)
    this.plus.addEventListener('click', () => this.openForm())
    this.el.addEventListener('contextmenu', e => {
      const id = (e.target as Element).closest<HTMLElement>('.top-link')?.dataset.id
      const link = topLinks.list().find(l => l.id === id)
      if (!link) return
      e.preventDefault()
      this.showMenu(link, e.clientX, e.clientY)
    })
    this.el.addEventListener('scroll', () => this.markEdges(), { passive: true })
    this.el.addEventListener('wheel', e => {                                   // an ordinary mouse wheel moves the row too
      if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || this.el.scrollWidth <= this.el.clientWidth) return
      e.preventDefault()
      this.el.scrollLeft += e.deltaY
    }, { passive: false })
    new ResizeObserver(() => this.markEdges()).observe(this.el)
    this.el.addEventListener('dragstart', e => this.startDrag(e))
    this.render()
    window.addEventListener(TOP_LINKS_EVENT, () => this.render())
    window.addEventListener('scopiel:prefs-changed', () => this.render())      // Gmail shown or removed
    void topLinks.loadLimit()
  }

  mount(target: HTMLElement): void { target.append(this.el, this.plus) }

  private render(): void {
    if (this.dragging) return                                                  // drawn again when the drag ends
    const links = topLinks.list()
    this.el.hidden = !links.length
    this.plus.hidden = links.length >= topLinks.max() && userPrefs.get().gmailOn
    this.el.innerHTML = links.map(l =>
      `<a class="btn btn--icon header-btn top-link" data-id="${escapeHtml(l.id)}" href="${escapeHtml(l.url)}" rel="noopener" aria-label="${escapeHtml(l.title)}" data-tooltip="${escapeHtml(l.title)}">${faviconImg(l.url, l.title, 'top-link__icon', 64)}</a>`).join('')
    hydrateFavicons(this.el)
    this.markEdges()
  }

  /** Icons fade out at an edge that has more of them behind it. */
  private markEdges(): void {
    const { scrollLeft, scrollWidth, clientWidth } = this.el
    this.el.classList.toggle('has-more-left', scrollLeft > 2)
    this.el.classList.toggle('has-more-right', scrollWidth - clientWidth - scrollLeft > 2)
  }

  /** Once, under the first shortcut someone adds: nothing on the icons shows that they can be dragged and right-clicked. */
  private showTip(id: string): void {
    const link = (): HTMLElement | null => this.el.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`)
    if (storageManager.get(KEY_TIP) || !link()) return
    storageManager.set(KEY_TIP, true)
    const tip = document.createElement('div')
    tip.className = 'top-link-tip'
    tip.setAttribute('role', 'status')
    tip.innerHTML = '<p>Drag to move it. Right-click to edit or remove it.</p><button class="btn btn--primary" type="button">Got it</button>'
    document.body.append(tip)
    const listening = new AbortController(), { signal } = listening
    const close = this.closeTip = (): void => { tip.remove(); listening.abort() }
    const place = (): void => {
      const at = link()?.getBoundingClientRect()
      if (!at) { close(); return }                                             // taken away again with Undo
      const middle = at.left + at.width / 2, left = Math.max(8, Math.min(middle - tip.offsetWidth / 2, window.innerWidth - tip.offsetWidth - 8))
      tip.style.left = `${left}px`
      tip.style.top = `${at.bottom + 12}px`
      tip.style.setProperty('--arrow', `${middle - left}px`)
    }
    place()
    tip.querySelector('button')!.addEventListener('click', close)
    document.addEventListener('keydown', e => { if (e.key === 'Escape') close() }, { signal })
    window.addEventListener('resize', place, { signal })
    window.addEventListener(TOP_LINKS_EVENT, place, { signal })
    this.el.addEventListener('scroll', place, { signal, passive: true })
  }

  /** The icon moves along the row while it is dragged. Only a drop in the top bar saves that; anywhere else it goes back. */
  private startDrag(start: DragEvent): void {
    const link = (start.target as Element).closest?.<HTMLElement>('.top-link')
    if (!link) return
    this.closeTip()
    this.dragging = true
    start.dataTransfer!.effectAllowed = 'all'                                  // still a link: it can be dropped on Chrome's bookmarks bar too
    setTimeout(() => { if (this.dragging) link.classList.add('is-dragging') }, 0)
    const ended = new AbortController(), listen = { signal: ended.signal, capture: true }
    const links = (): HTMLElement[] => [...this.el.querySelectorAll<HTMLElement>('.top-link')]
    const inBar = (e: DragEvent): boolean => {
      if (e.clientY > this.el.getBoundingClientRect().bottom) return false
      e.preventDefault(); e.stopPropagation()
      return true
    }
    const move = (e: DragEvent): void => {
      if (!inBar(e)) return
      e.dataTransfer!.dropEffect = 'move'
      const next = links().find(l => { const r = l.getBoundingClientRect(); return l !== link && e.clientX < r.left + r.width / 2 }) ?? null
      if (next !== link.nextElementSibling) this.el.insertBefore(link, next)
    }
    document.addEventListener('dragover', move, listen)
    document.addEventListener('dragenter', move, listen)                       // an icon that slides under the pointer sends this one; unanswered, Chrome refuses a drop right then
    document.addEventListener('drop', e => { if (inBar(e)) topLinks.reorder(links().map(l => l.dataset.id!)) }, listen)
    document.addEventListener('dragend', () => { ended.abort(); this.dragging = false; this.render() }, listen)
  }

  private showMenu(link: TopLink, x: number, y: number): void {
    this.closeTip()
    openMenu(x, y, [
      { label: 'Open in new tab', ico: ExternalLink, run: () => { window.open(link.url, '_blank', 'noopener') } },
      { label: 'Edit', ico: Pencil, run: () => this.openForm(link) },
      null,
      { label: 'Remove', ico: Trash2, danger: true, run: () => {
        const at = topLinks.list().findIndex(l => l.id === link.id)
        topLinks.remove(link.id)
        toastManager.undo(`“${link.title}” removed from the top bar`, () => topLinks.restore(link, at))
      } },
    ])
  }

  /** Adds a shortcut, or changes the given one. */
  private openForm(edit?: TopLink): void {
    const form = document.createElement('form')
    form.className = 'ql-form'
    form.noValidate = true
    form.innerHTML = `
      <label class="ql-field">
        <span class="ql-field__label">Website</span>
        <input class="input" name="url" type="text" inputmode="url" placeholder="example.com" autocomplete="off" spellcheck="false" />
      </label>
      <label class="ql-field">
        <span class="ql-field__label">Name <em>optional</em></span>
        <input class="input" name="title" type="text" maxlength="40" autocomplete="off" />
      </label>
      <div class="search-add-engine-error" role="alert" hidden></div>
      <button class="btn btn--primary ql-save" type="submit">${edit ? 'Save' : 'Add shortcut'}</button>
      ${edit || userPrefs.get().gmailOn ? '' : '<button class="btn btn--ghost" type="button" data-act="gmail">Bring back Gmail</button>'}
      ${edit ? '' : '<p class="top-link-hint">Drag shortcuts to reorder them. Right-click one to edit or remove it.</p>'}`
    const modal = new Modal({ title: edit ? 'Edit shortcut' : 'Add to the top bar', content: form, size: 'sm' })
    const field = (name: string): HTMLInputElement => form.querySelector<HTMLInputElement>(`[name="${name}"]`)!
    if (edit) { field('url').value = edit.url; field('title').value = edit.title }
    const error = form.querySelector<HTMLElement>('[role="alert"]')!
    form.addEventListener('input', () => { error.hidden = true })
    form.addEventListener('submit', e => {
      e.preventDefault()
      const title = field('title').value, url = field('url').value
      const problem = edit ? topLinks.update(edit.id, title, url) : topLinks.add(title, url)
      if (problem) { error.textContent = problem; error.hidden = false; field('url').focus(); return }
      modal.close()
      if (edit) return
      const added = topLinks.list().at(-1)!
      toastManager.undo(`“${added.title}” added to the top bar`, () => topLinks.remove(added.id))
      this.el.scrollLeft = this.el.scrollWidth                                 // the new one is at the end
      this.showTip(added.id)
    })
    form.querySelector('[data-act="gmail"]')?.addEventListener('click', () => { userPrefs.set('gmailOn', true); modal.close() })
    modal.open()
  }
}
