import { appSettings } from '@/modules/appSettings'
import { toastManager } from '@/utils/ToastManager'
import type { AppSettings } from '@/modules/appSettings'

export class SearchSettingsPanel {
  private readonly el: HTMLElement
  private settings: AppSettings | null = null

  constructor() {
    this.el = document.createElement('div')
    this.el.className = 'admin-panel card'
    this.el.innerHTML = `<div class="spinner" style="margin:auto"></div>`
    this.load()
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }
  getElement(): HTMLElement { return this.el }

  private async load(): Promise<void> {
    this.settings = await appSettings.get()
    this.render()
  }

  private render(): void {
    if (!this.settings) return
    const { max_custom_engines, max_pinned_engines } = this.settings

    this.el.innerHTML = `
      <div class="panel-header">
        <h3 class="panel-title">Search Engine Settings</h3>
      </div>
      <p class="admin-panel__desc">
        Control how many custom search engines users can add and how many they can pin to the search bar.
      </p>

      <p class="admin-panel__section-label">Limits</p>
      <div class="admin-toggle-list">

        <div class="admin-toggle-row">
          <div class="admin-toggle-row__info">
            <span class="admin-toggle-row__label">Max Custom Engines</span>
            <span class="admin-toggle-row__sub">
              How many custom search engines each user can add (1–20)
            </span>
          </div>
          <input class="input" type="number" id="max-custom"
                 value="${max_custom_engines}" min="1" max="20"
                 style="width:72px;text-align:center" aria-label="Max custom engines" />
        </div>

        <div class="admin-toggle-row">
          <div class="admin-toggle-row__info">
            <span class="admin-toggle-row__label">Max Pinned Engines</span>
            <span class="admin-toggle-row__sub">
              How many engines can be pinned to the search bar at once (1–10)
            </span>
          </div>
          <input class="input" type="number" id="max-pinned"
                 value="${max_pinned_engines}" min="1" max="10"
                 style="width:72px;text-align:center" aria-label="Max pinned engines" />
        </div>

      </div>

      <div class="admin-panel__note">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
             stroke-width="2" aria-hidden="true">
          <circle cx="12" cy="12" r="10"/>
          <line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>
        </svg>
        Changes take effect immediately for all users on their next page load.
        Reducing limits does not remove engines users have already added.
      </div>

      <button class="btn btn--primary admin-panel__save-btn" id="save-search-settings"
              style="width:100%;justify-content:center;margin-top:var(--space-6)">
        Save changes
      </button>
    `

    this.el.querySelector('#save-search-settings')!.addEventListener('click', async () => {
      const maxCustomInput = this.el.querySelector<HTMLInputElement>('#max-custom')!
      const maxPinnedInput = this.el.querySelector<HTMLInputElement>('#max-pinned')!
      const saveBtn        = this.el.querySelector<HTMLButtonElement>('#save-search-settings')!

      const maxCustom = parseInt(maxCustomInput.value, 10)
      const maxPinned = parseInt(maxPinnedInput.value, 10)

      if (isNaN(maxCustom) || maxCustom < 1 || maxCustom > 20) {
        toastManager.error('Max custom engines must be between 1 and 20.')
        return
      }
      if (isNaN(maxPinned) || maxPinned < 1 || maxPinned > 10) {
        toastManager.error('Max pinned engines must be between 1 and 10.')
        return
      }

      saveBtn.disabled    = true
      saveBtn.textContent = 'Saving…'

      const { error } = await appSettings.update({
        max_custom_engines: maxCustom,
        max_pinned_engines: maxPinned,
      })

      if (error) {
        toastManager.error(`Failed to save: ${error}`)
      } else {
        toastManager.success('Search settings saved.')
        this.settings = { ...this.settings!, max_custom_engines: maxCustom, max_pinned_engines: maxPinned }
      }

      saveBtn.disabled    = false
      saveBtn.textContent = 'Save changes'
    })
  }
}
