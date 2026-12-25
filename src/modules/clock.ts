import { storageManager } from '@/utils/StorageManager'
import { userPrefs } from '@/modules/userPrefs'

export interface ClockState {
  hours:    string
  minutes:  string
  seconds:  string
  ampm:     string | null
  date:     string
  greeting: string
  name:     string
}

const DAYS   = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday']
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December']

class ClockModule {
  private timer: ReturnType<typeof setInterval> | null = null
  private callbacks: Array<(state: ClockState) => void> = []

  start(): void {
    this.tick()
    this.timer = setInterval(() => this.tick(), 1000)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  onChange(cb: (state: ClockState) => void): () => void {
    this.callbacks.push(cb)
    return () => { this.callbacks = this.callbacks.filter(c => c !== cb) }
  }

  getState(): ClockState {
    return this.buildState(new Date())
  }

  private tick(): void {
    const state = this.buildState(new Date())
    this.callbacks.forEach(cb => cb(state))
  }

  private buildState(now: Date): ClockState {
    const prefs  = userPrefs.get()
    const use24h = prefs.clock24
    const h24    = now.getHours()
    const h12    = h24 % 12 || 12
    const mm     = now.getMinutes()
    const ss     = now.getSeconds()

    const userName = storageManager.get<{ display_name: string }>('scopiel_user')?.display_name
    const accountName = userName ? userName.trim().split(' ')[0] : ''
    const firstName = !prefs.showName ? '' : (prefs.greetingName || accountName)

    return {
      hours:   String(use24h ? h24 : h12).padStart(2, '0'),
      minutes: String(mm).padStart(2, '0'),
      seconds: String(ss).padStart(2, '0'),
      ampm:    use24h || !prefs.clockAmPm ? null : (h24 < 12 ? 'AM' : 'PM'),
      date:    `${DAYS[now.getDay()]}, ${now.getDate()} ${MONTHS[now.getMonth()]}`,
      greeting: this.greeting(h24),
      name:    firstName,
    }
  }

  private greeting(hour: number): string {
    if (hour >= 5  && hour < 12) return 'Good morning'
    if (hour >= 12 && hour < 17) return 'Good afternoon'
    if (hour >= 17 && hour < 21) return 'Good evening'
    return 'Good night'
  }
}

export const clockModule = new ClockModule()
