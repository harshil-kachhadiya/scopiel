import { storageManager } from '@/utils/StorageManager'
import { eventBus } from '@/utils/EventBus'
import { toastManager } from '@/utils/ToastManager'
import { logger } from '@/utils/Logger'
import type { PomodoroSessionType } from '@/types'

export interface PomodoroSettings {
  work:       number   // minutes
  shortBreak: number
  longBreak:  number
  alert:      TimerAlert
  sound:      TimerSound
}

/** How you are told that the time is up. */
export const TIMER_ALERTS = { both: 'Pop-up and sound', popup: 'Pop-up only', sound: 'Sound only', off: 'Only in Startnook' } as const
export const TIMER_SOUNDS = { chime: 'Chime', bell: 'Bell', beep: 'Beep' } as const
export type TimerAlert = keyof typeof TIMER_ALERTS
export type TimerSound = keyof typeof TIMER_SOUNDS

export interface PomodoroState {
  status:     'idle' | 'running' | 'paused'
  session:    PomodoroSessionType
  endsAt:     number | null      // epoch ms the running session ends
  pausedLeft: number | null      // seconds left while paused
  workCount:  number             // completed focus sessions
  length:     number | null      // seconds this session was started with (the minutes may be changed while it runs)
}

export const POMODORO_LIMITS = { work: [1, 90], shortBreak: [1, 30], longBreak: [1, 60] } as const

const DEFAULT_SETTINGS: PomodoroSettings = { work: 25, shortBreak: 5, longBreak: 15, alert: 'both', sound: 'chime' }
const IDLE: PomodoroState = { status: 'idle', session: 'work', endsAt: null, pausedLeft: null, workCount: 0, length: null }
const KEY_STATE    = 'scopiel_pomodoro_state'
const KEY_SETTINGS = 'scopiel_pomodoro_settings'
const KEY_LOG      = 'scopiel_pomodoro_log'
const BASE_TITLE   = document.title

type TickCallback = (state: PomodoroState, secondsLeft: number) => void

/**
 * Pomodoro timer. It keeps time with a real end timestamp (not a counter), so it stays correct when the tab
 * is in the background, when you reload, and when you close the new tab. The "time is up" pop-up and sound are
 * scheduled with chrome.alarms and come from the background service worker, so they work even with no tab open.
 * All open tabs show the same timer: each change is stored, and the others pick it up from there.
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
    window.addEventListener('storage', e => {
      if (e.key === KEY_SETTINGS) { this.settings = { ...DEFAULT_SETTINGS, ...storageManager.get<Partial<PomodoroSettings>>(KEY_SETTINGS) }; this.notify() }
      if (e.key === KEY_STATE) this.follow()
    })
    // "Start the break" was clicked on the pop-up
    const startAsked = (at: unknown): void => {
      if (typeof at !== 'number') return
      void chrome.storage.local.remove('scopiel_timer_start')
      if (Date.now() - at < 60_000 && this.state.status === 'idle') this.start()
    }
    try {
      chrome.storage.local.get('scopiel_timer_start', v => startAsked(v.scopiel_timer_start))
      chrome.storage.local.onChanged.addListener(c => startAsked(c.scopiel_timer_start?.newValue))
    } catch { /* not running as an extension */ }
    this.updateTitle()
  }

  /** Another tab started, stopped or finished the timer. */
  private follow(): void {
    const before = this.state
    this.state = { ...IDLE, ...storageManager.get<Partial<PomodoroState>>(KEY_STATE) }
    if (this.state.status === 'running') this.startTimer(); else this.stopTimer()
    if (before.status === 'running' && this.state.status === 'idle' && this.state.session !== before.session) this.tell(before)
    this.notify()
  }

  /** Says in the tab you look at that a session ran out, also when a hidden tab was the one that counted it. */
  private tell({ session, endsAt }: PomodoroState): void {
    const ago = Date.now() - (endsAt ?? 0)
    if (document.hidden || ago < 0 || ago > 60_000) return          // skipped before the end, or long ago
    const work = session === 'work'
    toastManager.show(work ? 'Focus session done. Time for a break.' : 'Your break is over.', 'success', {
      duration: 15_000, action: { label: work ? 'Start the break' : 'Start to focus', onClick: () => this.start() } })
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
    this.state = { ...this.state, status: 'running', endsAt: Date.now() + left * 1000, pausedLeft: null, length: this.state.status === 'paused' ? this.state.length : left }
    this.persist()
    this.prepareAlert()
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
    this.state = { ...this.state, session: this.nextSession(false) }
    this.state = { ...this.state, status: 'idle', endsAt: null, pausedLeft: null }
    this.persist()
    this.notify()
  }

  updateSettings(s: Partial<PomodoroSettings>): void {
    this.settings = { ...this.settings, ...s }
    storageManager.set(KEY_SETTINGS, this.settings)
    this.prepareAlert()
    this.notify()
  }

  /** Shows and plays the alert now, exactly as it comes when the time is up. False if Chrome is not allowed to show pop-ups. */
  async tryAlert(): Promise<boolean> {
    await this.prepareAlert()
    await chrome.runtime.sendMessage({ type: 'scopiel:try-timer-alert' })
    return this.settings.alert === 'sound' || await new Promise<boolean>(r => chrome.notifications.getPermissionLevel(l => r(l === 'granted')))
  }

  /** Leaves for the background worker what to say when this session ends, and how. */
  private async prepareAlert(): Promise<void> {
    const work = this.state.session === 'work', next = this.nextSession(true)
    const minutes = (n: number): string => `${n} minute${n === 1 ? '' : 's'}`
    const rest = next === 'long_break' ? this.settings.longBreak : this.settings.shortBreak
    const text = work
      ? { title: 'Time for a break', message: `You focused for ${minutes(Math.round((this.state.length ?? this.durationSeconds()) / 60))}. Now take a ${next === 'long_break' ? 'long ' : ''}break of ${minutes(rest)}.`, button: 'Start the break' }
      : { title: 'Your break is over', message: `Ready for the next ${minutes(this.settings.work)} of focus?`, button: 'Start to focus' }
    try { await chrome.storage.local.set({ scopiel_timer: { alert: this.settings.alert, sound: this.settings.sound, ...text } }) } catch { /* not running as an extension */ }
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

  /** The session ran out. The pop-up and the sound come from the alarm in the background worker. */
  private complete(): void {
    this.stopTimer()
    const stored = storageManager.get<PomodoroState>(KEY_STATE)
    if (stored && (stored.status !== 'running' || stored.endsAt !== this.state.endsAt)) { this.follow(); return }      // another tab was first: it counts once
    const ended = this.state, completed = ended.session
    const session = this.nextSession(true)
    if (completed === 'work') this.logSession()
    this.state = { ...this.state, session, workCount: this.state.workCount + (completed === 'work' ? 1 : 0) }
    this.state = { ...this.state, status: 'idle', endsAt: null, pausedLeft: null }
    this.persist()
    this.tell(ended)
    eventBus.emit('pomodoro:session-complete', { type: completed })
    this.notify()
    logger.info('Pomodoro', `Session complete: ${completed}`)
  }

  /** A long break comes after every fourth focus session that was finished (not skipped). */
  private nextSession(finished: boolean): PomodoroSessionType {
    if (this.state.session !== 'work') return 'work'
    const n = this.state.workCount + (this.state.status === 'running' && finished ? 1 : 0)
    return finished && n > 0 && n % 4 === 0 ? 'long_break' : 'short_break'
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
    log.push({ type: 'work', duration: Math.round((this.state.length ?? this.settings.work * 60) / 60), at: new Date(this.state.endsAt ?? Date.now()).toISOString() })
    storageManager.set(KEY_LOG, log.slice(-100))
  }
}

export const pomodoroModule = new PomodoroModule()
