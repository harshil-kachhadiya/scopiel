import { pomodoroModule, POMODORO_LIMITS, TIMER_ALERTS, TIMER_SOUNDS } from '@/modules/pomodoro'
import type { TimerAlert, TimerSound } from '@/modules/pomodoro'
import { toastManager } from '@/utils/ToastManager'
import type { PomodoroState } from '@/modules/pomodoro'
import type { PomodoroSessionType } from '@/types'
import { icon } from '@/utils/icons'
import { ChevronLeft, Target, Coffee, Leaf, Play, Pause, RotateCcw, SkipForward, BellRing } from 'lucide'

const RADIUS = 54
const CIRC   = 2 * Math.PI * RADIUS  // ≈ 339.3

const SESSIONS = [
  { key: 'work',        label: 'Focus', node: Target },
  { key: 'short_break', label: 'Short', node: Coffee },
  { key: 'long_break',  label: 'Long',  node: Leaf   },
] as const

const STATUS_LABEL: Record<string, string> = {
  idle: 'Ready', running: 'In progress', paused: 'Paused',
}

const select = (id: string, options: Record<string, string>, value: string): string =>
  `<select class="set-input pom-alert__select" id="${id}">${Object.entries(options).map(([k, label]) => `<option value="${k}"${k === value ? ' selected' : ''}>${label}</option>`).join('')}</select>`

export class PomodoroWidget {
  private readonly el: HTMLElement

  private signature = ''

  constructor() {
    this.el = document.createElement('div')
    this.el.className = 'pomodoro-widget'
    this.render(pomodoroModule.getState(), pomodoroModule.getSecondsLeft())

    pomodoroModule.onTick((state, left) => {
      if (this.sign(state) !== this.signature) this.render(state, left)      // something structural changed
      else this.update(state, left)                              // just the numbers
    })
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }
  getElement(): HTMLElement        { return this.el }

  private sign(state: PomodoroState): string { return JSON.stringify([state.status, state.session, state.workCount, pomodoroModule.getSettings()]) }

  private totalSeconds(state: PomodoroState): number {
    if (state.status !== 'idle' && state.length) return state.length
    const s = pomodoroModule.getSettings()
    return (state.session === 'work' ? s.work : state.session === 'short_break' ? s.shortBreak : s.longBreak) * 60
  }

  /** Cheap per-tick update: the time and the ring only. Never touches inputs. */
  private update(state: PomodoroState, secondsLeft: number): void {
    const total = this.totalSeconds(state)
    const progress = total > 0 ? (total - secondsLeft) / total : 0
    const time = this.el.querySelector('.pom-time')
    const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0'), ss = String(secondsLeft % 60).padStart(2, '0')
    if (time && time.textContent !== `${mm}:${ss}`) time.textContent = `${mm}:${ss}`
    this.el.querySelector('.pom-ring__progress')?.setAttribute('stroke-dashoffset', String(CIRC * (1 - progress)))
  }

  private render(state: PomodoroState, secondsLeft: number): void {
    const settings    = pomodoroModule.getSettings()
    this.signature    = this.sign(state)
    const total       = this.totalSeconds(state)
    const progress    = total > 0 ? (total - secondsLeft) / total : 0
    const offset      = CIRC * (1 - progress)
    const mins        = String(Math.floor(secondsLeft / 60)).padStart(2, '0')
    const secs        = String(secondsLeft % 60).padStart(2, '0')
    const isRunning   = state.status === 'running'
    const isBreak     = state.session !== 'work'
    const inLong      = state.session === 'long_break' && state.workCount > 0 && state.workCount % 4 === 0
    const filled      = inLong ? 4 : state.workCount % 4
    const workDots    = Array.from({ length: 4 }, (_, i) =>
      `<span class="pom-dot ${i < filled ? 'pom-dot--filled' : ''}"></span>`
    ).join('')

    this.el.innerHTML = `
      <div class="panel-header">
        <button class="btn btn--icon drawer-back-btn" aria-label="Close panel" data-tooltip="Close">${icon(ChevronLeft, 18)}</button>
        <h3 class="panel-title">Pomodoro</h3>
      </div>

      <div class="pom-modes" role="tablist" aria-label="Session type">
        ${SESSIONS.map(s => `
          <button type="button" class="pom-mode ${state.session === s.key ? 'pom-mode--active' : ''}" data-session="${s.key}"
                  role="tab" aria-selected="${state.session === s.key}">
            ${icon(s.node, 15)}<span>${s.label}</span>
          </button>`).join('')}
      </div>

      <div class="pom-ring-wrap ${isBreak ? 'pom-ring-wrap--break' : ''} ${isRunning ? 'pom-ring-wrap--running' : ''}">
        <svg class="pom-ring" viewBox="0 0 128 128" aria-hidden="true">
          <circle class="pom-ring__bg" cx="64" cy="64" r="${RADIUS}" fill="none" stroke-width="6"/>
          <circle class="pom-ring__progress"
            cx="64" cy="64" r="${RADIUS}"
            fill="none" stroke-width="6"
            stroke-linecap="round"
            stroke-dasharray="${CIRC}"
            stroke-dashoffset="${offset}"
            transform="rotate(-90 64 64)"
            style="transition: stroke-dashoffset ${isRunning ? '1s linear' : '0.3s ease'}"
          />
        </svg>
        <div class="pom-ring__center">
          <span class="pom-time" role="timer" aria-live="off" aria-atomic="true">${mins}:${secs}</span>
          <span class="pom-status">${STATUS_LABEL[state.status] ?? state.status}</span>
        </div>
      </div>

      <div class="pom-dots" aria-label="${filled} of 4 focus sessions completed">${workDots}</div>

      <div class="pom-controls">
        <button class="btn btn--ghost pom-btn pom-btn--round" id="pom-reset" aria-label="Reset" data-tooltip="Reset">${icon(RotateCcw, 18)}</button>
        ${isRunning
          ? `<button class="btn btn--primary pom-btn pom-btn--main" id="pom-pause" aria-label="Pause">${icon(Pause, 20, { fill: true })}<span>Pause</span></button>`
          : state.status === 'paused'
          ? `<button class="btn btn--primary pom-btn pom-btn--main" id="pom-resume" aria-label="Resume">${icon(Play, 20, { fill: true })}<span>Resume</span></button>`
          : `<button class="btn btn--primary pom-btn pom-btn--main" id="pom-start" aria-label="Start (P)">${icon(Play, 20, { fill: true })}<span>Start</span></button>`
        }
        <button class="btn btn--ghost pom-btn pom-btn--round" id="pom-skip" aria-label="Skip session" data-tooltip="Skip">${icon(SkipForward, 18)}</button>
      </div>

      <div class="pom-settings">
        <label class="pom-setting">
          <span>Focus</span>
          <input type="number" min="${POMODORO_LIMITS.work[0]}" max="${POMODORO_LIMITS.work[1]}" value="${settings.work}" id="pom-work" aria-label="Focus duration in minutes" />
          <em>min</em>
        </label>
        <label class="pom-setting">
          <span>Short</span>
          <input type="number" min="${POMODORO_LIMITS.shortBreak[0]}" max="${POMODORO_LIMITS.shortBreak[1]}" value="${settings.shortBreak}" id="pom-short" aria-label="Short break duration in minutes" />
          <em>min</em>
        </label>
        <label class="pom-setting">
          <span>Long</span>
          <input type="number" min="${POMODORO_LIMITS.longBreak[0]}" max="${POMODORO_LIMITS.longBreak[1]}" value="${settings.longBreak}" id="pom-long" aria-label="Long break duration in minutes" />
          <em>min</em>
        </label>
      </div>

      <div class="pom-alert">
        <label class="pom-alert__row"><span>When time is up</span>${select('pom-alert', TIMER_ALERTS, settings.alert)}</label>
        ${settings.alert === 'both' || settings.alert === 'sound' ? `<label class="pom-alert__row"><span>Sound</span>${select('pom-sound', TIMER_SOUNDS, settings.sound)}</label>` : ''}
        ${settings.alert === 'off' ? '' : `<button type="button" class="chip-btn pom-alert__try" id="pom-try">${icon(BellRing, 15)}<span>Try it</span></button>`}
      </div>
    `

    this.wire()
  }

  private wire(): void {
    this.el.querySelector('.drawer-back-btn')?.addEventListener('click', () => {
      const drawer = this.el.closest('.drawer') as HTMLElement | null
      if (!drawer) return
      drawer.classList.remove('drawer--open')
      drawer.hidden = true
    })

    this.el.querySelector('#pom-start')?.addEventListener('click',  () => pomodoroModule.start())
    this.el.querySelector('#pom-pause')?.addEventListener('click',  () => pomodoroModule.pause())
    this.el.querySelector('#pom-resume')?.addEventListener('click', () => pomodoroModule.resume())
    this.el.querySelector('#pom-skip')?.addEventListener('click',   () => pomodoroModule.skip())
    this.el.querySelector('#pom-reset')?.addEventListener('click',  () => pomodoroModule.reset())

    this.el.querySelectorAll<HTMLElement>('[data-session]').forEach(b => b.addEventListener('click', () => {
      pomodoroModule.setSession(b.dataset.session as PomodoroSessionType)
    }))

    const bind = (id: string, key: 'work' | 'shortBreak' | 'longBreak') => {
      const input = this.el.querySelector<HTMLInputElement>(id)
      const [min, max] = POMODORO_LIMITS[key]
      input?.addEventListener('change', () => {
        const v = Math.round(Number(input.value))
        if (Number.isFinite(v) && v >= min && v <= max) pomodoroModule.updateSettings({ [key]: v })
        else input.value = String(pomodoroModule.getSettings()[key])        // out of range: put the old value back
      })
    }
    this.el.querySelector<HTMLSelectElement>('#pom-alert')?.addEventListener('change', e => { pomodoroModule.updateSettings({ alert: (e.target as HTMLSelectElement).value as TimerAlert }); this.el.querySelector<HTMLElement>('#pom-alert')?.focus() })
    this.el.querySelector<HTMLSelectElement>('#pom-sound')?.addEventListener('change', e => { pomodoroModule.updateSettings({ sound: (e.target as HTMLSelectElement).value as TimerSound }); this.el.querySelector<HTMLElement>('#pom-sound')?.focus() })
    this.el.querySelector('#pom-try')?.addEventListener('click', async () => {
      const allowed = await pomodoroModule.tryAlert()
      if (!allowed) toastManager.warning('Pop-ups are switched off for Chrome. Allow them in the notification settings of your computer.', { duration: 8000 })
      else if (pomodoroModule.getSettings().alert !== 'sound') toastManager.info('No pop-up? Allow notifications for Chrome in the settings of your computer, and check that “Do not disturb” is off.', { duration: 7000 })
    })
    bind('#pom-work', 'work'); bind('#pom-short', 'shortBreak'); bind('#pom-long', 'longBreak')
  }
}
