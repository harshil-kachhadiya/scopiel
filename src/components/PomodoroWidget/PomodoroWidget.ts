import { pomodoroModule } from '@/modules/pomodoro'
import type { PomodoroState } from '@/modules/pomodoro'

const RADIUS = 54
const CIRC   = 2 * Math.PI * RADIUS  // ≈ 339.3

const SESSION_LABELS = {
  work:        '🎯 Focus',
  short_break: '☕ Short Break',
  long_break:  '🌿 Long Break',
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
    const settings    = pomodoroModule.getSettings()
    const total       = (state.session === 'work' ? settings.work
                       : state.session === 'short_break' ? settings.shortBreak
                       : settings.longBreak) * 60
    const progress    = total > 0 ? (total - secondsLeft) / total : 0
    const offset      = CIRC * (1 - progress)
    const mins        = String(Math.floor(secondsLeft / 60)).padStart(2, '0')
    const secs        = String(secondsLeft % 60).padStart(2, '0')
    const isRunning   = state.status === 'running'
    const sessionLabel= SESSION_LABELS[state.session]
    const workDots    = Array.from({ length: 4 }, (_, i) =>
      `<span class="pom-dot ${i < state.workCount % 4 ? 'pom-dot--filled' : ''}"></span>`
    ).join('')

    this.el.innerHTML = `
      <div class="panel-header">
        <h3 class="panel-title">Pomodoro</h3>
        <span class="pom-session-label">${sessionLabel}</span>
      </div>

      <div class="pom-ring-wrap">
        <svg class="pom-ring" viewBox="0 0 128 128" aria-hidden="true">
          <circle class="pom-ring__bg"
            cx="64" cy="64" r="${RADIUS}"
            fill="none" stroke-width="6"
          />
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
          <span class="pom-time" aria-live="polite" aria-atomic="true">
            ${mins}:${secs}
          </span>
          <span class="pom-status">${state.status === 'idle' ? 'Ready' : state.status}</span>
        </div>
      </div>

      <div class="pom-dots">${workDots}</div>

      <div class="pom-controls">
        ${state.status === 'running'
          ? `<button class="btn btn--ghost pom-btn" id="pom-pause" aria-label="Pause">⏸ Pause</button>`
          : state.status === 'paused'
          ? `<button class="btn btn--primary pom-btn" id="pom-resume" aria-label="Resume">▶ Resume</button>`
          : `<button class="btn btn--primary pom-btn" id="pom-start" aria-label="Start (P)">▶ Start</button>`
        }
        <button class="btn btn--ghost pom-btn" id="pom-skip" aria-label="Skip session">⏭</button>
        <button class="btn btn--ghost pom-btn" id="pom-reset" aria-label="Reset">↺</button>
      </div>

      <div class="pom-settings">
        <label class="pom-setting">
          <span>Focus</span>
          <input type="number" min="1" max="60" value="${settings.work}"
                 id="pom-work" aria-label="Focus duration in minutes" />
          <span>min</span>
        </label>
        <label class="pom-setting">
          <span>Break</span>
          <input type="number" min="1" max="30" value="${settings.shortBreak}"
                 id="pom-short" aria-label="Short break duration" />
          <span>min</span>
        </label>
      </div>
    `

    this.wire()
  }

  private wire(): void {
    // Inject back button into panel-header (re-rendered every tick)
    const header = this.el.querySelector('.panel-header')
    if (header && !header.querySelector('.drawer-back-btn')) {
      const btn = document.createElement('button')
      btn.className   = 'btn btn--icon drawer-back-btn'
      btn.setAttribute('aria-label', 'Close panel')
      btn.innerHTML   = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none"
        stroke="currentColor" stroke-width="2" aria-hidden="true">
        <polyline points="15 18 9 12 15 6"/></svg>`
      btn.addEventListener('click', () => {
        const drawer = this.el.closest('.drawer') as HTMLElement | null
        if (!drawer) return
        drawer.classList.remove('drawer--open')
        drawer.hidden = true
      })
      header.prepend(btn)
    }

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
