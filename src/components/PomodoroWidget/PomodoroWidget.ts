import { pomodoroModule } from '@/modules/pomodoro'
import type { PomodoroState } from '@/modules/pomodoro'
import { icon } from '@/utils/icons'
import { ChevronLeft, Target, Coffee, Leaf, Play, Pause, RotateCcw, SkipForward } from 'lucide'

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

export class PomodoroWidget {
  private readonly el: HTMLElement

  constructor() {
    this.el = document.createElement('div')
    this.el.className = 'pomodoro-widget'
    this.render(pomodoroModule.getState(), pomodoroModule.getSecondsLeft())

    pomodoroModule.onTick((state, left) => this.render(state, left))
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }
  getElement(): HTMLElement        { return this.el }

  private render(state: PomodoroState, secondsLeft: number): void {
    // Don't clobber an input the user is typing in
    const active = document.activeElement
    if (active && this.el.contains(active) && active.tagName === 'INPUT') return

    const settings    = pomodoroModule.getSettings()
    const total       = (state.session === 'work' ? settings.work
                       : state.session === 'short_break' ? settings.shortBreak
                       : settings.longBreak) * 60
    const progress    = total > 0 ? (total - secondsLeft) / total : 0
    const offset      = CIRC * (1 - progress)
    const mins        = String(Math.floor(secondsLeft / 60)).padStart(2, '0')
    const secs        = String(secondsLeft % 60).padStart(2, '0')
    const isRunning   = state.status === 'running'
    const isBreak     = state.session !== 'work'
    const filled      = state.workCount % 4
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
          <span class="pom-mode ${state.session === s.key ? 'pom-mode--active' : ''}"
                role="tab" aria-selected="${state.session === s.key}">
            ${icon(s.node, 15)}<span>${s.label}</span>
          </span>`).join('')}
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
          <input type="number" min="1" max="60" value="${settings.work}"
                 id="pom-work" aria-label="Focus duration in minutes" />
          <em>min</em>
        </label>
        <label class="pom-setting">
          <span>Break</span>
          <input type="number" min="1" max="30" value="${settings.shortBreak}"
                 id="pom-short" aria-label="Short break duration in minutes" />
          <em>min</em>
        </label>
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

    const workInput  = this.el.querySelector<HTMLInputElement>('#pom-work')
    const shortInput = this.el.querySelector<HTMLInputElement>('#pom-short')

    workInput?.addEventListener('change', () => {
      const v = parseInt(workInput.value)
      if (v >= 1 && v <= 60) pomodoroModule.updateSettings({ work: v })
    })
    shortInput?.addEventListener('change', () => {
      const v = parseInt(shortInput.value)
      if (v >= 1 && v <= 30) pomodoroModule.updateSettings({ shortBreak: v })
    })
  }
}
