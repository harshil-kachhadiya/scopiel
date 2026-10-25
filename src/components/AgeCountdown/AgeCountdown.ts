import { userPrefs } from '@/modules/userPrefs'
import { AGE_UNITS, UNIT_LABEL, currentAge, formatDate, remaining, targetDate } from '@/modules/ageCountdown'
import type { AgeUnit } from '@/modules/ageCountdown'
import { icon } from '@/utils/icons'
import { Hourglass, Settings2, PartyPopper } from 'lucide'

const SHORT: Record<AgeUnit, string> = { days: 'Days', hours: 'Hrs', minutes: 'Min', seconds: 'Sec' }

/** A glass card at the bottom of the home screen: time left until the chosen birthday, ticking live. */
export class AgeCountdown {
  private readonly el = document.createElement('section')
  private timer: ReturnType<typeof setInterval> | null = null
  private cells = new Map<AgeUnit, HTMLElement>()
  private bar: HTMLElement | null = null
  private pct: HTMLElement | null = null
  private lastMinute = -1

  constructor() {
    this.el.id = 'age-countdown'
    this.el.className = 'age-countdown'
    this.el.hidden = true
    window.addEventListener('scopiel:prefs-changed', () => this.render())
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.tick(); })
    this.render()
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }

  private stop(): void { if (this.timer) { clearInterval(this.timer); this.timer = null } }

  private render(): void {
    this.stop()
    const p = userPrefs.get()
    this.cells.clear(); this.bar = null; this.pct = null; this.lastMinute = -1
    this.el.hidden = !p.ageOn
    if (!p.ageOn) { this.el.replaceChildren(); return }

    const target = p.birthDate ? targetDate(p.birthDate, p.targetAge) : null
    const units = AGE_UNITS.filter(u => p.ageUnits.includes(u))

    // Nothing to count yet: invite the user to finish setting it up
    if (!target || !units.length) {
      this.el.className = 'age-countdown age-countdown--empty'
      this.el.removeAttribute('role')
      this.el.innerHTML = `<button type="button" class="age-countdown__setup">${icon(Hourglass, 16)}<span>${!target ? 'Add your date of birth to start your countdown' : 'Choose at least one time unit'}</span></button>`
      this.el.querySelector('button')!.addEventListener('click', openSettings)
      return
    }

    const age = currentAge(p.birthDate)
    if (remaining(p.birthDate, p.targetAge, units)?.done) {
      this.el.className = 'age-countdown age-countdown--done'
      this.el.setAttribute('role', 'region'); this.el.setAttribute('aria-label', 'Age milestone')
      this.el.innerHTML = `
        <div class="age-countdown__done">${icon(PartyPopper, 20)}<div><strong>You reached ${p.targetAge}</strong><span>on ${formatDate(target)}${age != null ? ` · now ${age}` : ''}</span></div>
        <button type="button" class="age-countdown__gear" aria-label="Change countdown settings" data-tooltip="Settings">${icon(Settings2, 15)}</button></div>`
      this.el.querySelector('.age-countdown__gear')!.addEventListener('click', openSettings)
      return
    }

    this.el.className = 'age-countdown'
    this.el.setAttribute('role', 'region')
    this.el.setAttribute('aria-label', `Countdown to your ${p.targetAge}th birthday`)
    this.el.innerHTML = `
      <header class="age-countdown__head">
        <span class="age-countdown__title">${icon(Hourglass, 14)}<span>Until you turn ${p.targetAge}</span></span>
        <span class="age-countdown__date">${formatDate(target)}</span>
        <button type="button" class="age-countdown__gear" aria-label="Change countdown settings" data-tooltip="Settings">${icon(Settings2, 15)}</button>
      </header>
      <div class="age-countdown__units" role="timer" aria-live="off" style="--n:${units.length}">
        ${units.map(u => `<div class="age-unit age-unit--${u}"><span class="age-unit__num" data-u="${u}">0</span><span class="age-unit__lbl">${SHORT[u]}</span></div>`).join('')}
      </div>
      <div class="age-countdown__foot">
        <div class="age-countdown__bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-label="Progress to ${p.targetAge}"><span></span></div>
        <span class="age-countdown__pct"></span>
      </div>`
    this.el.querySelector('.age-countdown__gear')!.addEventListener('click', openSettings)
    units.forEach(u => this.cells.set(u, this.el.querySelector<HTMLElement>(`[data-u="${u}"]`)!))
    this.bar = this.el.querySelector('.age-countdown__bar')
    this.pct = this.el.querySelector('.age-countdown__pct')

    this.tick()
    this.timer = setInterval(() => this.tick(), 1000)
  }

  private tick(): void {
    if (!this.cells.size) return
    const p = userPrefs.get()
    const units = [...this.cells.keys()]
    const r = remaining(p.birthDate, p.targetAge, units)
    if (!r) return
    if (r.done) { this.render(); return }                  // the birthday just arrived

    const first = units[0]
    const pad = (u: AgeUnit, n: number): string => (u === first ? n.toLocaleString() : String(n).padStart(2, '0'))
    for (const u of units) {
      const cell = this.cells.get(u)!
      const text = pad(u, r.parts[u] ?? 0)
      if (cell.textContent !== text) cell.textContent = text
      cell.parentElement!.classList.toggle('age-unit--wide', u === first && text.length > 3)
    }
    const pct = r.progress * 100
    this.bar?.setAttribute('aria-valuenow', pct.toFixed(0))
    ;(this.bar?.firstElementChild as HTMLElement | undefined)?.style.setProperty('width', `${pct.toFixed(2)}%`)
    if (this.pct) this.pct.textContent = `${pct.toFixed(1)}% of the way`

    // Screen readers get a fresh sentence once a minute instead of a ticking number
    const minute = Math.floor(Date.now() / 60000)
    if (minute !== this.lastMinute) {
      this.lastMinute = minute
      this.el.querySelector('.age-countdown__units')?.setAttribute('aria-label',
        units.map(u => `${r.parts[u] ?? 0} ${UNIT_LABEL[u].toLowerCase()}`).join(', ') + ` until you turn ${p.targetAge}`)
    }
  }
}

function openSettings(): void { void import('@/components/Settings/Settings').then(m => m.openSettings()) }
