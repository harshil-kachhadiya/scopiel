import { MapPin } from 'lucide'
import { weatherModule, getWeatherIcon } from '@/modules/weather'
import { logger } from '@/utils/Logger'
import { icon } from '@/utils/icons'
import { escapeHtml } from '@/utils/domHelpers'

export class WeatherWidget {
  private readonly el: HTMLElement

  constructor() {
    this.el = document.createElement('div')
    this.el.className = 'weather-widget'
    this.el.setAttribute('aria-label', 'Weather')
    const last = weatherModule.peek()
    if (last) this.render(last); else this.renderLoading()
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
    this.el.classList.remove('weather-widget--empty')
    this.el.removeAttribute('role')
    this.el.removeAttribute('tabindex')

    this.el.innerHTML = `
      <svg class="weather-widget__icon" width="20" height="20" viewBox="0 0 24 24"
           fill="none" stroke="currentColor" stroke-width="1.75"
           stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        ${svg}
      </svg>
      <span class="weather-widget__temp">${state.temperature}°</span>
      <span class="weather-widget__city">${escapeHtml(state.city)}</span>
    `
    this.el.setAttribute('data-tooltip', `${label} in ${state.city}`)
    this.el.setAttribute('aria-label', `${state.temperature}°C, ${label} in ${state.city}`)
  }

  private renderLoading(): void {
    this.el.classList.add('weather-widget--loading')
    this.el.innerHTML = `<span class="weather-widget__skeleton" aria-hidden="true"></span>`
    this.el.setAttribute('aria-label', 'Loading weather')
  }

  private renderError(): void {
    this.el.classList.remove('weather-widget--loading')
    this.el.classList.add('weather-widget--empty')
    this.el.setAttribute('role', 'button')
    this.el.setAttribute('tabindex', '0')
    this.el.setAttribute('aria-label', 'Enable location for weather. Press to retry.')
    this.el.setAttribute('data-tooltip', 'Allow location to see local weather')
    this.el.innerHTML = `
      ${icon(MapPin, 16)}
      <span class="weather-widget__err">Enable location</span>
    `
    const retry = () => {
      this.el.removeEventListener('click', retry)
      this.el.removeEventListener('keydown', onKey)
      this.el.removeAttribute('role')
      this.el.removeAttribute('tabindex')
      this.el.removeAttribute('data-tooltip')
      this.renderLoading()
      this.load()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); retry() }
    }
    this.el.addEventListener('click', retry)
    this.el.addEventListener('keydown', onKey)
  }
}
