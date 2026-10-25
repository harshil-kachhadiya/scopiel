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
  status:     'idle' | 'running' | 'paused'
  session:    PomodoroSessionType
  endsAt:     number | null      // epoch ms the running session ends
  pausedLeft: number | null      // seconds left while paused
  workCount:  number             // completed focus sessions
}

export const POMODORO_LIMITS = { work: [1, 90], shortBreak: [1, 30], longBreak: [1, 60] } as const

const DEFAULT_SETTINGS: PomodoroSettings = { work: 25, shortBreak: 5, longBreak: 15 }
const IDLE: PomodoroState = { status: 'idle', session: 'work', endsAt: null, pausedLeft: null, workCount: 0 }
const KEY_STATE    = 'scopiel_pomodoro_state'
const KEY_SETTINGS = 'scopiel_pomodoro_settings'
const KEY_LOG      = 'scopiel_pomodoro_log'
const BASE_TITLE   = document.title

type TickCallback = (state: PomodoroState, secondsLeft: number) => void

/**
 * Pomodoro timer. It keeps time with a real end timestamp (not a counter), so it stays correct when the tab
 * is in the background, when you reload, and when you close the new tab. The "time's up" notification is
 * scheduled with chrome.alarms and shown by the background service worker, so it fires even with no tab open.
 */
class PomodoroModule {
  private state:    PomodoroState
  private settings: PomodoroSettings
  private timer:    ReturnType<typeof setInterval> | null = null
  private callbacks: TickCallback[] = []

  constructor() {
    this.settings = { ...DEFAULT_SETTINGS, ...(storageManager.get<Partial<PomodoroSettings>>(KEY_SETTINGS) ?? {}) }
    const saved = storageManager.get<Partial<PomodoroState>>(KEY_STATE)
    const valid = saved && typeof saved === 'object' && 'endsAt' in saved && ['idle', 'running', 'paused'].includes(String(saved.status))
    this.state = valid ? { ...IDLE, ...saved } as PomodoroState : { ...IDLE }

    if (this.state.status === 'running') {
      if ((this.state.endsAt ?? 0) <= Date.now()) this.complete()        // it ended while the tab was closed
      else this.startTimer()
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden && this.state.status === 'running') this.tick() })
    this.updateTitle()
  }

  getState():    PomodoroState    { return { ...this.state } }
  getSettings(): PomodoroSettings { return { ...this.settings } }

  getSecondsLeft(): number {
    if (this.state.status === 'running') return Math.max(0, Math.ceil(((this.state.endsAt ?? 0) - Date.now()) / 1000))
    if (this.state.status === 'paused') return this.state.pausedLeft ?? this.durationSeconds()
    return this.durationSeconds()
  }

  onTick(cb: TickCallback): () => void {
    this.callbacks.push(cb)
    return () => { this.callbacks = this.callbacks.filter(c => c !== cb) }
  }

  start(): void {
    if (this.state.status === 'running') return
    const left = this.state.status === 'paused' ? (this.state.pausedLeft ?? this.durationSeconds()) : this.durationSeconds()
    this.state = { ...this.state, status: 'running', endsAt: Date.now() + left * 1000, pausedLeft: null }
    this.persist()
    this.setAlarm(this.state.endsAt!)
    this.startTimer()
    eventBus.emit('pomodoro:started')
    this.notify()
    logger.info('Pomodoro', `Started: ${this.state.session}`)
  }

  pause(): void {
    if (this.state.status !== 'running') return
    const left = this.getSecondsLeft()
    this.stopTimer(); this.clearAlarm()
    this.state = { ...this.state, status: 'paused', endsAt: null, pausedLeft: left }
    this.persist()
    eventBus.emit('pomodoro:paused')
    this.notify()
  }

  resume(): void {
    if (this.state.status !== 'paused') return
    this.start()
    eventBus.emit('pomodoro:resumed')
  }

  reset(): void {
    this.stopTimer(); this.clearAlarm()
    this.state = { ...IDLE }
    this.persist()
    this.notify()
  }

  /** Switch to Focus / Short break / Long break (stops the current countdown). */
  setSession(session: PomodoroSessionType): void {
    if (session === this.state.session && this.state.status === 'idle') return
    this.stopTimer(); this.clearAlarm()
    this.state = { ...this.state, session, status: 'idle', endsAt: null, pausedLeft: null }
    this.persist()
    this.notify()
  }

  skip(): void {
    this.stopTimer(); this.clearAlarm()
    this.advanceSession()
    this.state = { ...this.state, status: 'idle', endsAt: null, pausedLeft: null }
    this.persist()
    this.notify()
  }

  updateSettings(s: Partial<PomodoroSettings>): void {
    this.settings = { ...this.settings, ...s }
    storageManager.set(KEY_SETTINGS, this.settings)
    this.notify()
  }

  // ─── Private ────────────────────────────────────────────────────────────────

  private startTimer(): void {
    this.stopTimer()
    this.timer = setInterval(() => this.tick(), 500)       // twice a second: never skips a number, cheap enough
  }

  private tick(): void {
    if (this.state.status !== 'running') return
    if (this.getSecondsLeft() <= 0) { this.complete(); return }
    this.notify()
  }

  /** The session ran out. The notification itself comes from the alarm in the background worker. */
  private complete(): void {
    this.stopTimer()
    const completed = this.state.session
    let workCount = this.state.workCount
    if (completed === 'work') { workCount++; this.logSession() }
    this.state = { ...this.state, workCount }
    this.advanceSession()
    this.state = { ...this.state, status: 'idle', endsAt: null, pausedLeft: null }
    this.persist()
    eventBus.emit('pomodoro:session-complete', { type: completed })
    this.notify()
    logger.info('Pomodoro', `Session complete: ${completed}`)
  }

  private advanceSession(): void {
    if (this.state.session === 'work') {
      const n = this.state.workCount
      this.state = { ...this.state, session: n > 0 && n % 4 === 0 ? 'long_break' : 'short_break' }
    } else {
      this.state = { ...this.state, session: 'work' }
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

  private persist(): void { storageManager.set(KEY_STATE, this.state) }

  private notify(): void {
    const left = this.getSecondsLeft()
    this.updateTitle(left)
    const snapshot = this.getState()
    this.callbacks.forEach(cb => cb(snapshot, left))
  }

  /** Tab title shows the countdown while it runs. */
  private updateTitle(left = this.getSecondsLeft()): void {
    if (this.state.status === 'running') {
      const label = this.state.session === 'work' ? 'Focus' : 'Break'
      document.title = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')} · ${label}`
    } else if (document.title !== BASE_TITLE) {
      document.title = BASE_TITLE
    }
  }

  private setAlarm(when: number): void {
    try { chrome.alarms?.create(`pomodoro:${this.state.session}`, { when }) } catch { /* not running as an extension */ }
  }

  private clearAlarm(): void {
    try { for (const n of ['work', 'short_break', 'long_break']) void chrome.alarms?.clear(`pomodoro:${n}`) } catch { /* not running as an extension */ }
  }

  private logSession(): void {
    const log = storageManager.get<Array<{ type: string; duration: number; at: string }>>(KEY_LOG) ?? []
    log.push({ type: 'work', duration: this.settings.work, at: new Date().toISOString() })
    storageManager.set(KEY_LOG, log.slice(-100))
  }
}

export const pomodoroModule = new PomodoroModule()
