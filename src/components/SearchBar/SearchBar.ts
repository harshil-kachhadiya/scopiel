import { storageManager } from '@/utils/StorageManager'
import { appSettings } from '@/modules/appSettings'
import { customEngines } from '@/modules/customEngines'
import { toastManager } from '@/utils/ToastManager'
import { supabase } from '@/lib/supabase'
import { icon } from '@/utils/icons'
import { escapeHtml, faviconImg, hydrateFavicons } from '@/utils/domHelpers'
import { openEngineRadial } from './EngineRadial'
import { userPrefs } from '@/modules/userPrefs'
import { ArrowRight, Check, ChevronDown, Globe, Pin, PinOff, Plus, Search, Trash2, X, Pencil } from 'lucide'

export interface SearchEngine {
  id:          string
  name:        string
  searchUrl:   string
  suggestUrl:  ((q: string) => string) | null
  /** Short fallback label used when the favicon cannot load (brand marks use favicons). */
  icon:        string
  isCustom?:   boolean
  dbId?:       string
}

/**
 * Google and ChatGPT are only first-run starters (see customEngines.ts) and can be deleted.
 * This Google entry is a silent fallback so search still works if the user deletes every engine.
 */
export const FALLBACK_ENGINE: SearchEngine = {
  id: 'google', name: 'Google',
  searchUrl:  'https://www.google.com/search?q=',
  suggestUrl: (q) => `https://suggestqueries.google.com/complete/search?client=chrome&q=${encodeURIComponent(q)}`,
  icon: 'G',
}

const KEY_ENGINE         = 'scopiel_search_engine'
const KEY_NEWTAB         = 'scopiel_search_newtab'
const KEY_PINNED_ENGINES = 'scopiel_pinned_engines'

/** Brand mark for an engine: real favicon, letter-tile fallback. */
function engineMark(e: SearchEngine, cls = ''): string {
  return `<span class="engine-mark ${cls}">${faviconImg(e.searchUrl, e.name, 'engine-mark__img', 64)}</span>`
}

export class SearchBar {
  private readonly el:    HTMLElement
  private readonly wrap:  HTMLElement
  private readonly anchor: HTMLElement
  private readonly pinnedRow: HTMLElement
  private engine:         SearchEngine
  private openNew:        boolean
  private fastPicked = false          // the engine was chosen from the pinned bar / round menu / list: use it once, in this tab
  private activeIdx       = -1
  private suggestions:    string[] = []
  private debounceTimer:  ReturnType<typeof setTimeout> | null = null
  private dropdown:       HTMLElement | null = null
  private engineDropdown: HTMLElement | null = null
  private engineRadial: { close: () => void; refresh: () => void } | null = null
  private radialHoverTimer: ReturnType<typeof setTimeout> | null = null
  private abortCtrl:      AbortController | null = null
  private customList:     SearchEngine[] = customEngines.listLocal()
  private maxPinned       = 10
  private maxCustom       = 10
  private disposeEngineDropdown: (() => void) | null = null

  constructor() {
    this.engine  = this.allEngines().find(e => e.id === storageManager.get<string>(KEY_ENGINE)) ?? this.allEngines()[0]
    this.openNew = storageManager.get<boolean>(KEY_NEWTAB) ?? false

    this.wrap = document.createElement('div')
    this.wrap.className = 'search-bar-wrap'

    this.anchor = document.createElement('div')
    this.anchor.className = 'search-bar-anchor'

    this.el = document.createElement('div')
    this.el.className = 'search-bar card'
    this.el.setAttribute('role', 'search')
    this.el.setAttribute('aria-label', 'Web search')

    this.pinnedRow = document.createElement('div')
    this.pinnedRow.className = 'search-pinned-engines'
    this.pinnedRow.setAttribute('role', 'group')
    this.pinnedRow.setAttribute('aria-label', 'Pinned search engines')

    this.anchor.appendChild(this.el)
    this.wrap.append(this.anchor, this.pinnedRow)
    this.render()
    this.loadRemoteData()

    // Any printable keypress on page → focus search
    document.addEventListener('keydown', this.globalKeyHandler)
    // Commands from the command palette
    window.addEventListener('scopiel:set-engine', (e) => {
      const found = this.allEngines().find(x => x.id === (e as CustomEvent<string>).detail)
      if (!found) return
      this.engine = found
      this.fastPicked = true
      storageManager.set(KEY_ENGINE, found.id)
      this.render()
      toastManager.info(`Searching with ${found.name}`)
    })
    window.addEventListener('scopiel:search', (e) => {
      const q = String((e as CustomEvent<string>).detail ?? '').trim()
      if (q) this.navigate(q)
    })
  }

  private async loadRemoteData(): Promise<void> {
    let engines = this.customList
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (user) {
        const [settings, list] = await Promise.all([appSettings.get(), customEngines.list()])
        this.maxPinned = settings.max_pinned_engines
        this.maxCustom = settings.max_custom_engines
        engines = list
      }
    } catch { /* offline / signed out: keep local engines */ }
    this.customList = engines

    // Restore a saved custom engine, or reset if it no longer exists
    const savedId = storageManager.get<string>(KEY_ENGINE)
    if (savedId?.startsWith('custom_')) {
      const found = engines.find(e => e.id === savedId)
      if (found) {
        this.engine = found
      } else {
        this.engine = this.allEngines()[0]
        storageManager.set(KEY_ENGINE, this.engine.id)
      }
    }

    this.render()
  }

  /** The user's own engines; the silent Google fallback only while there are none. */
  private allEngines(): SearchEngine[] {
    return this.customList.length ? this.customList : [FALLBACK_ENGINE]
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
    // Preserve what the user already typed across re-renders
    const previous = this.getInput()?.value ?? ''

    this.el.innerHTML = `
      <button class="search-engine-btn" id="engine-btn" type="button"
              aria-label="Search engine: ${escapeHtml(this.engine.name)}. Change engine"
              aria-haspopup="menu" data-tooltip="Search with ${escapeHtml(this.engine.name)}">
        ${engineMark(this.engine, 'engine-mark--lg')}
        ${icon(ChevronDown, 14, { cls: 'search-engine-btn__chevron' })}
      </button>

      <input
        class="search-input"
        id="search-input"
        type="search"
        placeholder="Search ${escapeHtml(this.engine.name)}…"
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

      <button class="search-submit" id="search-submit" type="button"
              aria-label="Search" data-tooltip="Search  [Enter]">
        ${icon(Search, 18, { cls: 'search-submit__search' })}
        ${icon(ArrowRight, 18, { stroke: 2.25, cls: 'search-submit__go' })}
      </button>
    `
    const input = this.getInput()!
    input.value = previous
    this.el.classList.toggle('search-bar--has-text', previous.trim().length > 0)

    this.renderPinned()
    hydrateFavicons(this.el)
    this.wireInput()
    this.wireEngineBtn()
  }

  private renderPinned(): void {
    const pinned = this.getPinnedEngines()
    // Only worth showing when there is something to switch between
    this.pinnedRow.hidden = pinned.length < 2
    this.pinnedRow.innerHTML = pinned.map(e => `
      <button class="search-pinned-btn ${this.engine.id === e.id ? 'search-pinned-btn--active' : ''}"
              type="button" data-pinned="${escapeHtml(e.id)}"
              aria-label="Switch to ${escapeHtml(e.name)}"
              aria-pressed="${this.engine.id === e.id}"
              data-tooltip="Search with ${escapeHtml(e.name)}">
        ${engineMark(e)}<span class="search-pinned-btn__label">${escapeHtml(e.name)}</span>
      </button>
    `).join('')
    hydrateFavicons(this.pinnedRow)
    this.wirePinnedEngines()
  }

  // ─── Input wiring ────────────────────────────────────────────────────────────

  private wireInput(): void {
    const input = this.getInput()!

    input.addEventListener('input', () => {
      const q = input.value.trim()
      this.activeIdx = -1
      this.el.classList.toggle('search-bar--has-text', q.length > 0)
      if (!q) { this.closeDropdown(); return }
      this.scheduleSearch(q)
    })

    input.addEventListener('keydown', (e: KeyboardEvent) => {
      const count = this.suggestions.length

      if (e.key === 'ArrowDown') {
        if (!count) return
        e.preventDefault()
        this.activeIdx = this.activeIdx + 1 >= count ? -1 : this.activeIdx + 1
        this.updateActiveItem()
      } else if (e.key === 'ArrowUp') {
        if (!count) return
        e.preventDefault()
        this.activeIdx = this.activeIdx - 1 < -1 ? count - 1 : this.activeIdx - 1
        this.updateActiveItem()
      } else if (e.key === 'Enter') {
        e.preventDefault()
        const query = this.activeIdx >= 0
          ? this.suggestions[this.activeIdx]
          : input.value.trim()
        if (query) this.navigate(query, (e.ctrlKey || e.metaKey) ? true : undefined)
      } else if (e.key === 'Escape') {
        if (this.dropdown) {
          this.closeDropdown()
        } else {
          input.value = ''
          this.el.classList.remove('search-bar--has-text')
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
      else input.focus()
    })
  }

  private wireEngineBtn(): void {
    const btn = this.el.querySelector<HTMLElement>('#engine-btn')
    if (!btn) return
    const hoverCapable = window.matchMedia('(hover: hover)').matches

    // Hover WITH Ctrl already held → the round menu appears in place. Hover alone does nothing,
    // and pressing Ctrl by itself does nothing either.
    btn.addEventListener('pointerenter', (e) => {
      if (!hoverCapable || e.pointerType === 'touch') return
      if (!(e.ctrlKey || e.metaKey)) return
      if (!userPrefs.get().ctrlEngineMenu) return
      if (this.engineRadial || this.engineDropdown) return
      this.radialHoverTimer = setTimeout(() => this.openEngineMenu(btn, 'radial', true), 60)
    })
    btn.addEventListener('pointerleave', () => { if (this.radialHoverTimer) { clearTimeout(this.radialHoverTimer); this.radialHoverTimer = null } })

    // Click / Enter → the list (or whichever style the saved setting says). Click again to close.
    btn.addEventListener('click', (e) => {
      e.stopPropagation()
      if (this.radialHoverTimer) { clearTimeout(this.radialHoverTimer); this.radialHoverTimer = null }
      if (this.engineDropdown || this.engineRadial) { this.closeEngineDropdown(); return }
      this.openEngineMenu(btn, userPrefs.get().engineMenu, false)
    })
  }

  private openEngineMenu(anchor: HTMLElement, style: 'list' | 'radial', hover: boolean): void {
    if (style === 'radial') this.openEngineRadial(anchor, !hover)
    else this.openEngineDropdown({ hover })
  }

  // ─── Suggestions ────────────────────────────────────────────────────────────

  private scheduleSearch(q: string): void {
    if (this.debounceTimer) clearTimeout(this.debounceTimer)
    this.debounceTimer = setTimeout(() => this.fetchSuggestions(q), 200)
  }

  private async fetchSuggestions(q: string): Promise<void> {
    if (!this.engine.suggestUrl) { this.closeDropdown(); return }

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
      this.anchor.appendChild(this.dropdown)
      this.getInput()?.setAttribute('aria-expanded', 'true')
    }

    const safeQ = escapeHtml(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    this.dropdown.innerHTML = this.suggestions.map((s, i) => {
      const highlighted = escapeHtml(s).replace(new RegExp(`^(${safeQ})`, 'i'), '<mark>$1</mark>')
      return `
        <li class="search-suggestion-item ${i === this.activeIdx ? 'search-suggestion-item--active' : ''}"
            role="option" aria-selected="${i === this.activeIdx}"
            data-idx="${i}">
          ${icon(Search, 15, { cls: 'search-suggestion-item__icon' })}
          <span class="search-suggestion-item__text">${highlighted}</span>
          ${icon(ArrowRight, 14, { cls: 'search-suggestion-item__go' })}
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
        this.updateActiveItem(false)
      })
    })
  }

  private updateActiveItem(syncInput = true): void {
    if (!this.dropdown) return
    const items = this.dropdown.querySelectorAll<HTMLLIElement>('.search-suggestion-item')
    items.forEach((item, i) => {
      const active = i === this.activeIdx
      item.classList.toggle('search-suggestion-item--active', active)
      item.setAttribute('aria-selected', String(active))
    })
    // Update input value to reflect selection (keyboard only)
    const input = this.getInput()
    if (syncInput && input && this.activeIdx >= 0) {
      input.value = this.suggestions[this.activeIdx]
    }
  }

  // ─── Pinned engine shortcuts ────────────────────────────────────────────────

  private wirePinnedEngines(): void {
    this.pinnedRow.querySelectorAll<HTMLButtonElement>('[data-pinned]').forEach(btn => {
      btn.addEventListener('click', () => {
        const engine = this.allEngines().find(e => e.id === btn.dataset.pinned)
        if (!engine) return

        // Switch engine — do NOT navigate or search yet
        this.engine = engine
        this.fastPicked = true
        storageManager.set(KEY_ENGINE, engine.id)

        // Update visual state without full re-render (keeps input value + dropdown)
        this.pinnedRow.querySelectorAll<HTMLButtonElement>('[data-pinned]').forEach(b => {
          const active = b.dataset.pinned === engine.id
          b.classList.toggle('search-pinned-btn--active', active)
          b.setAttribute('aria-pressed', String(active))
        })
        this.updateEngineBtn()

        // Re-fetch suggestions for new engine if there's already text
        const input = this.getInput()
        const q = input?.value.trim()
        if (q) this.scheduleSearch(q)
        else this.closeDropdown()

        // Focus the input so user can start typing immediately
        input?.focus()
      })
    })
  }

  /** Refresh engine button icon / placeholder after the engine changed (no full re-render). */
  private updateEngineBtn(): void {
    const btn = this.el.querySelector<HTMLElement>('#engine-btn')
    if (btn) {
      btn.setAttribute('aria-label', `Search engine: ${this.engine.name}. Change engine`)
      btn.setAttribute('data-tooltip', `Search with ${this.engine.name}`)
      const mark = btn.querySelector('.engine-mark')
      if (mark) {
        mark.outerHTML = engineMark(this.engine, 'engine-mark--lg')
        hydrateFavicons(btn)
      }
    }
    const input = this.getInput()
    if (input) input.placeholder = `Search ${this.engine.name}…`
  }

  private closeDropdown(): void {
    this.dropdown?.remove()
    this.dropdown = null
    this.suggestions = []
    this.activeIdx = -1
    this.getInput()?.setAttribute('aria-expanded', 'false')
  }

  // ─── Engine dropdown ─────────────────────────────────────────────────────────

  // ─── Round engine menu ───────────────────────────────────────────────────────

  private openEngineRadial(anchor: HTMLElement, focus: boolean): void {
    this.closeEngineDropdown()
    const findEngine = (id: string) => this.allEngines().find(e => e.id === id)
    const radial = openEngineRadial({
      engines:   () => this.allEngines().map(e => ({ id: e.id, name: e.name, isCustom: e.isCustom })),
      activeId:  () => this.engine.id,
      pinned:    () => this.getPinnedIds(),
      maxPinned: this.maxPinned,
      canAdd:    () => this.customList.length < this.maxCustom,
      openNew:   () => this.openNew,
      mark:      (e) => engineMark(findEngine(e.id) ?? this.engine, 'engine-mark--lg'),
      hydrate:   (root) => hydrateFavicons(root),

      onSelect: (id) => {
        const found = findEngine(id)
        if (!found) return
        this.engine = found
        this.fastPicked = true
        this.fastPicked = true
        storageManager.set(KEY_ENGINE, this.engine.id)
        this.closeEngineDropdown()
        this.render()
        requestAnimationFrame(() => this.getInput()?.focus())
      },
      onAdd: () => { this.closeEngineDropdown(); this.openAddEngineModal() },
      onEdit: (id) => { const eng = findEngine(id); this.closeEngineDropdown(); if (eng?.isCustom) this.openAddEngineModal(eng) },
      onTogglePin: (id) => {
        const was = this.getPinnedIds().includes(id)
        if (!was && this.getPinnedIds().length >= this.maxPinned) { toastManager.warning(`The bar is full (max ${this.maxPinned}).`); return }
        this.togglePin(id)
        const eng = findEngine(id)
        if (eng) toastManager.info(was ? `${eng.name} removed from the bar` : `${eng.name} pinned to the bar`)
        this.render()
      },
      onRemove: async (id) => { await this.deleteEngine(id); this.engineRadial?.refresh() },
      onNewTab: (v) => { this.openNew = v; storageManager.set(KEY_NEWTAB, v) },
      onClose: () => { this.engineRadial = null },
    }, anchor, { focus })
    this.engineRadial = radial
  }

  private async deleteEngine(id: string): Promise<void> {
    const eng = this.customList.find(c => c.id === id)
    if (!eng?.dbId) return
    const { error } = await customEngines.remove(eng.dbId)
    if (error) { toastManager.error(`Failed to remove: ${error}`); return }
    this.customList = this.customList.filter(c => c.id !== id)
    if (this.engine.id === id) {
      this.engine = this.allEngines()[0]
      storageManager.set(KEY_ENGINE, this.engine.id)
    }
    storageManager.set(KEY_PINNED_ENGINES, this.getPinnedIds().filter(x => x !== id))
    this.render()
  }

  private openEngineDropdown(opts: { hover?: boolean } = {}): void {
    this.closeEngineDropdown()

    const dd = document.createElement('div')
    dd.className = 'search-engine-dropdown card'
    dd.setAttribute('role', 'menu')
    const pinnedIds  = this.getPinnedIds()
    const allEngines = this.allEngines()

    const engineRows = allEngines.map(e => {
      const isPinned = pinnedIds.includes(e.id)
      const isActive = e.id === this.engine.id
      const canPin   = !isPinned && pinnedIds.length >= this.maxPinned
      const pinTip   = isPinned ? 'Remove from bar' : canPin ? `Bar is full (max ${this.maxPinned})` : 'Pin to bar'
      return `
        <div class="search-engine-row">
          <button class="search-engine-option ${isActive ? 'search-engine-option--active' : ''}"
                  type="button" role="menuitemradio" aria-checked="${isActive}"
                  data-eid="${escapeHtml(e.id)}" aria-label="${escapeHtml(e.name)}">
            ${engineMark(e)}
            <span class="search-engine-option__name">${escapeHtml(e.name)}</span>
            ${isActive ? icon(Check, 15, { stroke: 2.5, cls: 'search-engine-option__check' }) : ''}
          </button>
          <div class="search-engine-row__actions">
            <button class="search-pin-btn ${isPinned ? 'search-pin-btn--active' : ''}"
                    type="button" data-pin="${escapeHtml(e.id)}"
                    data-tooltip="${pinTip}"
                    ${canPin ? 'disabled' : ''} aria-label="${isPinned ? 'Unpin' : 'Pin'} ${escapeHtml(e.name)}">
              ${icon(isPinned ? PinOff : Pin, 15)}
            </button>
            ${e.isCustom ? `
              <button class="search-pin-btn" type="button" data-edit="${escapeHtml(e.dbId ?? '')}" data-tooltip="Edit engine" aria-label="Edit ${escapeHtml(e.name)}">${icon(Pencil, 15)}</button>
              <button class="search-remove-btn" type="button" data-remove="${escapeHtml(e.dbId ?? '')}"
                      data-tooltip="Remove engine" aria-label="Remove ${escapeHtml(e.name)}">
                ${icon(Trash2, 15)}
              </button>
            ` : ''}
          </div>
        </div>
      `
    }).join('')

    const canAddMore = this.customList.length < this.maxCustom
    dd.innerHTML = `
      <div class="search-engine-dropdown__header">
        <span>Search engine</span>
      </div>
      <div class="search-engine-dropdown__list">${engineRows}</div>
      ${this.customList.length === 0 ? `<p class="search-engine-empty">You have no engines. Searching with Google until you add one.</p>` : ''}
      <div class="search-engine-dropdown__divider"></div>
      <button class="search-add-engine-btn ${!canAddMore ? 'search-add-engine-btn--disabled' : ''}"
              id="add-engine-btn" type="button"
              ${!canAddMore ? 'disabled' : ''}
              title="${!canAddMore ? `Limit reached (max ${this.maxCustom})` : 'Add custom search engine'}">
        ${icon(Plus, 16, { stroke: 2.25 })}
        <span>Add engine${!canAddMore ? ` (${this.customList.length}/${this.maxCustom})` : ''}</span>
      </button>
      <div class="search-engine-dropdown__divider"></div>
      <p class="search-engine-ctrlhint">Hold <kbd>Ctrl</kbd> and hover the icon for the round menu</p>
      <label class="search-engine-newtab-toggle">
        <span>Open results in new tab</span>
        <span class="toggle"><input type="checkbox" ${this.openNew ? 'checked' : ''} /><span class="toggle__track"></span></span>
      </label>
    `

    const btnRect = this.el.querySelector('#engine-btn')!.getBoundingClientRect()
    dd.style.cssText = `position:fixed;left:${Math.max(12, btnRect.left)}px;top:${btnRect.bottom + 8}px;z-index:500;`
    document.body.appendChild(dd)
    this.engineDropdown = dd
    hydrateFavicons(dd)
    requestAnimationFrame(() => dd.classList.add('search-engine-dropdown--open'))

    // Keep inside viewport
    const ddRect = dd.getBoundingClientRect()
    if (ddRect.bottom > window.innerHeight - 12) {
      dd.style.maxHeight = `${window.innerHeight - ddRect.top - 12}px`
    }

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
        const pinId = btn.dataset.pin!
        const wasPinned = this.getPinnedIds().includes(pinId)
        this.togglePin(pinId)
        const eng = this.allEngines().find(x => x.id === pinId)
        if (eng) toastManager.info(wasPinned ? `${eng.name} removed from the bar` : `${eng.name} pinned to the bar`)
        this.closeEngineDropdown()
        this.render()
        requestAnimationFrame(() => this.openEngineDropdown())
      })
    })

    // Edit custom engine
    dd.querySelectorAll<HTMLButtonElement>('[data-edit]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation()
        const eng = this.customList.find(c => c.dbId === btn.dataset.edit)
        this.closeEngineDropdown()
        if (eng) this.openAddEngineModal(eng)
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
          this.engine = this.allEngines()[0]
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

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { this.closeEngineDropdown(); this.getInput()?.focus() }
    }
    const dismiss = (e: MouseEvent) => {
      if (!dd.contains(e.target as Node) && !this.el.contains(e.target as Node)) {
        this.closeEngineDropdown()
      }
    }
    document.addEventListener('keydown', onKey)
    const dismissTimer = setTimeout(() => document.addEventListener('click', dismiss), 50)
    // Opened by hovering → close again once the pointer leaves both the button and the list
    let leaveTimer: ReturnType<typeof setTimeout> | null = null
    const hoverBtn = this.el.querySelector<HTMLElement>('#engine-btn')
    const cancelLeave = () => { if (leaveTimer) { clearTimeout(leaveTimer); leaveTimer = null } }
    const onHoverMove = (e: PointerEvent) => {
      const t = e.target as Node
      if (dd.contains(t) || hoverBtn?.contains(t)) cancelLeave()
      else if (!leaveTimer) scheduleLeave()
    }
    const scheduleLeave = () => { cancelLeave(); leaveTimer = setTimeout(() => { if (dd.matches(':hover') || hoverBtn?.matches(':hover')) return; this.closeEngineDropdown() }, 260) }
    if (opts.hover) {
      dd.addEventListener('pointerenter', cancelLeave)
      dd.addEventListener('pointerleave', scheduleLeave)
      hoverBtn?.addEventListener('pointerenter', cancelLeave)
      hoverBtn?.addEventListener('pointerleave', scheduleLeave)
      // also react to real movement (the list can appear under a motionless pointer, e.g. after Ctrl)
      document.addEventListener('pointermove', onHoverMove)
    }
    this.disposeEngineDropdown = () => {
      document.removeEventListener('pointermove', onHoverMove)
      cancelLeave()
      hoverBtn?.removeEventListener('pointerenter', cancelLeave)
      hoverBtn?.removeEventListener('pointerleave', scheduleLeave)
      clearTimeout(dismissTimer)
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('click', dismiss)
    }
  }

  // ─── Add Engine Modal ────────────────────────────────────────────────────────

  private openAddEngineModal(edit?: SearchEngine): void {
    const overlay = document.createElement('div')
    overlay.className = 'modal-overlay search-add-engine-overlay'
    overlay.innerHTML = `
      <div class="modal modal--sm search-add-engine-modal" role="dialog" aria-modal="true" aria-label="Add search engine">
        <div class="modal__header">
          <h3 class="modal__title">${edit ? 'Edit search engine' : 'Add search engine'}</h3>
          <button class="btn btn--icon modal__close" id="add-engine-close" type="button" aria-label="Close">
            ${icon(X, 18)}
          </button>
        </div>

        <div class="search-add-engine-modal__body">
          <div class="search-add-engine-preview" aria-hidden="true">
            <span class="engine-mark engine-mark--lg" id="ae-preview-mark">${icon(Globe, 18)}</span>
            <span id="ae-preview-name">Your engine</span>
          </div>
          <div class="search-add-engine-field">
            <label class="search-add-engine-label" for="ae-name">Name</label>
            <input class="input" id="ae-name" type="text" placeholder="e.g. Wikipedia" maxlength="30" autocomplete="off" value="${escapeHtml(edit?.name ?? '')}" />
          </div>
          <div class="search-add-engine-field">
            <label class="search-add-engine-label" for="ae-url">
              Search URL
              <span class="search-add-engine-hint">Use <code>%s</code> for the query</span>
            </label>
            <input class="input" id="ae-url" type="url"
                   placeholder="https://en.wikipedia.org/w/index.php?search=%s"
                   autocomplete="off" value="${escapeHtml(edit ? edit.searchUrl + '%s' : '')}" />
          </div>
          <div id="ae-error" class="search-add-engine-error" role="alert" style="display:none"></div>
        </div>

        <div class="search-add-engine-modal__footer">
          <button class="btn btn--ghost" id="ae-cancel" type="button">Cancel</button>
          <button class="btn btn--primary" id="ae-save" type="button">${edit ? 'Save changes' : 'Add engine'}</button>
        </div>
      </div>
    `

    document.body.appendChild(overlay)
    requestAnimationFrame(() => overlay.classList.add('modal-overlay--visible'))
    const nameInput = overlay.querySelector<HTMLInputElement>('#ae-name')!
    const urlInput  = overlay.querySelector<HTMLInputElement>('#ae-url')!
    const errEl     = overlay.querySelector<HTMLElement>('#ae-error')!
    const saveBtn   = overlay.querySelector<HTMLButtonElement>('#ae-save')!
    const prevMark  = overlay.querySelector<HTMLElement>('#ae-preview-mark')!
    const prevName  = overlay.querySelector<HTMLElement>('#ae-preview-name')!

    requestAnimationFrame(() => nameInput.focus())

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); close() }
      else if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') { e.preventDefault(); saveBtn.click() }
    }
    const close = () => {
      document.removeEventListener('keydown', onKey, true)
      overlay.classList.remove('modal-overlay--visible')
      setTimeout(() => overlay.remove(), 220)
    }
    document.addEventListener('keydown', onKey, true)

    // Live preview of name + favicon
    const updatePreview = () => {
      prevName.textContent = nameInput.value.trim() || 'Your engine'
      const url = urlInput.value.trim().replace('%s', 'test')
      try {
        new URL(url)
        prevMark.innerHTML = faviconImg(url, nameInput.value || 'E', 'engine-mark__img', 64)
        hydrateFavicons(prevMark)
      } catch {
        prevMark.innerHTML = icon(Globe, 18)
      }
    }
    nameInput.addEventListener('input', updatePreview)
    urlInput.addEventListener('change', updatePreview)
    urlInput.addEventListener('blur', updatePreview)
    if (edit) updatePreview()

    overlay.querySelector('#add-engine-close')?.addEventListener('click', close)
    overlay.querySelector('#ae-cancel')?.addEventListener('click', close)
    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close() })

    saveBtn.addEventListener('click', async () => {
      const name = nameInput.value.trim()
      const rawUrl = urlInput.value.trim()

      errEl.style.display = 'none'

      if (!name) { this.showAddError(errEl, 'Name is required.'); return }
      if (!rawUrl) { this.showAddError(errEl, 'Search URL is required.'); return }
      if (!rawUrl.includes('%s')) { this.showAddError(errEl, 'URL must contain %s as the query placeholder.'); return }

      let searchUrl: string
      try {
        // Validate it's a real URL (replace %s temporarily)
        if (!/^https?:$/.test(new URL(rawUrl.replace('%s', 'test')).protocol)) throw new Error('scheme')
        searchUrl = rawUrl.replace('%s', '')
      } catch {
        this.showAddError(errEl, 'Enter a valid URL.'); return
      }

      if (edit) {
        const { engine: updated, error: updateError } = await customEngines.update(edit.dbId!, { name, search_url: searchUrl })
        if (updateError || !updated) { this.showAddError(errEl, updateError ?? 'Could not save changes.'); return }
        this.customList = this.customList.map(c => (c.dbId === edit.dbId ? updated : c))
        if (this.engine.dbId === edit.dbId) this.engine = updated
        close()
        toastManager.success(`"${name}" updated.`)
        this.render()
        requestAnimationFrame(() => this.openEngineDropdown())
        return
      }

      saveBtn.disabled    = true
      saveBtn.textContent = 'Adding…'

      const position = this.customList.length
      // Brand mark comes from the site favicon; the stored icon is only a text fallback
      const { engine, error } = await customEngines.add(name, searchUrl, name.charAt(0).toUpperCase(), position)

      if (error || !engine) {
        saveBtn.disabled    = false
        saveBtn.textContent = 'Add engine'
        this.showAddError(errEl, error ?? 'Failed to add engine.')
        return
      }

      this.customList.push(engine)
      if (this.engine.id === FALLBACK_ENGINE.id) { this.engine = engine; storageManager.set(KEY_ENGINE, engine.id) }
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
    this.engineRadial?.close()
    this.engineRadial = null
    this.disposeEngineDropdown?.()
    this.disposeEngineDropdown = null
    this.engineDropdown?.remove()
    this.engineDropdown = null
  }

  // ─── Navigation ─────────────────────────────────────────────────────────────

  private navigate(query: string, newTab?: boolean): void {
    this.closeDropdown()
    const url = this.engine.searchUrl + encodeURIComponent(query)
    // An engine picked from the quick menus searches in THIS tab. Otherwise the "open in new tab" setting decides (Ctrl+Enter always opens a new tab).
    const inNewTab = newTab ?? (this.fastPicked ? false : this.openNew)
    // Clear the box first, so it is empty in this tab after the search opens (and when the user comes Back)
    const input = this.getInput()
    if (input) { input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true })) }
    this.returnToDefaultEngine()
    inNewTab ? window.open(url, '_blank') : (window.location.href = url)
  }

  /** After a search, the bar goes back to the engine you chose in Settings (Google unless you picked another). */
  private returnToDefaultEngine(): void {
    this.fastPicked = false
    const prefs = userPrefs.get()
    if (!prefs.engineResets) return
    const all = this.allEngines()
    const target = all.find(e => e.id === prefs.defaultEngineId) ?? all.find(e => e.name.toLowerCase() === 'google') ?? all[0]
    if (!target || target.id === this.engine.id) return
    this.engine = target
    storageManager.set(KEY_ENGINE, target.id)
    this.render()
  }

  // ─── Global key handler ──────────────────────────────────────────────────────

  private globalKeyHandler = (e: KeyboardEvent): void => {
    const active = document.activeElement as HTMLElement
    if (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable) return
    if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return
    // These letters are the app's own shortcuts (N notes, T tasks, R timer, H history, F focus, P pomodoro, / bookmarks, ? help):
    // they must not pull the cursor into the search box, or the next shortcut would be typed as text.
    if (e.defaultPrevented || (userPrefs.get().letterKeys && 'fnthrp/?'.includes(e.key.toLowerCase()))) return
    if (document.querySelector('.settings, .modal-overlay, .ql-folder-overlay, .cmdk, .welcome')) return
    const input = this.getInput()
    if (input) { input.focus(); /* char will naturally appear */ }
  }

  private getInput(): HTMLInputElement | null {
    return this.el.querySelector<HTMLInputElement>('#search-input')
  }
}
