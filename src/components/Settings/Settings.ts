import { userPrefs } from '@/modules/userPrefs'
import type { Prefs, DailyPool, PinStyle, PinLook } from '@/modules/userPrefs'
import { applyDailyWallpaper } from '@/modules/dailyWallpaper'
import { authModule } from '@/modules/auth'
import { escapeHtml } from '@/utils/domHelpers'
import { icon } from '@/utils/icons'
import {
  X, Clock, UserRound, Image as ImageIcon, MousePointer2, Search, Keyboard, Sparkles, RotateCcw, Command,
  PanelLeft, LayoutGrid, CircleDot, Pin,
} from 'lucide'

/**
 * Settings — a calm, single-page panel. Every control applies instantly and is saved on this device.
 * Opened from the gear button, Ctrl + ",", or the command palette.
 */

let current: SettingsPanel | null = null

export function openSettings(): void {
  if (current) return
  current = new SettingsPanel()
  current.open()
}

class SettingsPanel {
  private readonly root: HTMLElement
  private readonly opener = document.activeElement as HTMLElement | null

  constructor() {
    this.root = document.createElement('div')
    this.root.className = 'settings'
    this.root.setAttribute('role', 'dialog')
    this.root.setAttribute('aria-modal', 'true')
    this.root.setAttribute('aria-label', 'Settings')
  }

  open(): void {
    document.body.appendChild(this.root)
    this.render()
    void this.root.offsetWidth
    this.root.classList.add('is-open')
    document.addEventListener('keydown', this.onKey, true)
  }

  close(): void {
    document.removeEventListener('keydown', this.onKey, true)
    this.root.classList.remove('is-open')
    this.root.classList.add('is-closing')
    setTimeout(() => this.root.remove(), 240)
    current = null
    this.opener?.focus?.({ preventScroll: true })
  }

  private onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close() }
    else if (e.key === 'Tab') {
      const items = [...this.root.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled])')].filter(el => el.offsetParent !== null)
      if (!items.length) return
      const first = items[0], last = items[items.length - 1]
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }
  }

  // ─── Building blocks ────────────────────────────────────────────────────────

  private row(opts: { title: string; desc: string; control: string; id?: string }): string {
    return `<div class="set-row" ${opts.id ? `data-row="${opts.id}"` : ''}>
      <div class="set-row__text"><div class="set-row__title">${opts.title}</div><div class="set-row__desc">${opts.desc}</div></div>
      <div class="set-row__ctl">${opts.control}</div>
    </div>`
  }

  private toggle(key: keyof Prefs, on: boolean, label: string): string {
    return `<button type="button" class="set-switch ${on ? 'is-on' : ''}" role="switch" aria-checked="${on}" aria-label="${escapeHtml(label)}" data-toggle="${key}"><span></span></button>`
  }

  private seg<T extends string>(key: keyof Prefs, value: T, options: Array<[T, string]>, label: string): string {
    return `<div class="set-seg" role="radiogroup" aria-label="${escapeHtml(label)}">${options.map(([v, text]) =>
      `<button type="button" role="radio" aria-checked="${v === value}" class="${v === value ? 'is-on' : ''}" data-seg="${key}" data-value="${v}">${text}</button>`).join('')}</div>`
  }

  private section(node: typeof Clock, title: string, body: string): string {
    return `<section class="set-sec"><h3 class="set-sec__title">${icon(node, 16)}<span>${title}</span></h3><div class="set-sec__body">${body}</div></section>`
  }

  // ─── Render ─────────────────────────────────────────────────────────────────

  private render(): void {
    const p = userPrefs.get()
    const acct = authModule.getUser()?.display_name?.split(' ')[0] ?? ''

    const appearance =
      this.row({ title: 'Clock format', desc: 'Show the time as 12-hour (3:45 PM) or 24-hour (15:45).',
        control: this.seg('clock24', p.clock24 ? '24' : '12', [['12', '12-hour'], ['24', '24-hour']], 'Clock format') }) +
      this.row({ title: 'Wallpaper of the day', desc: 'A new wallpaper each day, chosen for you. Your own pick stays until tomorrow.',
        control: this.toggle('dailyWallpaper', p.dailyWallpaper, 'Wallpaper of the day') }) +
      (p.dailyWallpaper ? this.row({ id: 'pool', title: 'Choose from', desc: 'Which kind of wallpaper the daily pick uses.',
        control: this.seg('dailyPool', p.dailyPool, [['all', 'Any'], ['dark', 'Dark'], ['light', 'Light']] as Array<[DailyPool, string]>, 'Wallpaper pool') }) : '')

    const greeting =
      this.row({ title: 'Show my name', desc: 'Greet you by name under the clock.', control: this.toggle('showName', p.showName, 'Show my name') }) +
      (p.showName ? this.row({ id: 'name', title: 'Name to show', desc: acct ? `Leave empty to use “${escapeHtml(acct)}” from your account.` : 'Leave empty and sign in to use your account name.',
        control: `<input class="set-input" id="set-name" type="text" maxlength="24" value="${escapeHtml(p.greetingName)}" placeholder="${escapeHtml(acct || 'Your name')}" autocomplete="off" aria-label="Name to show" />` }) : '')

    const search =
      this.row({ title: 'Engine menu', desc: 'What clicking the search-engine icon opens.',
        control: this.seg('engineMenu', p.engineMenu, [['list', 'List'], ['radial', 'Round']], 'Engine menu style') })

    const pins =
      this.row({ title: 'Pinned notes style', desc: 'How notes you pin appear on the home screen: a fan of coloured cards, or a folder whose notes pop out on hover.',
        control: this.seg('pinStyle', p.pinStyle, [['fan', 'Fan'], ['folder', 'Folder'], ['off', 'Hidden']] as Array<[PinStyle, string]>, 'Pinned notes style') }) +
      this.row({ title: 'Pinned notes look', desc: 'Bright coloured cards, or transparent frosted glass that blends into your wallpaper.',
        control: this.seg('pinLook', p.pinLook, [['color', 'Colourful'], ['glass', 'Transparent']] as Array<[PinLook, string]>, 'Pinned notes look') })

    const gestures =
      this.row({ title: 'Click the page edges', desc: 'Left edge → Notes, right edge → Tasks (top) or Timer (bottom), bottom edge → History. Keys N, T, R and H keep working when this is off.',
        control: this.toggle('edgeZones', p.edgeZones, 'Click the page edges') }) +
      this.row({ title: 'Ctrl + hover search icon', desc: 'Hold Ctrl and hover the engine icon for the round engine menu.',
        control: this.toggle('ctrlEngineMenu', p.ctrlEngineMenu, 'Ctrl and hover the search icon') }) +
      this.row({ title: 'Ctrl + hover shortcuts', desc: 'Hold Ctrl and hover your shortcuts to see your most visited and recent sites.',
        control: this.toggle('ctrlLaunchpad', p.ctrlLaunchpad, 'Ctrl and hover shortcuts') })

    const help = `
      <div class="set-actions">
        <button type="button" class="set-btn" data-act="tour">${icon(Sparkles, 16)}<span>Replay welcome tour</span></button>
        <button type="button" class="set-btn" data-act="keys">${icon(Keyboard, 16)}<span>Keyboard shortcuts</span></button>
        <button type="button" class="set-btn" data-act="palette">${icon(Command, 16)}<span>Command palette</span></button>
        <button type="button" class="set-btn set-btn--quiet" data-act="reset">${icon(RotateCcw, 16)}<span>Reset all settings</span></button>
      </div>`

    this.root.innerHTML = `
      <div class="settings__scrim"></div>
      <div class="settings__panel">
        <header class="settings__head">
          <h2>Settings</h2>
          <button type="button" class="settings__close" data-act="close" aria-label="Close settings" data-tooltip="Close  [Esc]">${icon(X, 20)}</button>
        </header>
        <div class="settings__scroll">
          ${this.section(Clock, 'Clock & wallpaper', appearance)}
          ${this.section(UserRound, 'Greeting', greeting)}
          ${this.section(Search, 'Search', search)}
          ${this.section(Pin, 'Pinned notes', pins)}
          ${this.section(MousePointer2, 'Gestures', gestures)}
          ${this.section(CircleDot, 'Help', help)}
          <p class="settings__note">${icon(PanelLeft, 14)}<span>Settings are saved on this device and apply instantly.</span></p>
        </div>
      </div>`
    this.wire()
    void ImageIcon; void LayoutGrid     // icons reserved for upcoming sections
  }

  private wire(): void {
    const r = this.root
    r.querySelector('.settings__scrim')!.addEventListener('mousedown', () => this.close())
    r.querySelector('[data-act="close"]')!.addEventListener('click', () => this.close())

    r.querySelectorAll<HTMLButtonElement>('[data-toggle]').forEach(b => b.addEventListener('click', () => {
      const key = b.dataset.toggle as keyof Prefs
      const next = !(userPrefs.get()[key] as boolean)
      userPrefs.set(key, next as never)
      if (key === 'dailyWallpaper' && next) void applyDailyWallpaper(true)
      this.rerender()
    }))

    r.querySelectorAll<HTMLButtonElement>('[data-seg]').forEach(b => b.addEventListener('click', () => {
      const key = b.dataset.seg as keyof Prefs
      const v = b.dataset.value!
      if (key === 'clock24') userPrefs.set('clock24', v === '24')
      else userPrefs.set(key, v as never)
      if (key === 'dailyPool') void applyDailyWallpaper(true)
      this.rerender()
    }))

    const name = r.querySelector<HTMLInputElement>('#set-name')
    name?.addEventListener('input', () => userPrefs.set('greetingName', name.value.trim()))

    r.querySelector('[data-act="tour"]')?.addEventListener('click', async () => {
      this.close(); const { openWelcome } = await import('@/components/Welcome/Welcome'); setTimeout(() => openWelcome(true), 260)
    })
    r.querySelector('[data-act="keys"]')?.addEventListener('click', async () => {
      this.close(); const { openShortcuts } = await import('@/components/ShortcutsModal/ShortcutsModal'); setTimeout(() => openShortcuts(), 260)
    })
    r.querySelector('[data-act="palette"]')?.addEventListener('click', async () => {
      this.close(); const { openPalette } = await import('@/components/CommandPalette/CommandPalette'); setTimeout(() => openPalette(), 260)
    })
    r.querySelector('[data-act="reset"]')?.addEventListener('click', () => {
      userPrefs.reset(); this.rerender()
    })
  }

  /** Re-draw but keep the scroll position and focus on the control that was used. */
  private rerender(): void {
    const sc = this.root.querySelector<HTMLElement>('.settings__scroll')
    const top = sc?.scrollTop ?? 0
    const focused = document.activeElement as HTMLElement | null
    const sig = focused?.dataset?.toggle ?? (focused?.dataset?.seg ? `${focused.dataset.seg}|${focused.dataset.value}` : null)
    this.render()
    const sc2 = this.root.querySelector<HTMLElement>('.settings__scroll')
    if (sc2) sc2.scrollTop = top
    if (sig) {
      const sel = sig.includes('|') ? `[data-seg="${sig.split('|')[0]}"][data-value="${sig.split('|')[1]}"]` : `[data-toggle="${sig}"]`
      this.root.querySelector<HTMLElement>(sel)?.focus({ preventScroll: true })
    }
  }
}
