import { wallpaperModule, PRESETS } from '@/modules/wallpaper'
import { themeEngine } from '@/modules/themeEngine'
import { storageManager } from '@/utils/StorageManager'
import { savedWallpapers } from '@/modules/savedWallpapers'
import { toastManager } from '@/utils/ToastManager'
import { escapeHtml } from '@/utils/domHelpers'
import { icon } from '@/utils/icons'
import { X, Check, Upload, Search, Eye, ChevronDown, Image as ImageIcon } from 'lucide'
import type { WallpaperTheme, WallpaperCategory, WallpaperEntry } from '@/modules/wallpaper'

type CatFilter   = 'all' | 'featured' | WallpaperCategory
type ThemeFilter = WallpaperTheme | 'all'
type SortMode    = 'recent' | 'az'

const KEY_RECENT = 'scopiel_recent_wallpapers'
const MAX_RECENT = 16

const CATEGORY_LABEL: Record<WallpaperCategory, string> = {
  space: 'Space', sky: 'Sky', nature: 'Nature', city: 'City', japan: 'Japan',
  abstract: 'Abstract', gradient: 'Gradients', art: 'Art',
}
const CATEGORY_ORDER: WallpaperCategory[] = ['space', 'sky', 'nature', 'city', 'japan', 'abstract', 'gradient', 'art']

/** Hand-picked best-looking wallpapers, shown under "Featured". */
const FEATURED = new Set([
  'aurora-mesh', 'northern-lights', 'milky-ridge', 'pink-galaxy', 'neon-alley', 'crescent-dusk',
  'fuji-pagoda', 'meguro-nights', 'cotton-sky', 'lavender-glow', 'sakura-mirror', 'aurora-lake',
])

function recentIds(): string[] { return storageManager.get<string[]>(KEY_RECENT) ?? [] }
function pushRecent(id: string): void {
  const ids = [id, ...recentIds().filter(x => x !== id)].slice(0, MAX_RECENT)
  storageManager.set(KEY_RECENT, ids)
}

function previewSrc(w: WallpaperEntry): string | null {
  return w.background.match(/url\("(.+?)"\)/)?.[1] ?? null
}

/** The library lists photos only — the offline gradients live in the Style panel as Starter wallpapers. */
const LIBRARY = PRESETS.filter(p => p.category !== 'gradient')

export class WallpaperPicker {
  private readonly overlay: HTMLElement
  private readonly panel:   HTMLElement
  private query    = ''
  private cat:   CatFilter   = 'all'
  private theme: ThemeFilter = 'all'
  private sort:  SortMode    = 'recent'
  private preview: HTMLElement | null = null

  constructor() {
    this.overlay = document.createElement('div')
    this.overlay.className = 'modal-overlay'
    this.overlay.setAttribute('role', 'dialog')
    this.overlay.setAttribute('aria-modal', 'true')
    this.overlay.setAttribute('aria-label', 'Choose wallpaper')

    this.panel = document.createElement('div')
    this.panel.className = 'modal wallpaper-picker wpx'
    this.overlay.appendChild(this.panel)

    this.overlay.addEventListener('mousedown', (e) => { if (e.target === this.overlay) this.close() })
  }

  open(): void {
    if (document.querySelector('.modal.wallpaper-picker')) return   // already open — never stack pickers
    this.renderShell()
    document.body.appendChild(this.overlay)
    requestAnimationFrame(() => this.overlay.classList.add('modal-overlay--visible'))
    document.addEventListener('keydown', this.escHandler, true)
  }

  close(): void {
    this.closePreview()
    document.removeEventListener('keydown', this.escHandler, true)
    this.overlay.classList.remove('modal-overlay--visible')
    let done = false
    const remove = () => { if (!done) { done = true; this.overlay.remove() } }
    this.overlay.addEventListener('transitionend', remove, { once: true })
    setTimeout(remove, 400)
  }

  private escHandler = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return
    e.stopPropagation()
    if (this.preview) this.closePreview()
    else this.close()
  }

  // ─── Shell (rendered once, so typing in search never loses focus) ─────────────

  private renderShell(): void {
    this.panel.innerHTML = `
      <div class="wpx__head">
        <h3 class="wpx__title">More Wallpapers</h3>
        <label class="wpx__search">
          ${icon(Search, 17)}
          <input id="wpx-q" type="search" placeholder="Search wallpapers" autocomplete="off" aria-label="Search wallpapers" />
        </label>
        <button class="btn btn--icon modal__close wpx__close" type="button" aria-label="Close" data-tooltip="Close  [Esc]">${icon(X, 20)}</button>
      </div>

      <div class="wpx__bar">
        <div class="wpx__chips" id="wpx-chips" role="tablist" aria-label="Categories"></div>
        <div class="wpx__tools">
          <div class="wpx__seg" role="group" aria-label="Brightness">
            <button type="button" data-bright="all">Both</button>
            <button type="button" data-bright="dark">Dark</button>
            <button type="button" data-bright="light">Light</button>
          </div>
          <label class="wpx__sort">
            <select id="wpx-sort" aria-label="Sort">
              <option value="recent">Recent</option>
              <option value="az">A – Z</option>
            </select>
            ${icon(ChevronDown, 15)}
          </label>
        </div>
      </div>

      <div class="wpx__scroll"><div class="wpx__grid" id="wpx-grid"></div></div>

      <div class="wpx__foot">
        <label class="btn btn--ghost wpx__upload" aria-label="Upload your own wallpaper">
          ${icon(Upload, 16)}<span>Upload your own</span>
          <input type="file" accept="image/*" id="wpx-upload" hidden />
        </label>
        <span class="wpx__hint">JPG, PNG or WebP · up to 10 MB · your images stay on this device</span>
      </div>
    `

    const q = this.panel.querySelector<HTMLInputElement>('#wpx-q')!
    q.addEventListener('input', () => { this.query = q.value.trim().toLowerCase(); this.renderGrid() })

    this.panel.querySelector('.wpx__close')!.addEventListener('click', () => this.close())

    this.panel.querySelectorAll<HTMLButtonElement>('.wpx__seg [data-bright]').forEach(b => {
      b.addEventListener('click', () => { this.theme = b.dataset.bright as ThemeFilter; this.syncControls(); this.renderGrid() })
    })
    const sort = this.panel.querySelector<HTMLSelectElement>('#wpx-sort')!
    sort.addEventListener('change', () => { this.sort = sort.value as SortMode; this.renderGrid() })

    this.panel.querySelector<HTMLInputElement>('#wpx-upload')!.addEventListener('change', async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0]
      if (!file) return
      if (file.size > 10 * 1024 * 1024) { toastManager.warning('Image too large — max 10MB.'); return }
      try {
        await wallpaperModule.setCustom(file)
        toastManager.success('Wallpaper updated.')
        this.close()
      } catch { toastManager.error('Failed to set wallpaper.') }
    })

    this.syncControls()
    this.renderGrid()
    requestAnimationFrame(() => q.focus({ preventScroll: true }))
  }

  /** Category chips + segmented control reflect the current filters. */
  private syncControls(): void {
    const themed = LIBRARY.filter(p => this.theme === 'all' || p.theme === this.theme)
    const present = new Set(themed.map(p => p.category))
    const chips: { key: CatFilter; label: string }[] = [
      { key: 'all', label: 'All' },
      { key: 'featured', label: 'Featured' },
      ...CATEGORY_ORDER.filter(c => present.has(c)).map(c => ({ key: c as CatFilter, label: CATEGORY_LABEL[c] })),
    ]
    if (!chips.some(c => c.key === this.cat)) this.cat = 'all'

    const wrap = this.panel.querySelector<HTMLElement>('#wpx-chips')!
    wrap.innerHTML = chips.map(c => `
      <button type="button" role="tab" class="wpx__chip ${this.cat === c.key ? 'is-on' : ''}" aria-selected="${this.cat === c.key}" data-cat="${c.key}">${c.label}</button>
    `).join('')
    wrap.querySelectorAll<HTMLButtonElement>('[data-cat]').forEach(b => {
      b.addEventListener('click', () => { this.cat = b.dataset.cat as CatFilter; this.syncControls(); this.renderGrid() })
    })

    this.panel.querySelectorAll<HTMLButtonElement>('.wpx__seg [data-bright]').forEach(b => {
      const on = b.dataset.bright === this.theme
      b.classList.toggle('is-on', on)
      b.setAttribute('aria-pressed', String(on))
    })
  }

  // ─── Grid ────────────────────────────────────────────────────────────────────

  private filtered(): WallpaperEntry[] {
    let list = LIBRARY.filter(p =>
      (this.theme === 'all' || p.theme === this.theme) &&
      (this.cat === 'all' || (this.cat === 'featured' ? FEATURED.has(p.id) : p.category === this.cat)) &&
      (!this.query || p.name.toLowerCase().includes(this.query) || CATEGORY_LABEL[p.category].toLowerCase().includes(this.query) || p.theme.includes(this.query)),
    )
    if (this.sort === 'az') {
      list = [...list].sort((a, b) => a.name.localeCompare(b.name))
    } else {
      const rank = new Map(recentIds().map((id, i) => [id, i]))
      list = [...list].sort((a, b) => (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999))   // stable: rest keep catalogue order
    }
    return list
  }

  private renderGrid(): void {
    const grid = this.panel.querySelector<HTMLElement>('#wpx-grid')!
    const list = this.filtered()
    grid.innerHTML = list.length === 0
      ? `<div class="empty-state wpx__empty"><div class="empty-state__icon">${icon(ImageIcon, 26)}</div><p>No wallpapers match “${escapeHtml(this.query || this.cat)}”.</p></div>`
      : list.map(w => this.tile(w)).join('')

    grid.querySelectorAll<HTMLImageElement>('.wpx__img').forEach(img => {
      img.addEventListener('error', () => { img.replaceWith(Object.assign(document.createElement('div'), { className: 'wpx__fallback' })) }, { once: true })
    })

    grid.querySelectorAll<HTMLElement>('.wpx__tile').forEach(tile => {
      const id = tile.dataset.id!
      const apply = () => this.apply(id)
      tile.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('.wpx__eye')) return; void apply() })
      tile.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === tile) { e.preventDefault(); void apply() } })
      tile.querySelector('.wpx__eye')?.addEventListener('click', (e) => { e.stopPropagation(); this.openPreview(id) })
    })
  }

  private tile(w: WallpaperEntry): string {
    const active = wallpaperModule.getCurrent().id === w.id
    const media = w.thumb
      ? `<img class="wpx__img" src="${escapeHtml(w.thumb)}" alt="" loading="lazy" draggable="false" />`
      : `<div class="wpx__fallback" style="background:${w.background}"></div>`
    return `
      <div class="wpx__tile ${active ? 'is-active' : ''}" role="button" tabindex="0" data-id="${w.id}"
           aria-label="${escapeHtml(w.name)}${active ? ' (current)' : ''}" aria-pressed="${active}">
        ${media}
        <span class="wpx__shade"></span>
        <span class="wpx__name">${escapeHtml(w.name)}</span>
        <button type="button" class="wpx__eye" aria-label="Preview ${escapeHtml(w.name)}" data-tooltip="Preview">${icon(Eye, 17)}</button>
        <span class="wpx__check">${icon(Check, 14, { stroke: 3 })}</span>
      </div>`
  }

  private async apply(id: string): Promise<void> {
    const preset = PRESETS.find(p => p.id === id)
    if (!preset) return
    await wallpaperModule.setPreset(preset)
    themeEngine.applyForWallpaper(preset)
    pushRecent(id)
    if (preset.category !== 'gradient') savedWallpapers.add(id)
    this.panel.querySelectorAll<HTMLElement>('.wpx__tile').forEach(t => {
      const on = t.dataset.id === id
      t.classList.toggle('is-active', on)
      t.setAttribute('aria-pressed', String(on))
    })
  }

  // ─── Full-size preview ───────────────────────────────────────────────────────

  private openPreview(id: string): void {
    const w = PRESETS.find(p => p.id === id)
    if (!w) return
    this.closePreview()
    const src = previewSrc(w)
    const el = document.createElement('div')
    el.className = 'wpx-preview'
    el.setAttribute('role', 'dialog')
    el.setAttribute('aria-label', `Preview ${w.name}`)
    el.innerHTML = `
      <div class="wpx-preview__stage" style="${src ? '' : `background:${w.background}`}">
        ${src ? `<img src="${escapeHtml(src)}" alt="${escapeHtml(w.name)}" draggable="false" />` : ''}
        <div class="wpx-preview__bar">
          <div><strong>${escapeHtml(w.name)}</strong><span>${CATEGORY_LABEL[w.category]} · ${w.theme === 'dark' ? 'Dark' : 'Light'}</span></div>
          <div class="wpx-preview__btns">
            <button type="button" class="btn btn--ghost" data-act="close">Close</button>
            <button type="button" class="btn btn--primary" data-act="apply">${icon(Check, 16, { stroke: 2.5 })} Set as wallpaper</button>
          </div>
        </div>
      </div>`
    el.addEventListener('mousedown', (e) => { if (e.target === el) this.closePreview() })
    el.querySelector('[data-act="close"]')!.addEventListener('click', () => this.closePreview())
    el.querySelector('[data-act="apply"]')!.addEventListener('click', async () => { await this.apply(id); this.closePreview() })
    document.body.appendChild(el)
    this.preview = el
    requestAnimationFrame(() => el.classList.add('is-open'))
    el.querySelector<HTMLElement>('[data-act="apply"]')!.focus()
  }

  private closePreview(): void {
    this.preview?.remove()
    this.preview = null
  }
}
