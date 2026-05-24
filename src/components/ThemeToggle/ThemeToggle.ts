import { themeEngine } from '@/modules/themeEngine'

const ICONS = {
  dark:  `<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>`,
  light: `<circle cx="12" cy="12" r="5"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>`,
  auto:  `<circle cx="12" cy="12" r="10"/><path d="M12 2v20M2 12h20"/>`,
}

export class ThemeToggle {
  private readonly btn: HTMLButtonElement
  private mode = themeEngine.getMode()

  constructor() {
    this.btn = document.createElement('button')
    this.btn.className = 'btn btn--icon theme-toggle'
    this.render()

    this.btn.addEventListener('click', () => {
      const next = this.mode === 'auto' ? 'dark' : this.mode === 'dark' ? 'light' : 'auto'
      this.mode = next
      themeEngine.setMode(next)
      this.render()
    })
  }

  mount(target: HTMLElement): void {
    target.appendChild(this.btn)
  }

  getElement(): HTMLButtonElement { return this.btn }

  private render(): void {
    const labels = { dark: 'Switch to light mode', light: 'Switch to auto mode', auto: 'Switch to dark mode' }
    this.btn.setAttribute('aria-label', labels[this.mode])
    this.btn.setAttribute('title', `Theme: ${this.mode}`)
    this.btn.innerHTML = `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
           stroke="currentColor" stroke-width="1.8"
           stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        ${ICONS[this.mode]}
      </svg>
    `
  }
}
