import { wallpaperModule, PRESETS, presetById } from '@/modules/wallpaper'
import { themeEngine } from '@/modules/themeEngine'
import { storageManager } from '@/utils/StorageManager'
import { createLoop, loadLiveVideo } from '@/modules/liveWallpaper'
import { savedWallpapers } from '@/modules/savedWallpapers'
import { userWallpapers, UPLOAD_CATEGORIES } from '@/modules/userWallpapers'
import { toastManager } from '@/utils/ToastManager'
import { escapeHtml } from '@/utils/domHelpers'
import { icon } from '@/utils/icons'
import { X, Check, Upload, Search, Eye, ChevronDown, Image as ImageIcon, Trash2 } from 'lucide'
import type { WallpaperTheme, WallpaperCategory, WallpaperEntry } from '@/modules/wallpaper'

type CatFilter   = 'all' | 'featured' | 'live' | WallpaperCategory
type ThemeFilter = WallpaperTheme | 'all'
type SortMode    = 'recent' | 'az'

const KEY_RECENT = 'scopiel_recent_wallpapers'
const MAX_RECENT = 16

const CATEGORY_LABEL: Record<WallpaperCategory, string> = {
  space: 'Space', sky: 'Sky', nature: 'Nature', city: 'City', japan: 'Japan',
  abstract: 'Abstract', art: 'Art',
  anime: 'Anime', samurai: 'Samurai', cars: 'Cars', ethereal: 'Ethereal',
}
const CATEGORY_ORDER: WallpaperCategory[] = ['anime', 'samurai', 'cars', 'ethereal', 'space', 'sky', 'nature', 'city', 'japan', 'abstract', 'art']
/** Always shown, even before the first upload, so there is somewhere to add your own. */
const ALWAYS_CHIPS: WallpaperCategory[] = ['anime']

/** Hand-picked best-looking wallpapers, shown under "Featured". */
const FEATURED = new Set([
  'planet-rise', 'summer-beach', 'venice-night', 'fuji-sakura', 'moonlit-clouds', 'coral-moon', 'torii-sunset', 'manhattan-dawn',
  'star-voyage', 'snow-sunrise', 'milky-arch', 'golden-gate', 'blue-orbit', 'desert-sun', 'crescent-glow', 'blue-ridges',
  'northern-lights', 'canvas-clouds', 'ember-valley', 'pearl-silk',
])

function recentIds(): string[] { return (storageManager.get<string[]>(KEY_RECENT) ?? []).map(id => presetById(id)?.id ?? id) }
function pushRecent(id: string): void {
  const ids = [id, ...recentIds().filter(x => x !== id)].slice(0, MAX_RECENT)
  storageManager.set(KEY_RECENT, ids)
}

function previewSrc(w: WallpaperEntry): string | null {
  return w.background.match(/url\("(.+?)"\)/)?.[1] ?? null
}

export class WallpaperPicker {
  private readonly overlay: HTMLElement
  private readonly panel:   HTMLElement
  private query    = ''
  private cat:   CatFilter   = 'all'
  private theme: ThemeFilter = 'all'
  private sort:  SortMode    = 'recent'
  private preview: HTMLElement | null = null
  private library: WallpaperEntry[] = PRESETS
  private uploadCat: WallpaperCategory = 'anime'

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
    document.body.appendChild(this.overlay)
    document.addEventListener('keydown', this.escHandler, true)
    void this.refreshLibrary().then(() => {
      this.renderShell()
      requestAnimationFrame(() => this.overlay.classList.add('modal-overlay--visible'))
    })
  }

  /** Built-in photos + the user's own uploads. */
  private async refreshLibrary(): Promise<void> {
    this.library = [...(await userWallpapers.list()), ...PRESETS]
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
        <label class="wpx__upcat" data-tooltip="Where should new images go?">
          <span>Add to</span>
          <select id="wpx-upcat" aria-label="Category for uploaded images">
            ${UPLOAD_CATEGORIES.map(c => `<option value="${c}" ${c === this.uploadCat ? 'selected' : ''}>${CATEGORY_LABEL[c]}</option>`).join('')}
          </select>
          ${icon(ChevronDown, 14)}
        </label>
        <label class="btn btn--ghost wpx__upload" aria-label="Upload your own wallpapers">
          ${icon(Upload, 16)}<span>Upload images</span>
          <input type="file" accept="image/*" id="wpx-upload" multiple hidden />
        </label>
        <span class="wpx__hint">JPG, PNG or WebP · select several at once · stays on this device</span>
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

    const upcat = this.panel.querySelector<HTMLSelectElement>('#wpx-upcat')!
    upcat.addEventListener('change', () => { this.uploadCat = upcat.value as WallpaperCategory })

    this.panel.querySelector<HTMLInputElement>('#wpx-upload')!.addEventListener('change', async (e) => {
      const input = e.target as HTMLInputElement
      const files = [...(input.files ?? [])]
      input.value = ''
      if (!files.length) return
      let added = 0
      for (const file of files) {
        if (file.size > 10 * 1024 * 1024) { toastManager.warning(`${file.name} is over 10MB — skipped.`); continue }
        try { await userWallpapers.add(file, this.uploadCat); added++ }
        catch (err) { toastManager.error(err instanceof Error ? err.message : 'Could not add that image.') }
      }
      if (!added) return
      await this.refreshLibrary()
      this.cat = this.uploadCat
      this.theme = 'all'
      this.syncControls(); this.renderGrid()
      toastManager.success(added === 1 ? 'Added to your wallpapers.' : `${added} wallpapers added.`)
    })

    this.syncControls()
    this.renderGrid()
    requestAnimationFrame(() => q.focus({ preventScroll: true }))
  }

  /** Category chips + segmented control reflect the current filters. */
  private syncControls(): void {
    const themed = this.library.filter(p => this.theme === 'all' || p.theme === this.theme)
    const present = new Set<WallpaperCategory>([...themed.map(p => p.category), ...ALWAYS_CHIPS])
    const chips: { key: CatFilter; label: string }[] = [
      { key: 'all', label: 'All' },
      { key: 'featured', label: 'Featured' },
      ...(themed.some(p => p.live) ? [{ key: 'live' as CatFilter, label: 'Live' }] : []),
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
    let list = this.library.filter(p =>
      (this.theme === 'all' || p.theme === this.theme) &&
      (this.cat === 'all' || (this.cat === 'featured' ? FEATURED.has(p.id) : this.cat === 'live' ? !!p.live : p.category === this.cat)) &&
      (!this.query || p.name.toLowerCase().includes(this.query) || CATEGORY_LABEL[p.category].toLowerCase().includes(this.query) || p.theme.includes(this.query) || (!!p.live && 'live video'.includes(this.query))),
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
      ? this.emptyState()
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
      tile.querySelector('.wpx__del')?.addEventListener('click', async (e) => {
        e.stopPropagation()
        const own = this.library.find(w => w.id === id)
        const bringBack = await userWallpapers.remove(id)
        savedWallpapers.remove(id)
        const inUse = wallpaperModule.getCurrent().id === id
        if (inUse) { await wallpaperModule.setPreset(PRESETS[0]); themeEngine.applyForWallpaper(PRESETS[0]) }
        const redraw = async () => { await this.refreshLibrary(); if (this.panel.isConnected) { this.syncControls(); this.renderGrid() } }
        await redraw()
        toastManager.undo(own ? `“${own.name}” deleted.` : 'Wallpaper deleted.', async () => {
          await bringBack()
          if (inUse && own) { wallpaperModule.applyEntry(own); themeEngine.applyForWallpaper(own) }
          await redraw()
        })
      })
    })
    grid.querySelector('#wpx-empty-upload')?.addEventListener('click', () => {
      const sel = this.panel.querySelector<HTMLSelectElement>('#wpx-upcat')
      if (sel && UPLOAD_CATEGORIES.includes(this.cat as WallpaperCategory)) { sel.value = this.cat; this.uploadCat = this.cat as WallpaperCategory }
      this.panel.querySelector<HTMLInputElement>('#wpx-upload')?.click()
    })
  }

  private emptyState(): string {
    const label = this.cat !== 'all' && this.cat !== 'featured' && this.cat !== 'live' ? CATEGORY_LABEL[this.cat] : ''
    const own = !this.query && label && UPLOAD_CATEGORIES.includes(this.cat as WallpaperCategory)
    return own
      ? `<div class="empty-state wpx__empty"><div class="empty-state__icon">${icon(ImageIcon, 26)}</div>
           <p><b>No ${escapeHtml(label)} wallpapers yet.</b><br/>Upload your own images — pick several at once. They stay on this device.</p>
           <button type="button" class="btn btn--primary" id="wpx-empty-upload">${icon(Upload, 16)} Upload ${escapeHtml(label)} images</button></div>`
      : `<div class="empty-state wpx__empty"><div class="empty-state__icon">${icon(ImageIcon, 26)}</div><p>No wallpapers match “${escapeHtml(this.query || this.cat)}”.</p></div>`
  }

  private tile(w: WallpaperEntry): string {
    const active = wallpaperModule.getCurrent().id === w.id
    const media = w.thumb
      ? `<img class="wpx__img" src="${escapeHtml(w.thumb)}" alt="" loading="lazy" draggable="false" />`
      : `<div class="wpx__fallback" style="background:${w.background}"></div>`
    return `
      <div class="wpx__tile ${active ? 'is-active' : ''}" role="button" tabindex="0" data-id="${w.id}"
           aria-label="${escapeHtml(w.name)}${w.live ? ', live' : ''}${active ? ' (current)' : ''}" aria-pressed="${active}">
        ${media}
        <span class="wpx__shade"></span>
        ${w.live ? '<span class="wpx__live" aria-hidden="true">Live</span>' : ''}
        <span class="wpx__name">${escapeHtml(w.name)}</span>
        ${w.type === 'custom' ? `<button type="button" class="wpx__del" aria-label="Delete ${escapeHtml(w.name)}" data-tooltip="Delete">${icon(Trash2, 16)}</button>` : ''}
        <button type="button" class="wpx__eye" aria-label="Preview ${escapeHtml(w.name)}" data-tooltip="Preview">${icon(Eye, 17)}</button>
        <span class="wpx__check">${icon(Check, 14, { stroke: 3 })}</span>
      </div>`
  }

  private async apply(id: string): Promise<void> {
    const preset = this.library.find(p => p.id === id)
    if (!preset) return
    if (preset.type === 'custom') wallpaperModule.applyEntry(preset)
    else await wallpaperModule.setPreset(preset)
    themeEngine.applyForWallpaper(preset)
    pushRecent(id)
    if (preset.type !== 'custom') savedWallpapers.add(id)
    this.panel.querySelectorAll<HTMLElement>('.wpx__tile').forEach(t => {
      const on = t.dataset.id === id
      t.classList.toggle('is-active', on)
      t.setAttribute('aria-pressed', String(on))
    })
  }

  // ─── Full-size preview ───────────────────────────────────────────────────────

  private openPreview(id: string): void {
    const w = this.library.find(p => p.id === id)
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
          <div><strong>${escapeHtml(w.name)}</strong><span>${w.live ? 'Live · ' : ''}${CATEGORY_LABEL[w.category]} · ${w.theme === 'dark' ? 'Dark' : 'Light'}</span>${w.credit ? `<a class="wpx-preview__credit" href="${escapeHtml(w.credit.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(w.credit.text)}</a>` : ''}</div>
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
    if (w.live) void this.playPreview(el, w.live)
    requestAnimationFrame(() => el.classList.add('is-open'))
    el.querySelector<HTMLElement>('[data-act="apply"]')!.focus()
  }

  /** A live wallpaper moves in the preview too, unless the system is set to reduce motion. */
  private async playPreview(el: HTMLElement, file: string): Promise<void> {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    try {
      const blob = await loadLiveVideo(file)
      if (this.preview !== el) return
      const video = createLoop()
      video.src = URL.createObjectURL(blob)
      el.querySelector('.wpx-preview__bar')!.before(video)
      await video.play()
    } catch { /* the still picture stays */ }
  }

  private closePreview(): void {
    const video = this.preview?.querySelector('video')
    if (video) { video.pause(); URL.revokeObjectURL(video.src) }
    this.preview?.remove()
    this.preview = null
  }
}
