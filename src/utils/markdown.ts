import { escapeHtml } from '@/utils/domHelpers'
import { NOTE_COLORS } from '@/modules/noteColors'

/**
 * Notes are stored as Markdown text. The note window shows them formatted and you edit right there;
 * this file translates both ways:   Markdown text  <->  blocks  <->  page elements.
 *
 * One line of the file is one line on screen, and an empty line is an empty line (as in Obsidian).
 * What Markdown has no sign for (underline, colours, font size, centred lines) is written as the small HTML tags Markdown allows.
 * Pictures are kept at the end of the file ("[image-1]: data:..."), so the text stays readable.
 */

interface Marks { href?: string; style?: string; u?: true; v?: 'sub' | 'sup'; b?: true; i?: true; s?: true; code?: true }
interface Run extends Marks { text?: string; img?: string; br?: true }        // a piece of text, a picture (text = its description) or a line break in a table cell
type Align = 'center' | 'right'
interface Item { done?: boolean; blocks: Block[] }                            // done is only there for a to-do item
type Block =
  | { t: 'line'; runs: Run[]; align?: Align }
  | { t: 'head'; level: number; runs: Run[]; align?: Align }
  | { t: 'rule' }
  | { t: 'code'; text: string; lang: string }
  | { t: 'quote'; blocks: Block[] }
  | { t: 'list'; start: number | null; items: Item[] }                        // start: the first number, or null for bullets
  | { t: 'table'; rows: Run[][][] }

const ORDER = ['href', 'style', 'u', 'v', 'b', 'i', 's', 'code'] as const      // from the outermost to the innermost
const EMPTY_LINE: Block = { t: 'line', runs: [] }

// ─── Pieces of text ──────────────────────────────────────────────────────────

/** Always the same property order, so two runs can be compared as JSON. */
function run(piece: Pick<Run, 'text' | 'img' | 'br'>, m: Marks): Run {
  const r: Run = {}
  if (piece.text !== undefined) r.text = piece.text
  if (piece.img !== undefined) r.img = piece.img
  if (piece.br) r.br = true
  for (const k of ORDER) if (m[k]) (r as Record<string, unknown>)[k] = m[k]
  return r
}
const plain = (r: Run): r is Run & { text: string } => r.img === undefined && !r.br
const marksOf = (r: Run): string => JSON.stringify(run({}, r))

/** Joins neighbours that look the same. */
function merge(runs: Run[]): Run[] {
  const out: Run[] = []
  for (const r of runs) {
    if (plain(r) && !r.text) continue
    const last = out[out.length - 1]
    if (last && plain(last) && plain(r) && marksOf(last) === marksOf(r)) last.text += r.text
    else out.push({ ...r })
  }
  return out
}

/** A bare web address is a link, also when it was only typed. */
function withLinks(r: Run): Run[] {
  if (!plain(r) || r.href || r.code || !/https?:\/\//i.test(r.text)) return [r]
  const out: Run[] = []
  let at = 0
  for (const m of r.text.matchAll(/(?<!\w)https?:\/\/[^\s<>"']+/gi)) {
    const url = m[0].replace(URL_END, '')
    if (url.length < 11) continue
    out.push(run({ text: r.text.slice(at, m.index) }, r), run({ text: url }, { ...r, href: cleanHref(url) }))
    at = m.index + url.length
  }
  return [...out, run({ text: r.text.slice(at) }, r)]
}

/** "**bold **" is not bold in Markdown: spaces at the edge of bold, italic, struck or code text stay outside of it. No spaces at the end of a line. */
function tidy(runs: Run[]): Run[] {
  let out = merge(runs.flatMap(withLinks))
  for (const k of ['b', 'i', 's', 'code'] as const) {
    const next: Run[] = []
    for (let at = 0; at < out.length;) {
      let end = at
      while (end < out.length && !!out[end][k] === !!out[at][k]) end++
      const group = out.slice(at, end)
      at = end
      if (!group[0][k]) { next.push(...group); continue }
      const without = (r: Run, text: string): Run => run({ text }, { ...r, [k]: undefined })
      const before: Run[] = [], after: Run[] = []
      while (group.length && plain(group[0])) {
        const r = group[0], text = r.text!.trimStart()
        if (text.length < r.text!.length) before.push(without(r, r.text!.slice(0, r.text!.length - text.length)))
        if (text) { group[0] = { ...r, text }; break }
        group.shift()
      }
      while (group.length && plain(group[group.length - 1])) {
        const r = group[group.length - 1], text = r.text!.trimEnd()
        if (text.length < r.text!.length) after.unshift(without(r, r.text!.slice(text.length)))
        if (text) { group[group.length - 1] = { ...r, text }; break }
        group.pop()
      }
      next.push(...before, ...group, ...after)
    }
    out = merge(next)
  }
  for (let last = out[out.length - 1]; last && plain(last); last = out[out.length - 1]) {
    last.text = last.text!.trimEnd()
    if (last.text) break
    out.pop()
  }
  return out
}

const cleanHref = (v: string): string => {
  const url = v.trim().replace(/[\s()<>"]/g, c => (c === '(' ? '%28' : c === ')' ? '%29' : encodeURIComponent(c)))
  return /^(https?:\/\/|mailto:)./i.test(url) ? url : ''
}
const cleanImage = (v: string): string => (/^(https?:\/\/[^\s()<>"]+|data:image\/[\w.+-]+;base64,[\w+/=]+)$/i.test(v) ? v : '')

const PALETTE = new Set(NOTE_COLORS.flatMap(c => [c.text, c.mark]))
const SIZES = ['small', 'large', 'x-large', 'xx-large']

/** A colour as #rrggbb, or '' for see-through ones: nobody picks those, they are the theme's own (Chrome writes them into the text when it joins two lines). `chosen` leaves out greys, black and white that a web page brought along. */
function cleanColor(v: string, chosen: boolean): string {
  const rgb = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)$/i.exec(v)
  if (rgb?.[4] !== undefined && Number(rgb[4]) !== (rgb[5] ? 100 : 1)) return ''
  const hex = rgb ? '#' + rgb.slice(1, 4).map(n => Math.min(255, Number(n)).toString(16).padStart(2, '0')).join('') : v.trim().toLowerCase()
  const full = /^#[0-9a-f]{3}$/.test(hex) ? '#' + [...hex.slice(1)].map(c => c + c).join('') : hex
  if (!/^#[0-9a-f]{6}$/.test(full)) return /^[a-z]+$/.test(full) && !['transparent', 'inherit', 'initial', 'unset', 'currentcolor', 'windowtext'].includes(full) && !chosen ? full : ''
  if (!chosen || PALETTE.has(full)) return full
  const [r, g, b] = [1, 3, 5].map(i => parseInt(full.slice(i, i + 2), 16))
  return Math.max(r, g, b) - Math.min(r, g, b) > 40 ? full : ''
}
const styleText = (color: string, background: string, size: string): string =>
  [color && `color:${color}`, background && `background:${background}`, size && `font-size:${size}`].filter(Boolean).join(';')

/** Only the three things a note may set, whatever else a file asks for. */
function cleanStyle(css: string): string {
  const get = (name: RegExp): string => css.split(';').map(p => p.split(':')).find(([k]) => name.test(k.trim()))?.[1]?.trim() ?? ''
  const size = get(/^font-size$/i)
  return styleText(cleanColor(get(/^color$/i), false), cleanColor(get(/^background(-color)?$/i), false), SIZES.includes(size) ? size : '')
}

// ─── Markdown text → blocks ──────────────────────────────────────────────────

type Images = Map<string, string>
const IMAGE_DEF = /^\[(image-\d+)\]: (data:image\/[\w.+-]+;base64,[\w+/=]+)$/
const FENCE  = /^ {0,3}(`{3,}|~{3,}) *([\w+#.-]*) *$/
const HEAD   = /^(#{1,6}) +(\S.*)$/
const TAGGED = /^<(div|h[1-6]) align="(center|right)">(.*)<\/\1>$/
const RULE   = /^ {0,3}([-*_])(?: *\1){2,} *$/
const QUOTE  = /^ {0,3}> ?(.*)$/
const MARKER = /^( *)([-*+]|\d{1,9}[.)])(?: (.*))?$/
const TASK   = /^\[([ xX])\](?: (.*))?$/
const DASHES = /^ *\|? *:?-+:? *(?:\| *:?-+:? *)*\|? *$/

const tabs = (line: string): string => line.replace(/^[\t ]+/, w => w.replace(/\t/g, '    '))
const marker = (line: string): RegExpExecArray | null => (RULE.test(line) ? null : MARKER.exec(tabs(line)))
const tableAt = (lines: string[], i: number): boolean =>
  lines[i].includes('|') && (lines[i + 1] ?? '').includes('|') && DASHES.test(lines[i + 1]) && cells(lines[i]).length === cells(lines[i + 1]).length
const cells = (line: string): string[] =>
  line.trim().replace(/^\|/, '').replace(/(^|[^\\])\|$/, '$1').split(/(?<!\\)\|/).map(c => c.trim())

function parse(md: string): Block[] {
  const lines = md.replace(/\r\n?/g, '\n').split('\n')
  const images: Images = new Map()
  for (let last = lines[lines.length - 1]; lines.length; last = lines[lines.length - 1]) {
    const def = last.trim() ? IMAGE_DEF.exec(last) : null
    if (def) images.set(def[1], def[2])
    else if (last.trim()) break
    lines.pop()
  }
  return parseLines(lines, images)
}

function parseLines(lines: string[], images: Images): Block[] {
  const out: Block[] = []
  let i = 0
  const skipGap = (): void => { if (i < lines.length && !lines[i].trim()) i++ }      // the empty line that ends a quote, list or table

  while (i < lines.length) {
    const line = lines[i]
    let m: RegExpExecArray | null

    if (!line.trim()) { out.push({ ...EMPTY_LINE }); i++; continue }

    if ((m = FENCE.exec(line))) {
      const close = new RegExp(`^ {0,3}${m[1][0]}{${m[1].length},} *$`)
      const body: string[] = []
      for (i++; i < lines.length && !close.test(lines[i]); i++) body.push(lines[i])
      i++
      out.push({ t: 'code', text: body.join('\n'), lang: m[2] })
      continue
    }
    if ((m = HEAD.exec(line))) { out.push({ t: 'head', level: m[1].length, runs: inline(m[2], images) }); i++; continue }
    if ((m = TAGGED.exec(line))) {
      const align = m[2] as Align, runs = inline(m[3], images)
      out.push(m[1] === 'div' ? { t: 'line', runs, align } : { t: 'head', level: Number(m[1][1]), runs, align })
      i++; continue
    }
    if (RULE.test(line)) { out.push({ t: 'rule' }); i++; continue }

    if (QUOTE.test(line)) {
      const inside: string[] = []
      for (; i < lines.length && (m = QUOTE.exec(lines[i])); i++) inside.push(m[1])
      out.push({ t: 'quote', blocks: parseLines(inside, images) })
      skipGap(); continue
    }

    if ((m = marker(line))) {
      const indent = m[1].length, numbered = /\d/.test(m[2])
      const items: Item[] = []
      const start = numbered ? parseInt(m[2], 10) : null
      for (let head = m as RegExpExecArray | null; head; head = i < lines.length ? marker(lines[i]) : null) {
        if (head[1].length > indent + 1 || head[1].length < indent || /\d/.test(head[2]) !== numbered) break
        const width = head[1].length + head[2].length + 1
        const body = [head[3] ?? '']
        for (i++; i < lines.length; i++) {
          let next = i
          while (next < lines.length && !lines[next].trim()) next++                  // empty lines belong to the item if indented text follows
          if (next >= lines.length) break
          const text = tabs(lines[next]), depth = text.length - text.trimStart().length
          if (depth < width && !(depth >= indent + 2 && marker(text))) break
          for (; i < next; i++) body.push('')
          body.push(text.slice(Math.min(depth, width)))
        }
        const task = TASK.exec(body[0])
        if (task) body[0] = task[2] ?? ''
        items.push({ ...(task ? { done: task[1] !== ' ' } : {}), blocks: parseLines(body, images) })
      }
      out.push({ t: 'list', start, items })
      skipGap(); continue
    }

    if (tableAt(lines, i)) {
      const width = cells(line).length
      const rows = [cells(line)]
      for (i += 2; i < lines.length && lines[i].includes('|'); i++) rows.push(cells(lines[i]))
      out.push({ t: 'table', rows: rows.map(r => Array.from({ length: width }, (_, c) => inline((r[c] ?? '').replace(/\\\|/g, '|'), images))) })
      skipGap(); continue
    }

    out.push({ t: 'line', runs: inline(line, images) })
    i++
  }
  return out
}

const PUNCT = /[!-/:-@[-`{-~]/
const BARE_URL = /^https?:\/\/[^\s<>"']+/i
const URL_END = /[.,;:!?)\]}'"]+$/
const TAG_MARKS: Record<string, Marks> = {
  u: { u: true }, b: { b: true }, strong: { b: true }, i: { i: true }, em: { i: true }, s: { s: true }, del: { s: true },
  sub: { v: 'sub' }, sup: { v: 'sup' }, span: {}, mark: { style: 'color:#111827;background:#fde047' },
}
const ENTITIES: Record<string, string> = { '&nbsp;': ' ', '&lt;': '<', '&gt;': '>', '&amp;': '&', '&quot;': '"' }

const inline = (text: string, images: Images): Run[] => {
  const out: Run[] = []
  scan(text.trimEnd(), {}, images, out)
  return merge(out)
}

function scan(s: string, marks: Marks, images: Images, out: Run[]): void {
  let buf = ''
  const flush = (): void => { if (buf) out.push(run({ text: buf }, marks)); buf = '' }
  const nested = (text: string, more: Marks): void => { flush(); scan(text, { ...marks, ...more }, images, out) }

  for (let i = 0; i < s.length;) {
    const c = s[i], rest = (): string => s.slice(i)
    let m: RegExpExecArray | null

    if (c === '\\' && PUNCT.test(s[i + 1] ?? '')) { buf += s[i + 1]; i += 2; continue }

    if (c === '`') {
      const n = /^`+/.exec(rest())![0].length
      const end = closingTicks(s, i + n, n)
      if (end < 0) { buf += '`'.repeat(n); i += n; continue }
      let code = s.slice(i + n, end)
      if (/^ .*\S.* $/.test(code)) code = code.slice(1, -1)
      flush(); out.push(run({ text: code }, { ...marks, code: true }))
      i = end + n; continue
    }

    if (c === '!' && s[i + 1] === '[' && (m = /^!\[((?:\\.|[^\]\\])*)\](?:\(([^)\s]+)\)|\[([\w-]+)\])/.exec(rest()))) {
      const src = m[2] ? cleanImage(m[2]) : images.get(m[3]) ?? ''
      if (src) { flush(); out.push(run({ text: m[1].replace(/\\(.)/g, '$1'), img: src }, marks)); i += m[0].length; continue }
    }

    if (c === '[' && !marks.href) {
      const end = closingBracket(s, i + 1)
      m = end > 0 ? /^\(([^()\s]*(?:\([^()\s]*\)[^()\s]*)*)(?: +"[^"]*")?\)/.exec(s.slice(end + 1)) : null
      const href = m ? cleanHref(m[1]) : ''
      if (m && href) { nested(s.slice(i + 1, end), { href }); i = end + 1 + m[0].length; continue }
    }

    if (c === '<') {
      if ((m = /^<br ?\/?>/i.exec(rest()))) { flush(); out.push(run({ br: true }, {})); i += m[0].length; continue }
      if (!marks.href && (m = /^<((?:https?:\/\/|mailto:)[^>\s]+)>/i.exec(rest()))) { flush(); out.push(run({ text: m[1] }, { ...marks, href: cleanHref(m[1]) })); i += m[0].length; continue }
      if ((m = /^<([a-z]+)(?: style="([^"]*)")?>/i.exec(rest())) && Object.hasOwn(TAG_MARKS, m[1].toLowerCase())) {
        const tag = m[1].toLowerCase(), from = i + m[0].length, end = closingTag(s, from, tag)
        if (end >= 0) {
          const style = m[2] ? cleanStyle(m[2]) : ''
          nested(s.slice(from, end), { ...TAG_MARKS[tag], ...(style ? { style } : {}) })
          i = end + tag.length + 3; continue
        }
      }
    }

    if (c === '&' && (m = /^&(?:nbsp|lt|gt|amp|quot);/.exec(rest()))) { buf += ENTITIES[m[0]]; i += m[0].length; continue }

    if (c === '*' || c === '_' || (c === '~' && s[i + 1] === '~')) {
      let n = 1
      while (s[i + n] === c) n++
      const before = s[i - 1] ?? ' ', after = s[i + n] ?? ' '
      const opens = /\S/.test(after) && (!PUNCT.test(after) || /\s/.test(before) || PUNCT.test(before)) && (c !== '_' || /\s/.test(before) || PUNCT.test(before))
      const sizes = c === '~' ? [2] : [3, 2, 1]
      const size = opens ? sizes.find(z => z <= n && n <= 3 && closingSign(s, i + z, c, z) >= 0) : undefined
      if (!size) { buf += c.repeat(n); i += n; continue }
      const end = closingSign(s, i + size, c, size)
      nested(s.slice(i + size, end), c === '~' ? { s: true } : { ...(size > 1 ? { b: true } : {}), ...(size !== 2 ? { i: true } : {}) } as Marks)
      i = end + size; continue
    }

    if ((c === 'h' || c === 'H') && !marks.href && !/\w/.test(s[i - 1] ?? '') && (m = BARE_URL.exec(rest()))) {
      const url = m[0].replace(URL_END, '')
      if (url.length >= 11) { flush(); out.push(run({ text: url }, { ...marks, href: cleanHref(url) })); i += url.length; continue }
    }

    buf += c; i++
  }
  flush()
}

function closingTicks(s: string, from: number, n: number): number {
  for (let i = s.indexOf('`', from); i >= 0; i = s.indexOf('`', i)) {
    let len = 0
    while (s[i + len] === '`') len++
    if (len === n) return i
    i += len
  }
  return -1
}
/** After a backslash pair or a piece of `code` at `i`, whose signs do not count; otherwise `i` itself. */
function skip(s: string, i: number): number {
  if (s[i] === '\\') return i + 2
  if (s[i] !== '`') return i
  let n = 1
  while (s[i + n] === '`') n++
  const end = closingTicks(s, i + n, n)
  return end < 0 ? i + n : end + n
}
function closingBracket(s: string, from: number): number {
  for (let i = from, depth = 0; i < s.length;) {
    const to = skip(s, i)
    if (to > i) { i = to; continue }
    if (s[i] === '[') depth++
    else if (s[i] === ']' && depth-- === 0) return i
    i++
  }
  return -1
}
function closingTag(s: string, from: number, tag: string): number {
  const re = new RegExp(`<(/?)${tag}(?: [^>]*)?>`, 'iy')
  for (let i = from, depth = 0; i < s.length;) {
    const to = skip(s, i)
    if (to > i) { i = to; continue }
    re.lastIndex = i
    const m = s[i] === '<' ? re.exec(s) : null
    if (m && !m[1]) depth++
    else if (m && depth-- === 0) return i
    i += m ? m[0].length : 1
  }
  return -1
}
/** Where bold (n = 2), italic (1) or both (3) that opened just before `from` closes, or -1. */
function closingSign(s: string, from: number, c: string, n: number): number {
  for (let i = from; i < s.length;) {
    const to = skip(s, i)
    if (to > i) { i = to; continue }
    if (s[i] !== c) { i++; continue }
    let len = 1
    while (s[i + len] === c) len++
    const before = s[i - 1] ?? ' ', after = s[i + len] ?? ' '
    const closes = i > from && /\S/.test(before) && (!PUNCT.test(before) || /\s/.test(after) || PUNCT.test(after)) && (c !== '_' || /\s/.test(after) || PUNCT.test(after))
    if (closes && len === n) return i
    if (closes && len === 3 && n < 3) return i + 3 - n             // "**bold *both***": the last signs belong to the outer one
    i += len
  }
  return -1
}

// ─── Blocks → Markdown text ──────────────────────────────────────────────────

/** Ways to write a line, from the most readable to the most explicit. The first one that reads back as exactly the same text is used. */
const WAYS = [
  { escape: false, italic: '*', bare: true,  tags: false },
  { escape: false, italic: '_', bare: true,  tags: false },
  { escape: 'some', italic: '*', bare: true, tags: false },
  { escape: true,  italic: '*', bare: true,  tags: false },
  { escape: true,  italic: '_', bare: true,  tags: false },
  { escape: true,  italic: '_', bare: false, tags: false },
  { escape: true,  italic: '_', bare: false, tags: true  },
]
type Way = typeof WAYS[number]
interface Writer { images: string[] }

function runsToText(runs: Run[], way: Way, w: Writer, images: Images): string {
  const piece = (r: Run): string => {
    if (r.br) return '<br>'
    if (r.img !== undefined) {
      const alt = (r.text ?? '').replace(/[\\[\]]/g, '\\$&').replace(/\s+/g, ' ')
      if (!r.img.startsWith('data:')) return `![${alt}](${r.img})`
      let at = w.images.indexOf(r.img)
      if (at < 0) at = w.images.push(r.img) - 1
      images.set(`image-${at + 1}`, r.img)
      return `![${alt}][image-${at + 1}]`
    }
    if (r.code) {
      const ticks = '`'.repeat(Math.max(0, ...(r.text!.match(/`+/g) ?? []).map(t => t.length)) + 1)
      const pad = /^`|`$|^ .* $/.test(r.text!) ? ' ' : ''
      return ticks + pad + r.text + pad + ticks
    }
    if (!way.escape) return r.text!
    const signs = way.escape === 'some' ? /[\\`[\]<~&]|(?<=\S)\*|\*(?=\S)|(?<!\w)_|_(?!\w)/g : /[\\`*_[\]<~&]|:(?=\/\/)/g      // "2 * 3" and a_b need no backslash
    return r.text!.replace(signs, '\\$&')
  }
  const level = (group: Run[], k: number): string => {
    if (k === ORDER.length) return group.map(piece).join('')
    const key = ORDER[k]
    let text = ''
    for (let at = 0; at < group.length;) {
      let end = at
      while (end < group.length && group[end][key] === group[at][key]) end++
      const part = group.slice(at, end), v = part[0][key], inner = level(part, k + 1)
      at = end
      const tag = (name: string): string => `<${name}>${inner}</${name}>`
      if (!v || key === 'code') text += inner
      else if (key === 'href') text += way.bare && part.length === 1 && plain(part[0]) && cleanHref(part[0].text!) === v && marksOf(part[0]) === marksOf({ href: v as string }) ? part[0].text : `[${inner}](${v})`
      else if (key === 'style') text += `<span style="${v}">${inner}</span>`
      else if (key === 'u') text += tag('u')
      else if (key === 'v') text += tag(v as string)
      else if (way.tags) text += tag(key)
      else text += key === 'b' ? `**${inner}**` : key === 's' ? `~~${inner}~~` : way.italic + inner + way.italic
    }
    return text
  }
  return level(runs, 0)
}

function lineText(input: Run[], w: Writer): string {
  const runs = tidy(input)
  const wanted = JSON.stringify(runs)
  let text = ''
  for (const way of WAYS) {
    const images: Images = new Map()
    text = runsToText(runs, way, w, images)
    if (JSON.stringify(inline(text, images)) === wanted) return text
  }
  return text
}

/** Text that would be read as a heading, list, quote… gets a backslash. `first` = right after a list marker, where "[ ]" would become a to-do. */
function asLine(text: string, first = false): string {
  const special = FENCE.test(text) || HEAD.test(text) || TAGGED.test(text) || RULE.test(text) || QUOTE.test(text) || marker(text)
    || IMAGE_DEF.test(text) || /^ *(={2,}|\|)/.test(text) || DASHES.test(text) || (first && TASK.test(text))
  return special ? text.replace(/^(\s*\d*)(\S)/, '$1\\$2') : text
}

function toLines(blocks: Block[], w: Writer): string[] {
  const out: string[] = []
  blocks.forEach((b, n) => {
    const prev = blocks[n - 1]
    const gap = prev && (prev.t === 'quote' || prev.t === 'list' || prev.t === 'table')
    if (gap || (n && b.t === 'table' && prev.t === 'line' && prev.runs.length)) out.push('')
    if (b.t === 'line') {
      let text = asLine(lineText(b.runs, w))
      if (prev?.t === 'list') text = text.replace(/^ +/, s => '&nbsp;'.repeat(s.length))       // or it would be read as part of the list
      out.push(b.align && text ? `<div align="${b.align}">${text}</div>` : text)
    } else if (b.t === 'head') {
      const text = lineText(b.runs, w).trimStart()
      out.push(!text ? '' : b.align ? `<h${b.level} align="${b.align}">${text}</h${b.level}>` : `${'#'.repeat(b.level)} ${text}`)
    } else if (b.t === 'rule') out.push('***')                                                  // not "---": under a line of text that makes a heading
    else if (b.t === 'code') {
      const fence = '`'.repeat(Math.max(2, ...(b.text.match(/`{3,}/g) ?? []).map(t => t.length)) + 1)
      out.push(fence + b.lang, ...b.text.split('\n'), fence)
    } else if (b.t === 'quote') out.push(...toLines(b.blocks, w).map(l => (l ? `> ${l}` : '>')))
    else if (b.t === 'list') {
      b.items.forEach((item, i) => {
        const sign = b.start === null ? '-' : `${b.start + i}.`
        const [head, ...more] = toLines(item.blocks, w)
        const first = item.done === undefined ? (TASK.test(head ?? '') ? `\\${head}` : head ?? '') : `[${item.done ? 'x' : ' '}] ${head ?? ''}`.trimEnd()
        out.push(`${sign} ${first}`.trimEnd(), ...more.map(l => (l ? ' '.repeat(sign.length + 1) + l : '')))
      })
    } else {
      const row = (r: Run[][]): string => `| ${r.map(c => lineText(c, w).replace(/\|/g, '\\|').trim()).join(' | ')} |`
      out.push(row(b.rows[0]), `|${' --- |'.repeat(b.rows[0].length)}`, ...b.rows.slice(1).map(row))
    }
  })
  return out
}

function write(blocks: Block[]): string {
  const w: Writer = { images: [] }
  const text = toLines(blocks, w).join('\n').trimEnd()
  return w.images.length ? `${text}\n\n${w.images.map((src, i) => `[image-${i + 1}]: ${src}`).join('\n')}` : text
}

// ─── Blocks → page ───────────────────────────────────────────────────────────

function runsToHtml(runs: Run[]): string {
  return runs.map(r => {
    let h = r.br ? '<br>' : r.img !== undefined ? `<img src="${escapeHtml(r.img)}" alt="${escapeHtml(r.text ?? '')}">` : escapeHtml(r.text)
    if (r.code) h = `<code>${h}</code>`
    if (r.s) h = `<s>${h}</s>`
    if (r.i) h = `<i>${h}</i>`
    if (r.b) h = `<b>${h}</b>`
    if (r.v) h = `<${r.v}>${h}</${r.v}>`
    if (r.u) h = `<u>${h}</u>`
    if (r.style) h = `<span style="${escapeHtml(r.style)}">${h}</span>`
    if (r.href) h = `<a href="${escapeHtml(r.href)}" target="_blank" rel="noopener noreferrer">${h}</a>`
    return h
  }).join('')
}

function toHtml(blocks: Block[]): string {
  return blocks.map(b => {
    const align = 'align' in b && b.align ? ` style="text-align:${b.align}"` : ''
    switch (b.t) {
      case 'line':  return `<div${align}>${runsToHtml(b.runs) || '<br>'}</div>`
      case 'head':  return `<h${b.level}${align}>${runsToHtml(b.runs) || '<br>'}</h${b.level}>`
      case 'rule':  return '<hr>'
      case 'code':  return `<pre${b.lang ? ` data-lang="${escapeHtml(b.lang)}"` : ''}>${b.text ? `\n${escapeHtml(b.text)}${b.text.endsWith('\n') ? '\n' : ''}` : '<br>'}</pre>`
      case 'quote': return `<blockquote>${toHtml(b.blocks) || '<br>'}</blockquote>`
      case 'table': return `<table><tbody>${b.rows.map((r, i) => `<tr>${r.map(c => (i ? `<td>${runsToHtml(c) || '<br>'}</td>` : `<th>${runsToHtml(c) || '<br>'}</th>`)).join('')}</tr>`).join('')}</tbody></table>`
      case 'list': {
        const tag = b.start === null ? 'ul' : 'ol'
        const items = b.items.map(({ done, blocks: [first, ...more] }) => {
          const head = first?.t === 'line' && !first.align ? runsToHtml(first.runs) || '<br>' : first ? toHtml([first]) : '<br>'
          return `<li${done === undefined ? '' : ` data-task="${done ? 'done' : 'open'}"`}>${head}${toHtml(more)}</li>`
        })
        return `<${tag}${b.start !== null && b.start !== 1 ? ` start="${b.start}"` : ''}>${items.join('')}</${tag}>`
      }
    }
  }).join('')
}

// ─── Page → blocks ───────────────────────────────────────────────────────────

interface ReadOptions {
  live:   boolean                       // the note window itself: spaces and line breaks count as typed. Otherwise ordinary HTML rules.
  colors: 'all' | 'chosen' | 'none'
  gaps:   boolean                       // an empty line between paragraphs, as web pages show them
}
const BLOCK_TAGS = new Set('ADDRESS ARTICLE ASIDE BODY CENTER DD DETAILS DIV DL DT FIELDSET FIGCAPTION FIGURE FOOTER FORM HEADER LI MAIN NAV P SECTION SUMMARY'.split(' '))
const SKIP_TAGS  = new Set('SCRIPT STYLE TEMPLATE HEAD TITLE META LINK NOSCRIPT SVG svg IFRAME OBJECT VIDEO AUDIO CANVAS INPUT BUTTON SELECT'.split(' '))
const FONT_SIZES: Record<string, string> = { 1: 'small', 2: 'small', 4: 'large', 5: 'x-large', 6: 'xx-large', 7: 'xx-large' }

function marksFrom(el: HTMLElement, m: Marks, o: ReadOptions): Marks {
  const next: Marks = { ...m }, css = el.style, tag = el.tagName
  if (/^(B|STRONG)$/.test(tag) || /^(bold|bolder|[6-9]00)$/.test(css.fontWeight)) next.b = true
  if (/^(normal|[1-4]00)$/.test(css.fontWeight)) delete next.b
  if (/^(I|EM)$/.test(tag) || css.fontStyle === 'italic') next.i = true
  if (css.fontStyle === 'normal') delete next.i
  if (/^(S|STRIKE|DEL)$/.test(tag) || /line-through/.test(css.textDecoration)) next.s = true
  if (/^(U|INS)$/.test(tag) || (/underline/.test(css.textDecoration) && tag !== 'A')) next.u = true
  if (/^(CODE|KBD|SAMP|TT)$/.test(tag)) next.code = true
  if (tag === 'SUB' || tag === 'SUP') next.v = tag.toLowerCase() as 'sub' | 'sup'
  if (tag === 'A') { const href = cleanHref(el.getAttribute('href') ?? ''); if (href) next.href = href }

  if (o.colors !== 'none') {
    const old = Object.fromEntries((m.style ?? '').split(';').map(p => p.split(':'))) as Record<string, string | undefined>
    const chosen = o.colors === 'chosen'
    const pick = (value: string | null | undefined, before: string | undefined): string => (value ? cleanColor(value, chosen) : before ?? '')
    const size = SIZES.includes(css.fontSize) ? css.fontSize : tag === 'FONT' ? FONT_SIZES[el.getAttribute('size') ?? ''] ?? '' : ''
    const style = styleText(
      pick(css.color || (tag === 'FONT' ? el.getAttribute('color') : ''), old.color),
      pick(css.backgroundColor || (tag === 'MARK' ? '#fde047' : ''), old.background),
      size || (css.fontSize ? '' : old['font-size'] ?? ''))
    if (style) next.style = style; else delete next.style
  }
  return next
}

function read(root: Node, o: ReadOptions, marks: Marks = {}, inPre = false): Block[] {
  const out: Block[] = []
  let line: Run[] | null = null
  let align: Align | undefined
  const flush = (): void => { if (line) out.push({ t: 'line', runs: tidy(line), ...(align ? { align } : {}) }); line = null }
  const add = (r: Run): void => { (line ??= []).push(r) }

  const walk = (node: Node, m: Marks, pre: boolean): void => {
    for (const child of [...node.childNodes]) {
      if (child.nodeType === Node.TEXT_NODE) {
        const data = (child as Text).data.replace(/[\u200b\ufeff]/g, '')
        if (o.live || pre) {
          data.replace(/\r\n?/g, '\n').split('\n').forEach((part, n) => {
            if (n) { if (line) flush(); else out.push({ ...EMPTY_LINE }) }
            if (part) add(run({ text: part.replace(/\u00a0/g, ' ') }, m))
          })
          continue
        }
        const last = (line as Run[] | null)?.at(-1)
        let text = data.replace(/[\t\n\r ]+/g, ' ')
        if (!last || (last.text ?? '').endsWith(' ')) text = text.replace(/^ /, '')
        if (text) add(run({ text: text.replace(/\u00a0/g, ' ') }, m))
        continue
      }
      if (!(child instanceof HTMLElement) || SKIP_TAGS.has(child.tagName)) continue
      const tag = child.tagName, css = child.style
      if (css.display === 'none') continue

      if (tag === 'BR') { if (line) flush(); else out.push({ ...EMPTY_LINE, ...(align ? { align } : {}) } as Block); continue }
      if (tag === 'IMG') {
        const src = cleanImage(child.getAttribute('src') ?? '')
        if (src) add(run({ text: child.getAttribute('alt') ?? '', img: src }, m.href ? { href: m.href } : {}))
        continue
      }
      if (tag === 'HR') { flush(); out.push({ t: 'rule' }); continue }

      const inner = marksFrom(child, m, o)
      const preHere = pre || tag === 'PRE' || /^(pre|break-spaces)/.test(css.whiteSpace)
      const own = (): Block[] => read(child, o, inner, preHere)

      if (/^H[1-6]$/.test(tag)) {
        flush()
        const level = Number(tag[1]), side = sideOf(child) ?? align
        for (const b of own()) out.push(b.t !== 'line' ? b : b.runs.length ? { t: 'head', level, runs: b.runs.map(r => run(r, { ...r, b: undefined })), ...(side ? { align: side } : {}) } : { ...EMPTY_LINE })
      } else if (tag === 'UL' || tag === 'OL') { flush(); const list = readList(child, o, inner); if (list) out.push(list) }
      else if (tag === 'PRE') {
        flush()
        const copy = child.cloneNode(true) as HTMLElement
        copy.querySelectorAll('br').forEach(br => br.replaceWith('\n'))
        copy.querySelectorAll('div, p').forEach(d => d.append('\n'))
        const lang = child.dataset.lang ?? /language-([\w+#.-]+)/.exec(child.innerHTML.slice(0, 200))?.[1] ?? ''
        out.push({ t: 'code', text: copy.textContent!.replace(/[\u200b\ufeff]/g, '').replace(/\u00a0/g, ' ').replace(/\r\n?/g, '\n').replace(/\n$/, ''), lang })
      } else if (tag === 'BLOCKQUOTE' && css.borderStyle !== 'none' && css.border !== 'none') {            // Chrome's "indent" is a blockquote without a border
        flush()
        const blocks = own(), last = out[out.length - 1]
        if (last?.t === 'quote') last.blocks.push(...blocks); else if (blocks.length) out.push({ t: 'quote', blocks })
      } else if (tag === 'TABLE') {
        flush()
        const rows = [...(child as HTMLTableElement).rows].map(r => [...r.cells].map(c =>
          read(c, o, {}, preHere).flatMap((b, n): Run[] => ('runs' in b ? [...(n ? [run({ br: true }, {})] : []), ...b.runs] : [run({ text: plainText([b]) }, {})]))))
        const width = Math.max(0, ...rows.map(r => r.length))
        if (width === 1 || (width && rows.length === 1)) for (const r of rows) for (const c of r) out.push({ t: 'line', runs: tidy(c.map(x => (x.br ? run({ text: ' ' }, {}) : x))) })   // only used for layout
        else if (width) out.push({ t: 'table', rows: rows.map(r => Array.from({ length: width }, (_, i) => tidy(r[i] ?? []))) })
      } else if (BLOCK_TAGS.has(tag) || tag === 'BLOCKQUOTE' || ['block', 'flex', 'grid'].includes(css.display)) {
        flush()
        const outer = align, had = out.length
        align = sideOf(child) ?? outer
        walk(child, inner, preHere)
        flush()
        align = outer
        if (o.gaps && tag === 'P' && out.length > had && child.nextElementSibling) out.push({ ...EMPTY_LINE })
      } else walk(child, inner, preHere)
    }
  }
  walk(root, marks, inPre)
  flush()
  return out
}

function sideOf(el: HTMLElement): Align | undefined {
  const v = el.style.textAlign || el.getAttribute('align') || (el.tagName === 'CENTER' ? 'center' : '')
  return v === 'center' || v === 'right' ? v : undefined
}

function readList(el: HTMLElement, o: ReadOptions, m: Marks): Block | null {
  const items: Item[] = []
  for (const child of [...el.children] as HTMLElement[]) {
    if (child.tagName === 'UL' || child.tagName === 'OL') {                                 // Chrome puts an indented list beside its item, not inside
      const list = readList(child, o, m)
      if (list?.t !== 'list') continue
      if (items.length) items[items.length - 1].blocks.push(list); else items.push(...list.items)
      continue
    }
    if (SKIP_TAGS.has(child.tagName) || child.tagName === 'BR') continue
    const blocks = read(child, o, marksFrom(child, m, o))
    if (!blocks.length || blocks[0].t === 'list') blocks.unshift({ ...EMPTY_LINE })
    while (blocks.length > 1 && isEmptyLine(blocks[blocks.length - 1])) blocks.pop()
    const box = child.querySelector<HTMLInputElement>(':scope > input[type="checkbox"], :scope > p > input[type="checkbox"], :scope > label > input[type="checkbox"]')
    const done = child.dataset.task ? child.dataset.task === 'done' : box ? box.checked || box.hasAttribute('checked') : undefined
    items.push({ ...(done === undefined ? {} : { done }), blocks })
  }
  return items.length ? { t: 'list', start: el.tagName === 'OL' ? Number(el.getAttribute('start') ?? 1) || 1 : null, items } : null
}

const isEmptyLine = (b: Block): boolean => b.t === 'line' && !b.runs.length

function plainText(blocks: Block[]): string {
  const text = (runs: Run[]): string => runs.map(r => (r.br ? ' ' : r.img !== undefined ? '' : r.text)).join('')
  return blocks.map(b => {
    switch (b.t) {
      case 'line': case 'head': return text(b.runs)
      case 'rule':  return '———'
      case 'code':  return b.text
      case 'quote': return plainText(b.blocks)
      case 'table': return b.rows.map(r => r.map(text).join('\t')).join('\n')
      case 'list':  return b.items.map((it, i) => {
        const sign = it.done !== undefined ? (it.done ? '☑ ' : '☐ ') : b.start === null ? '• ' : `${b.start + i}. `
        return sign + plainText(it.blocks).replace(/\n/g, '\n   ')
      }).join('\n')
    }
  }).join('\n')
}

// ─── What the rest of the app uses ───────────────────────────────────────────

const body = (html: string): HTMLElement => new DOMParser().parseFromString(html, 'text/html').body

/** A note's Markdown as page HTML, safe to insert: only known tags and web links get through. */
export const markdownToHtml = (md: string): string => toHtml(parse(md))

/** The note window's content as Markdown. */
export const editorToMarkdown = (editor: HTMLElement): string => write(read(editor, { live: true, colors: 'all', gaps: false }))

/** HTML from an older note: keeps the look, including the colours that were picked. */
export const htmlToMarkdown = (html: string): string => write(read(body(html), { live: false, colors: 'chosen', gaps: false }))

/** HTML copied from a web page or document: keeps headings, lists, links, tables... but not that page's fonts and colours. */
export const pastedToMarkdown = (html: string): string => write(read(body(html), { live: false, colors: 'none', gaps: true }))

/** Just the words, one line per line. */
export const markdownToText = (md: string): string => plainText(parse(md))

/** The Markdown without the pictures' data at its end: what you would call the text of the file. */
export const withoutPictures = (md: string): string => { const at = md.search(/\n\n\[image-1\]: data:/); return at < 0 ? md : md.slice(0, at) }

/** For a downloaded file: two spaces at the end of a line make every other Markdown program keep the line break. */
export function markdownForFile(md: string): string {
  let fenced = false
  const lines = md.split('\n')
  return lines.map((l, i) => {
    if (FENCE.test(l)) { fenced = !fenced; return l }
    const next = lines[i + 1] ?? ''
    const text = (v: string): boolean => !!v.trim() && !HEAD.test(v) && !RULE.test(v) && !v.trimStart().startsWith('|') && !IMAGE_DEF.test(v) && !FENCE.test(v)
    return !fenced && text(l) && text(next) && !marker(next) ? `${l}  ` : l
  }).join('\n') + '\n'
}

export const countWords = (text: string): number => text.match(/\S+/g)?.length ?? 0
