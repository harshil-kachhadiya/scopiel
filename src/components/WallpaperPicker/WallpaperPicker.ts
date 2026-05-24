import { wallpaperModule, PRESETS } from '@/modules/wallpaper'
import { themeEngine } from '@/modules/themeEngine'
import { toastManager } from '@/utils/ToastManager'
import type { WallpaperTheme, WallpaperCategory, WallpaperEntry } from '@/modules/wallpaper'

const CATEGORY_LABELS: Record<WallpaperCategory, string> = {
  nature:   '🌿 Nature',
  space:    '🌌 Space',
  city:     '🌃 City',
  abstract: '🎨 Abstract',
  art:      '🖼 Art',
  gradient: '✦ Gradients',
}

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
  }

  close(): void {
    this.overlay.classList.remove('modal-overlay--visible')
    this.overlay.addEventListener('transitionend', () => this.overlay.remove(), { once: true })
  }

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
        <button class="btn btn--icon modal__close" aria-label="Close">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
          </svg>
        </button>
      </div>

      <!-- Dark / Light filter -->
      <div class="wp-theme-tabs">
        ${['all','dark','light'].map(t => `
          <button class="wp-theme-tab ${this.themeFilter === t ? 'wp-theme-tab--active' : ''}"
                  data-theme="${t}">
            ${t === 'all' ? '✦ All' : t === 'dark' ? '🌙 Dark' : '☀️ Light'}
          </button>
        `).join('')}
      </div>

      <!-- Category pills -->
      <div class="wp-category-pills">
        <button class="wp-cat-pill ${this.categoryFilter === 'all' ? 'wp-cat-pill--active' : ''}"
                data-cat="all">All</button>
        ${categories.map(c => `
          <button class="wp-cat-pill ${this.categoryFilter === c ? 'wp-cat-pill--active' : ''}"
                  data-cat="${c}">${CATEGORY_LABELS[c]}</button>
        `).join('')}
      </div>

      <!-- Wallpaper grid -->
      <div class="wp-grid">
        ${filtered.length === 0
          ? `<p style="grid-column:1/-1;text-align:center;color:var(--color-text-muted);padding:var(--space-8)">No wallpapers found.</p>`
          : filtered.map(w => this.wallpaperCard(w)).join('')
        }
      </div>

      <!-- Upload -->
      <div class="wp-upload-row">
        <label class="btn btn--ghost wp-upload-label" aria-label="Upload custom wallpaper">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
            <polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>
          </svg>
          Upload your photo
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
      ? `<img class="wp-card__img" src="${w.thumb}" alt="${w.name}" loading="lazy"
               onerror="this.style.display='none';this.nextSibling.style.display='block'" />
         <div class="wp-card__grad-fallback" style="display:none;background:${w.background}"></div>`
      : `<div class="wp-card__grad-fallback" style="background:${w.background}"></div>`

    return `
      <button class="wp-card ${isActive ? 'wp-card--active' : ''}"
              data-id="${w.id}" aria-label="${w.name}">
        ${content}
        <span class="wp-card__label">${w.name}</span>
        <span class="wp-card__theme-dot wp-card__theme-dot--${w.theme}"></span>
        ${isActive ? `<span class="wp-card__check">✓</span>` : ''}
      </button>
    `
  }

  private wire(): void {
    // Close button
    this.panel.querySelector('.modal__close')?.addEventListener('click', () => this.close())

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
    this.panel.querySelectorAll<HTMLButtonElement>('[data-id]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const preset = PRESETS.find(p => p.id === btn.dataset.id)
        if (!preset) return

        // Loading state
        btn.style.opacity = '0.6'
        await wallpaperModule.setPreset(preset)
        themeEngine.applyForWallpaper(preset)

        // Update active state without full re-render (avoids scroll jump)
        this.panel.querySelectorAll('.wp-card').forEach(c => {
          c.classList.toggle('wp-card--active', (c as HTMLElement).dataset.id === preset.id)
        })
        btn.style.opacity = ''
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
