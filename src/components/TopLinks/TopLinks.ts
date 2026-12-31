import { topLinks, TOP_LINKS_EVENT } from '@/modules/topLinks'
import type { TopLink } from '@/modules/topLinks'
import { Modal } from '@/components/Modal/Modal'
import { faviconImg, hydrateFavicons, escapeHtml } from '@/utils/domHelpers'
import { toastManager } from '@/utils/ToastManager'
import { icon } from '@/utils/icons'
import { openMenu } from '@/utils/menu'
import { ExternalLink, Pencil, Plus, Trash2 } from 'lucide'

/** The user's shortcuts in the top bar, and a + to add one. Plain links: click opens here, middle-click opens a new tab, right-click edits or removes. */
export class TopLinks {
  private readonly el = document.createElement('nav')
  private readonly plus = document.createElement('button')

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
    this.render()
    window.addEventListener(TOP_LINKS_EVENT, () => this.render())
    void topLinks.loadLimit()
  }

  mount(target: HTMLElement): void { target.append(this.el, this.plus) }

  private render(): void {
    const links = topLinks.list()
    this.el.hidden = !links.length
    this.plus.hidden = links.length >= topLinks.max()
    this.el.innerHTML = links.map(l =>
      `<a class="btn btn--icon header-btn top-link" data-id="${escapeHtml(l.id)}" href="${escapeHtml(l.url)}" rel="noopener" aria-label="${escapeHtml(l.title)}" data-tooltip="${escapeHtml(l.title)}">${faviconImg(l.url, l.title, 'top-link__icon', 64)}</a>`).join('')
    hydrateFavicons(this.el)
  }

  private showMenu(link: TopLink, x: number, y: number): void {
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
      ${edit ? '' : '<p class="top-link-hint">Right-click a shortcut to edit or remove it.</p>'}`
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
    })
    modal.open()
  }
}
