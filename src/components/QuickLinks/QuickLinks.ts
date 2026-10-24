import { storageManager } from '@/utils/StorageManager'
import { toastManager } from '@/utils/ToastManager'
import { icon } from '@/utils/icons'
import { escapeHtml, faviconImg, hydrateFavicons } from '@/utils/domHelpers'
import { ExternalLink, Link2, Plus, Trash2, X } from 'lucide'

interface QuickLink {
  id:         string
  title:      string
  url:        string         // opened when no search text
  searchUrl?: string         // opened with query appended when search bar has text
  color:      string
  isDefault?: boolean        // user can remove defaults too
}

const KEY = 'scopiel_quick_links'

const PALETTE = ['#7c6eff','#f97316','#4ade80','#38bdf8','#f87171','#c084fc','#fbbf24','#34d399']

function getLinks(): QuickLink[] {
  return storageManager.get<QuickLink[]>(KEY) ?? []
}

function saveLinks(links: QuickLink[]): void {
  storageManager.set(KEY, links)
}

// Get current search query from the search bar
function getSearchQuery(): string {
  return (document.getElementById('search-input') as HTMLInputElement | null)?.value?.trim() ?? ''
}

// Services where the query can't be appended to URL — copy to clipboard instead
const COPY_SERVICES = new Set(['chatgpt', 'claude'])

export class QuickLinks {
  private readonly el: HTMLElement

  constructor() {
    this.el = document.createElement('div')
    this.el.className = 'quick-links'
    this.el.setAttribute('aria-label', 'Quick links')
    this.render()
    window.addEventListener('scopiel:quicklinks-changed', () => this.render())
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }
  getElement(): HTMLElement        { return this.el }

  private render(): void {
    const links = getLinks()

    this.el.innerHTML = `
      <div class="quick-links__row" role="list">
        ${links.map(l => this.linkCard(l)).join('')}
        ${links.length < 8
          ? `<button class="quick-links__add" id="ql-add" type="button"
                    aria-label="Add shortcut" data-tooltip="Add a shortcut">
              <span class="quick-links__add-icon">${icon(Plus, 20, { stroke: 2 })}</span>
              <span class="quick-links__add-label">${links.length ? 'Add' : 'Add shortcut'}</span>
            </button>`
          : ''}
      </div>
    `
    hydrateFavicons(this.el)

    // Wire clicks
    this.el.querySelectorAll<HTMLButtonElement>('.ql-card-btn').forEach(btn => {
      const id = btn.dataset.id!
      const link = links.find(l => l.id === id)
      if (!link) return

      btn.addEventListener('click', async () => {
        const query = getSearchQuery()

        if (query && link.searchUrl) {
          // Has query in search bar — search on this service
          if (COPY_SERVICES.has(link.id)) {
            // Copy query to clipboard + open service (no URL-based search)
            await navigator.clipboard.writeText(query).catch(() => {})
            window.open(link.url, '_blank')
            toastManager.info(`Opened ${link.title} — query copied to clipboard.`)
          } else {
            window.open(link.searchUrl + encodeURIComponent(query), '_blank')
          }
        } else {
          window.open(link.url, '_blank')
        }
      })

      btn.addEventListener('contextmenu', (e) => {
        e.preventDefault()
        this.showCtxMenu(id, e.clientX, e.clientY)
      })
    })

    this.el.querySelector('#ql-add')?.addEventListener('click', () => this.showAddModal())
  }

  private linkCard(l: QuickLink): string {
    const hasSearch = !!l.searchUrl
    const title = escapeHtml(l.title)
    return `
      <button class="ql-card-btn" type="button" data-id="${escapeHtml(l.id)}" role="listitem"
              aria-label="${title}${hasSearch ? ' (search or open)' : ''}"
              data-tooltip="${title}${hasSearch ? ' • search or open' : ''}"
              style="--ql-color:${escapeHtml(l.color)}">
        <span class="ql-card__tile">${faviconImg(l.url, l.title, 'ql-card__icon', 64)}</span>
        <span class="ql-card__label">${title}</span>
      </button>
    `
  }

  private showAddModal(): void {
    document.querySelector('.ql-modal-overlay')?.remove()

    const overlay = document.createElement('div')
    overlay.className = 'modal-overlay ql-modal-overlay'

    const panel = document.createElement('div')
    panel.className = 'modal modal--sm ql-modal'
    panel.setAttribute('role', 'dialog')
    panel.setAttribute('aria-modal', 'true')
    panel.setAttribute('aria-label', 'Add shortcut')
    panel.innerHTML = `
      <div class="modal__header">
        <h3 class="modal__title">Add shortcut</h3>
        <button class="btn btn--icon modal__close" type="button" aria-label="Close">${icon(X, 18)}</button>
      </div>
      <div class="modal__body ql-form">

        <!-- Preview row — auto-filled -->
        <div class="ql-preview-row" id="ql-preview">
          <span class="ql-preview-icon" id="ql-preview-icon">${icon(Link2, 18)}</span>
          <span class="ql-preview-title" id="ql-preview-title">Paste a link to preview</span>
          <span class="ql-preview-badge" id="ql-preview-badge" hidden>Auto-detected</span>
        </div>

        <label class="ql-field">
          <span class="ql-field__label">Website</span>
          <input class="input" id="ql-url" type="url" placeholder="https://example.com" autocomplete="off" />
        </label>
        <label class="ql-field">
          <span class="ql-field__label">Name</span>
          <input class="input" id="ql-title" type="text" placeholder="Auto-detected from the site" maxlength="20" autocomplete="off" />
        </label>
        <label class="ql-field">
          <span class="ql-field__label">Search URL <em>optional</em></span>
          <input class="input" id="ql-search" type="url" placeholder="https://site.com/search?q=" autocomplete="off" />
        </label>
        <div class="ql-field">
          <span class="ql-field__label">Accent colour</span>
          <div class="ql-colors" role="radiogroup" aria-label="Accent colour">
            ${PALETTE.map((c, i) => `
              <button type="button" class="ql-color-dot" role="radio" aria-checked="${i === 0}"
                      data-color="${c}" style="background:${c}" aria-label="Colour ${i + 1}"></button>
            `).join('')}
          </div>
        </div>
        <button class="btn btn--primary ql-save" id="ql-save" type="button">Add shortcut</button>
      </div>
    `

    overlay.appendChild(panel)
    document.body.appendChild(overlay)
    requestAnimationFrame(() => overlay.classList.add('modal-overlay--visible'))

    let selectedColor = PALETTE[0]
    const urlInput    = panel.querySelector<HTMLInputElement>('#ql-url')!
    const titleInput  = panel.querySelector<HTMLInputElement>('#ql-title')!
    const searchInput = panel.querySelector<HTMLInputElement>('#ql-search')!

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); closeModal() }
      else if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') {
        e.preventDefault()
        panel.querySelector<HTMLButtonElement>('#ql-save')?.click()
      }
    }
    const closeModal = () => {
      document.removeEventListener('keydown', onKey, true)
      overlay.classList.remove('modal-overlay--visible')
      setTimeout(() => overlay.remove(), 240)
    }
    document.addEventListener('keydown', onKey, true)

    panel.querySelector('.modal__close')?.addEventListener('click', closeModal)
    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) closeModal() })

    panel.querySelectorAll<HTMLButtonElement>('.ql-color-dot').forEach(dot => {
      dot.addEventListener('click', () => {
        panel.querySelectorAll('.ql-color-dot').forEach(d => {
          d.classList.remove('ql-color-dot--active')
          d.setAttribute('aria-checked', 'false')
        })
        dot.classList.add('ql-color-dot--active')
        dot.setAttribute('aria-checked', 'true')
        selectedColor = dot.dataset.color!
      })
    })
    panel.querySelector<HTMLButtonElement>('.ql-color-dot')?.classList.add('ql-color-dot--active')

    const previewRow   = panel.querySelector<HTMLElement>('#ql-preview')!
    const previewIcon  = panel.querySelector<HTMLElement>('#ql-preview-icon')!
    const previewTitle = panel.querySelector<HTMLElement>('#ql-preview-title')!
    const previewBadge = panel.querySelector<HTMLElement>('#ql-preview-badge')!

    let fetchTimer: ReturnType<typeof setTimeout> | null = null

    const autoFetch = async (rawUrl: string) => {
      const url = rawUrl.trim()
      if (!url) {
        previewIcon.innerHTML = icon(Link2, 18)
        previewTitle.textContent = 'Paste a link to preview'
        previewBadge.hidden = true
        previewRow.classList.remove('ql-preview-row--ready')
        return
      }

      let domain: string
      try { domain = new URL(url).hostname } catch { return }

      // Show favicon immediately from Google's API (letter tile if it fails)
      previewIcon.innerHTML = faviconImg(domain, domain, 'ql-preview-icon__img', 64)
      hydrateFavicons(previewIcon)

      // Try to get title from Chrome history (sites the user has visited)
      let title = domain.replace('www.', '')
      try {
        const items = await new Promise<chrome.history.HistoryItem[]>((res) => {
          chrome.history.search({ text: domain, maxResults: 10 }, res)
        })
        // Find best match — prefer exact domain match with a real title
        const match = items.find(i => {
          try { return new URL(i.url ?? '').hostname === domain && i.title && i.title !== domain }
          catch { return false }
        })
        if (match?.title) title = match.title.slice(0, 30)
      } catch { /* fallback to domain */ }

      previewTitle.textContent = title
      previewBadge.hidden = false
      previewRow.classList.add('ql-preview-row--ready')

      // Auto-fill title input if user hasn't typed anything yet
      if (!titleInput.value) titleInput.value = title.slice(0, 20)
    }

    urlInput.addEventListener('input', () => {
      if (fetchTimer) clearTimeout(fetchTimer)
      fetchTimer = setTimeout(() => autoFetch(urlInput.value), 600)
    })

    urlInput.addEventListener('blur', () => autoFetch(urlInput.value))

    panel.querySelector('#ql-save')?.addEventListener('click', () => {
      const url   = urlInput.value.trim()
      const title = titleInput.value.trim()
      if (!url || !title) { toastManager.warning('Enter URL and name.'); return }
      try { new URL(url) } catch { toastManager.error('Invalid URL.'); return }

      const links = getLinks()
      links.push({
        id:        crypto.randomUUID(),
        title, url, color: selectedColor,
        searchUrl: searchInput.value.trim() || undefined,
      })
      saveLinks(links)
      closeModal()
      this.render()
      toastManager.success(`"${title}" added.`)
    })

    requestAnimationFrame(() => urlInput.focus())
  }

  private showCtxMenu(id: string, x: number, y: number): void {
    document.querySelector('.ql-ctx')?.remove()
    const link = getLinks().find(l => l.id === id)
    const menu = document.createElement('div')
    menu.className = 'ql-ctx card ctx-menu'
    menu.setAttribute('role', 'menu')
    menu.style.cssText = `position:fixed;left:${Math.min(x, window.innerWidth - 200)}px;top:${Math.min(y, window.innerHeight - 110)}px;z-index:500;`
    menu.innerHTML = `
      ${link ? `<button class="ql-ctx-item" role="menuitem" data-action="open">${icon(ExternalLink, 16)}<span>Open in new tab</span></button>` : ''}
      <button class="ql-ctx-item ql-ctx-item--danger" role="menuitem" data-action="remove">${icon(Trash2, 16)}<span>Remove</span></button>
    `
    document.body.appendChild(menu)
    menu.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true })

    const close = () => {
      menu.remove()
      document.removeEventListener('click', dismiss)
      document.removeEventListener('keydown', onKey)
    }
    menu.querySelector<HTMLButtonElement>('[data-action="open"]')?.addEventListener('click', () => {
      if (link) window.open(link.url, '_blank')
      close()
    })
    menu.querySelector<HTMLButtonElement>('[data-action="remove"]')?.addEventListener('click', () => {
      saveLinks(getLinks().filter(l => l.id !== id))
      this.render()
      close()
      toastManager.info('Shortcut removed.')
    })
    const dismiss = (e: MouseEvent) => { if (!menu.contains(e.target as Node)) close() }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    setTimeout(() => document.addEventListener('click', dismiss), 0)
    document.addEventListener('keydown', onKey)
  }
}
