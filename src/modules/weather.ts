import { storageManager } from '@/utils/StorageManager'
import { logger } from '@/utils/Logger'

export interface WeatherState {
  temperature: number
  condition:   number
  city:        string
  fetchedAt:   number
}

const KEY_WEATHER  = 'scopiel_weather'
const KEY_LOCATION = 'scopiel_location'
const CACHE_TTL    = 30 * 60 * 1000  // 30 minutes

// WMO Weather Code → { label, icon (SVG path data) }
export const WEATHER_ICONS: Record<string, { label: string; svg: string }> = {
  clear:     { label: 'Clear',      svg: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>' },
  cloudy:    { label: 'Cloudy',     svg: '<path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/>' },
  fog:       { label: 'Foggy',      svg: '<path d="M3 15h18M3 19h18M3 11h18M3 7h18"/>' },
  rain:      { label: 'Rain',       svg: '<path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/><path d="M8 19l-2 3M12 19l-2 3M16 19l-2 3"/>' },
  snow:      { label: 'Snow',       svg: '<path d="M2 12h20M12 2v20M4.93 4.93l14.14 14.14M19.07 4.93L4.93 19.07"/>' },
  storm:     { label: 'Thunderstorm',svg: '<path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/><polyline points="13 11 10 16 14 16 11 21"/>' },
  night:     { label: 'Clear night', svg: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>' },
}

export function getWeatherIcon(code: number, hour = new Date().getHours()): { label: string; svg: string } {
  if (code === 0) return hour >= 20 || hour < 6 ? WEATHER_ICONS.night : WEATHER_ICONS.clear
  if (code <= 3)  return WEATHER_ICONS.cloudy
  if (code <= 48) return WEATHER_ICONS.fog
  if (code <= 67) return WEATHER_ICONS.rain
  if (code <= 77) return WEATHER_ICONS.snow
  if (code <= 82) return WEATHER_ICONS.rain
  if (code <= 86) return WEATHER_ICONS.snow
  return WEATHER_ICONS.storm
}

class WeatherModule {
  private state: WeatherState | null = null

  /** Last stored reading (any age) — shown instantly while a fresh one loads. */
  peek(): WeatherState | null { return storageManager.get<WeatherState>(KEY_WEATHER) ?? null }

  async init(): Promise<WeatherState | null> {
    const cached = storageManager.get<WeatherState>(KEY_WEATHER)
    if (cached && Date.now() - cached.fetchedAt < CACHE_TTL) {
      this.state = cached
      logger.debug('Weather', 'Using cached data')
      return cached
    }
    return this.fetch()
  }

  getState(): WeatherState | null { return this.state }

  private async fetch(): Promise<WeatherState | null> {
    try {
      const { lat, lon } = await this.getCoords()

      const [weatherRes, cityRes] = await Promise.allSettled([
        fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weathercode&timezone=auto`),
        fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json`, {
          headers: { 'User-Agent': 'SCOPIEL/1.0' }
        }),
      ])

      const weatherData = weatherRes.status === 'fulfilled' ? await weatherRes.value.json() : null
      const cityData    = cityRes.status    === 'fulfilled' ? await cityRes.value.json()    : null

      const city = cityData?.address?.city
            ?? cityData?.address?.town
            ?? cityData?.address?.village
            ?? cityData?.address?.county
            ?? 'Unknown'

      const state: WeatherState = {
        temperature: Math.round(weatherData?.current?.temperature_2m ?? 0),
        condition:   weatherData?.current?.weathercode ?? 0,
        city,
        fetchedAt:   Date.now(),
      }

      this.state = state
      storageManager.set(KEY_WEATHER, state)
      logger.info('Weather', `${state.temperature}°C in ${state.city}`)
      return state

    } catch (err) {
      logger.warn('Weather', 'Fetch failed', err)
      return this.state  // return stale if available
    }
  }

  private getCoords(): Promise<{ lat: number; lon: number }> {
    const saved = storageManager.get<{ lat: number; lon: number }>(KEY_LOCATION)
    if (saved) return Promise.resolve(saved)

    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error('Geolocation not available'))
        return
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const coords = { lat: pos.coords.latitude, lon: pos.coords.longitude }
          storageManager.set(KEY_LOCATION, coords)
          resolve(coords)
        },
        (err) => reject(err),
        { timeout: 8000, maximumAge: 3600000 },
      )
    })
  }
}

export const weatherModule = new WeatherModule()
