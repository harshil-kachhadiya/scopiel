import { clockModule } from '@/modules/clock'

export class ClockWidget {
  private readonly el: HTMLElement

  constructor() {
    this.el = document.createElement('div')
    this.el.className = 'clock-widget'
    this.el.setAttribute('aria-label', 'Current time')
    this.el.setAttribute('aria-live', 'polite')
    this.el.setAttribute('aria-atomic', 'true')
    this.render(clockModule.getState())
    clockModule.onChange((state) => this.render(state))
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
      <div class="clock-widget__date">${date}</div>
      <div class="clock-widget__greeting">
        ${greeting}${name ? `, ${name}` : ''} <span class="clock-widget__spark">✦</span>
      </div>
    `
  }

  getElement(): HTMLElement { return this.el }
}
