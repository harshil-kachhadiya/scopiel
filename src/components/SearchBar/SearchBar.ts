import { storageManager } from '@/utils/StorageManager'
import { appSettings } from '@/modules/appSettings'
import { customEngines, CHROME_ENGINE } from '@/modules/customEngines'
import { toastManager } from '@/utils/ToastManager'
import { logger } from '@/utils/Logger'
import { icon } from '@/utils/icons'
import { escapeHtml, faviconImg, hydrateFavicons } from '@/utils/domHelpers'
import { openEngineRadial } from './EngineRadial'
import { userPrefs } from '@/modules/userPrefs'
import { ArrowRight, Check, ChevronDown, Globe, Pin, PinOff, Plus, Search, Trash2, X, Pencil } from 'lucide'

export interface SearchEngine {
  id:          string
  name:        string
  searchUrl:   string              // '' = the engine chosen in Chrome (see CHROME_ENGINE)
  /** Short fallback label used when the favicon cannot load (brand marks use favicons). */
  icon:        string
  isCustom?:   boolean
  dbId?:       string
}

const KEY_ENGINE         = 'scopiel_search_engine'
const KEY_NEWTAB         = 'scopiel_search_newtab'
const KEY_PINNED_ENGINES = 'scopiel_pinned_engines'
/** Google with its Lens box open. The picture is chosen there: Google refuses pictures that an extension sends. */
const LENS_URL           = 'https://www.google.com/?olud'
const LENS_LOGO = `<svg viewBox="20 20 152 152" width="21" height="21" aria-hidden="true" focusable="false">
  <path fill="#4285f4" d="M112 24H80L68 40H56.8C38.7 40 24 54.7 24 72.8V92h16V74c0-9.7 7.2-18 16-18h80z"/>
  <path fill="#fbbc04" d="M168 72.8c0-18.1-14.7-32.8-32.8-32.8H116l20 16c8.8 0 16 8.3 16 18v30h16z"/>
  <path fill="#ea4335" d="M24 135.2C24 153.3 38.7 168 56.8 168H96v-16H56c-8.8 0-16-8.2-16-18v-18H24z"/>
  <circle fill="#4285f4" cx="96" cy="104" r="24"/><circle fill="#34a853" cx="144" cy="144" r="16"/>
</svg>`

/** Brand mark for an engine: its real favicon. Chrome never says which engine it uses, so that one gets a neutral globe. */
function engineMark(e: SearchEngine, cls = ''): string {
  return `<span class="engine-mark ${cls}">${e.searchUrl ? faviconImg(e.searchUrl, e.name, 'engine-mark__img', 64) : icon(Globe, 18)}</span>`
}
const searchHint = (e: SearchEngine): string => (e.searchUrl ? `Search ${e.name}…` : 'Search the web…')

export class SearchBar {
  private readonly el:    HTMLElement
  private readonly wrap:  HTMLElement
  private readonly anchor: HTMLElement
  private readonly pinnedRow: HTMLElement
  private engine:         SearchEngine
  private openNew:        boolean
  private fastPicked = false          // the engine was chosen from the pinned bar / round menu / list: use it once, in this tab
  private engineDropdown: HTMLElement | null = null
  private engineRadial: { close: () => void; refresh: () => void } | null = null
  private radialHoverTimer: ReturnType<typeof setTimeout> | null = null
  private customList:     SearchEngine[] = customEngines.listLocal()
  private maxPinned       = 10
  private maxCustom       = 10
  private disposeEngineDropdown: (() => void) | null = null

  constructor() {
    this.engine  = this.startEngine()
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
    void this.loadLimits()
    window.addEventListener('scopiel:engines-changed', () => this.enginesChanged())
    window.addEventListener('storage', e => { if (e.key === 'scopiel_custom_engines') this.enginesChanged() })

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
    window.addEventListener('scopiel:prefs-changed', (e) => {
      if (!['defaultEngineId', 'engineResets', '*'].includes((e as CustomEvent<{ key: string }>).detail.key)) return
      this.engine = this.startEngine()
      this.render()
    })
    window.addEventListener('scopiel:search', (e) => {
      const q = String((e as CustomEvent<string>).detail ?? '').trim()
      if (q) this.navigate(q)
    })
  }

  private async loadLimits(): Promise<void> {
    const settings = await appSettings.get()
    this.maxPinned = settings.max_pinned_engines
    this.maxCustom = settings.max_custom_engines
  }

  /** The list was changed by sync, or in another tab. What is being typed stays. */
  private enginesChanged(): void {
    this.customList = customEngines.listLocal()
    this.engine = this.findEngine(this.engine.id) ?? this.startEngine()
    const typing = document.activeElement === this.getInput()
    this.render()
    if (typing) { const input = this.getInput()!; input.focus(); input.setSelectionRange(input.value.length, input.value.length) }
  }

  /** The engine chosen in Chrome always comes first and cannot be removed; then the user's own list. */
  private allEngines(): SearchEngine[] {
    return [CHROME_ENGINE, ...this.customList]
  }

  private findEngine(id: string | null | undefined): SearchEngine | undefined {
    return this.allEngines().find(e => e.id === id)
  }

  /** What a new tab starts with: the default engine from Settings, or the last one used when "Back to my default engine" is off. */
  private startEngine(): SearchEngine {
    const prefs = userPrefs.get()
    return this.findEngine(prefs.engineResets ? prefs.defaultEngineId : storageManager.get<string>(KEY_ENGINE)) ?? CHROME_ENGINE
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
    // Not focused on opening: the letter shortcuts (N, T, R...) would be typed into the box. Typing anything else starts a search, see globalKeyHandler.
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
        placeholder="${escapeHtml(searchHint(this.engine))}"
        autocomplete="off"
        autocorrect="off"
        autocapitalize="off"
        spellcheck="false"
        aria-label="Search the web"
      />

      <button class="search-picture" id="search-picture" type="button"
              aria-label="Search with a picture in Google Lens" data-tooltip="Search with a picture (Google Lens)">${LENS_LOGO}</button>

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
    this.el.querySelector('#search-picture')?.addEventListener('click', () => { if (this.openNew) window.open(LENS_URL, '_blank'); else window.location.href = LENS_URL })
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
      this.el.classList.toggle('search-bar--has-text', input.value.trim().length > 0)
    })

    input.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault()
        const query = input.value.trim()
        if (query) this.navigate(query, (e.ctrlKey || e.metaKey) ? true : undefined)
      } else if (e.key === 'Escape') {
        input.value = ''
        this.el.classList.remove('search-bar--has-text')
      }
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

        // Update visual state without full re-render (keeps what is typed)
        this.pinnedRow.querySelectorAll<HTMLButtonElement>('[data-pinned]').forEach(b => {
          const active = b.dataset.pinned === engine.id
          b.classList.toggle('search-pinned-btn--active', active)
          b.setAttribute('aria-pressed', String(active))
        })
        this.updateEngineBtn()

        // Focus the input so user can start typing immediately
        this.getInput()?.focus()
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
    if (input) input.placeholder = searchHint(this.engine)
  }

  // ─── Round engine menu ───────────────────────────────────────────────────────

  private openEngineRadial(anchor: HTMLElement, focus: boolean): void {
    this.closeEngineDropdown()
    const radial = openEngineRadial({
      engines:   () => this.allEngines().map(e => ({ id: e.id, name: e.name, isCustom: e.isCustom })),
      activeId:  () => this.engine.id,
      pinned:    () => this.getPinnedIds(),
      maxPinned: this.maxPinned,
      canAdd:    () => this.customList.length < this.maxCustom,
      openNew:   () => this.openNew,
      mark:      (e) => engineMark(this.findEngine(e.id) ?? this.engine, 'engine-mark--lg'),
      hydrate:   (root) => hydrateFavicons(root),

      onSelect: (id) => {
        const found = this.findEngine(id)
        if (!found) return
        this.engine = found
        this.fastPicked = true
        storageManager.set(KEY_ENGINE, this.engine.id)
        this.closeEngineDropdown()
        this.render()
        requestAnimationFrame(() => this.getInput()?.focus())
      },
      onAdd: () => { this.closeEngineDropdown(); this.openAddEngineModal() },
      onEdit: (id) => { const eng = this.findEngine(id); this.closeEngineDropdown(); if (eng?.isCustom) this.openAddEngineModal(eng) },
      onTogglePin: (id) => {
        const was = this.getPinnedIds().includes(id)
        if (!was && this.getPinnedIds().length >= this.maxPinned) { toastManager.warning(`The bar is full (max ${this.maxPinned}).`); return }
        this.togglePin(id)
        const eng = this.findEngine(id)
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
    if (this.engine.id === id) this.engine = this.startEngine()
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
              <button class="search-remove-btn" type="button" data-remove="${escapeHtml(e.id)}"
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
        this.closeEngineDropdown()
        await this.deleteEngine(btn.dataset.remove!)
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
    const { searchUrl } = this.engine
    // An engine picked from the quick menus searches in THIS tab. Otherwise the "open in new tab" setting decides (Ctrl+Enter always opens a new tab).
    const inNewTab = newTab ?? (this.fastPicked ? false : this.openNew)
    // Loaded from a folder and rebuilt: the page is new, but Chrome still runs the extension without the "search" permission
    if (!searchUrl && !chrome.search) {
      toastManager.warning('Startnook was updated. Press reload on it in chrome://extensions, then search again.')
      return
    }
    // Clear the box first, so it is empty in this tab after the search opens (and when the user comes Back)
    const input = this.getInput()
    if (input) { input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true })) }
    this.returnToDefaultEngine()
    if (searchUrl) {
      const url = searchUrl + encodeURIComponent(query)
      if (inNewTab) window.open(url, '_blank'); else window.location.href = url
    } else {
      chrome.search.query({ text: query, disposition: inNewTab ? 'NEW_TAB' : 'CURRENT_TAB' })
        .catch(err => {
          logger.error('Search', 'Chrome could not search', err)
          toastManager.error('Chrome could not open the search. Please try again.')
          const box = this.getInput()
          if (box && !box.value) { box.value = query; box.dispatchEvent(new Event('input', { bubbles: true })) }      // nothing opened: give the text back
        })
    }
  }

  /** After a search, the bar goes back to the engine you chose in Settings (the one from Chrome unless you picked another). */
  private returnToDefaultEngine(): void {
    this.fastPicked = false
    const target = this.startEngine()
    if (target.id === this.engine.id) return
    this.engine = target
    this.render()
  }

  // ─── Global key handler ──────────────────────────────────────────────────────

  private globalKeyHandler = (e: KeyboardEvent): void => {
    const active = document.activeElement as HTMLElement
    if (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable) return
    if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return
    // These letters are the app's own shortcuts (N notes, R timer, H history, F focus, P pomodoro, / bookmarks, ? help):
    // they must not pull the cursor into the search box, or the next shortcut would be typed as text.
    if (e.defaultPrevented || (userPrefs.get().letterKeys && 'fnhrp/?'.includes(e.key.toLowerCase()))) return
    if (document.querySelector('.settings, .modal-overlay, .ql-folder-overlay, .cmdk, .welcome')) return
    const input = this.getInput()
    if (input) { input.focus(); /* char will naturally appear */ }
  }

  private getInput(): HTMLInputElement | null {
    return this.el.querySelector<HTMLInputElement>('#search-input')
  }
}
