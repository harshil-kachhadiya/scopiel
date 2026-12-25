import { noteColorByCode, NOTE_COLORS } from '@/modules/noteColors'
import type { NoteColor } from '@/modules/noteColors'
import type { NoteEditor, LineStyle } from './NoteEditor'
import { icon } from '@/utils/icons'
import {
  Bold, Code, Eraser, Heading1, Heading2, Heading3, Highlighter, Italic, Link as LinkIcon, List, ListOrdered, ListTodo, Palette,
  Strikethrough, TextQuote, Underline,
} from 'lucide'
import type { IconNode } from 'lucide'

const LINES: Array<[LineStyle, string, IconNode]> = [
  ['h1', 'Heading 1  [# space]', Heading1], ['h2', 'Heading 2  [## space]', Heading2], ['h3', 'Heading 3  [### space]', Heading3],
]
const TEXT: Array<[string, string, IconNode]> = [
  ['bold', 'Bold  [Ctrl + B]', Bold], ['italic', 'Italic  [Ctrl + I]', Italic], ['underline', 'Underline  [Ctrl + U]', Underline], ['strikeThrough', 'Strikethrough  [~~text~~]', Strikethrough],
]
const LISTS: Array<[LineStyle, string, IconNode]> = [
  ['ul', 'Bulleted list  [- space]', List], ['ol', 'Numbered list  [1. space]', ListOrdered], ['task', 'To-do list  [[ ] then space]', ListTodo], ['quote', 'Quote  [> space]', TextQuote],
]

/**
 * The small bar that appears above selected text, and the colour keys:
 * Alt + letter colours the selected text, Alt + Shift + letter highlights it. With nothing selected, holding the keys
 * colours whatever is selected next, until they are let go.
 */
export class FormatBar {
  readonly el = document.createElement('div')
  readonly paintBadge = document.createElement('div')
  private readonly pop = document.createElement('div')
  private armed: { color: NoteColor; mark: boolean } | null = null
  private selected: Range | null = null            // the browser forgets the selection while you type a link address

  /** `host` is what the bar is placed in; it stays inside it. */
  constructor(private readonly editor: NoteEditor, private readonly host: HTMLElement, private readonly signal: AbortSignal) {
    const button = (attr: string, label: string, node: IconNode, extra = ''): string => {
      const [name] = label.split('  [')
      return `<button type="button" class="note-tool" ${attr} aria-label="${name}" data-tooltip="${label}">${icon(node, 16)}${extra}</button>`
    }
    const line = '<span class="note-card__divider" aria-hidden="true"></span>'
    this.el.className = 'note-bar'
    this.el.hidden = true
    this.el.setAttribute('role', 'toolbar')
    this.el.setAttribute('aria-label', 'Format the selected text')
    this.el.innerHTML = [
      ...TEXT.map(([cmd, label, node]) => button(`data-cmd="${cmd}"`, label, node)),
      button('data-act="code"', 'Code  [Ctrl + E]', Code), button('data-act="link"', 'Link', LinkIcon), line,
      button('data-pop="color"', 'Text colour  [Alt + letter]', Palette, '<i class="note-tool__bar note-tool__bar--color"></i>'),
      button('data-pop="mark"', 'Highlight  [Alt + Shift + letter]', Highlighter, '<i class="note-tool__bar note-tool__bar--mark"></i>'), line,
      ...LINES.map(([style, label, node]) => button(`data-line="${style}"`, label, node)), line,
      ...LISTS.map(([style, label, node]) => button(`data-line="${style}"`, label, node)), line,
      button('data-act="clear"', 'Clear formatting  [Alt + X]', Eraser),
    ].join('')
    this.pop.className = 'note-pop'
    this.pop.hidden = true
    this.el.append(this.pop)
    this.paintBadge.className = 'note-paint'
    this.paintBadge.hidden = true
    this.wire()
  }

  private wire(): void {
    const { editor, el, signal } = this, page = editor.page
    // The bar must not take the selection away from the text
    el.addEventListener('mousedown', e => { if (!(e.target as HTMLElement).closest('input')) e.preventDefault() })
    el.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('.note-tool')
      if (!b) return
      const { cmd, act, line, pop } = b.dataset
      if (cmd) editor.command(cmd)
      else if (line) editor.setStyle(line as LineStyle)
      else if (act === 'code') editor.toggleCode()
      else if (act === 'clear') editor.clear()
      else { this.openPop((pop ?? 'link') as 'color' | 'mark' | 'link', b); return }
      this.closePop()
      this.update()
    })
    this.pop.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); this.closePop(); this.restore() } })

    let waiting = 0
    document.addEventListener('selectionchange', () => { cancelAnimationFrame(waiting); waiting = requestAnimationFrame(() => this.update()) }, { signal })
    page.addEventListener('scroll', () => this.place(), { signal, passive: true })
    window.addEventListener('resize', () => this.place(), { signal })
    document.addEventListener('mousedown', e => { if (!el.contains(e.target as Node)) this.closePop() }, { signal })

    document.addEventListener('keydown', e => this.onAltKey(e), { signal, capture: true })
    const paintSelected = (): void => { if (this.armed) this.paint(this.armed.color, this.armed.mark) }
    document.addEventListener('mouseup', () => { if (this.armed) setTimeout(paintSelected, 0) }, { signal })
    page.addEventListener('keyup', e => {
      if (this.armed && e.shiftKey && /Arrow|Home|End/.test(e.key)) paintSelected()
      if (e.key === 'Alt' || (this.armed && e.code === this.armed.color.code)) this.arm(null)
    })
    page.addEventListener('blur', () => this.arm(null))
    window.addEventListener('blur', () => this.arm(null), { signal })
  }

  // ─── Showing the bar ───────────────────────────────────────────────────────

  private update(): void {
    if (!this.pop.hidden) return                        // choosing a colour or typing a link
    const r = this.editor.range()
    const show = !!r && !r.collapsed && !!r.toString().trim()
    this.el.hidden = !show
    if (!show) return
    const style = this.editor.styleAtCaret()
    this.el.querySelectorAll<HTMLElement>('[data-line]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.line === style)))
    this.el.querySelectorAll<HTMLElement>('[data-cmd]').forEach(b => b.setAttribute('aria-pressed', String(document.queryCommandState(b.dataset.cmd!))))
    this.place()
  }

  private place(): void {
    if (this.el.hidden) return
    const r = this.editor.range() ?? this.selected
    if (!r) return
    const text = r.getBoundingClientRect(), box = this.host.getBoundingClientRect(), page = this.editor.page.getBoundingClientRect()
    const { offsetWidth: w, offsetHeight: h } = this.el
    const above = text.top - h - 8
    const top = above >= page.top - 4 ? above : Math.min(text.bottom + 8, page.bottom - h - 8)
    this.el.style.left = `${Math.max(8, Math.min(text.left + text.width / 2 - w / 2, box.right - w - 8) - box.left)}px`
    this.el.style.top = `${Math.max(page.top, top) - box.top}px`
    this.el.classList.toggle('note-bar--low', window.innerHeight - top < 280)       // the colours then open upwards
  }

  // ─── Colours and links ─────────────────────────────────────────────────────

  private closePop(): void { this.pop.hidden = true; this.pop.replaceChildren(); this.pop.dataset.kind = '' }

  private restore(): void {
    this.editor.page.focus({ preventScroll: true })
    if (this.selected) { const s = window.getSelection()!; s.removeAllRanges(); s.addRange(this.selected) }
  }

  private openPop(kind: 'color' | 'mark' | 'link', button: HTMLElement): void {
    if (this.pop.dataset.kind === kind) { this.closePop(); return }
    this.selected = this.editor.range()?.cloneRange() ?? this.selected
    const { pop } = this
    pop.dataset.kind = kind
    if (kind === 'link') {
      const inside = this.selected?.startContainer.parentElement?.closest('a')
      pop.innerHTML = `
        <div class="note-pop__title">Link</div>
        <form class="note-pop__form" novalidate>
          <input class="input" type="url" placeholder="https://example.com" autocomplete="off" aria-label="Web address" />
          <button class="btn btn--primary" type="submit">${inside ? 'Change' : 'Add'}</button>
        </form>
        ${inside ? '<div class="note-pop__row"><button type="button" class="note-pop__btn">Remove link</button></div>' : ''}`
      const field = pop.querySelector('input')!
      field.value = inside?.getAttribute('href') ?? ''
      pop.querySelector('form')!.addEventListener('submit', e => {
        e.preventDefault()
        const typed = field.value.trim()
        const url = /^(https?:\/\/|mailto:)/i.test(typed) ? typed : /^[^\s/:@]+\.[^\s/:]{2,}/.test(typed) ? `https://${typed}` : ''       // "example.com" is fine too
        if (!url) { field.setCustomValidity('Type a web address, for example https://example.com'); field.reportValidity(); field.addEventListener('input', () => field.setCustomValidity(''), { once: true }); return }
        this.closePop(); this.restore(); this.editor.setLink(url); this.update()
      })
      pop.querySelector('.note-pop__btn')?.addEventListener('click', () => {
        this.closePop(); this.restore()
        if (inside) { const s = window.getSelection()!; s.selectAllChildren(inside); this.editor.command('unlink') }
      })
    } else {
      const keys = kind === 'color' ? 'Alt + ' : 'Alt + Shift + '
      pop.innerHTML = `
        <div class="note-pop__title">${kind === 'color' ? 'Text colour' : 'Highlight'}</div>
        <div class="note-pop__grid">
          ${NOTE_COLORS.map(c => `<button type="button" class="note-swatch" data-c="${c.code}" style="--sw:${kind === 'color' ? c.text : c.mark}" aria-label="${c.name}" data-tooltip="${c.name}  [${keys}${c.key}]"></button>`).join('')}
        </div>
        <div class="note-pop__row">
          <button type="button" class="note-pop__btn">${kind === 'color' ? 'Normal colour' : 'No highlight'}</button>
          <label class="note-pop__custom"><input type="color" value="${kind === 'color' ? '#3b82f6' : '#fef08a'}" aria-label="Pick any colour" /><span>Other</span></label>
        </div>`
      const apply = (run: () => void): void => { this.closePop(); this.restore(); run(); this.update() }
      pop.querySelectorAll<HTMLElement>('[data-c]').forEach(b => b.addEventListener('click', () => apply(() => this.paint(noteColorByCode(b.dataset.c!)!, kind === 'mark'))))
      pop.querySelector('.note-pop__btn')!.addEventListener('click', () => apply(() => this.unpaint(kind === 'mark')))
      const custom = pop.querySelector('input')!
      custom.addEventListener('change', () => apply(() => this.color(kind === 'mark' ? 'backgroundColor' : 'color', custom.value)))
    }
    pop.hidden = false
    const bar = this.el.getBoundingClientRect(), at = button.getBoundingClientRect()
    pop.style.left = `${Math.max(0, Math.min(at.left - bar.left, bar.width - pop.offsetWidth))}px`
    pop.querySelector<HTMLElement>('input[type="url"]')?.focus()
  }

  // ─── Painting ──────────────────────────────────────────────────────────────

  private color(prop: 'color' | 'backgroundColor', value: string): void {
    this.editor.command(prop === 'color' ? 'foreColor' : 'hiliteColor', value, true)
    // Links and code have a colour of their own, so one that is only set around them would not show
    const s = window.getSelection()
    if (!s?.rangeCount) return
    for (const e of this.editor.page.querySelectorAll<HTMLElement>('a, code')) if (s.containsNode(e, true) && [...e.childNodes].every(n => s.containsNode(n, true) && s.toString().includes(e.textContent!))) e.style[prop] = value
  }

  private paint(c: NoteColor, mark: boolean): boolean {
    const r = this.editor.range()
    if (!r || r.collapsed) return false
    if (mark) { this.color('backgroundColor', c.mark); this.color('color', c.onMark) } else this.color('color', c.text)
    this.el.style.setProperty(mark ? '--last-mark' : '--last-color', mark ? c.mark : c.text)
    return true
  }

  /** Back to the normal colour, or without highlight (whose text colour goes with it). */
  private unpaint(mark: boolean): void {
    const r = this.editor.range()
    if (!r || r.collapsed) return
    this.editor.edit(() => {
      document.execCommand('styleWithCSS', false, 'true')
      if (mark) document.execCommand('hiliteColor', false, 'transparent')
      document.execCommand('foreColor', false, getComputedStyle(this.editor.page).color)
      const now = this.editor.range()
      if (now) for (const e of this.editor.page.querySelectorAll<HTMLElement>('a[style], code[style]')) if (now.intersectsNode(e)) { e.style.color = ''; if (mark) e.style.backgroundColor = '' }
    })
  }

  private arm(a: typeof this.armed): void {
    this.armed = a
    this.paintBadge.hidden = !a
    if (a) this.paintBadge.innerHTML = `<i style="background:${a.mark ? a.color.mark : a.color.text}"></i>${a.mark ? 'Highlight' : 'Text'} ${a.color.name.toLowerCase()}: select text`
  }

  private onAltKey(e: KeyboardEvent): void {
    const altGr = e.ctrlKey && e.altKey && e.getModifierState?.('AltGraph')       // Right Alt on many layouts
    if (!e.altKey || e.metaKey || (e.ctrlKey && !altGr) || !this.editor.range()) return
    // `code` is the physical key; fall back to the typed letter if the system leaves it empty (remote desktop, some input methods)
    const code = e.code && e.code !== 'Unidentified' ? e.code : (/^[a-z]$/i.test(e.key) ? `Key${e.key.toUpperCase()}` : e.key === '0' ? 'Digit0' : '')
    const color = noteColorByCode(code)
    if (code === 'KeyX' && !e.shiftKey) { this.withAll(() => this.editor.clear()) }
    else if (code === 'Digit0') this.unpaint(true)
    else if (color) { if (!this.paint(color, e.shiftKey)) this.arm({ color, mark: e.shiftKey }) }
    else return
    e.preventDefault()                                    // never type a special character or open a browser menu
  }

  /** Alt + X with nothing selected is for the whole note. */
  private withAll(run: () => void): void {
    const r = this.editor.range()
    const all = !!r?.collapsed
    if (all) window.getSelection()!.selectAllChildren(this.editor.page)
    run()
    if (all) window.getSelection()!.collapseToEnd()
  }
}
