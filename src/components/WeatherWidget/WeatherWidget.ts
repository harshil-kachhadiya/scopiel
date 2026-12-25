import { CloudOff, MapPin } from 'lucide'
import { weatherModule, getWeatherIcon } from '@/modules/weather'
import type { WeatherProblem, WeatherState } from '@/modules/weather'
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
    void this.load()
  }

  mount(target: HTMLElement): void {
    target.appendChild(this.el)
  }

  getElement(): HTMLElement { return this.el }

  private async load(ask = false): Promise<void> {
    const got = await weatherModule.load(ask)
    if (typeof got === 'string') this.renderProblem(got); else this.render(got)
  }

  private render(state: WeatherState): void {
    const { label, svg } = getWeatherIcon(state.condition)
    this.el.classList.remove('weather-widget--empty', 'weather-widget--loading')
    this.el.removeAttribute('role')
    this.el.removeAttribute('tabindex')

    this.el.innerHTML = `
      <svg class="weather-widget__icon" width="20" height="20" viewBox="0 0 24 24"
           fill="none" stroke="currentColor" stroke-width="1.75"
           stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        ${svg}
      </svg>
      <span class="weather-widget__temp">${state.temperature}°</span>
      ${state.city ? `<span class="weather-widget__city">${escapeHtml(state.city)}</span>` : ''}
    `
    const place = state.city ? `${label} in ${state.city}` : label
    const old = Date.now() - state.fetchedAt > 2 * 60 * 60 * 1000
      ? ` · from ${new Date(state.fetchedAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}` : ''
    this.el.setAttribute('data-tooltip', place + old)
    this.el.setAttribute('aria-label', `${state.temperature}°C, ${place}${old}`)
  }

  private renderLoading(): void {
    this.el.classList.add('weather-widget--loading')
    this.el.innerHTML = `<span class="weather-widget__skeleton" aria-hidden="true"></span>`
    this.el.setAttribute('aria-label', 'Loading weather')
  }

  private renderProblem(what: WeatherProblem): void {
    const text = what === 'location' ? 'Enable location' : 'No weather'
    this.el.classList.remove('weather-widget--loading')
    this.el.classList.add('weather-widget--empty')
    this.el.setAttribute('role', 'button')
    this.el.setAttribute('tabindex', '0')
    this.el.setAttribute('aria-label', what === 'location' ? 'Enable location for weather' : 'Weather is not available. Press to try again.')
    this.el.setAttribute('data-tooltip', what === 'location' ? 'Allow location to see local weather' : 'No answer from the weather service. Click to try again.')
    this.el.innerHTML = `
      ${icon(what === 'location' ? MapPin : CloudOff, 16)}
      <span class="weather-widget__err">${text}</span>
    `
    const retry = () => {
      this.el.removeEventListener('click', retry)
      this.el.removeEventListener('keydown', onKey)
      this.el.removeAttribute('role')
      this.el.removeAttribute('tabindex')
      this.el.removeAttribute('data-tooltip')
      this.renderLoading()
      void this.load(true)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); retry() }
    }
    this.el.addEventListener('click', retry)
    this.el.addEventListener('keydown', onKey)
  }
}
