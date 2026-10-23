import type { IconNode } from 'lucide'

/**
 * Render a Lucide icon as an inline SVG string.
 *
 *   import { Search } from 'lucide'
 *   el.innerHTML = `<button>${icon(Search, 18)}</button>`
 *
 * Icons inherit `currentColor`, so colour them with CSS `color`.
 * Always import icons by name (tree-shaken) — never `import * from 'lucide'`.
 */
export function icon(node: IconNode, size = 18, opts: { stroke?: number; cls?: string; fill?: boolean } = {}): string {
  const { stroke = 1.75, cls = '', fill = false } = opts
  const body = node
    .map(([tag, attrs]) => {
      const a = Object.entries(attrs as Record<string, string | number>)
        .map(([k, v]) => `${k}="${v}"`)
        .join(' ')
      return `<${tag} ${a}/>`
    })
    .join('')
  return (
    `<svg class="icon ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" ` +
    `fill="${fill ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="${stroke}" ` +
    `stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`
  )
}
