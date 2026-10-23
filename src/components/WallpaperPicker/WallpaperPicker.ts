import { wallpaperModule, PRESETS } from '@/modules/wallpaper'
import { themeEngine } from '@/modules/themeEngine'
import { toastManager } from '@/utils/ToastManager'
import { icon } from '@/utils/icons'
import {
  X, Check, Upload, Sparkles, Moon, Sun, Layers, Mountain, Orbit, Building, Palette, Image as ImageIcon, LayoutGrid,
} from 'lucide'
import type { IconNode } from 'lucide'
import type { WallpaperTheme, WallpaperCategory, WallpaperEntry } from '@/modules/wallpaper'

const CATEGORY_META: Record<WallpaperCategory, { label: string; node: IconNode }> = {
  nature:   { label: 'Nature',    node: Mountain  },
  space:    { label: 'Space',     node: Orbit     },
  city:     { label: 'City',      node: Building  },
  abstract: { label: 'Abstract',  node: Palette   },
  art:      { label: 'Art',       node: ImageIcon },
  gradient: { label: 'Gradients', node: Layers    },
}

const THEME_TABS: { key: WallpaperTheme | 'all'; label: string; node: IconNode }[] = [
  { key: 'all',   label: 'All',   node: LayoutGrid },
  { key: 'dark',  label: 'Dark',  node: Moon       },
  { key: 'light', label: 'Light', node: Sun        },
]

export class WallpaperPicker {
  private readonly overlay: HTMLElement
  private readonly panel:   HTMLElement
  private themeFilter:    WallpaperTheme | 'all' = 'all'
  private categoryFilter: WallpaperCategory | 'all' = 'all'

  constructor() {
    this.overlay = document.createElement('div')
    this.overlay.className = 'modal-overlay'
    this.overlay.setAttribute('role', 'dialog')
    this.overlay.setAttribute('aria-modal', 'true')
    this.overlay.setAttribute('aria-label', 'Choose wallpaper')

    this.panel = document.createElement('div')
    this.panel.className = 'modal wallpaper-picker'
    this.overlay.appendChild(this.panel)

    this.overlay.addEventListener('click', (e) => { if (e.target === this.overlay) this.close() })
  }

  open(): void {
    this.render()
    document.body.appendChild(this.overlay)
    requestAnimationFrame(() => this.overlay.classList.add('modal-overlay--visible'))
    document.addEventListener('keydown', this.escHandler)
  }

  close(): void {
    document.removeEventListener('keydown', this.escHandler)
    this.overlay.classList.remove('modal-overlay--visible')
    this.overlay.addEventListener('transitionend', () => this.overlay.remove(), { once: true })
  }

  private escHandler = (e: KeyboardEvent) => { if (e.key === 'Escape') this.close() }

  private render(): void {
    const filtered = PRESETS.filter(p =>
      (this.themeFilter === 'all'    || p.theme    === this.themeFilter) &&
      (this.categoryFilter === 'all' || p.category === this.categoryFilter)
    )

    const categories = [...new Set(PRESETS
      .filter(p => this.themeFilter === 'all' || p.theme === this.themeFilter)
      .map(p => p.category)
    )]

    this.panel.innerHTML = `
      <div class="modal__header">
        <h3 class="modal__title">Wallpaper</h3>
        <button class="btn btn--icon modal__close" aria-label="Close" data-tooltip="Close">${icon(X, 20)}</button>
      </div>

      <!-- Dark / Light segmented control -->
      <div class="wp-theme-tabs" role="tablist" aria-label="Wallpaper brightness">
        ${THEME_TABS.map(t => `
          <button class="wp-theme-tab ${this.themeFilter === t.key ? 'wp-theme-tab--active' : ''}"
                  role="tab" aria-selected="${this.themeFilter === t.key}" data-theme="${t.key}">
            ${icon(t.node, 15)}<span>${t.label}</span>
          </button>
        `).join('')}
      </div>

      <!-- Category pills -->
      <div class="wp-category-pills">
        <button class="wp-cat-pill ${this.categoryFilter === 'all' ? 'wp-cat-pill--active' : ''}"
                data-cat="all">${icon(Sparkles, 13)}<span>All</span></button>
        ${categories.map(c => `
          <button class="wp-cat-pill ${this.categoryFilter === c ? 'wp-cat-pill--active' : ''}"
                  data-cat="${c}">${icon(CATEGORY_META[c].node, 13)}<span>${CATEGORY_META[c].label}</span></button>
        `).join('')}
      </div>

      <!-- Wallpaper grid -->
      <div class="wp-grid">
        ${filtered.length === 0
          ? `<div class="empty-state wp-grid__empty"><div class="empty-state__icon">${icon(ImageIcon, 24)}</div><p>No wallpapers match these filters.</p></div>`
          : filtered.map(w => this.wallpaperCard(w)).join('')
        }
      </div>

      <!-- Upload -->
      <div class="wp-upload-row">
        <label class="btn btn--ghost wp-upload-label" aria-label="Upload custom wallpaper">
          ${icon(Upload, 16)}
          <span>Upload your photo</span>
          <input type="file" accept="image/*" id="wp-upload-input" style="display:none" aria-hidden="true"/>
        </label>
        <span class="wp-hint">JPG, PNG, WebP · max 10MB</span>
      </div>
    `

    this.wire()
  }

  private wallpaperCard(w: WallpaperEntry): string {
    const isActive = wallpaperModule.getCurrent().id === w.id

    const content = w.thumb
      ? `<img class="wp-card__img" src="${w.thumb}" alt="" loading="lazy" />
         <div class="wp-card__grad-fallback" style="display:none;background:${w.background}"></div>`
      : `<div class="wp-card__grad-fallback" style="background:${w.background}"></div>`

    return `
      <button class="wp-card ${isActive ? 'wp-card--active' : ''}"
              data-id="${w.id}" aria-label="${w.name}" aria-pressed="${isActive}">
        ${content}
        <span class="wp-card__label">${w.name}</span>
        <span class="wp-card__theme-dot wp-card__theme-dot--${w.theme}"></span>
        <span class="wp-card__check">${icon(Check, 14, { stroke: 3 })}</span>
      </button>
    `
  }

  private wire(): void {
    // Close button
    this.panel.querySelector('.modal__close')?.addEventListener('click', () => this.close())

    // Thumbnail load failures fall back to the gradient layer
    this.panel.querySelectorAll<HTMLImageElement>('.wp-card__img').forEach(img => {
      img.addEventListener('error', () => {
        img.style.display = 'none'
        const fb = img.nextElementSibling as HTMLElement | null
        if (fb) fb.style.display = 'block'
      }, { once: true })
    })

    // Theme filter tabs
    this.panel.querySelectorAll<HTMLButtonElement>('[data-theme]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.themeFilter    = btn.dataset.theme as typeof this.themeFilter
        this.categoryFilter = 'all'
        this.render()
      })
    })

    // Category pills
    this.panel.querySelectorAll<HTMLButtonElement>('[data-cat]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.categoryFilter = btn.dataset.cat as typeof this.categoryFilter
        this.render()
      })
    })

    // Wallpaper cards
    this.panel.querySelectorAll<HTMLButtonElement>('.wp-card[data-id]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const preset = PRESETS.find(p => p.id === btn.dataset.id)
        if (!preset) return

        btn.classList.add('wp-card--loading')
        await wallpaperModule.setPreset(preset)
        themeEngine.applyForWallpaper(preset)

        // Update active state without full re-render (avoids scroll jump)
        this.panel.querySelectorAll<HTMLElement>('.wp-card').forEach(c => {
          const on = c.dataset.id === preset.id
          c.classList.toggle('wp-card--active', on)
          c.setAttribute('aria-pressed', String(on))
        })
        btn.classList.remove('wp-card--loading')
      })
    })

    // Custom upload
    this.panel.querySelector<HTMLInputElement>('#wp-upload-input')?.addEventListener('change', async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0]
      if (!file) return
      if (file.size > 10 * 1024 * 1024) { toastManager.warning('Image too large — max 10MB.'); return }
      try {
        await wallpaperModule.setCustom(file)
        toastManager.success('Wallpaper updated.')
        this.close()
      } catch { toastManager.error('Failed to set wallpaper.') }
    })
  }
}
