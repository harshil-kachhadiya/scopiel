import { storageManager } from '@/utils/StorageManager'
import { eventBus } from '@/utils/EventBus'
import { logger } from '@/utils/Logger'
import type { PomodoroSessionType } from '@/types'

export interface PomodoroSettings {
  work:       number   // minutes
  shortBreak: number
  longBreak:  number
}

export interface PomodoroState {
  status:      'idle' | 'running' | 'paused'
  session:     PomodoroSessionType
  elapsed:     number  // seconds
  workCount:   number  // completed work sessions in current cycle
}

const DEFAULT_SETTINGS: PomodoroSettings = { work: 25, shortBreak: 5, longBreak: 15 }
const KEY_STATE    = 'scopiel_pomodoro_state'
const KEY_SETTINGS = 'scopiel_pomodoro_settings'
const KEY_LOG      = 'scopiel_pomodoro_log'

type TickCallback = (state: PomodoroState, secondsLeft: number) => void

class PomodoroModule {
  private state:    PomodoroState
  private settings: PomodoroSettings
  private timer:    ReturnType<typeof setInterval> | null = null
  private callbacks: TickCallback[] = []

  constructor() {
    this.settings = storageManager.get<PomodoroSettings>(KEY_SETTINGS) ?? DEFAULT_SETTINGS
    this.state    = storageManager.get<PomodoroState>(KEY_STATE) ?? {
      status: 'idle', session: 'work', elapsed: 0, workCount: 0,
    }
  }

  getState():    PomodoroState    { return { ...this.state } }
  getSettings(): PomodoroSettings { return { ...this.settings } }

  getSecondsLeft(): number {
    return this.durationSeconds() - this.state.elapsed
  }

  onTick(cb: TickCallback): () => void {
    this.callbacks.push(cb)
    return () => { this.callbacks = this.callbacks.filter(c => c !== cb) }
  }

  start(): void {
    if (this.state.status === 'running') return
    this.state.status = 'running'
    this.persist()
    eventBus.emit('pomodoro:started')
    this.timer = setInterval(() => this.tick(), 1000)
    logger.info('Pomodoro', `Started: ${this.state.session}`)
  }

  pause(): void {
    if (this.state.status !== 'running') return
    this.state.status = 'paused'
    this.stopTimer()
    this.persist()
    eventBus.emit('pomodoro:paused')
  }

  resume(): void {
    if (this.state.status !== 'paused') return
    this.start()
    eventBus.emit('pomodoro:resumed')
  }

  reset(): void {
    this.stopTimer()
    this.state = { status: 'idle', session: 'work', elapsed: 0, workCount: 0 }
    this.persist()
    this.notify()
  }

  skip(): void {
    this.stopTimer()
    this.state.elapsed = 0
    this.advanceSession()
    this.state.status = 'idle'
    this.persist()
    this.notify()
  }

  updateSettings(s: Partial<PomodoroSettings>): void {
    this.settings = { ...this.settings, ...s }
    storageManager.set(KEY_SETTINGS, this.settings)
    if (this.state.status === 'idle') {
      this.state.elapsed = 0
      this.persist()
      this.notify()
    }
  }

  // ─── Private ────────────────────────────────────────────────────────────────

  private tick(): void {
    this.state.elapsed++
    this.persist()
    this.notify()

    if (this.state.elapsed >= this.durationSeconds()) {
      this.onSessionComplete()
    }
  }

  private onSessionComplete(): void {
    this.stopTimer()
    const completed = this.state.session

    if (completed === 'work') {
      this.state.workCount++
      this.logSession(completed)
    }

    eventBus.emit('pomodoro:session-complete', { type: completed })
    this.sendNotification(completed)

    this.state.elapsed = 0
    this.advanceSession()
    this.state.status  = 'idle'
    this.persist()
    this.notify()
    logger.info('Pomodoro', `Session complete: ${completed}`)
  }

  private advanceSession(): void {
    if (this.state.session === 'work') {
      this.state.session = this.state.workCount % 4 === 0 ? 'long_break' : 'short_break'
    } else {
      this.state.session = 'work'
    }
  }

  private durationSeconds(): number {
    const map: Record<PomodoroSessionType, number> = {
      work:        this.settings.work * 60,
      short_break: this.settings.shortBreak * 60,
      long_break:  this.settings.longBreak * 60,
    }
    return map[this.state.session]
  }

  private stopTimer(): void {
    if (this.timer) { clearInterval(this.timer); this.timer = null }
  }

  private persist(): void {
    storageManager.set(KEY_STATE, this.state)
  }

  private notify(): void {
    const left = this.getSecondsLeft()
    this.callbacks.forEach(cb => cb(this.getState(), left))
  }

  private logSession(type: PomodoroSessionType): void {
    const log = storageManager.get<Array<{ type: string; duration: number; at: string }>>(KEY_LOG) ?? []
    log.push({ type, duration: this.settings.work, at: new Date().toISOString() })
    storageManager.set(KEY_LOG, log.slice(-100))
  }

  private sendNotification(completed: PomodoroSessionType): void {
    const msgs: Record<PomodoroSessionType, string> = {
      work:        '🎉 Focus session done! Time for a break.',
      short_break: '⏰ Break over — back to focus.',
      long_break:  '⏰ Long break done — ready for the next round?',
    }
    chrome.notifications.create({
      type: 'basic', iconUrl: 'icons/icon128.png',
      title: 'SCOPIEL', message: msgs[completed], silent: false,
    })
  }
}

export const pomodoroModule = new PomodoroModule()
