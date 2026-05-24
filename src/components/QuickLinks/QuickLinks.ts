import { storageManager } from '@/utils/StorageManager'
import { toastManager } from '@/utils/ToastManager'

interface QuickLink {
  id:    string
  title: string
  url:   string
  color: string
}

const KEY = 'scopiel_quick_links'

const PALETTE = ['#7c6eff','#f97316','#4ade80','#38bdf8','#f87171','#c084fc','#fbbf24','#34d399']

function getLinks(): QuickLink[] {
  return storageManager.get<QuickLink[]>(KEY) ?? []
}

function saveLinks(links: QuickLink[]): void {
  storageManager.set(KEY, links)
}

function faviconUrl(url: string): string {
  try { return `https://www.google.com/s2/favicons?domain=${new URL(url).hostname}&sz=32` }
  catch { return '' }
}

function initials(title: string): string {
  return title.trim().slice(0, 2).toUpperCase()
}

export class QuickLinks {
  private readonly el: HTMLElement

  constructor() {
    this.el = document.createElement('div')
    this.el.className = 'quick-links'
    this.el.setAttribute('aria-label', 'Quick links')
    this.render()
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }
  getElement(): HTMLElement        { return this.el }

  private render(): void {
    const links = getLinks()

    this.el.innerHTML = `
      <div class="quick-links__row" role="list">
        ${links.map(l => this.linkCard(l)).join('')}
        <button class="quick-links__add btn" id="ql-add" aria-label="Add quick link" data-tooltip="Add shortcut">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
            <line x1="12" y1="5" x2="12" y2="19"/>
            <line x1="5" y1="12" x2="19" y2="12"/>
          </svg>
        </button>
      </div>
    `

    // Wire link clicks and context menu
    this.el.querySelectorAll<HTMLAnchorElement>('.ql-card').forEach(card => {
      card.addEventListener('contextmenu', (e) => {
        e.preventDefault()
        this.showCtxMenu(card.dataset.id!, e.clientX, e.clientY)
      })
    })

    this.el.querySelector('#ql-add')?.addEventListener('click', () => this.showAddModal())
  }

  private linkCard(l: QuickLink): string {
    return `
      <a class="ql-card" href="${l.url}" target="_blank" rel="noopener noreferrer"
         data-id="${l.id}" role="listitem" aria-label="${l.title}" data-tooltip="${l.title}">
        <img class="ql-card__icon"
             src="${faviconUrl(l.url)}" alt="" aria-hidden="true"
             onerror="this.style.display='none';this.nextElementSibling.style.display='flex'"
        />
        <span class="ql-card__fallback" style="display:none;background:${l.color}">
          ${initials(l.title)}
        </span>
        <span class="ql-card__label">${l.title}</span>
      </a>
    `
  }

  private showAddModal(): void {
    document.querySelector('.ql-modal-overlay')?.remove()

    const overlay = document.createElement('div')
    overlay.className = 'modal-overlay ql-modal-overlay'

    const panel = document.createElement('div')
    panel.className = 'modal modal--sm'
    panel.innerHTML = `
      <div class="modal__header">
        <h3 class="modal__title">Add shortcut</h3>
        <button class="btn btn--icon modal__close" aria-label="Close">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
          </svg>
        </button>
      </div>
      <div class="modal__body" style="display:flex;flex-direction:column;gap:var(--space-3)">
        <input class="input" id="ql-url"   type="url"  placeholder="https://example.com" aria-label="Website URL" />
        <input class="input" id="ql-title" type="text" placeholder="Name"                aria-label="Shortcut name" maxlength="20" />
        <div style="display:flex;gap:var(--space-2);flex-wrap:wrap">
          ${PALETTE.map(c => `
            <button type="button" class="ql-color-dot" data-color="${c}"
                    style="background:${c}" aria-label="Color"></button>
          `).join('')}
        </div>
        <button class="btn btn--primary" id="ql-save" style="width:100%;justify-content:center">
          Add shortcut
        </button>
      </div>
    `

    overlay.appendChild(panel)
    document.body.appendChild(overlay)
    requestAnimationFrame(() => overlay.classList.add('modal-overlay--visible'))

    let selectedColor = PALETTE[0]
    const urlInput   = panel.querySelector<HTMLInputElement>('#ql-url')!
    const titleInput = panel.querySelector<HTMLInputElement>('#ql-title')!

    panel.querySelector('.modal__close')?.addEventListener('click', () => {
      overlay.classList.remove('modal-overlay--visible')
      overlay.addEventListener('transitionend', () => overlay.remove(), { once: true })
    })
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        overlay.classList.remove('modal-overlay--visible')
        overlay.addEventListener('transitionend', () => overlay.remove(), { once: true })
      }
    })

    panel.querySelectorAll<HTMLButtonElement>('.ql-color-dot').forEach(dot => {
      dot.addEventListener('click', () => {
        panel.querySelectorAll('.ql-color-dot').forEach(d => d.classList.remove('ql-color-dot--active'))
        dot.classList.add('ql-color-dot--active')
        selectedColor = dot.dataset.color!
      })
    })
    panel.querySelector<HTMLButtonElement>('.ql-color-dot')?.classList.add('ql-color-dot--active')

    // Auto-fill title from URL
    urlInput.addEventListener('blur', async () => {
      const url = urlInput.value.trim()
      if (url && !titleInput.value) {
        try { titleInput.value = new URL(url).hostname.replace('www.', '') } catch { /* ignore */ }
      }
    })

    panel.querySelector('#ql-save')?.addEventListener('click', () => {
      const url   = urlInput.value.trim()
      const title = titleInput.value.trim()
      if (!url || !title) { toastManager.warning('Enter a URL and name.'); return }
      try { new URL(url) } catch { toastManager.error('Invalid URL.'); return }

      const links = getLinks()
      links.push({ id: crypto.randomUUID(), title, url, color: selectedColor })
      saveLinks(links)
      overlay.classList.remove('modal-overlay--visible')
      overlay.addEventListener('transitionend', () => overlay.remove(), { once: true })
      this.render()
      toastManager.success(`"${title}" added.`)
    })

    requestAnimationFrame(() => urlInput.focus())
  }

  private showCtxMenu(id: string, x: number, y: number): void {
    document.querySelector('.ql-ctx')?.remove()

    const menu = document.createElement('div')
    menu.className = 'ql-ctx card'
    menu.style.cssText = `position:fixed;left:${x}px;top:${y}px;z-index:500;min-width:140px;padding:var(--space-1) 0`
    menu.innerHTML = `
      <button class="ql-ctx-item" data-action="edit">✏️ Edit</button>
      <button class="ql-ctx-item ql-ctx-item--danger" data-action="remove">🗑 Remove</button>
    `
    document.body.appendChild(menu)

    menu.querySelectorAll<HTMLButtonElement>('[data-action]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (btn.dataset.action === 'remove') {
          const links = getLinks().filter(l => l.id !== id)
          saveLinks(links)
          this.render()
          toastManager.info('Shortcut removed.')
        }
        menu.remove()
      })
    })

    const dismiss = (e: MouseEvent) => {
      if (!menu.contains(e.target as Node)) { menu.remove(); document.removeEventListener('click', dismiss) }
    }
    setTimeout(() => document.addEventListener('click', dismiss), 50)
  }
}
