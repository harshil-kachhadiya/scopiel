import { markdownToHtml, editorToMarkdown, pastedToMarkdown, countWords } from '@/utils/markdown'
import { linkify, openLinksInNewTab } from '@/utils/autolink'
import { toastManager } from '@/utils/ToastManager'
import { MAX_NOTE_CHARS } from '@/modules/notes'

/**
 * The page of a note: always formatted, always editable. Markdown signs work while you type
 * ("# " makes a heading, "- " a list, "[ ] " a to-do, **bold** ...).
 *
 * Inside the page every line is a block: div, h1-h6, li, pre or a table cell. Changes are made on these directly,
 * so undo is done here too (the browser only knows how to undo its own changes).
 */

const LINE   = 'div, p, h1, h2, h3, h4, h5, h6, li, pre, td, th'
const BLOCKS = /^(DIV|P|H[1-6]|UL|OL|LI|BLOCKQUOTE|PRE|HR|TABLE)$/
const OWN_TYPE = 'text/x-scopiel-note'                    // copied from a note: pasted into another one with nothing lost
const CLOSED   = /^(HR|TABLE|PRE|BLOCKQUOTE)$/            // blocks you cannot get out of at the end of a note without a line below them

type Path = number[]
interface Snapshot { nodes: Node[]; from: Path | null; to: Path | null }
export type LineStyle = 'text' | 'h1' | 'h2' | 'h3' | 'ul' | 'ol' | 'task' | 'quote' | 'code'

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, ...children: Array<Node | string>): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag); e.append(...children); return e
}
const emptyLine = (): HTMLElement => el('div', el('br'))
const isList  = (n: Node | null | undefined): n is HTMLUListElement | HTMLOListElement => n instanceof HTMLElement && /^[UO]L$/.test(n.tagName)
const isBlock = (n: Node): n is HTMLElement => n instanceof HTMLElement && BLOCKS.test(n.tagName)
const words = (n: Node | null): string => (n?.textContent ?? '').replace(/\u200b/g, '')
const isEmpty = (line: HTMLElement): boolean => !words(line).trim() && !line.querySelector('img, hr, table')

export class NoteEditor {
  readonly page = el('div')
  words = 0
  private undoStack: Snapshot[] = []
  private redoStack: Snapshot[] = []
  private lastTyped = 0                 // typing in one go is one undo step
  private groupStart = 0
  private pasteAsText = false
  private dragging = false
  private counting: ReturnType<typeof setTimeout> | undefined

  constructor(markdown: string, private readonly maxWords: () => number, private readonly onChange: () => void, private readonly onCount: () => void) {
    const p = this.page
    p.className = 'note-page'
    p.contentEditable = 'true'
    p.spellcheck = true
    p.setAttribute('role', 'textbox')
    p.setAttribute('aria-multiline', 'true')
    p.setAttribute('aria-label', 'Note text')
    this.load(markdown)

    openLinksInNewTab(p)
    p.addEventListener('keydown', e => this.onKeydown(e))
    p.addEventListener('beforeinput', e => this.onBeforeInput(e))
    p.addEventListener('input', e => this.onInput(e as InputEvent))
    p.addEventListener('copy', e => this.onCopy(e))
    p.addEventListener('cut', e => { if (this.onCopy(e)) this.edit(() => this.deleteSelection()) })
    p.addEventListener('paste', e => { e.preventDefault(); if (e.clipboardData) void this.insertData(e.clipboardData, this.pasteAsText) })
    p.addEventListener('dragstart', () => { this.dragging = true })
    p.addEventListener('dragend', () => { this.dragging = false })
    p.addEventListener('drop', e => this.onDrop(e))
    p.addEventListener('mousedown', e => {
      const li = (e.target as HTMLElement).closest<HTMLElement>('li[data-task]')
      if (!li || e.button !== 0 || e.clientX >= li.getBoundingClientRect().left) return       // the box is drawn left of the text
      e.preventDefault()
      this.edit(() => { li.dataset.task = li.dataset.task === 'done' ? 'open' : 'done' })
    })
    p.addEventListener('blur', () => { if (linkify(p, false)) this.changed() })
  }

  /** Shows this text, also when a newer copy arrives from another device. */
  load(markdown: string): void {
    this.page.innerHTML = markdownToHtml(markdown)
    linkify(this.page, false)
    this.undoStack = []; this.redoStack = []
    this.tidy()
    this.count()
  }

  getMarkdown(): string { return editorToMarkdown(this.page) }

  focus(): void {
    this.page.focus({ preventScroll: true })
    const first = this.page.querySelector<HTMLElement>(LINE)
    if (first && !this.range()) this.caretTo(first, 0)
  }

  // ─── Undo ──────────────────────────────────────────────────────────────────

  private pathOf(node: Node, offset: number): Path {
    const path = [offset]
    for (let n: Node | null = node; n && n !== this.page; n = n.parentNode) path.unshift([...n.parentNode!.childNodes].indexOf(n as ChildNode))
    return path
  }

  private at(path: Path): [Node, number] {
    let n: Node = this.page
    for (const i of path.slice(0, -1)) { if (!n.childNodes[i]) break; n = n.childNodes[i] }
    return [n, Math.min(path[path.length - 1], n instanceof Text ? n.length : n.childNodes.length)]
  }

  private snapshot(): Snapshot {
    const r = this.range()
    return {
      nodes: [...this.page.childNodes].map(n => n.cloneNode(true)),
      from: r && this.pathOf(r.startContainer, r.startOffset), to: r && this.pathOf(r.endContainer, r.endOffset),
    }
  }

  /** Remembers how the note looks now, before it is changed. */
  private remember(typing = false): void {
    const now = performance.now()
    const sameGo = typing && now - this.lastTyped < 1000 && now - this.groupStart < 4000 && !this.redoStack.length
    this.lastTyped = typing ? now : 0
    if (sameGo) return
    this.groupStart = now
    this.redoStack = []
    this.undoStack.push(this.snapshot())
    const keep = Math.max(20, Math.min(200, Math.round(200_000 / (this.page.getElementsByTagName('*').length + 1))))      // long notes: fewer steps
    if (this.undoStack.length > keep) this.undoStack.shift()
  }

  private step(from: Snapshot[], to: Snapshot[]): void {
    const s = from.pop()
    if (!s) return
    to.push(this.snapshot())
    this.lastTyped = 0
    this.page.replaceChildren(...s.nodes)
    if (s.from && s.to) this.select(this.at(s.from), this.at(s.to))
    this.changed()
  }
  undo(): void { this.step(this.undoStack, this.redoStack) }
  redo(): void { this.step(this.redoStack, this.undoStack) }

  /** Runs a change that can be undone. */
  edit(change: () => void): void {
    this.remember()
    change()
    this.tidy()
    this.changed()
  }

  /** One of the browser's own commands (bold, colour...). `css`: write it as a style instead of a tag. */
  command(name: string, value?: string, css = false): void {
    this.edit(() => { document.execCommand('styleWithCSS', false, String(css)); document.execCommand(name, false, value) })
  }

  // ─── Caret and lines ───────────────────────────────────────────────────────

  /** What is selected in this note, or where the caret is. */
  range(): Range | null {
    const s = window.getSelection()
    return s?.rangeCount && this.page.contains(s.anchorNode) && this.page.contains(s.focusNode) ? s.getRangeAt(0) : null
  }

  private select([a, i]: [Node, number], [b, j]: [Node, number]): void {
    const r = document.createRange()
    r.setStart(a, i); r.setEnd(b, j)
    const s = window.getSelection()!
    s.removeAllRanges(); s.addRange(r)
  }
  private caretTo(node: Node, offset: number): void { this.select([node, offset], [node, offset]) }
  private caretToEnd(line: Node): void {
    const last = line.lastChild
    if (last instanceof Text) this.caretTo(last, last.length)
    else this.caretTo(line, last instanceof HTMLBRElement ? line.childNodes.length - 1 : line.childNodes.length)
  }

  /** The line the caret is in. */
  private line(): HTMLElement | null {
    const r = this.range()
    if (!r) return null
    if (r.startContainer === this.page) {
      this.tidy()
      const child = this.page.childNodes[Math.min(r.startOffset, this.page.childNodes.length - 1)] as HTMLElement
      return child.matches(LINE) ? child : child.querySelector<HTMLElement>(LINE)
    }
    const n = r.startContainer
    return (n instanceof HTMLElement ? n : n.parentElement)!.closest<HTMLElement>(LINE)
  }

  /** The part of a line in front of the caret, or null when something is selected. */
  private before(line: HTMLElement): string | null {
    const r = this.range()
    if (!r?.collapsed) return null
    const b = document.createRange()
    b.setStart(line, 0); b.setEnd(r.startContainer, r.startOffset)
    return b.cloneContents().querySelector('img, br, hr') ? null : b.toString().replace(/\u200b/g, '')
  }

  /** The lines the selection touches. */
  lines(): HTMLElement[] {
    const r = this.range()
    if (!r) return []
    const all = [...this.page.querySelectorAll<HTMLElement>(LINE)].filter(l => {
      if (l.matches('div, p') && [...l.children].some(isBlock)) return false                       // only holds other lines
      const own = document.createRange()
      own.setStart(l, 0)
      const nested = [...l.childNodes].find(isBlock)
      if (nested) own.setEndBefore(nested); else own.setEnd(l, l.childNodes.length)                 // of a list item: its text, not the list inside it
      return r.compareBoundaryPoints(Range.END_TO_START, own) <= 0 && r.compareBoundaryPoints(Range.START_TO_END, own) >= 0
    })
    if (all.length > 1 && !r.collapsed) {                                                            // a line of which nothing but its start is touched does not count
      const last = document.createRange(); last.setStart(all[all.length - 1], 0); last.setEnd(r.endContainer, r.endOffset)
      if (!last.toString() && !isEmpty(all[all.length - 1])) all.pop()
    }
    return all
  }

  /** How the line at the caret is formatted, for the format bar. */
  styleAtCaret(): LineStyle {
    const line = this.line()
    if (!line) return 'text'
    if (/^H[1-3]$/.test(line.tagName)) return line.tagName.toLowerCase() as LineStyle
    if (line.tagName === 'PRE') return 'code'
    if (line.tagName === 'LI') return line.dataset.task ? 'task' : line.parentElement!.tagName.toLowerCase() as LineStyle
    return line.closest('blockquote') ? 'quote' : 'text'
  }

  /** Moving a block takes the caret with it. */
  private keepCaret(move: () => void): void {
    const r = this.range()
    const [a, i, b, j] = r ? [r.startContainer, r.startOffset, r.endContainer, r.endOffset] : [null, 0, null, 0]
    move()
    if (a && b && this.page.contains(a) && this.page.contains(b)) this.select([a, i], [b, j])
  }

  // ─── Changing lines ────────────────────────────────────────────────────────

  private swap(line: HTMLElement, tag: 'div' | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6'): HTMLElement {
    if (line.tagName.toLowerCase() === tag) return line
    const next = el(tag, ...line.childNodes)
    if (line.style.textAlign) next.style.textAlign = line.style.textAlign
    if (!next.childNodes.length) next.append(el('br'))
    line.replaceWith(next)
    return next
  }

  /** Takes a line out of its list, quote or code block, or turns a heading back into text. Returns the plain line(s). */
  private toPlain(line: HTMLElement): HTMLElement[] {
    if (/^T[DH]$/.test(line.tagName)) return []
    if (line.tagName === 'PRE') {
      const plain = words(line).replace(/\n$/, '').split('\n').map(t => (t ? el('div', t) : emptyLine()))
      line.replaceWith(...plain)
      return plain
    }
    if (line.tagName === 'LI') return [this.outOfList(line)]
    const quote = line.closest('blockquote')
    if (quote && this.page.contains(quote)) {
      let inner: HTMLElement = line
      while (inner.parentElement !== quote) inner = inner.parentElement!
      this.splitAround(quote, inner)
    }
    return [this.swap(line, 'div')]
  }

  /** Lifts `child` out of `box`; what followed it goes into a second box of the same kind. */
  private splitAround(box: HTMLElement, child: HTMLElement): void {
    const rest: ChildNode[] = []
    for (let n = child.nextSibling; n; n = n.nextSibling) rest.push(n)
    box.after(child)
    if (rest.length) { const second = box.cloneNode(false) as HTMLElement; second.append(...rest); child.after(second) }
    if (!box.childNodes.length) box.remove()
  }

  private outOfList(li: HTMLElement): HTMLElement {
    while (this.outdent(li));                                                                        // to the outermost list first
    const list = li.parentElement!
    const index = [...list.children].indexOf(li)
    this.splitAround(list, li)
    const second = li.nextElementSibling
    if (list.tagName === 'OL' && isList(second)) second.setAttribute('start', String(Number(list.getAttribute('start') ?? 1) + index))
    const nested = [...li.childNodes].filter(isBlock)
    const line = el('div', ...[...li.childNodes].filter(n => !isBlock(n)))
    if (!line.childNodes.length) line.append(el('br'))
    li.replaceWith(line, ...nested)
    return line
  }

  /** Turns a plain line into a list item, joining the list right above or below it. */
  private intoList(line: HTMLElement, tag: 'ul' | 'ol', task = false, start = 1): HTMLElement {
    const li = el('li', ...line.childNodes)
    if (!li.childNodes.length) li.append(el('br'))
    if (task) li.dataset.task = 'open'
    const [above, below] = [line.previousElementSibling, line.nextElementSibling]
    const same = (n: Element | null): n is HTMLElement => !!n && n.tagName.toLowerCase() === tag
    if (same(above) && (start === 1 || start === Number(above.getAttribute('start') ?? 1) + above.children.length)) {
      above.append(li); line.remove()
      if (same(below) && !below.hasAttribute('start')) { above.append(...below.children); below.remove() }
    } else if (same(below) && !below.hasAttribute('start')) { below.prepend(li); line.remove() }
    else {
      const list = el(tag, li)
      if (start !== 1) list.setAttribute('start', String(start))
      line.replaceWith(list)
    }
    return li
  }

  private indent(li: HTMLElement): boolean {
    const above = li.previousElementSibling as HTMLElement | null
    if (above?.tagName !== 'LI') return false
    const tag = li.parentElement!.tagName.toLowerCase() as 'ul' | 'ol'
    const last = above.lastElementChild
    const list = isList(last) && last.tagName.toLowerCase() === tag ? last : above.appendChild(el(tag))
    list.append(li)
    return true
  }

  /** One level up. False if it is on the outermost level already. */
  private outdent(li: HTMLElement): boolean {
    const list = li.parentElement!, parent = list.parentElement!
    if (parent.tagName !== 'LI') return false
    const rest: Element[] = []
    for (let n = li.nextElementSibling; n; n = n.nextElementSibling) rest.push(n)
    if (rest.length) {                                                                               // items below it stay below it
      const own = li.lastElementChild
      const below = isList(own) && own.tagName === list.tagName ? own : li.appendChild(el(list.tagName.toLowerCase() as 'ul' | 'ol'))
      below.append(...rest)
    }
    parent.after(li)
    if (!list.children.length) list.remove()
    return true
  }

  /** The format bar's line styles. Choosing the one a line already has turns it back into text. */
  setStyle(style: LineStyle): void {
    const was = this.styleAtCaret()
    const to = was === style ? 'text' : style
    this.edit(() => this.keepCaret(() => {
      const lines = this.lines()
      if (to === 'task' || to === 'ul' || to === 'ol') {
        for (const l of lines) {
          if (l.tagName === 'LI') {                                                                  // from one kind of list to another
            if (to === 'task') l.dataset.task ??= 'open'; else delete l.dataset.task
            const list = l.parentElement!, tag = to === 'ol' ? 'ol' : 'ul'
            if (list.tagName.toLowerCase() !== tag) list.replaceWith(el(tag, ...list.childNodes))
          } else for (const p of l.closest('blockquote') ? [this.swap(l, 'div')] : this.toPlain(l)) this.intoList(p, to === 'ol' ? 'ol' : 'ul', to === 'task')
        }
        return
      }
      if (to === 'code') {
        const text = lines.map(l => words(l)).join('\n')
        const pre = this.codeBlock(text)
        const plain = lines.flatMap(l => this.toPlain(l))
        if (!plain.length) return
        plain[0].before(pre)
        plain.forEach(p => p.remove())
        this.caretToEnd(pre)
        return
      }
      if (to === 'quote') {
        const quote = el('blockquote')
        for (const p of lines.flatMap(l => this.toPlain(l))) { if (!quote.isConnected) p.before(quote); quote.append(p) }
        return
      }
      for (const l of lines) {
        if (to !== 'text' && !/^(LI|PRE|T[DH])$/.test(l.tagName)) this.swap(l, to)                   // a heading may stay in its quote
        else for (const p of this.toPlain(l)) if (to !== 'text') this.swap(p, to)
      }
    }))
  }

  /** Takes all formatting off the selected text. */
  clear(): void {
    this.edit(() => {
      document.execCommand('styleWithCSS', false, 'false')
      document.execCommand('removeFormat')
      const r = this.range()
      if (r) this.keepCaret(() => {
        for (const e of this.page.querySelectorAll('span, font, b, strong, i, em, u, s, strike, mark, code, sub, sup')) if (r.intersectsNode(e)) e.replaceWith(...e.childNodes)
        for (const l of this.lines()) if (!/^(LI|PRE|T[DH])$/.test(l.tagName)) { this.swap(l, 'div').style.removeProperty('text-align') }
      })
    })
  }

  private codeBlock(text: string, lang = ''): HTMLElement {
    const pre = el('pre')
    if (lang) pre.dataset.lang = lang
    if (text) pre.textContent = text + (text.endsWith('\n') ? '\n' : ''); else pre.append(el('br'))
    return pre
  }

  toggleTask(): void {
    const li = this.line()?.closest<HTMLElement>('li')
    if (li) this.edit(() => { li.dataset.task = li.dataset.task === 'open' ? 'done' : 'open' })
  }

  toggleCode(): void {
    const r = this.range(), line = this.line()
    if (!r || r.collapsed || !line || line.tagName === 'PRE' || this.lines().length > 1) return
    this.edit(() => {
      const inside = (r.commonAncestorContainer instanceof HTMLElement ? r.commonAncestorContainer : r.commonAncestorContainer.parentElement)!.closest('code')
      if (inside) { const kids = [...inside.childNodes]; inside.replaceWith(...kids); this.select([kids[0], 0], [kids[kids.length - 1], kids[kids.length - 1].textContent!.length]); return }
      const code = el('code', r.toString())
      r.deleteContents(); r.insertNode(code)
      this.select([code, 0], [code, 1])
    })
  }

  setLink(url: string): void {
    const r = this.range()
    if (!r) return
    if (r.collapsed) this.edit(() => { const a = el('a', url); a.href = url; r.insertNode(a); this.leave(a) })
    else this.command('createLink', url)
    linkify(this.page)                       // makes it open in a new tab
  }

  /** Puts the caret behind a piece of formatted text, so what you type next is plain again. */
  private leave(piece: HTMLElement): void {
    const next = piece.nextSibling
    const text = next instanceof Text ? next : document.createTextNode('')
    if (!next || text !== next) piece.after(text)
    text.insertData(0, '\u200b')             // an invisible sign: without one the browser puts the caret back inside
    this.caretTo(text, 1)
  }

  // ─── Keys ──────────────────────────────────────────────────────────────────

  private onKeydown(e: KeyboardEvent): void {
    this.pasteAsText = e.shiftKey            // Ctrl+Shift+V pastes just the text
    if (e.isComposing) return
    const mod = (e.ctrlKey || e.metaKey) && !e.altKey, key = e.key.toLowerCase()
    let done = true
    if (mod && key === 'z') { if (e.shiftKey) this.redo(); else this.undo() }
    else if (mod && key === 'y') this.redo()
    else if (mod && key === 'e') this.toggleCode()
    else if (mod && e.key === 'Enter') this.toggleTask()
    else if (mod || e.altKey) done = false
    else if (e.key === 'Enter') done = this.onEnter(e.shiftKey)
    else if (e.key === 'Tab') done = this.onTab(e.shiftKey)
    else if (e.key === 'Backspace') done = this.onBackspace()
    else done = false
    if (done) e.preventDefault()
  }

  /** Returns true if it did something else than the browser's own Enter. */
  private onEnter(shift: boolean): boolean {
    const line = this.line()
    if (!line) return false
    if (this.oneWordTooMany('\n')) return true
    const cell = /^T[DH]$/.test(line.tagName)

    if (line.tagName === 'PRE') {
      const text = words(line), end = this.before(line)
      const atEnd = end !== null && end.length >= text.replace(/\n$/, '').length
      if (!shift && atEnd && /\n\n\n$/.test(text)) {                                                  // two empty lines at the end: done with the code
        this.edit(() => {
          const rest = text.replace(/\n+$/, '')
          line.replaceChildren(rest || el('br'))
          const next = emptyLine(); line.after(next); this.caretTo(next, 0)
        })
      } else this.edit(() => {
        this.deleteSelection()
        const r = this.range()!, t = document.createTextNode('\n')
        r.insertNode(t); r.setStartAfter(t); r.collapse(true)
        line.querySelectorAll('br').forEach(b => b.remove())
        const offset = this.offsetIn(line)
        line.textContent = words(line) + (atEnd && !/\n$/.test(text) ? '\n' : '')                     // the browser only shows an empty last line if another one follows
        this.caretTo(line.firstChild!, offset)
      })
      return true
    }
    if (cell) { this.edit(() => { this.deleteSelection(); this.lineBreak() }); return true }
    if (shift) return false

    const before = this.before(line)
    if (before === null || before.trim() !== words(line).trim()) return false                          // the shortcuts below are for a finished line
    const text = before.trim()
    const plain = /^(DIV|P)$/.test(line.tagName)
    const fence = plain && /^(?:```|~~~)([\w+#.-]*)$/.exec(text)
    if (fence) { this.edit(() => { const pre = this.codeBlock('', fence[1]); line.replaceWith(pre); this.caretTo(pre, 0) }); return true }
    if (plain && /^(-{3,}|\*{3,}|_{3,})$/.test(text)) {
      this.edit(() => { const next = emptyLine(); line.replaceWith(el('hr'), next); this.caretTo(next, 0) })
      return true
    }
    if (plain && /^\|?( *:?-+:? *\|)+ *(:?-+:? *)?$/.test(text)) {
      const head = line.previousElementSibling as HTMLElement | null
      const cells = (t: string): string[] => t.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim())
      const names = head && /^(DIV|P)$/.test(head.tagName) && words(head).includes('|') ? cells(words(head)) : []
      if (head && names.length > 1 && names.length === cells(text).length) {
        this.edit(() => {
          const row = (tag: 'th' | 'td', t: string[]): HTMLElement => el('tr', ...t.map(c => el(tag, c || el('br'))))
          const first = row('td', names.map(() => ''))
          head.remove(); line.replaceWith(el('table', el('tbody', row('th', names), first)))
          this.caretTo(first.firstChild!, 0)
        })
        return true
      }
    }
    if (!text && !line.querySelector('img')) {                                                         // Enter on an empty line leaves a quote or list
      if (line.tagName === 'LI') { this.edit(() => { if (!this.outdent(line)) this.caretTo(this.outOfList(line), 0); else this.caretTo(line, 0) }); return true }
      if (line.closest('blockquote')) { this.edit(() => { const [p] = this.toPlain(line); if (p) this.caretTo(p, 0) }); return true }
    }
    return false
  }

  private offsetIn(line: HTMLElement): number {
    const r = this.range()!, b = document.createRange()
    b.setStart(line, 0); b.setEnd(r.startContainer, r.startOffset)
    return b.toString().length
  }

  private lineBreak(): void {
    const r = this.range()!, br = el('br')
    r.insertNode(br)
    const cell = br.parentElement!
    if (!br.nextSibling || (br.nextSibling instanceof Text && !br.nextSibling.length && !br.nextSibling.nextSibling)) cell.append(el('br'))
    this.caretTo(cell, [...cell.childNodes].indexOf(br) + 1)
  }

  private onTab(back: boolean): boolean {
    const line = this.line()
    if (!line) return false
    const cell = line.closest<HTMLTableCellElement>('td, th')
    if (cell) {
      const cells = [...cell.closest('table')!.querySelectorAll<HTMLElement>('td, th')]
      const next = cells[cells.indexOf(cell) + (back ? -1 : 1)]
      if (next) this.caretToEnd(next)
      else if (!back) this.edit(() => {
        const row = cell.parentElement as HTMLTableRowElement
        const added = el('tr', ...[...row.cells].map(() => el('td', el('br'))))
        row.after(added); this.caretTo(added.firstChild!, 0)
      })
      return true
    }
    if (line.tagName === 'PRE') { if (!back) this.edit(() => { document.execCommand('insertText', false, '  ') }); return true }
    if (!line.closest('li')) return false                                                              // Tab leaves the note, as everywhere else
    const items = this.lines().map(l => l.closest<HTMLElement>('li')).filter((l, i, all): l is HTMLElement => !!l && all.indexOf(l) === i)
    const outer = items.filter(l => !items.some(o => o !== l && o.contains(l)))                         // items inside these move along
    this.edit(() => this.keepCaret(() => { (back ? [...outer].reverse() : outer).forEach(l => (back ? this.outdent(l) : this.indent(l))) }))
    return true
  }

  private onBackspace(): boolean {
    const r = this.range()
    if (!r?.collapsed) return false
    const t = r.startContainer
    if (t instanceof Text && t.data[r.startOffset - 1] === '\u200b') t.deleteData(r.startOffset - 1, 1)        // the invisible sign from leave()
    const line = this.line()
    if (!line || this.before(line) !== '') return false
    const above = (line.closest('blockquote') ?? line).previousElementSibling

    if (/^H[1-6]$/.test(line.tagName)) { this.edit(() => this.caretTo(this.swap(line, 'div'), 0)); return true }
    if (line.tagName === 'LI') {
      this.edit(() => {
        if (line.dataset.task) { delete line.dataset.task; return }
        if (this.outdent(line)) this.caretTo(line, 0); else this.caretTo(this.outOfList(line), 0)
      })
      return true
    }
    if (/^T[DH]$/.test(line.tagName)) return isEmpty(line)
    if (line.tagName === 'PRE') {
      if (words(line).trim()) return false
      this.edit(() => { const p = emptyLine(); line.replaceWith(p); this.caretTo(p, 0) })
      return true
    }
    if (line.closest('blockquote')?.contains(line) && !line.previousElementSibling) { this.edit(() => { const [p] = this.toPlain(line); if (p) this.caretTo(p, 0) }); return true }
    if (above?.tagName === 'HR') { this.edit(() => above.remove()); return true }
    if (above?.tagName === 'TABLE') {
      if (isEmpty(line) && line.nextElementSibling) this.edit(() => line.remove())
      this.caretToEnd([...above.querySelectorAll('td, th')].pop() ?? above)
      return true
    }
    return false
  }

  // ─── Typing ────────────────────────────────────────────────────────────────

  private onBeforeInput(e: InputEvent): void {
    const type = e.inputType
    if (type === 'historyUndo' || type === 'historyRedo') { e.preventDefault(); if (type === 'historyUndo') this.undo(); else this.redo(); return }
    const typed = type === 'insertText' ? e.data ?? '' : type === 'insertParagraph' || type === 'insertLineBreak' ? '\n' : ''
    if (typed && this.oneWordTooMany(typed)) { e.preventDefault(); return }
    if (typed === ' ' && this.startOfLine()) { e.preventDefault(); return }
    if (type.startsWith('delete') && this.allSelected()) { e.preventDefault(); this.edit(() => this.deleteSelection()); return }
    this.remember(/^(insertText|insertCompositionText|deleteContent)/.test(type))
  }

  /** A sign followed by a space at the start of a line: "# ", "- ", "1. ", "[ ] ", "> ". */
  private startOfLine(): boolean {
    const line = this.line(), sign = line && this.before(line)
    if (!line || !sign || sign.length > 10) return false
    const inItem = line.tagName === 'LI', plain = /^(DIV|P)$/.test(line.tagName)
    const drop = (): void => {
      const r = this.range()!, d = document.createRange()
      d.setStart(line, 0); d.setEnd(r.startContainer, r.startOffset); d.deleteContents()
      if (isEmpty(line) && !line.querySelector('br')) line.prepend(el('br'))
    }
    const go = (change: () => HTMLElement): true => {
      this.remember()                                                                                  // Ctrl+Z brings the typed sign back
      drop()
      this.caretTo(change(), 0)
      this.tidy(); this.changed()
      return true
    }
    const task = /^\[([ xX]?)\]$/.exec(sign)
    if (task && (inItem || plain)) return go(() => { const li = inItem ? line : this.intoList(line, 'ul'); li.dataset.task = /x/i.test(task[1]) ? 'done' : 'open'; return li })
    if (!plain) return false
    if (/^#{1,6}$/.test(sign)) return go(() => this.swap(line, `h${sign.length}` as 'h1'))
    if (/^[-*+]$/.test(sign)) return go(() => this.intoList(line, 'ul'))
    const number = /^(\d{1,4})[.)]$/.exec(sign)
    if (number) return go(() => this.intoList(line, 'ol', false, Number(number[1])))
    if (sign === '>' && !line.closest('blockquote')) return go(() => {
      const above = line.previousElementSibling
      if (above?.tagName === 'BLOCKQUOTE') above.append(line); else { const q = el('blockquote'); line.replaceWith(q); q.append(line) }
      return line
    })
    return false
  }

  private onInput(e: InputEvent): void {
    this.tidy()
    if (e.inputType === 'insertParagraph') {
      const li = this.line()
      if (li?.dataset.task === 'done' && isEmpty(li)) li.dataset.task = 'open'
    }
    if (e.inputType === 'insertText' && /[*_~`)]/.test(e.data ?? '')) this.finishedSign()
    if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak' || (e.inputType === 'insertText' && /\s/.test(e.data ?? ''))) {
      const line = this.line()
      const above = e.inputType === 'insertParagraph' ? line?.previousElementSibling : null
      if (above instanceof HTMLElement) linkify(above, false)
      if (line) linkify(line)
    }
    this.changed()
  }

  /** The closing sign of **bold**, *italic*, ~~struck~~, `code` or [a link](https://...) was just typed. */
  private finishedSign(): void {
    const r = this.range(), t = r?.startContainer
    if (!r?.collapsed || !(t instanceof Text) || t.parentElement!.closest('pre, code, a')) return
    const typed = t.data.slice(0, r.startOffset)
    const make = (m: RegExpExecArray, piece: HTMLElement): void => {
      this.remember()                                                                                  // Ctrl+Z brings the signs back
      const from = m.index + m[1].length
      t.deleteData(from, typed.length - from)
      t.splitText(from)
      t.after(piece)
      this.leave(piece)
    }
    const RULES: Array<[RegExp, 'b' | 'i' | 's' | 'code']> = [
      [/(^|[^*\w\\])\*\*([^\s*](?:[^*]*[^\s*])?)\*\*$/, 'b'], [/(^|[^_\w\\])__([^\s_](?:[^_]*[^\s_])?)__$/, 'b'],
      [/(^|[^*\w\\])\*([^\s*](?:[^*]*[^\s*])?)\*$/, 'i'],     [/(^|[^_\w\\])_([^\s_](?:[^_]*[^\s_])?)_$/, 'i'],
      [/(^|[^~\\])~~([^\s~](?:[^~]*[^\s~])?)~~$/, 's'],        [/(^|[^`\\])`([^`]+)`$/, 'code'],
    ]
    for (const [rule, tag] of RULES) { const m = rule.exec(typed); if (m) { make(m, el(tag, m[2])); return } }
    const link = /(^|[^!\\])\[([^\]]+)\]\((https?:\/\/[^\s()]+|mailto:[^\s()]+)\)$/.exec(typed)
    if (link) { const a = el('a', link[2]); a.href = link[3]; a.target = '_blank'; a.rel = 'noopener noreferrer'; make(link, a) }
  }

  // ─── Copy, paste, drop ─────────────────────────────────────────────────────

  private onCopy(e: ClipboardEvent): boolean {
    const r = this.range()
    if (!r || r.collapsed || !e.clipboardData) return false
    e.preventDefault()
    const box = el('div', r.cloneContents())
    const line = this.line()
    if (line?.tagName === 'PRE' && line.contains(r.endContainer)) { e.clipboardData.setData('text/plain', r.toString()); return true }
    const list = r.commonAncestorContainer instanceof HTMLElement ? r.commonAncestorContainer.closest('ul, ol') : null
    const md = editorToMarkdown(list && box.firstElementChild?.tagName === 'LI' ? el('div', Object.assign(list.cloneNode(false) as HTMLElement, { innerHTML: box.innerHTML })) : box)
    e.clipboardData.setData(OWN_TYPE, md)
    e.clipboardData.setData('text/html', markdownToHtml(md))
    e.clipboardData.setData('text/plain', window.getSelection()!.toString().replace(/\u200b/g, ''))
    return true
  }

  private onDrop(e: DragEvent): void {
    if (this.dragging || !e.dataTransfer) return          // moving text inside the note: the browser does that well
    e.preventDefault()
    const at = document.caretRangeFromPoint(e.clientX, e.clientY)
    if (at && this.page.contains(at.startContainer)) this.caretTo(at.startContainer, at.startOffset)
    this.page.focus()
    void this.insertData(e.dataTransfer, false)
  }

  private async insertData(data: DataTransfer, asText: boolean): Promise<void> {
    const own = data.getData(OWN_TYPE), html = data.getData('text/html'), text = data.getData('text/plain').replace(/\r\n?/g, '\n')
    const pictures = [...data.files].filter(f => f.type.startsWith('image/'))
    if (pictures.length && !own && !words(new DOMParser().parseFromString(html, 'text/html').body).trim()) {
      const added = (await Promise.all(pictures.map(pictureUrl))).filter((u): u is string => !!u)
      if (!added.length) { toastManager.error('That picture could not be read.'); return }
      if (this.page.innerHTML.length + added.join('').length > MAX_NOTE_CHARS) { toastManager.error('This note has no space left for that picture. Put it in a new note.'); return }
      this.edit(() => this.insert([el('div', ...added.map(src => Object.assign(el('img'), { src, alt: '' })))]))
      return
    }
    const line = this.line()
    if (!line) return
    if (line.tagName === 'PRE') { if (this.fits(text)) this.edit(() => { this.deleteSelection(); this.insertText(line, text) }); return }

    const markdown = asText ? '' : own || (html && pastedToMarkdown(html)) || (looksLikeMarkdown(text) ? text : '')
    const box = el('div')
    if (markdown) box.innerHTML = markdownToHtml(markdown)
    else box.append(...text.replace(/\n$/, '').split('\n').map(t => (t ? el('div', t) : emptyLine())))
    if (!words(box).trim() && !box.querySelector('img, hr')) return
    if (!this.fits([...box.children].map(words).join('\n')) ) return
    if (this.page.innerHTML.length + box.innerHTML.length > MAX_NOTE_CHARS) { toastManager.error('That is too much for one note. Put it in a new note.'); return }
    this.edit(() => { this.insert([...box.childNodes] as HTMLElement[]); linkify(this.page) })
  }

  /** Text into a code block. */
  private insertText(pre: HTMLElement, text: string): void {
    const at = this.offsetIn(pre), now = words(pre)
    pre.textContent = now.slice(0, at) + text + (now.slice(at) || (text.endsWith('\n') ? '\n' : ''))
    if (pre.firstChild) this.caretTo(pre.firstChild, at + text.length)
  }

  private deleteSelection(): void {
    if (this.allSelected()) { const line = emptyLine(); this.page.replaceChildren(line); this.caretTo(line, 0) }       // start again with a plain line
    else if (this.range()?.collapsed === false) document.execCommand('delete')
    this.tidy()
  }

  /** Is everything there is in the note selected? */
  private allSelected(): boolean {
    const r = this.range()
    if (!r || r.collapsed) return false
    const nothingIn = (set: (o: Range) => void): boolean => {
      const o = document.createRange(); o.selectNodeContents(this.page); set(o)
      const part = o.cloneContents()
      return !words(part) && !part.querySelector('img, hr')
    }
    return nothingIn(o => o.setEnd(r.startContainer, r.startOffset)) && nothingIn(o => o.setStart(r.endContainer, r.endOffset))
  }

  /** Puts blocks at the caret. The first and last one flow into the text around it. */
  private insert(nodes: HTMLElement[]): void {
    this.deleteSelection()
    const line = this.line(), r = this.range()
    if (!line || !r || !nodes.length) return
    const isText = (n: HTMLElement): boolean => n.tagName === 'DIV' && !n.style.textAlign
    const inline = (n: HTMLElement): ChildNode[] => [...n.childNodes].filter(c => !(c instanceof HTMLBRElement))

    if (/^T[DH]$/.test(line.tagName) || (nodes.length === 1 && isText(nodes[0]))) {
      const parts = nodes.flatMap((n, i): Node[] => [...(i ? [el('br')] : []), ...(isText(n) ? inline(n) : [document.createTextNode(words(n))])])
      const box = document.createDocumentFragment(); box.append(...parts)
      const last = box.lastChild
      if (isEmpty(line)) line.querySelectorAll(':scope > br').forEach(b => b.remove())
      const at = this.range() ?? r
      at.insertNode(box)
      if (last instanceof Text) this.caretTo(last, last.length); else if (last) this.caretTo(last.parentNode!, [...last.parentNode!.childNodes].indexOf(last as ChildNode) + 1)
      return
    }

    // Everything behind the caret moves to the end of what is inserted
    const tail = document.createRange()
    tail.setStart(r.startContainer, r.startOffset)
    const nested = [...line.childNodes].find(isBlock)
    if (nested) tail.setEndBefore(nested); else tail.setEnd(line, line.childNodes.length)
    const rest = el('div', tail.extractContents())
    rest.querySelectorAll('br').forEach(b => { if (!b.nextSibling) b.remove() })
    const tailNodes = words(rest) || rest.querySelector('img') ? [...rest.childNodes] : []

    if (line.tagName === 'LI') {
      const items: HTMLElement[] = []
      for (const n of nodes) {
        if (isList(n)) items.push(...[...n.children] as HTMLElement[])
        else if (isText(n)) items.push(el('li', ...n.childNodes))
        else if (items.length) items[items.length - 1].append(n)
        else items.push(el('li', el('br'), n))
      }
      if (isEmpty(line) && !nested) { line.before(...items); line.remove() } else line.after(...items)
      const last = items[items.length - 1]
      const block = [...last.childNodes].find(isBlock)
      if (tailNodes.length) { if (block) block.before(...tailNodes); else last.append(...tailNodes) }
      const end = tailNodes[0]
      if (end) this.caretTo(end.parentNode!, [...end.parentNode!.childNodes].indexOf(end as ChildNode))
      else if (block) this.caretTo(last, [...last.childNodes].indexOf(block)); else this.caretToEnd(last)
      return
    }

    const queue = [...nodes]
    if (isText(queue[0]) && !isEmpty(line)) line.append(...inline(queue.shift()!))
    line.after(...queue)
    let last: HTMLElement = queue[queue.length - 1] ?? line
    if (isEmpty(line) && queue.length) line.remove()
    if (tailNodes.length) {
      if (!isText(last)) { const p = el('div'); last.after(p); last = p } else last.querySelectorAll(':scope > br').forEach(b => { if (!b.nextSibling) b.remove() })
      last.append(...tailNodes)
      this.caretTo(last, [...last.childNodes].indexOf(tailNodes[0] as ChildNode))
    } else if (CLOSED.test(last.tagName)) {
      const next = last.nextElementSibling instanceof HTMLElement && last.nextElementSibling.matches('div') ? last.nextElementSibling : emptyLine()
      if (!next.isConnected) last.after(next)
      this.caretTo(next, 0)
    } else this.caretToEnd(isList(last) ? [...last.querySelectorAll('li')].pop()! : last)
  }

  // ─── After every change ────────────────────────────────────────────────────

  /** Text always sits in a line, and there is always a line to write in at the end. */
  private tidy(): void {
    const p = this.page
    if ([...p.childNodes].some(n => !isBlock(n))) this.keepCaret(() => {
      let line: HTMLElement | null = null
      for (const n of [...p.childNodes]) {
        if (isBlock(n)) { line = null; continue }
        if (n instanceof HTMLBRElement) { if (line) n.remove(); else n.replaceWith(emptyLine()); line = null; continue }
        if (!line) { line = el('div'); n.before(line) }
        line.append(n)
      }
    })
    const last = p.lastElementChild
    if (!last || CLOSED.test(last.tagName)) p.append(emptyLine())
    if (p.childNodes.length === 1 && window.getSelection()?.anchorNode === p) this.caretTo(p.querySelector(LINE) ?? p, 0)
    p.classList.toggle('is-empty', p.children.length === 1 && p.firstElementChild!.tagName === 'DIV' && isEmpty(p.firstElementChild as HTMLElement))
  }

  private changed(): void {
    this.onChange()
    clearTimeout(this.counting)
    this.counting = setTimeout(() => this.count(), 200)
  }

  /** The words of the note, with every line on its own. */
  text(): string {
    let out = ''
    const walk = (n: Node): void => {
      for (const c of n.childNodes) {
        if (c instanceof Text) out += c.data
        else { const line = isBlock(c) || /^(BR|T[DHR])$/.test((c as HTMLElement).tagName); if (line) out += '\n'; walk(c); if (line) out += '\n' }
      }
    }
    walk(this.page)
    return out.replace(/\u200b/g, '').replace(/\n{2,}/g, '\n').trim()
  }

  private count(): void { this.words = countWords(this.text()); this.onCount() }

  /** False, with a message, when the note has as many words as it may have. */
  private room(): boolean {
    if (this.words > this.maxWords() - 60) this.count()                                               // close to the limit: count now, not a moment later
    if (this.words < this.maxWords()) return true
    toastManager.warning(`A note can have up to ${this.maxWords().toLocaleString()} words. Continue in a new note.`)
    return false
  }

  /** The note is full, and typing this here would begin another word (or cut one in two). Finishing the last word is fine. */
  private oneWordTooMany(typed: string): boolean {
    if (this.words < this.maxWords() - 60) return false
    const at = this.range(), line = this.line()
    if (!at?.collapsed || !line) return false
    const rest = document.createRange()
    rest.setStart(at.endContainer, at.endOffset); rest.setEnd(line, line.childNodes.length)
    const inWord = (c: string | undefined): boolean => !!c && !/\s/.test(c)
    const left = inWord((this.before(line) ?? '').at(-1)), right = inWord(rest.toString().replace(/\u200b/g, '')[0])
    return (/^\s/.test(typed) ? left && right : !left && !right) && !this.room()
  }

  private fits(text: string): boolean {
    this.count()
    const more = countWords(text), left = Math.max(0, this.maxWords() - this.words)
    if (more <= left) return true
    toastManager.warning(`That text has ${more.toLocaleString()} words, and this note has room for ${left.toLocaleString()} more (${this.maxWords().toLocaleString()} in total).`, { duration: 7000 })
    return false
  }
}

/** Plain text that was clearly written as Markdown: a link, code fence or to-do, or two different signs (one alone may be a "# comment" in a script). */
function looksLikeMarkdown(text: string): boolean {
  if (/^ {0,3}```[\w+#.-]*$[\s\S]*^ {0,3}```$/m.test(text) || /^ *[-*+] \[[ xX]\] /m.test(text) || /\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)/.test(text)) return true
  const signs = [/^#{1,6} \S/m, /^ *[-*+] \S.*\n+ *[-*+] \S/m, /^ *1[.)] \S.*\n+ *2[.)] \S/m, /^> \S/m, /(^|\s)\*\*[^\s*][^*\n]*\*\*(\W|$)/m, /^\|?[^|\n]+\|.*\n\|? *:?-{3,}:? *\|/m]
  return signs.filter(s => s.test(text)).length >= 2 || (!/^#/m.test(text) && signs.slice(1, 3).some(s => s.test(text)) && text.split('\n').every(l => /^ *([-*+]|\d+[.)]) |^\s*$|^ {2,}\S/.test(l)))
}

/** A pasted picture, made small enough to live in a note: at most 1600 px wide or high. */
async function pictureUrl(file: File): Promise<string | null> {
  try {
    const read = (b: Blob): Promise<string> => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => no(r.error); r.readAsDataURL(b) })
    if (file.type === 'image/gif' || (file.size < 100_000 && /^image\/(png|jpeg|webp)$/.test(file.type))) return await read(file)
    const image = await createImageBitmap(file)
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height))
    const canvas = new OffscreenCanvas(Math.max(1, Math.round(image.width * scale)), Math.max(1, Math.round(image.height * scale)))
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
    const small = await canvas.convertToBlob({ type: 'image/webp', quality: 0.88 })
    return await read(scale === 1 && file.size <= small.size && /^image\/(png|jpeg|webp)$/.test(file.type) ? file : small)
  } catch { return null }
}
