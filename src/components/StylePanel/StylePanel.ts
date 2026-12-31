import { wallpaperModule, PRESETS, presetById } from '@/modules/wallpaper'
import { themeEngine } from '@/modules/themeEngine'
import { savedWallpapers } from '@/modules/savedWallpapers'
import { userWallpapers } from '@/modules/userWallpapers'
import { toastManager } from '@/utils/ToastManager'
import { escapeHtml } from '@/utils/domHelpers'
import { icon } from '@/utils/icons'
import { Check, ChevronUp, Trash2, Upload, Images } from 'lucide'
import type { WallpaperEntry, WallpaperTheme } from '@/modules/wallpaper'

/**
 * "Style" panel — opens above the Wallpaper button.
 *   • Dark / Light switch (filters what is listed)
 *   • My wallpapers: your upload + library photos you have used (each can be removed)
 *   • Starter wallpapers: a few of the best library photos, until you have used them
 *   • Upload Wallpaper  /  More Wallpapers (the big library)
 */

const STARTERS = new Set([
  'planet-rise', 'venice-night', 'moonlit-clouds', 'torii-sunset', 'star-voyage', 'milky-arch',        // dark
  'summer-beach', 'fuji-sakura', 'coral-moon', 'manhattan-dawn', 'snow-sunrise', 'golden-gate',       // light
])

let current: StylePanel | null = null

export function toggleStylePanel(anchor: HTMLElement): void {
  if (current) { current.close(); return }
  current = new StylePanel(anchor)
  current.open()
}

class StylePanel {
  private readonly el: HTMLElement
  private variant: WallpaperTheme
  private collapsed = new Set<string>()
  private uploads: WallpaperEntry[] = []

  constructor(private readonly anchor: HTMLElement) {
    this.variant = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'
    this.el = document.createElement('div')
    this.el.className = 'stylepanel'
    this.el.setAttribute('role', 'dialog')
    this.el.setAttribute('aria-label', 'Wallpaper style')
  }

  async open(): Promise<void> {
    this.uploads = await userWallpapers.list()
    this.render()
    document.body.appendChild(this.el)
    this.position()
    requestAnimationFrame(() => this.el.classList.add('is-open'))
    this.anchor.setAttribute('aria-expanded', 'true')
    document.addEventListener('mousedown', this.onOutside, true)
    document.addEventListener('keydown', this.onKey, true)
    window.addEventListener('resize', this.position)
  }

  close(): void {
    document.removeEventListener('mousedown', this.onOutside, true)
    document.removeEventListener('keydown', this.onKey, true)
    window.removeEventListener('resize', this.position)
    this.anchor.setAttribute('aria-expanded', 'false')
    this.el.classList.remove('is-open')
    setTimeout(() => this.el.remove(), 180)
    current = null
  }

  private onOutside = (e: MouseEvent) => {
    const t = e.target as Node
    if (this.el.contains(t) || this.anchor.contains(t)) return
    if ((t as HTMLElement).closest?.('.wpx-preview, .modal-overlay, .toast-container')) return   // the big library is its own layer
    this.close()
  }
  private onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && !document.querySelector('.modal.wallpaper-picker')) { e.stopPropagation(); this.close() }
  }
  private position = () => {
    const r = this.anchor.getBoundingClientRect()
    this.el.style.left = `${Math.max(12, Math.min(r.left, window.innerWidth - this.el.offsetWidth - 12))}px`
    this.el.style.bottom = `${window.innerHeight - r.top + 12}px`
  }

  // ─── Data ────────────────────────────────────────────────────────────────────

  private mine(): WallpaperEntry[] {
    const saved = savedWallpapers.ids().map(presetById)
      .filter((p): p is WallpaperEntry => !!p && p.theme === this.variant)
    return [...this.uploads.filter(u => u.theme === this.variant), ...saved]
  }
  /** Without the ones already listed under "My wallpapers". */
  private starters(mine: WallpaperEntry[]): WallpaperEntry[] {
    return PRESETS.filter(p => STARTERS.has(p.id) && p.theme === this.variant && !mine.some(m => m.id === p.id))
  }

  // ─── View ────────────────────────────────────────────────────────────────────

  private card(w: WallpaperEntry, removable: boolean): string {
    const active = wallpaperModule.getCurrent().id === w.id
    const media = `<img src="${escapeHtml(w.thumb)}" alt="" loading="lazy" draggable="false" />`
    return `
      <div class="sp-card ${active ? 'is-active' : ''}" role="button" tabindex="0" data-id="${w.id}" aria-pressed="${active}" aria-label="${escapeHtml(w.name)}${w.live ? ', live' : ''}">
        <span class="sp-card__media">${media}${w.live ? '<span class="sp-card__live" aria-hidden="true">Live</span>' : ''}${active ? `<span class="sp-card__check">${icon(Check, 13, { stroke: 3 })}</span>` : ''}</span>
        <span class="sp-card__name">${escapeHtml(w.name)}</span>
        ${removable ? `<button type="button" class="sp-card__del" data-del="${w.id}" aria-label="Remove ${escapeHtml(w.name)}" data-tooltip="Remove">${icon(Trash2, 15)}</button>` : ''}
      </div>`
  }

  private section(key: string, title: string, items: WallpaperEntry[], removable: boolean): string {
    if (!items.length) return ''
    const closed = this.collapsed.has(key)
    return `
      <section class="sp-sec ${closed ? 'is-closed' : ''}">
        <button type="button" class="sp-sec__head" data-fold="${key}" aria-expanded="${!closed}">
          <span class="sp-sec__title">${title}</span>
          <span class="sp-sec__count">${items.length}</span>
          <span class="sp-sec__chev">${icon(ChevronUp, 17)}</span>
        </button>
        <div class="sp-sec__body"><div class="sp-grid">${items.map(w => this.card(w, removable)).join('')}</div></div>
      </section>`
  }

  private render(): void {
    const mine = this.mine(), starters = this.starters(mine)
    this.el.innerHTML = `
      <div class="sp-head">Style</div>
      <div class="sp-variant" role="group" aria-label="Brightness">
        <button type="button" data-v="dark"  class="${this.variant === 'dark' ? 'is-on' : ''}"  aria-pressed="${this.variant === 'dark'}">Dark</button>
        <button type="button" data-v="light" class="${this.variant === 'light' ? 'is-on' : ''}" aria-pressed="${this.variant === 'light'}">Light</button>
      </div>
      <div class="sp-scroll">
        ${this.section('mine', 'My wallpapers', mine, true)}
        ${this.section('starter', 'Starter wallpapers', starters, false)}
        ${!mine.length && !starters.length ? `<div class="sp-empty">${icon(Images, 22)}<p>Nothing here yet.<br/>Open <b>More Wallpapers</b> to browse the library.</p></div>` : ''}
      </div>
      <div class="sp-foot">
        <label class="btn btn--ghost sp-foot__btn" aria-label="Upload a wallpaper">
          ${icon(Upload, 16)}<span>Upload Wallpaper</span>
          <input type="file" accept="image/*" id="sp-upload" multiple hidden />
        </label>
        <button type="button" class="btn btn--ghost sp-foot__btn" id="sp-more">${icon(Images, 16)}<span>More Wallpapers</span></button>
      </div>`
    this.wire()
    requestAnimationFrame(this.position)
  }

  private wire(): void {
    this.el.querySelectorAll<HTMLButtonElement>('[data-v]').forEach(b => {
      b.addEventListener('click', () => { this.variant = b.dataset.v as WallpaperTheme; this.render() })
    })
    this.el.querySelectorAll<HTMLButtonElement>('[data-fold]').forEach(b => {
      b.addEventListener('click', () => {
        const k = b.dataset.fold!
        this.collapsed.has(k) ? this.collapsed.delete(k) : this.collapsed.add(k)
        b.closest('.sp-sec')!.classList.toggle('is-closed', this.collapsed.has(k))
        b.setAttribute('aria-expanded', String(!this.collapsed.has(k)))
      })
    })

    this.el.querySelectorAll<HTMLElement>('.sp-card').forEach(card => {
      const id = card.dataset.id!
      const choose = () => void this.choose(id)
      card.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('.sp-card__del')) return; choose() })
      card.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === card) { e.preventDefault(); choose() } })
    })
    this.el.querySelectorAll<HTMLButtonElement>('[data-del]').forEach(b => {
      b.addEventListener('click', async (e) => {
        e.stopPropagation()
        const id = b.dataset.del!
        const own = this.uploads.find(u => u.id === id)
        if (own) {
          const bringBack = await userWallpapers.remove(id)
          this.uploads = await userWallpapers.list()
          const inUse = wallpaperModule.getCurrent().id === id
          if (inUse) { await wallpaperModule.setPreset(PRESETS[0]); themeEngine.applyForWallpaper(PRESETS[0]) }
          toastManager.undo(`“${own.name}” deleted.`, async () => {
            await bringBack()
            if (inUse) { wallpaperModule.applyEntry(own); themeEngine.applyForWallpaper(own) }
            this.uploads = await userWallpapers.list()
            if (this.el.isConnected) this.render()
          })
        } else {
          savedWallpapers.remove(id)
          toastManager.undo('Removed from your wallpapers.', () => { savedWallpapers.add(id); if (this.el.isConnected) this.render() })
        }
        this.render()
      })
    })

    this.el.querySelectorAll<HTMLImageElement>('.sp-card__media img').forEach(img => {
      img.addEventListener('error', () => { img.style.display = 'none' }, { once: true })
    })

    this.el.querySelector<HTMLInputElement>('#sp-upload')!.addEventListener('change', async (e) => {
      const input = e.target as HTMLInputElement
      const files = [...(input.files ?? [])]
      input.value = ''
      let last: WallpaperEntry | null = null, added = 0
      for (const file of files) {
        if (file.size > 10 * 1024 * 1024) { toastManager.warning(`${file.name} is over 10MB — skipped.`); continue }
        try { last = await userWallpapers.add(file, 'art'); added++ }
        catch (err) { toastManager.error(err instanceof Error ? err.message : 'Could not add that image.') }
      }
      if (!last) return
      this.uploads = await userWallpapers.list()
      this.variant = last.theme
      wallpaperModule.applyEntry(last)
      themeEngine.applyForWallpaper(last)
      toastManager.success(files.length > 1 ? `${added} wallpaper${added === 1 ? '' : 's'} added.` : 'Wallpaper added.')
      this.render()
    })

    this.el.querySelector('#sp-more')!.addEventListener('click', async () => {
      this.close()                                   // the big library replaces this small panel
      const { WallpaperPicker } = await import('@/components/WallpaperPicker/WallpaperPicker')
      new WallpaperPicker().open()
    })
  }

  private async choose(id: string): Promise<void> {
    const own = this.uploads.find(u => u.id === id)
    if (own) {
      wallpaperModule.applyEntry(own)
      themeEngine.applyForWallpaper(own)
    } else {
      const preset = PRESETS.find(p => p.id === id)
      if (!preset) return
      await wallpaperModule.setPreset(preset)
      themeEngine.applyForWallpaper(preset)
      savedWallpapers.add(id)
    }
    this.el.querySelectorAll<HTMLElement>('.sp-card').forEach(c => {
      const on = c.dataset.id === id
      c.classList.toggle('is-active', on)
      c.setAttribute('aria-pressed', String(on))
      const media = c.querySelector('.sp-card__media')!
      media.querySelector('.sp-card__check')?.remove()
      if (on) media.insertAdjacentHTML('beforeend', `<span class="sp-card__check">${icon(Check, 13, { stroke: 3 })}</span>`)
    })
  }
}

