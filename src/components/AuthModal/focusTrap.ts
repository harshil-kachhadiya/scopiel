/** Trap Tab focus inside `container` and call `onEscape` on Esc. Returns a release fn. */
export function trapFocus(container: HTMLElement, onEscape: () => void): () => void {
  const previouslyFocused = document.activeElement as HTMLElement | null
  const selector =
    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      onEscape()
      return
    }
    if (e.key !== 'Tab') return
    const items = Array.from(container.querySelectorAll<HTMLElement>(selector)).filter(el => el.offsetParent !== null)
    if (!items.length) return
    const first = items[0]
    const last = items[items.length - 1]
    const active = document.activeElement as HTMLElement | null
    if (e.shiftKey && (active === first || !container.contains(active))) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && (active === last || !container.contains(active))) {
      e.preventDefault()
      first.focus()
    }
  }

  document.addEventListener('keydown', onKey, true)
  return () => {
    document.removeEventListener('keydown', onKey, true)
    previouslyFocused?.focus?.()
  }
}
