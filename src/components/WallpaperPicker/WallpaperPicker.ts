import { wallpaperModule, PRESETS } from '@/modules/wallpaper'
import { themeEngine } from '@/modules/themeEngine'
import { toastManager } from '@/utils/ToastManager'

export class WallpaperPicker {
  private readonly overlay: HTMLElement
  private readonly panel: HTMLElement

  constructor() {
    this.overlay = document.createElement('div')
    this.overlay.className = 'modal-overlay'
    this.overlay.setAttribute('role', 'dialog')
    this.overlay.setAttribute('aria-modal', 'true')
    this.overlay.setAttribute('aria-label', 'Choose wallpaper')

    this.panel = document.createElement('div')
    this.panel.className = 'modal wallpaper-picker'
    this.panel.innerHTML = `
      <div class="modal__header">
        <h3 class="modal__title">Wallpaper</h3>
        <button class="btn btn--icon modal__close" aria-label="Close">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
          </svg>
        </button>
      </div>

      <div class="wallpaper-picker__grid">
        ${PRESETS.map(p => `
          <button
            class="wallpaper-swatch ${wallpaperModule.getCurrent().id === p.id ? 'wallpaper-swatch--active' : ''}"
            data-id="${p.id}"
            aria-label="${p.name}"
            style="background:${p.background}"
          >
            <span class="wallpaper-swatch__label">${p.name}</span>
          </button>
        `).join('')}
      </div>

      <div class="wallpaper-picker__upload">
        <label class="btn btn--ghost wallpaper-upload-label" aria-label="Upload custom wallpaper">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
            <polyline points="17 8 12 3 7 8"/>
            <line x1="12" y1="3" x2="12" y2="15"/>
          </svg>
          Upload your photo
          <input type="file" accept="image/*" id="wallpaper-upload" style="display:none" aria-hidden="true"/>
        </label>
        <p class="wallpaper-picker__hint">JPG, PNG, WebP — max 10MB</p>
      </div>
    `
    this.overlay.appendChild(this.panel)

    // Close
    this.panel.querySelector('.modal__close')!.addEventListener('click', () => this.close())
    this.overlay.addEventListener('click', (e) => { if (e.target === this.overlay) this.close() })

    // Preset swatches
    this.panel.querySelectorAll<HTMLButtonElement>('[data-id]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const preset = PRESETS.find(p => p.id === btn.dataset.id)
        if (!preset) return
        await wallpaperModule.setPreset(preset)
        themeEngine.applyForWallpaper(preset)
        this.updateActive(btn.dataset.id!)
      })
    })

    // Custom upload
    this.panel.querySelector<HTMLInputElement>('#wallpaper-upload')!.addEventListener('change', async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0]
      if (!file) return
      if (file.size > 10 * 1024 * 1024) {
        toastManager.warning('Image too large — max 10MB.')
        return
      }
      try {
        await wallpaperModule.setCustom(file)
        toastManager.success('Wallpaper updated.')
        this.close()
      } catch {
        toastManager.error('Failed to set wallpaper.')
      }
    })
  }

  open(): void {
    document.body.appendChild(this.overlay)
    requestAnimationFrame(() => this.overlay.classList.add('modal-overlay--visible'))
  }

  close(): void {
    this.overlay.classList.remove('modal-overlay--visible')
    this.overlay.addEventListener('transitionend', () => this.overlay.remove(), { once: true })
  }

  private updateActive(id: string): void {
    this.panel.querySelectorAll('.wallpaper-swatch').forEach(s => {
      s.classList.toggle('wallpaper-swatch--active', (s as HTMLElement).dataset.id === id)
    })
  }
}
