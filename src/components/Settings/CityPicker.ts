import { Search, X } from 'lucide'
import { chosenCities, cityTime, findCities } from '@/modules/worldClocks'
import type { City } from '@/modules/worldClocks'
import { userPrefs } from '@/modules/userPrefs'
import { escapeHtml } from '@/utils/domHelpers'
import { icon } from '@/utils/icons'

const PLACE = ['First', 'Second']

/** World clocks in Settings: a button per city that opens a search box with the matching cities and the time there. */
export class CityPicker {
  private open = -1                    // which of the two is being chosen, -1 = none
  private hits: City[] = []
  private at = 0                       // the marked row of the list

  constructor(private readonly el: HTMLElement) {
    this.draw()
    el.addEventListener('click', e => this.onClick(e.target as HTMLElement))
    el.addEventListener('input', () => this.list())
    el.addEventListener('keydown', e => this.onKey(e))
  }

  /** Escape closes the list first, and Settings only after that. */
  escape(): boolean {
    if (this.open < 0) return false
    this.toggle(-1)
    return true
  }

  private draw(): void {
    const chosen = chosenCities()
    this.el.innerHTML = chosen.map((name, i) => {
      const label = findCities(name).find(c => c.name === name)?.label ?? '', open = this.open === i, which = PLACE[i]
      return `<div class="set-row"><div class="set-row__text"><div class="set-row__title">${which} city</div>
          <div class="set-row__desc">${i ? 'Leave it empty if one is enough.' : 'Shows its time under the clock. Handy when you work with people in another country.'}</div></div>
        <div class="set-row__ctl city-ctl">
          <button type="button" class="set-btn" data-find="${i}" aria-expanded="${open}" aria-label="${which} city: ${escapeHtml(label || 'none')}. Search a city">${icon(Search, 16)}<span>${escapeHtml(label || 'Search a city')}</span></button>
          ${label ? `<button type="button" class="city-clear" data-clear="${i}" aria-label="Remove ${escapeHtml(name)}" data-tooltip="Remove">${icon(X, 16)}</button>` : ''}
        </div></div>
        ${open ? `<div class="city-find"><div class="city-find__box">${icon(Search, 17)}<input type="text" placeholder="Type a city or a country" autocomplete="off" spellcheck="false" maxlength="60"
            role="combobox" aria-expanded="true" aria-autocomplete="list" aria-controls="city-list" aria-label="Search a city or a country" /></div>
          <div class="city-find__list" id="city-list" role="listbox" aria-label="Cities"></div></div>` : ''}`
    }).join('')
    if (this.open >= 0) this.list()
  }

  private list(): void {
    const box = this.el.querySelector<HTMLElement>('.city-find__list'), input = this.el.querySelector<HTMLInputElement>('.city-find input')
    if (!box || !input) return
    const taken = chosenCities()[1 - this.open], now = new Date()
    this.hits = findCities(input.value).filter(c => c.name !== taken)
    this.at = 0
    box.innerHTML = this.hits.map((c, i) => { const t = cityTime(c, now)
      return `<div class="city-hit" role="option" id="city-hit-${i}" data-hit="${i}" aria-selected="false"><span>${escapeHtml(c.label)}</span><small>${t.day ? `${t.day} ` : ''}${t.time}</small></div>` }).join('')
      || '<p class="city-find__none">Not in the list. Choose a bigger city with the same time.</p>'
    box.scrollTop = 0
    this.mark(0)
  }

  private mark(i: number): void {
    const rows = this.el.querySelectorAll<HTMLElement>('.city-hit')
    this.at = Math.max(0, Math.min(i, rows.length - 1))
    rows.forEach((r, n) => r.setAttribute('aria-selected', String(n === this.at)))
    rows[this.at]?.scrollIntoView({ block: 'nearest' })
    const input = this.el.querySelector('.city-find input')
    if (rows.length) input?.setAttribute('aria-activedescendant', `city-hit-${this.at}`); else input?.removeAttribute('aria-activedescendant')
  }

  private toggle(i: number): void {
    const from = this.open
    this.open = i
    this.draw()
    if (i < 0) { this.el.querySelector<HTMLElement>(`[data-find="${from}"]`)?.focus({ preventScroll: true }); return }
    this.el.querySelector<HTMLInputElement>('.city-find input')?.focus({ preventScroll: true })
    this.el.querySelector('.city-find')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }

  private save(i: number, name: string): void {
    const cities = chosenCities()
    cities[i] = name
    userPrefs.set('worldClocks', cities)
  }

  private choose(n: number): void {
    const city = this.hits[n]
    if (!city) return
    this.save(this.open, city.name)
    this.toggle(-1)
  }

  private onClick(t: HTMLElement): void {
    const find = t.closest<HTMLElement>('[data-find]'), clear = t.closest<HTMLElement>('[data-clear]'), hit = t.closest<HTMLElement>('[data-hit]')
    if (hit) this.choose(Number(hit.dataset.hit))
    else if (find) this.toggle(Number(find.dataset.find) === this.open ? -1 : Number(find.dataset.find))
    else if (clear) {
      const i = Number(clear.dataset.clear)
      this.save(i, '')
      this.open = -1
      this.draw()
      this.el.querySelector<HTMLElement>(`[data-find="${i}"]`)?.focus({ preventScroll: true })
    }
  }

  private onKey(e: KeyboardEvent): void {
    if (!(e.target as HTMLElement).matches('.city-find input') || e.isComposing) return
    const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 5, PageUp: -5 }[e.key]
    if (step) { e.preventDefault(); this.mark(this.at + step) }
    else if (e.key === 'Enter') { e.preventDefault(); this.choose(this.at) }
  }
}
