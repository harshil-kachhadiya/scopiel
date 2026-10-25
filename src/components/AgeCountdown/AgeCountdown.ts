import { userPrefs } from '@/modules/userPrefs'
import { AGE_UNITS, currentAge, formatDate, remaining, targetDate } from '@/modules/ageCountdown'
import type { AgeUnit } from '@/modules/ageCountdown'

const SHORT: Record<AgeUnit, string> = { days: 'days', hours: 'hrs', minutes: 'min', seconds: 'sec' }

/** One quiet line under the clock: only the units you picked, ticking live. Hover for the date it counts to. */
export class AgeCountdown {
  private readonly el = document.createElement('div')
  private timer: ReturnType<typeof setInterval> | null = null
  private cells = new Map<AgeUnit, HTMLElement>()

  constructor() {
    this.el.id = 'age-countdown'
    this.el.className = 'age-line'
    this.el.hidden = true
    window.addEventListener('scopiel:prefs-changed', () => this.render())
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.tick() })
    this.render()
  }

  get element(): HTMLElement { return this.el }

  private stop(): void { if (this.timer) { clearInterval(this.timer); this.timer = null } }

  private render(): void {
    this.stop()
    this.cells.clear()
    const p = userPrefs.get()
    const target = p.ageOn && p.birthDate ? targetDate(p.birthDate, p.targetAge) : null
    const units = AGE_UNITS.filter(u => p.ageUnits.includes(u))
    if (!target || !units.length) { this.el.hidden = true; this.el.replaceChildren(); return }

    this.el.hidden = false
    const age = currentAge(p.birthDate)
    this.el.title = `Until you turn ${p.targetAge} · ${formatDate(target)}${age != null ? ` (now ${age})` : ''}`

    if (remaining(p.birthDate, p.targetAge, units)?.done) {
      this.el.textContent = `You turned ${p.targetAge} on ${formatDate(target)}`
      return
    }

    this.el.replaceChildren()
    units.forEach((u, i) => {
      if (i) { const dot = document.createElement('i'); dot.textContent = '·'; dot.setAttribute('aria-hidden', 'true'); this.el.appendChild(dot) }
      const span = document.createElement('span'); span.className = 'age-line__u'
      const num = document.createElement('b'); num.textContent = '0'
      span.append(num, document.createTextNode(` ${SHORT[u]}`))
      this.cells.set(u, num)
      this.el.appendChild(span)
    })
    this.tick()
    this.timer = setInterval(() => this.tick(), 1000)
  }

  private tick(): void {
    if (!this.cells.size) return
    const p = userPrefs.get()
    const units = [...this.cells.keys()]
    const r = remaining(p.birthDate, p.targetAge, units)
    if (!r) return
    if (r.done) { this.render(); return }
    units.forEach((u, i) => {
      const n = r.parts[u] ?? 0
      const text = i === 0 ? n.toLocaleString() : String(n).padStart(2, '0')
      const cell = this.cells.get(u)!
      if (cell.textContent !== text) cell.textContent = text
    })
  }
}
