import { storageManager } from '@/utils/StorageManager'

export interface SearchEngine {
  id:          string
  name:        string
  searchUrl:   string
  suggestUrl:  ((q: string) => string) | null
  icon:        string
}

export const SEARCH_ENGINES: SearchEngine[] = [
  {
  id: 'google', name: 'Google',
  searchUrl: 'https://www.google.com/search?q=',
  suggestUrl: (q) => `https://suggestqueries.google.com/complete/search?client=chrome&q=${encodeURIComponent(q)}`,
  icon: 'G',
},

{
  id: 'youtube', name: 'YouTube',
  searchUrl: 'https://www.youtube.com/results?search_query=',
  suggestUrl: (q) => `https://suggestqueries.google.com/complete/search?client=youtube&ds=yt&q=${encodeURIComponent(q)}`,
  icon: '▶',
},

{
  id: 'gitlab', name: 'GitLab',
  searchUrl: 'https://gitlab.silvertouch.com/?name=',
  suggestUrl: null,
  icon: '🦊',
},

{
  id: 'chatgpt', name: 'ChatGPT',
  searchUrl: 'https://chatgpt.com/?q=',
  suggestUrl: null,
  icon: '🤖',
},

{
  id: 'claude', name: 'Claude',
  searchUrl: 'https://claude.ai/new?q=',
  suggestUrl: null,
  icon: '✦',
},

{
  id: 'github', name: 'GitHub',
  searchUrl: 'https://github.com/search?q=',
  suggestUrl: null,
  icon: '⌥',
},

{
  id: 'linkedin', name: 'LinkedIn',
  searchUrl: 'https://www.linkedin.com/search/results/all/?keywords=',
  suggestUrl: null,
  icon: 'in',
},
]

const KEY_ENGINE  = 'scopiel_search_engine'
const KEY_NEWTAB        = 'scopiel_search_newtab'
const KEY_PINNED_ENGINES = 'scopiel_pinned_engines'
const MAX_PINNED = 5

function getPinnedIds(): string[] {
  // No defaults — user chooses
  return storageManager.get<string[]>(KEY_PINNED_ENGINES) ?? []
}

function getPinnedEngines(): SearchEngine[] {
  return getPinnedIds().map(id => SEARCH_ENGINES.find(e => e.id === id)).filter(Boolean) as SearchEngine[]
}

function togglePin(id: string): void {
  const ids = getPinnedIds()
  const idx = ids.indexOf(id)
  if (idx >= 0) ids.splice(idx, 1)
  else if (ids.length < MAX_PINNED) ids.push(id)
  storageManager.set(KEY_PINNED_ENGINES, ids)
}

export class SearchBar {
  private readonly el:    HTMLElement
  private readonly wrap:  HTMLElement
  private engine:         SearchEngine
  private openNew:        boolean
  private activeIdx       = -1
  private suggestions:    string[] = []
  private debounceTimer:  ReturnType<typeof setTimeout> | null = null
  private dropdown:       HTMLElement | null = null
  private engineDropdown: HTMLElement | null = null
  private abortCtrl:      AbortController | null = null

  constructor() {
    this.engine  = SEARCH_ENGINES.find(e => e.id === storageManager.get<string>(KEY_ENGINE)) ?? SEARCH_ENGINES[0]
    this.openNew = storageManager.get<boolean>(KEY_NEWTAB) ?? false

    this.wrap = document.createElement('div')
    this.wrap.className = 'search-bar-wrap'

    this.el = document.createElement('div')
    this.el.className = 'search-bar card'
    this.el.setAttribute('role', 'search')
    this.el.setAttribute('aria-label', 'Web search')

    this.wrap.appendChild(this.el)
    this.render()
  }

  mount(target: HTMLElement): void {
    target.appendChild(this.wrap)
    // Immediate focus — behaves like Chrome's address bar on new tab
    requestAnimationFrame(() => this.getInput()?.focus())
  }

  getElement(): HTMLElement { return this.wrap }

  // ─── Render ─────────────────────────────────────────────────────────────────

  private render(): void {
    const pinned = getPinnedEngines()

    this.el.innerHTML = `
      <!-- Left: pinned engine selector pills -->
      <div class="search-pinned-engines" role="group" aria-label="Search engine">
        ${pinned.map(e => `
          <button class="search-pinned-btn ${this.engine.id === e.id ? 'search-pinned-btn--active' : ''}"
                  data-pinned="${e.id}"
                  aria-label="Switch to ${e.name}"
                  aria-pressed="${this.engine.id === e.id}"
                  data-tooltip="${e.name}">
            <span>${e.icon}</span>
          </button>
        `).join('')}
      </div>

      <!-- Divider -->
      <div class="search-divider"></div>

      <!-- Main engine selector (Google dropdown + suggestions) -->
      <button class="search-engine-btn btn btn--icon" id="engine-btn"
              aria-label="Search engine: ${this.engine.name}" title="Change engine">
        <span class="search-engine-icon">${this.engine.icon}</span>
      </button>

      <input
        class="search-input"
        id="search-input"
        type="search"
        placeholder="Search ${this.engine.name}…"
        autocomplete="off"
        autocorrect="off"
        autocapitalize="off"
        spellcheck="false"
        aria-label="Search the web"
        aria-autocomplete="list"
        aria-haspopup="listbox"
        role="combobox"
        aria-expanded="false"
      />

      <button class="search-submit btn btn--icon" id="search-submit"
              aria-label="Search">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
             stroke="currentColor" stroke-width="2.2" aria-hidden="true">
          <circle cx="11" cy="11" r="8"/>
          <line x1="21" y1="21" x2="16.65" y2="16.65"/>
        </svg>
      </button>
    `
    this.wireInput()
    this.wireEngineBtn()
    this.wirePinnedEngines()

    // Any printable keypress on page → focus search
    document.addEventListener('keydown', this.globalKeyHandler)
  }

  // ─── Input wiring ────────────────────────────────────────────────────────────

  private wireInput(): void {
    const input = this.getInput()!

    input.addEventListener('input', () => {
      const q = input.value.trim()
      this.activeIdx = -1
      if (!q) { this.closeDropdown(); return }
      this.scheduleSearch(q)
    })

    input.addEventListener('keydown', (e: KeyboardEvent) => {
      const count = this.suggestions.length

      if (e.key === 'ArrowDown') {
        e.preventDefault()
        this.activeIdx = Math.min(this.activeIdx + 1, count - 1)
        this.updateActiveItem()
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        this.activeIdx = Math.max(this.activeIdx - 1, -1)
        this.updateActiveItem()
      } else if (e.key === 'Enter') {
        e.preventDefault()
        const query = this.activeIdx >= 0
          ? this.suggestions[this.activeIdx]
          : input.value.trim()
        if (query) this.navigate(query)
      } else if (e.key === 'Escape') {
        if (this.dropdown) {
          this.closeDropdown()
        } else {
          input.value = ''
          this.closeDropdown()
        }
      }
    })

    input.addEventListener('blur', () => {
      // Delay so clicks on suggestions register first
      setTimeout(() => this.closeDropdown(), 150)
    })

    this.el.querySelector('#search-submit')?.addEventListener('click', () => {
      const q = input.value.trim()
      if (q) this.navigate(q)
    })
  }

  private wireEngineBtn(): void {
    this.el.querySelector('#engine-btn')?.addEventListener('click', (e) => {
      e.stopPropagation()
      this.engineDropdown ? this.closeEngineDropdown() : this.openEngineDropdown()
    })
  }

  // ─── Suggestions ────────────────────────────────────────────────────────────

  private scheduleSearch(q: string): void {
    if (this.debounceTimer) clearTimeout(this.debounceTimer)
    this.debounceTimer = setTimeout(() => this.fetchSuggestions(q), 200)
  }

  private async fetchSuggestions(q: string): Promise<void> {
    if (!this.engine.suggestUrl) return

    this.abortCtrl?.abort()
    this.abortCtrl = new AbortController()

    try {
      const url = this.engine.suggestUrl(q)
      const res = await fetch(url, { signal: this.abortCtrl.signal })
      if (!res.ok) return

      const data = await res.json()
      // Google/YouTube format: [query, [suggestion, ...]]
      // DuckDuckGo format: [query, [suggestion, ...]]
      this.suggestions = Array.isArray(data[1])
        ? (data[1] as string[]).slice(0, 8)
        : []

      if (this.suggestions.length) {
        this.renderDropdown(q)
      } else {
        this.closeDropdown()
      }
    } catch (err: unknown) {
      if ((err as Error)?.name !== 'AbortError') this.closeDropdown()
    }
  }

  private renderDropdown(q: string): void {
    if (!this.dropdown) {
      this.dropdown = document.createElement('ul')
      this.dropdown.className = 'search-suggestions'
      this.dropdown.setAttribute('role', 'listbox')
      this.dropdown.setAttribute('aria-label', 'Search suggestions')
      this.wrap.appendChild(this.dropdown)
      this.getInput()?.setAttribute('aria-expanded', 'true')
    }

    this.dropdown.innerHTML = this.suggestions.map((s, i) => {
      const highlighted = s.replace(
        new RegExp(`^(${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'i'),
        '<mark>$1</mark>',
      )
      return `
        <li class="search-suggestion-item ${i === this.activeIdx ? 'search-suggestion-item--active' : ''}"
            role="option" aria-selected="${i === this.activeIdx}"
            data-idx="${i}">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none"
               stroke="currentColor" stroke-width="2" aria-hidden="true" style="opacity:.4;flex-shrink:0">
            <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
          <span>${highlighted}</span>
        </li>
      `
    }).join('')

    this.dropdown.querySelectorAll<HTMLLIElement>('[data-idx]').forEach(item => {
      item.addEventListener('mousedown', (e) => {
        e.preventDefault() // prevent blur before click
        const idx = parseInt(item.dataset.idx!)
        this.navigate(this.suggestions[idx])
      })
      item.addEventListener('mouseenter', () => {
        this.activeIdx = parseInt(item.dataset.idx!)
        this.updateActiveItem()
      })
    })
  }

  private updateActiveItem(): void {
    if (!this.dropdown) return
    const items = this.dropdown.querySelectorAll<HTMLLIElement>('.search-suggestion-item')
    items.forEach((item, i) => {
      const active = i === this.activeIdx
      item.classList.toggle('search-suggestion-item--active', active)
      item.setAttribute('aria-selected', String(active))
    })
    // Update input value to reflect selection
    const input = this.getInput()
    if (input && this.activeIdx >= 0) {
      input.value = this.suggestions[this.activeIdx]
    }
  }

  // ─── Pinned engine shortcuts ────────────────────────────────────────────────

  private wirePinnedEngines(): void {
    this.el.querySelectorAll<HTMLButtonElement>('[data-pinned]').forEach(btn => {
      btn.addEventListener('click', () => {
        const engine = SEARCH_ENGINES.find(e => e.id === btn.dataset.pinned)
        if (!engine) return

        // Switch engine — do NOT navigate or search yet
        this.engine = engine
        storageManager.set(KEY_ENGINE, engine.id)

        // Update visual state without full re-render (keeps input value + dropdown)
        this.el.querySelectorAll<HTMLButtonElement>('[data-pinned]').forEach(b => {
          const active = b.dataset.pinned === engine.id
          b.classList.toggle('search-pinned-btn--active', active)
          b.setAttribute('aria-pressed', String(active))
        })

        // Update placeholder
        const input = this.getInput()
        if (input) input.placeholder = `Search ${engine.name}…`

        // Re-fetch suggestions for new engine if there's already text
        const q = input?.value.trim()
        if (q) this.scheduleSearch(q)
        else this.closeDropdown()

        // Focus the input so user can start typing immediately
        input?.focus()
      })
    })
  }

  private closeDropdown(): void {
    this.dropdown?.remove()
    this.dropdown = null
    this.suggestions = []
    this.activeIdx = -1
    this.getInput()?.setAttribute('aria-expanded', 'false')
  }

  // ─── Engine dropdown ─────────────────────────────────────────────────────────

  private openEngineDropdown(): void {
    this.closeEngineDropdown()

    const dd = document.createElement('div')
    dd.className = 'search-engine-dropdown card'
    const pinnedIds = getPinnedIds()
    dd.innerHTML = `
      <div style="padding:var(--space-2) var(--space-3) var(--space-1);font-size:10px;color:var(--color-text-muted);text-transform:uppercase;letter-spacing:0.08em;">
        Search Engine
      </div>
      ${SEARCH_ENGINES.map(e => {
        const isPinned = pinnedIds.includes(e.id)
        const isActive = e.id === this.engine.id
        const canPin   = !isPinned && pinnedIds.length >= MAX_PINNED
        return `
          <div class="search-engine-row">
            <button class="search-engine-option ${isActive ? 'search-engine-option--active' : ''}"
                    data-eid="${e.id}" aria-label="${e.name}">
              <span class="search-engine-option__icon">${e.icon}</span>
              <span class="search-engine-option__name">${e.name}</span>
              ${isActive ? `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>` : ''}
            </button>
            <button class="search-pin-btn ${isPinned ? 'search-pin-btn--active' : ''}"
                    data-pin="${e.id}" title="${isPinned ? 'Remove from bar' : canPin ? `Bar is full (max ${MAX_PINNED})` : 'Pin to bar'}"
                    ${canPin ? 'disabled' : ''} aria-label="${isPinned ? 'Unpin' : 'Pin'}">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="${isPinned ? 'currentColor' : 'none'}"
                   stroke="currentColor" stroke-width="2" aria-hidden="true">
                <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/>
                <circle cx="12" cy="10" r="3"/>
              </svg>
            </button>
          </div>
        `
      }).join('')}
      <div style="height:1px;background:var(--color-border);margin:var(--space-2) var(--space-3)"></div>
      <label class="search-engine-newtab-toggle" style="padding:var(--space-2) var(--space-4) var(--space-3)">
        <span>Open in new tab</span>
        <label class="toggle"><input type="checkbox" ${this.openNew ? 'checked' : ''} /><span class="toggle__track"></span></label>
      </label>
    `

    const btnRect = this.el.querySelector('#engine-btn')!.getBoundingClientRect()
    dd.style.cssText = `position:fixed;left:${btnRect.left}px;top:${btnRect.bottom + 6}px;z-index:500;min-width:190px;`
    document.body.appendChild(dd)
    this.engineDropdown = dd

    dd.querySelectorAll<HTMLButtonElement>('[data-eid]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.engine = SEARCH_ENGINES.find(e => e.id === btn.dataset.eid)!
        storageManager.set(KEY_ENGINE, this.engine.id)
        this.closeEngineDropdown()
        this.render()
        requestAnimationFrame(() => this.getInput()?.focus())
      })
    })

    // Pin / unpin engine to the bar
    dd.querySelectorAll<HTMLButtonElement>('[data-pin]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation()
        togglePin(btn.dataset.pin!)
        this.closeEngineDropdown()
        this.render()
        requestAnimationFrame(() => this.openEngineDropdown()) // reopen to see updated state
      })
    })

    dd.querySelector<HTMLInputElement>('input[type="checkbox"]')?.addEventListener('change', (e) => {
      this.openNew = (e.target as HTMLInputElement).checked
      storageManager.set(KEY_NEWTAB, this.openNew)
    })

    const dismiss = (e: MouseEvent) => {
      if (!dd.contains(e.target as Node) && !this.el.contains(e.target as Node)) {
        this.closeEngineDropdown()
        document.removeEventListener('click', dismiss)
      }
    }
    setTimeout(() => document.addEventListener('click', dismiss), 50)
  }

  private closeEngineDropdown(): void {
    this.engineDropdown?.remove()
    this.engineDropdown = null
  }

  // ─── Navigation ─────────────────────────────────────────────────────────────

  private navigate(query: string): void {
    this.closeDropdown()
    const url = this.engine.searchUrl + encodeURIComponent(query)
    this.openNew ? window.open(url, '_blank') : (window.location.href = url)
  }

  // ─── Global key handler ──────────────────────────────────────────────────────

  private globalKeyHandler = (e: KeyboardEvent): void => {
    const active = document.activeElement as HTMLElement
    if (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable) return
    if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return
    const input = this.getInput()
    if (input) { input.focus(); /* char will naturally appear */ }
  }

  private getInput(): HTMLInputElement | null {
    return this.el.querySelector<HTMLInputElement>('#search-input')
  }
}
