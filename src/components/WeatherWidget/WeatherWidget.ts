import { weatherModule, getWeatherIcon } from '@/modules/weather'
import { logger } from '@/utils/Logger'

export class WeatherWidget {
  private readonly el: HTMLElement

  constructor() {
    this.el = document.createElement('div')
    this.el.className = 'weather-widget'
    this.el.setAttribute('aria-label', 'Weather')
    this.renderLoading()
    this.load()
  }

  mount(target: HTMLElement): void {
    target.appendChild(this.el)
  }

  getElement(): HTMLElement { return this.el }

  private async load(): Promise<void> {
    try {
      const state = await weatherModule.init()
      if (state) {
        this.render(state)
      } else {
        this.renderError()
      }
    } catch (err) {
      logger.warn('WeatherWidget', 'Failed to load', err)
      this.renderError()
    }
  }

  private render(state: { temperature: number; condition: number; city: string }): void {
    const { label, svg } = getWeatherIcon(state.condition)

    this.el.innerHTML = `
      <svg class="weather-widget__icon" width="18" height="18" viewBox="0 0 24 24"
           fill="none" stroke="currentColor" stroke-width="1.8"
           stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        ${svg}
      </svg>
      <span class="weather-widget__temp">${state.temperature}°</span>
      <span class="weather-widget__city">${state.city}</span>
    `
    this.el.setAttribute('aria-label', `${state.temperature}°C, ${label} in ${state.city}`)
  }

  private renderLoading(): void {
    this.el.innerHTML = `<span class="weather-widget__loading">—°</span>`
  }

  private renderError(): void {
    this.el.innerHTML = `
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
           stroke="currentColor" stroke-width="1.8" aria-hidden="true">
        <circle cx="12" cy="12" r="10"/>
        <line x1="12" y1="8" x2="12" y2="12"/>
        <line x1="12" y1="16" x2="12.01" y2="16"/>
      </svg>
      <span class="weather-widget__err" title="Enable location for weather">Enable location</span>
    `
  }
}
