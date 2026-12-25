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

const LOCATION_TTL = 24 * 60 * 60 * 1000   // people travel: look again once a day

interface Place { lat: number; lon: number; at?: number }

/** 'location' = the user has not allowed it (yet); 'offline' = no answer and nothing stored. */
export type WeatherProblem = 'location' | 'offline'

class WeatherModule {
  /** Last stored reading (any age) — shown instantly while a fresh one loads. */
  peek(): WeatherState | null { return storageManager.get<WeatherState>(KEY_WEATHER) ?? null }

  /** @param ask Chrome may show its location question. Only after the user pressed "Enable location". */
  async load(ask = false): Promise<WeatherState | WeatherProblem> {
    const last = this.peek()
    if (last && Date.now() - last.fetchedAt < CACHE_TTL) return last

    const place = await this.place(ask)
    if (!place) return 'location'
    try { return await this.fetch(place, last) }
    catch (err) {
      logger.warn('Weather', 'No answer', err)
      return last ?? 'offline'
    }
  }

  private async fetch({ lat, lon }: Place, last: WeatherState | null): Promise<WeatherState> {
    const json = async (url: string) => { const r = await fetch(url); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() }
    const [now, where] = await Promise.all([
      json(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weathercode&timezone=auto`),
      json(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json`).catch(() => null),
    ])
    const temperature = now?.current?.temperature_2m
    if (typeof temperature !== 'number') throw new Error('No temperature in the answer')
    const a = where?.address
    const state: WeatherState = {
      temperature: Math.round(temperature),
      condition:   now.current.weathercode ?? 0,
      city:        a?.city ?? a?.town ?? a?.village ?? a?.county ?? last?.city ?? '',
      fetchedAt:   Date.now(),
    }
    storageManager.set(KEY_WEATHER, state)
    return state
  }

  private async place(ask: boolean): Promise<Place | null> {
    const saved = storageManager.get<Place>(KEY_LOCATION) ?? null
    if (saved?.at && Date.now() - saved.at < LOCATION_TTL) return saved
    if (!navigator.geolocation) return saved
    const allowed = await navigator.permissions.query({ name: 'geolocation' }).then(p => p.state, () => 'prompt')
    if (allowed === 'denied') return ask ? null : saved
    if (allowed !== 'granted' && !ask) return saved
    return new Promise(resolve => navigator.geolocation.getCurrentPosition(
      (pos) => {
        const found: Place = { lat: pos.coords.latitude, lon: pos.coords.longitude, at: Date.now() }
        storageManager.set(KEY_LOCATION, found)
        resolve(found)
      },
      () => resolve(saved),
      { timeout: 8000, maximumAge: 3600000 },
    ))
  }
}

export const weatherModule = new WeatherModule()
