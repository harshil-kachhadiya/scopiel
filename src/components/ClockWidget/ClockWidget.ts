import { clockModule } from '@/modules/clock'
import { cityTimes } from '@/modules/worldClocks'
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
    const cities = cityTimes()

    this.el.innerHTML = `
      <div class="clock-widget__time" aria-hidden="true">
        <span class="clock-widget__hours">${hours}</span>
        <span class="clock-widget__sep">:</span>
        <span class="clock-widget__minutes">${minutes}</span>
        ${ampm ? `<span class="clock-widget__ampm">${ampm}</span>` : ''}
      </div>
      <div class="clock-widget__greeting">${escapeHtml(greeting)}${name ? `, <span class="clock-widget__name">${escapeHtml(name)}</span>` : ''}</div>
      <div class="clock-widget__date">${escapeHtml(date)}</div>
      ${cities.length ? `<div class="clock-widget__cities">${cities.map(c => `<span>${escapeHtml(c.name)} <b>${c.time}</b>${c.day ? ` <small>${c.day}</small>` : ''}</span>`).join('')}</div>` : ''}
    `
    this.el.setAttribute('aria-label', `${hours}:${minutes}${ampm ? ' ' + ampm : ''}, ${date}${cities.map(c => `, ${c.name} ${c.time}${c.day ? ' ' + c.day : ''}`).join('')}`)
  }

  getElement(): HTMLElement { return this.el }
}
