/**
 * Auto-link helpers for contenteditable editors (notes).
 * - Turns plain URLs into real <a> links that always open in a new tab.
 * - Keeps the caret exactly where the user was typing.
 */

const URL_RE = /\bhttps?:\/\/[^\s<>"']+/gi
const TRAILING = /[.,;:!?)\]}'"]+$/
const SAFE_PROTOCOL = /^(https?:|mailto:)/i

/** Text in links and code stays as it is. */
function textNodesOutsideLinks(root: HTMLElement): Text[] {
  const out: Text[] = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement?.closest('a, pre, code') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  })
  for (let n = walker.nextNode(); n; n = walker.nextNode()) out.push(n as Text)
  return out
}

/** Character offset of the caret from the start of the editor's text (anchors count too). */
function getCaretOffset(root: HTMLElement): number | null {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0 || !root.contains(sel.anchorNode)) return null
  const r = document.createRange()
  r.selectNodeContents(root)
  r.setEnd(sel.anchorNode!, sel.anchorOffset)
  return r.toString().length
}

function setCaretOffset(root: HTMLElement, offset: number): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let left = offset
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const len = (n as Text).length
    if (left <= len) {
      const range = document.createRange()
      range.setStart(n, left); range.collapse(true)
      const sel = window.getSelection()!
      sel.removeAllRanges(); sel.addRange(range)
      return
    }
    left -= len
  }
}

/** Wrap every bare URL in an <a target="_blank">. Returns true if anything changed. */
export function linkify(root: HTMLElement, keepCaret = true): boolean {
  const caret = keepCaret ? getCaretOffset(root) : null
  let changed = false

  for (const node of textNodesOutsideLinks(root)) {
    const text = node.data
    URL_RE.lastIndex = 0
    if (!URL_RE.test(text)) continue
    URL_RE.lastIndex = 0

    const frag = document.createDocumentFragment()
    let last = 0
    let m: RegExpExecArray | null
    while ((m = URL_RE.exec(text))) {
      const raw  = m[0]
      const url  = raw.replace(TRAILING, '')
      if (url.length < 11) continue                       // "https://x" is not worth linking
      const start = m.index
      if (start > last) frag.append(text.slice(last, start))
      const a = document.createElement('a')
      a.href = url; a.textContent = url
      a.target = '_blank'; a.rel = 'noopener noreferrer'
      frag.append(a)
      last = start + url.length
      URL_RE.lastIndex = last
    }
    if (last === 0) continue
    if (last < text.length) frag.append(text.slice(last))
    node.replaceWith(frag)
    changed = true
  }

  // Normalise links pasted from elsewhere
  root.querySelectorAll<HTMLAnchorElement>('a[href]').forEach(a => {
    if (!SAFE_PROTOCOL.test(a.getAttribute('href') ?? '')) { a.removeAttribute('href'); return }
    if (a.target !== '_blank') a.target = '_blank'
    if (a.rel !== 'noopener noreferrer') a.rel = 'noopener noreferrer'
  })

  if (changed && caret !== null) setCaretOffset(root, caret)
  return changed
}

/** Make links in a contenteditable clickable (browsers ignore clicks on them while editing). */
export function openLinksInNewTab(root: HTMLElement): void {
  root.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest?.('a[href]') as HTMLAnchorElement | null
    if (!a || !root.contains(a)) return
    const href = a.getAttribute('href') ?? ''
    if (!SAFE_PROTOCOL.test(href)) return
    e.preventDefault()
    window.open(href, '_blank', 'noopener,noreferrer')
  })
}
