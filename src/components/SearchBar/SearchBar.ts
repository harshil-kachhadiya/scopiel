import { storageManager } from '@/utils/StorageManager'
import { appSettings } from '@/modules/appSettings'
import { customEngines } from '@/modules/customEngines'
import { toastManager } from '@/utils/ToastManager'
import { supabase } from '@/lib/supabase'

export interface SearchEngine {
  id:          string
  name:        string
  searchUrl:   string
  suggestUrl:  ((q: string) => string) | null
  icon:        string
  isCustom?:   boolean
  dbId?:       string
}

export const SEARCH_ENGINES: SearchEngine[] = [
  {
    id: 'google', name: 'Google',
    searchUrl:  'https://www.google.com/search?q=',
    suggestUrl: (q) => `https://suggestqueries.google.com/complete/search?client=chrome&q=${encodeURIComponent(q)}`,
    icon: 'G',
  },
  {
    id: 'gitLab', name: 'GitLab',
    searchUrl:  'https://gitlab.com/search?scope=project&search=',
    suggestUrl: null,
    icon: '⬢',
  },
  {
    id: 'chatgpt', name: 'ChatGPT',
    searchUrl:  'https://chatgpt.com/?prompt=',
    suggestUrl: null,
    icon: '🤖',
  },
  {
    id: 'claude', name: 'Claude',
    searchUrl:  'https://claude.ai/new?q=',
    suggestUrl: null,
    icon: '👽',
  },
  {
    id: 'youtube', name: 'YouTube',
    searchUrl:  'https://www.youtube.com/results?search_query=',
    suggestUrl: (q) => `https://suggestqueries.google.com/complete/search?client=youtube&ds=yt&q=${encodeURIComponent(q)}`,
    icon: '▶',
  },
  {
    id: 'github', name: 'GitHub',
    searchUrl:  'https://github.com/search?q=',
    suggestUrl: null,
    icon: '⌥',
  },
  {
    id: 'linkedin', name: 'LinkedIn',
    searchUrl:  'https://www.linkedin.com/search/results/all/?keywords=',
    suggestUrl: null,
    icon: '�',
  },
  {
    id: 'bing', name: 'Bing',
    searchUrl:  'https://www.bing.com/search?q=',
    suggestUrl: (q) => `https://suggestqueries.google.com/complete/search?client=chrome&q=${encodeURIComponent(q)}`,
    icon: 'B',
  },
  {
    id: 'duckduckgo', name: 'DuckDuckGo',
    searchUrl:  'https://duckduckgo.com/?q=',
    suggestUrl: (q) => `https://duckduckgo.com/ac/?q=${encodeURIComponent(q)}&type=list`,
    icon: '🦆',
  },
]

const KEY_ENGINE         = 'scopiel_search_engine'
const KEY_NEWTAB         = 'scopiel_search_newtab'
const KEY_PINNED_ENGINES = 'scopiel_pinned_engines'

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
  private customList:     SearchEngine[] = []
  private maxPinned       = 10
  private maxCustom       = 10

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
    this.loadRemoteData()
  }

  private async loadRemoteData(): Promise<void> {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return

    const [settings, engines] = await Promise.all([
      appSettings.get(),
      customEngines.list(),
    ])

    this.maxPinned  = settings.max_pinned_engines
    this.maxCustom  = settings.max_custom_engines
    this.customList = engines

    // If saved engine was a custom one that no longer exists, reset
    const savedId = storageManager.get<string>(KEY_ENGINE)
    if (savedId?.startsWith('custom_') && !engines.find(e => e.id === savedId)) {
      this.engine = SEARCH_ENGINES[0]
      storageManager.set(KEY_ENGINE, this.engine.id)
    }

    this.render()
  }

  private allEngines(): SearchEngine[] {
    return [...SEARCH_ENGINES, ...this.customList]
  }

  private getPinnedIds(): string[] {
    return storageManager.get<string[]>(KEY_PINNED_ENGINES) ?? []
  }

  private getPinnedEngines(): SearchEngine[] {
    return this.getPinnedIds()
      .map(id => this.allEngines().find(e => e.id === id))
      .filter(Boolean) as SearchEngine[]
  }

  private togglePin(id: string): void {
    const ids = this.getPinnedIds()
    const idx = ids.indexOf(id)
    if (idx >= 0) ids.splice(idx, 1)
    else if (ids.length < this.maxPinned) ids.push(id)
    storageManager.set(KEY_PINNED_ENGINES, ids)
  }

  mount(target: HTMLElement): void {
    target.appendChild(this.wrap)
    // Immediate focus — behaves like Chrome's address bar on new tab
    requestAnimationFrame(() => this.getInput()?.focus())
  }

  getElement(): HTMLElement { return this.wrap }

  // ─── Render ─────────────────────────────────────────────────────────────────

  private render(): void {
    const pinned = this.getPinnedEngines()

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
        const engine = this.allEngines().find(e => e.id === btn.dataset.pinned)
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
    const pinnedIds  = this.getPinnedIds()
    const allEngines = this.allEngines()

    const engineRows = allEngines.map(e => {
      const isPinned = pinnedIds.includes(e.id)
      const isActive = e.id === this.engine.id
      const canPin   = !isPinned && pinnedIds.length >= this.maxPinned
      return `
        <div class="search-engine-row">
          <button class="search-engine-option ${isActive ? 'search-engine-option--active' : ''}"
                  data-eid="${e.id}" aria-label="${e.name}">
            <span class="search-engine-option__icon">${e.icon}</span>
            <span class="search-engine-option__name">${e.name}</span>
            ${isActive ? `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>` : ''}
          </button>
          <div class="search-engine-row__actions">
            <button class="search-pin-btn ${isPinned ? 'search-pin-btn--active' : ''}"
                    data-pin="${e.id}"
                    title="${isPinned ? 'Remove from bar' : canPin ? `Bar is full (max ${this.maxPinned})` : 'Pin to bar'}"
                    ${canPin ? 'disabled' : ''} aria-label="${isPinned ? 'Unpin' : 'Pin'}">
              <svg width="11" height="11" viewBox="0 0 24 24" fill="${isPinned ? 'currentColor' : 'none'}"
                   stroke="currentColor" stroke-width="2" aria-hidden="true">
                <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/>
                <circle cx="12" cy="10" r="3"/>
              </svg>
            </button>
            ${e.isCustom ? `
              <button class="search-remove-btn" data-remove="${e.dbId}"
                      title="Remove engine" aria-label="Remove ${e.name}">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                     stroke-width="2.5" aria-hidden="true">
                  <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </button>
            ` : ''}
          </div>
        </div>
      `
    }).join('')

    const canAddMore = this.customList.length < this.maxCustom
    dd.innerHTML = `
      <div class="search-engine-dropdown__header">Search Engine</div>
      ${engineRows}
      <div class="search-engine-dropdown__divider"></div>
      <button class="search-add-engine-btn ${!canAddMore ? 'search-add-engine-btn--disabled' : ''}"
              id="add-engine-btn"
              ${!canAddMore ? 'disabled' : ''}
              title="${!canAddMore ? `Limit reached (max ${this.maxCustom})` : 'Add custom search engine'}">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor"
             stroke-width="2.5" aria-hidden="true">
          <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
        </svg>
        <span>Add engine${!canAddMore ? ` (${this.customList.length}/${this.maxCustom})` : ''}</span>
      </button>
      <div class="search-engine-dropdown__divider"></div>
      <label class="search-engine-newtab-toggle" style="padding:var(--space-2) var(--space-4) var(--space-3)">
        <span>Open in new tab</span>
        <label class="toggle"><input type="checkbox" ${this.openNew ? 'checked' : ''} /><span class="toggle__track"></span></label>
      </label>
    `

    const btnRect = this.el.querySelector('#engine-btn')!.getBoundingClientRect()
    dd.style.cssText = `position:fixed;left:${btnRect.left}px;top:${btnRect.bottom + 6}px;z-index:500;min-width:210px;`
    document.body.appendChild(dd)
    this.engineDropdown = dd

    // Switch engine
    dd.querySelectorAll<HTMLButtonElement>('[data-eid]').forEach(btn => {
      btn.addEventListener('click', () => {
        const found = allEngines.find(e => e.id === btn.dataset.eid)
        if (!found) return
        this.engine = found
        storageManager.set(KEY_ENGINE, this.engine.id)
        this.closeEngineDropdown()
        this.render()
        requestAnimationFrame(() => this.getInput()?.focus())
      })
    })

    // Pin / unpin
    dd.querySelectorAll<HTMLButtonElement>('[data-pin]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation()
        this.togglePin(btn.dataset.pin!)
        this.closeEngineDropdown()
        this.render()
        requestAnimationFrame(() => this.openEngineDropdown())
      })
    })

    // Remove custom engine
    dd.querySelectorAll<HTMLButtonElement>('[data-remove]').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation()
        const dbId = btn.dataset.remove!
        this.closeEngineDropdown()
        const { error } = await customEngines.remove(dbId)
        if (error) { toastManager.error(`Failed to remove: ${error}`); return }
        this.customList = this.customList.filter(ce => ce.dbId !== dbId)
        // If the removed engine was active, reset to Google
        if (this.engine.dbId === dbId) {
          this.engine = SEARCH_ENGINES[0]
          storageManager.set(KEY_ENGINE, this.engine.id)
        }
        // Remove from pinned if pinned
        const ids = this.getPinnedIds().filter(id => id !== `custom_${dbId}`)
        storageManager.set(KEY_PINNED_ENGINES, ids)
        this.render()
        requestAnimationFrame(() => this.openEngineDropdown())
      })
    })

    // Add engine
    dd.querySelector('#add-engine-btn')?.addEventListener('click', (e) => {
      e.stopPropagation()
      this.closeEngineDropdown()
      this.openAddEngineModal()
    })

    // Open in new tab toggle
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

  // ─── Add Engine Modal ────────────────────────────────────────────────────────

  private openAddEngineModal(): void {
    const overlay = document.createElement('div')
    overlay.className = 'modal-overlay search-add-engine-overlay'
    overlay.innerHTML = `
      <div class="card search-add-engine-modal" role="dialog" aria-modal="true" aria-label="Add search engine">
        <div class="search-add-engine-modal__header">
          <span>Add Search Engine</span>
          <button class="btn btn--icon" id="add-engine-close" aria-label="Close">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>

        <div class="search-add-engine-modal__body">
          <div class="search-add-engine-field">
            <label class="search-add-engine-label" for="ae-name">Name</label>
            <input class="input" id="ae-name" type="text" placeholder="e.g. Wikipedia" maxlength="30" autocomplete="off" />
          </div>
          <div class="search-add-engine-field">
            <label class="search-add-engine-label" for="ae-url">
              Search URL
              <span class="search-add-engine-hint">Use <code>%s</code> for the query</span>
            </label>
            <input class="input" id="ae-url" type="url"
                   placeholder="https://en.wikipedia.org/w/index.php?search=%s"
                   autocomplete="off" />
          </div>
          <div class="search-add-engine-field">
            <label class="search-add-engine-label" for="ae-icon">Icon (emoji)</label>
            <input class="input" id="ae-icon" type="text" placeholder="🔍" maxlength="4"
                   style="width:72px;text-align:center;font-size:1.2em" autocomplete="off" />
          </div>
          <div id="ae-error" class="search-add-engine-error" style="display:none"></div>
        </div>

        <div class="search-add-engine-modal__footer">
          <button class="btn" id="ae-cancel">Cancel</button>
          <button class="btn btn--primary" id="ae-save">Add engine</button>
        </div>
      </div>
    `

    document.body.appendChild(overlay)
    const nameInput = overlay.querySelector<HTMLInputElement>('#ae-name')!
    const urlInput  = overlay.querySelector<HTMLInputElement>('#ae-url')!
    const iconInput = overlay.querySelector<HTMLInputElement>('#ae-icon')!
    const errEl     = overlay.querySelector<HTMLElement>('#ae-error')!
    const saveBtn   = overlay.querySelector<HTMLButtonElement>('#ae-save')!

    requestAnimationFrame(() => nameInput.focus())

    const close = () => overlay.remove()

    overlay.querySelector('#add-engine-close')?.addEventListener('click', close)
    overlay.querySelector('#ae-cancel')?.addEventListener('click', close)
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close() })

    saveBtn.addEventListener('click', async () => {
      const name = nameInput.value.trim()
      const rawUrl = urlInput.value.trim()
      const icon   = iconInput.value.trim() || '🔍'

      errEl.style.display = 'none'

      if (!name) { this.showAddError(errEl, 'Name is required.'); return }
      if (!rawUrl) { this.showAddError(errEl, 'Search URL is required.'); return }
      if (!rawUrl.includes('%s')) { this.showAddError(errEl, 'URL must contain %s as the query placeholder.'); return }

      let searchUrl: string
      try {
        // Validate it's a real URL (replace %s temporarily)
        new URL(rawUrl.replace('%s', 'test'))
        searchUrl = rawUrl.replace('%s', '')
      } catch {
        this.showAddError(errEl, 'Enter a valid URL.'); return
      }

      saveBtn.disabled    = true
      saveBtn.textContent = 'Adding…'

      const position = this.customList.length
      const { engine, error } = await customEngines.add(name, searchUrl, icon, position)

      if (error || !engine) {
        saveBtn.disabled    = false
        saveBtn.textContent = 'Add engine'
        this.showAddError(errEl, error ?? 'Failed to add engine.')
        return
      }

      this.customList.push(engine)
      close()
      toastManager.success(`"${name}" added.`)
      this.render()
      requestAnimationFrame(() => this.openEngineDropdown())
    })
  }

  private showAddError(el: HTMLElement, msg: string): void {
    el.textContent     = msg
    el.style.display   = 'block'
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
