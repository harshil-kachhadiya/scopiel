import { clockModule } from '@/modules/clock'
import { escapeHtml } from '@/utils/domHelpers'

export class ClockWidget {
  private readonly el: HTMLElement

  constructor() {
    this.el = document.createElement('div')
    this.el.className = 'clock-widget'
    this.el.setAttribute('role', 'timer')
    this.el.setAttribute('aria-label', 'Current time')
    this.el.setAttribute('aria-live', 'off')
    this.render(clockModule.getState())
    clockModule.onChange((state) => this.render(state))
    window.addEventListener('scopiel:prefs-changed', () => this.render(clockModule.getState()))
  }

  mount(target: HTMLElement): void {
    target.appendChild(this.el)
    clockModule.start()
  }

  private render(state: ReturnType<typeof clockModule.getState>): void {
    const { hours, minutes, ampm, date, greeting, name } = state

    this.el.innerHTML = `
      <div class="clock-widget__time" aria-hidden="true">
        <span class="clock-widget__hours">${hours}</span>
        <span class="clock-widget__sep">:</span>
        <span class="clock-widget__minutes">${minutes}</span>
        ${ampm ? `<span class="clock-widget__ampm">${ampm}</span>` : ''}
      </div>
      <div class="clock-widget__greeting">${escapeHtml(greeting)}${name ? `, <span class="clock-widget__name">${escapeHtml(name)}</span>` : ''}</div>
      <div class="clock-widget__date">${escapeHtml(date)}</div>
    `
    this.el.setAttribute('aria-label', `${hours}:${minutes}${ampm ? ' ' + ampm : ''}, ${date}`)
  }

  getElement(): HTMLElement { return this.el }
}
