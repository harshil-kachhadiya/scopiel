import { storageManager } from '@/utils/StorageManager'

export interface SearchEngine {
  id:   string
  name: string
  url:  string
  icon: string
}

export const SEARCH_ENGINES: SearchEngine[] = [
  { id: 'google',     name: 'Google',     url: 'https://www.google.com/search?q=',                  icon: 'G' },
  { id: 'bing',       name: 'Bing',       url: 'https://www.bing.com/search?q=',                    icon: 'B' },
  { id: 'duckduckgo', name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=',                        icon: '🦆' },
  { id: 'youtube',    name: 'YouTube',    url: 'https://www.youtube.com/results?search_query=',     icon: '▶' },
  { id: 'github',     name: 'GitHub',     url: 'https://github.com/search?q=',                     icon: '⌥' },
]

const KEY_ENGINE    = 'scopiel_search_engine'
const KEY_NEW_TAB   = 'scopiel_search_newtab'

export class SearchBar {
  private readonly el: HTMLElement
  private engine:  SearchEngine
  private openNew: boolean
  private dropdown: HTMLElement | null = null

  constructor() {
    this.engine  = SEARCH_ENGINES.find(e => e.id === storageManager.get<string>(KEY_ENGINE)) ?? SEARCH_ENGINES[0]
    this.openNew = storageManager.get<boolean>(KEY_NEW_TAB) ?? false

    this.el = document.createElement('div')
    this.el.className = 'search-bar-wrap'
    this.render()
  }

  mount(target: HTMLElement): void {
    target.appendChild(this.el)
    // Auto-focus input on page load (only if no modal is open)
    setTimeout(() => {
      const input = this.el.querySelector<HTMLInputElement>('.search-input')
      if (input && !document.querySelector('.modal-overlay--visible')) input.focus()
    }, 400)
  }

  getElement(): HTMLElement { return this.el }

  private render(): void {
    this.el.innerHTML = `
      <div class="search-bar card" role="search" aria-label="Web search">
        <button class="search-engine-btn btn btn--icon" id="engine-btn"
                aria-label="Change search engine: ${this.engine.name}"
                title="${this.engine.name}">
          <span class="search-engine-icon">${this.engine.icon}</span>
        </button>

        <form class="search-form" id="search-form" role="presentation">
          <input
            class="search-input"
            type="search"
            id="search-input"
            placeholder="Search ${this.engine.name}…"
            autocomplete="off"
            autocorrect="off"
            spellcheck="false"
            aria-label="Search the web"
          />
        </form>

        <button class="search-submit btn btn--icon" aria-label="Search" title="Search (Enter)">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
               stroke="currentColor" stroke-width="2" aria-hidden="true">
            <circle cx="11" cy="11" r="8"/>
            <line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
        </button>
      </div>
    `
    this.wire()
  }

  private wire(): void {
    const form  = this.el.querySelector<HTMLFormElement>('#search-form')!
    const input = this.el.querySelector<HTMLInputElement>('#search-input')!

    form.addEventListener('submit', (e) => {
      e.preventDefault()
      const q = input.value.trim()
      if (!q) return
      const url = this.engine.url + encodeURIComponent(q)
      this.openNew ? window.open(url, '_blank') : (window.location.href = url)
    })

    this.el.querySelector('.search-submit')?.addEventListener('click', () => form.requestSubmit())

    // Engine picker
    this.el.querySelector('#engine-btn')?.addEventListener('click', (e) => {
      e.stopPropagation()
      this.dropdown ? this.closeDropdown() : this.openDropdown()
    })

    // Global keydown — focus search on any printable key (if not already in an input)
    document.addEventListener('keydown', (e: KeyboardEvent) => {
      const active = document.activeElement as HTMLElement
      if (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable) return
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key.length === 1) {
        input.focus()
        // Don't preventDefault — let the char appear in input
      }
    })
  }

  private openDropdown(): void {
    this.closeDropdown()

    const dropdown = document.createElement('div')
    dropdown.className = 'search-engine-dropdown card'
    dropdown.innerHTML = `
      <div class="search-engine-dropdown__list">
        ${SEARCH_ENGINES.map(e => `
          <button class="search-engine-option ${e.id === this.engine.id ? 'search-engine-option--active' : ''}"
                  data-engine="${e.id}" aria-label="${e.name}">
            <span class="search-engine-option__icon">${e.icon}</span>
            <span class="search-engine-option__name">${e.name}</span>
            ${e.id === this.engine.id ? `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>` : ''}
          </button>
        `).join('')}
      </div>
      <div class="search-engine-dropdown__footer">
        <label class="search-engine-newtab-toggle">
          <span>Open in new tab</span>
          <label class="toggle" aria-label="Open in new tab">
            <input type="checkbox" ${this.openNew ? 'checked' : ''} />
            <span class="toggle__track"></span>
          </label>
        </label>
      </div>
    `

    const btnRect = this.el.querySelector('#engine-btn')!.getBoundingClientRect()
    dropdown.style.cssText = `
      position:fixed;
      left:${btnRect.left}px;
      top:${btnRect.bottom + 8}px;
      z-index:500;
      min-width:200px;
    `

    document.body.appendChild(dropdown)
    this.dropdown = dropdown

    dropdown.querySelectorAll<HTMLButtonElement>('[data-engine]').forEach(btn => {
      btn.addEventListener('click', () => {
        const eng = SEARCH_ENGINES.find(e => e.id === btn.dataset.engine)!
        this.engine = eng
        storageManager.set(KEY_ENGINE, eng.id)
        this.closeDropdown()
        this.render()
        requestAnimationFrame(() => this.el.querySelector<HTMLInputElement>('.search-input')?.focus())
      })
    })

    dropdown.querySelector<HTMLInputElement>('input[type="checkbox"]')?.addEventListener('change', (e) => {
      this.openNew = (e.target as HTMLInputElement).checked
      storageManager.set(KEY_NEW_TAB, this.openNew)
    })

    const dismiss = (e: MouseEvent) => {
      if (!dropdown.contains(e.target as Node) && !this.el.contains(e.target as Node)) {
        this.closeDropdown()
        document.removeEventListener('click', dismiss)
      }
    }
    setTimeout(() => document.addEventListener('click', dismiss), 50)
  }

  private closeDropdown(): void {
    this.dropdown?.remove()
    this.dropdown = null
  }
}
