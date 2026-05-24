import { storageManager } from '@/utils/StorageManager'
import { toastManager } from '@/utils/ToastManager'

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

// ─── 5 default services — user can remove/add ──────────────────────────────
const DEFAULTS: QuickLink[] = [
  {
    id: 'youtube', title: 'YouTube', color: '#ff0000',
    url: 'https://youtube.com',
    searchUrl: 'https://www.youtube.com/results?search_query=',
  },
  {
    id: 'chatgpt', title: 'ChatGPT', color: '#10a37f',
    url: 'https://chatgpt.com',
    searchUrl: 'https://chatgpt.com/',   // opens chatgpt — query copied to clipboard
  },
  {
    id: 'claude', title: 'Claude', color: '#cc785c',
    url: 'https://claude.ai/new',
    searchUrl: 'https://claude.ai/new',  // opens claude — query copied to clipboard
  },
  {
    id: 'github', title: 'GitHub', color: '#6e40c9',
    url: 'https://github.com',
    searchUrl: 'https://github.com/search?q=',
  },
  {
    id: 'stackoverflow', title: 'Stack', color: '#f58025',
    url: 'https://stackoverflow.com',
    searchUrl: 'https://stackoverflow.com/search?q=',
  },
]

function getLinks(): QuickLink[] {
  const saved = storageManager.get<QuickLink[]>(KEY)
  // First time: use defaults
  if (!saved) {
    storageManager.set(KEY, DEFAULTS)
    return [...DEFAULTS]
  }
  return saved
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
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }
  getElement(): HTMLElement        { return this.el }

  private render(): void {
    const links = getLinks()

    this.el.innerHTML = `
      <div class="quick-links__row" role="list">
        ${links.map(l => this.linkCard(l)).join('')}
        ${links.length < 8
          ? `<button class="quick-links__add btn" id="ql-add"
                    aria-label="Add quick link" data-tooltip="Add shortcut">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
                   stroke="currentColor" stroke-width="2.5" aria-hidden="true">
                <line x1="12" y1="5" x2="12" y2="19"/>
                <line x1="5" y1="12" x2="19" y2="12"/>
              </svg>
            </button>`
          : ''}
      </div>
    `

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
    return `
      <button class="ql-card-btn" data-id="${l.id}"
              aria-label="${l.title}" data-tooltip="${l.title}${hasSearch ? ' (search or open)' : ''}">
        <img class="ql-card__icon"
             src="${faviconUrl(l.url)}" alt="" aria-hidden="true"
             onerror="this.style.display='none';this.nextElementSibling.style.display='flex'"
        />
        <span class="ql-card__fallback" style="display:none;background:${l.color}">
          ${initials(l.title)}
        </span>
        <span class="ql-card__label">${l.title}</span>
      </button>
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

        <!-- Preview row — auto-filled -->
        <div class="ql-preview-row" id="ql-preview" style="display:none">
          <img class="ql-preview-icon" id="ql-preview-icon" src="" alt="" />
          <span class="ql-preview-title" id="ql-preview-title"></span>
          <span class="ql-preview-badge">Auto-detected</span>
        </div>

        <input class="input" id="ql-url"    type="url"  placeholder="https://example.com" aria-label="Website URL" />
        <input class="input" id="ql-title"  type="text" placeholder="Name (auto-detected from site)" aria-label="Name" maxlength="20" />
        <input class="input" id="ql-search" type="url"  placeholder="Search URL (optional) e.g. https://site.com/search?q="
               aria-label="Search URL (optional)" />
        <div style="display:flex;gap:var(--space-2);flex-wrap:wrap">
          ${PALETTE.map(c => `
            <button type="button" class="ql-color-dot" data-color="${c}" style="background:${c}" aria-label="Color"></button>
          `).join('')}
        </div>
        <button class="btn btn--primary" id="ql-save" style="width:100%;justify-content:center">Add shortcut</button>
      </div>
    `

    overlay.appendChild(panel)
    document.body.appendChild(overlay)
    requestAnimationFrame(() => overlay.classList.add('modal-overlay--visible'))

    let selectedColor = PALETTE[0]
    const urlInput    = panel.querySelector<HTMLInputElement>('#ql-url')!
    const titleInput  = panel.querySelector<HTMLInputElement>('#ql-title')!
    const searchInput = panel.querySelector<HTMLInputElement>('#ql-search')!

    const closeModal = () => {
      overlay.classList.remove('modal-overlay--visible')
      overlay.addEventListener('transitionend', () => overlay.remove(), { once: true })
    }

    panel.querySelector('.modal__close')?.addEventListener('click', closeModal)
    overlay.addEventListener('click', (e) => { if (e.target === overlay) closeModal() })

    panel.querySelectorAll<HTMLButtonElement>('.ql-color-dot').forEach(dot => {
      dot.addEventListener('click', () => {
        panel.querySelectorAll('.ql-color-dot').forEach(d => d.classList.remove('ql-color-dot--active'))
        dot.classList.add('ql-color-dot--active')
        selectedColor = dot.dataset.color!
      })
    })
    panel.querySelector<HTMLButtonElement>('.ql-color-dot')?.classList.add('ql-color-dot--active')

    const previewRow   = panel.querySelector<HTMLElement>('#ql-preview')!
    const previewIcon  = panel.querySelector<HTMLImageElement>('#ql-preview-icon')!
    const previewTitle = panel.querySelector<HTMLElement>('#ql-preview-title')!

    let fetchTimer: ReturnType<typeof setTimeout> | null = null

    const autoFetch = async (rawUrl: string) => {
      const url = rawUrl.trim()
      if (!url) { previewRow.style.display = 'none'; return }

      let domain: string
      try { domain = new URL(url).hostname } catch { return }

      // Show favicon immediately from Google's API
      const fav = `https://www.google.com/s2/favicons?domain=${domain}&sz=64`
      previewIcon.src = fav
      previewIcon.onerror = () => { previewIcon.style.display = 'none' }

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
      previewRow.style.display = 'flex'

      // Auto-fill title input if user hasn't typed anything yet
      if (!titleInput.value) titleInput.value = title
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
    const menu = document.createElement('div')
    menu.className = 'ql-ctx card'
    menu.style.cssText = `position:fixed;left:${x}px;top:${y}px;z-index:500;min-width:140px;padding:var(--space-1) 0`
    menu.innerHTML = `
      <button class="ql-ctx-item ql-ctx-item--danger" data-action="remove">🗑 Remove</button>
    `
    document.body.appendChild(menu)
    menu.querySelector<HTMLButtonElement>('[data-action="remove"]')?.addEventListener('click', () => {
      saveLinks(getLinks().filter(l => l.id !== id))
      this.render()
      menu.remove()
      toastManager.info('Shortcut removed.')
    })
    const dismiss = (e: MouseEvent) => {
      if (!menu.contains(e.target as Node)) { menu.remove(); document.removeEventListener('click', dismiss) }
    }
    setTimeout(() => document.addEventListener('click', dismiss), 50)
  }
}
