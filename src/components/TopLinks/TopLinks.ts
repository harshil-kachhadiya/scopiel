import { topLinks, TOP_LINKS_EVENT } from '@/modules/topLinks'
import { faviconImg, hydrateFavicons, escapeHtml } from '@/utils/domHelpers'

/** The user's shortcuts in the top bar. Plain links: click opens here, middle-click opens a new tab. */
export class TopLinks {
  private readonly el = document.createElement('nav')

  constructor() {
    this.el.className = 'top-links'
    this.el.setAttribute('aria-label', 'Your shortcuts')
    this.render()
    window.addEventListener(TOP_LINKS_EVENT, () => this.render())
    void topLinks.loadLimit()
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }

  private render(): void {
    const links = topLinks.list()
    this.el.hidden = !links.length
    this.el.innerHTML = links.map(l =>
      `<a class="btn btn--icon header-btn top-link" href="${escapeHtml(l.url)}" rel="noopener" aria-label="${escapeHtml(l.title)}" data-tooltip="${escapeHtml(l.title)}">${faviconImg(l.url, l.title, 'top-link__icon', 64)}</a>`).join('')
    hydrateFavicons(this.el)
  }
}
