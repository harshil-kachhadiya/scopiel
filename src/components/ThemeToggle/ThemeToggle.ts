import { Moon, Sun, SunMoon } from 'lucide'
import { themeEngine } from '@/modules/themeEngine'
import { icon } from '@/utils/icons'

type Mode = 'dark' | 'light' | 'auto'

const ICONS = { dark: Moon, light: Sun, auto: SunMoon }
const NAMES: Record<Mode, string> = { dark: 'Dark', light: 'Light', auto: 'Auto' }

export class ThemeToggle {
  private readonly btn: HTMLButtonElement
  private mode = themeEngine.getMode() as Mode

  constructor() {
    this.btn = document.createElement('button')
    this.btn.type = 'button'
    this.btn.className = 'btn btn--icon theme-toggle'
    this.render()

    this.btn.addEventListener('click', () => {
      const next: Mode = this.mode === 'auto' ? 'dark' : this.mode === 'dark' ? 'light' : 'auto'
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
    this.btn.setAttribute('data-tooltip', `Theme: ${NAMES[this.mode]}`)
    this.btn.innerHTML = icon(ICONS[this.mode], 20)
  }
}
