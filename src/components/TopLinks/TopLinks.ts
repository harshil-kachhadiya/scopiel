import { topLinks, TOP_LINKS_EVENT } from '@/modules/topLinks'
import { Modal } from '@/components/Modal/Modal'
import { faviconImg, hydrateFavicons, escapeHtml } from '@/utils/domHelpers'
import { toastManager } from '@/utils/ToastManager'
import { icon } from '@/utils/icons'
import { Plus } from 'lucide'

/** The user's shortcuts in the top bar, and a + to add one. Plain links: click opens here, middle-click opens a new tab. */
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
      `<a class="btn btn--icon header-btn top-link" href="${escapeHtml(l.url)}" rel="noopener" aria-label="${escapeHtml(l.title)}" data-tooltip="${escapeHtml(l.title)}">${faviconImg(l.url, l.title, 'top-link__icon', 64)}</a>`).join('')
    hydrateFavicons(this.el)
  }

  private openForm(): void {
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
      <button class="btn btn--primary ql-save" type="submit">Add shortcut</button>
      <p class="top-link-hint">You can remove shortcuts in Settings, under Home screen.</p>`
    const modal = new Modal({ title: 'Add to the top bar', content: form, size: 'sm' })
    const field = (name: string): HTMLInputElement => form.querySelector<HTMLInputElement>(`[name="${name}"]`)!
    const error = form.querySelector<HTMLElement>('[role="alert"]')!
    form.addEventListener('input', () => { error.hidden = true })
    form.addEventListener('submit', e => {
      e.preventDefault()
      const problem = topLinks.add(field('title').value, field('url').value)
      if (problem) { error.textContent = problem; error.hidden = false; field('url').focus(); return }
      const added = topLinks.list().at(-1)!
      modal.close()
      toastManager.undo(`“${added.title}” added to the top bar`, () => topLinks.remove(added.id))
    })
    modal.open()
  }
}
