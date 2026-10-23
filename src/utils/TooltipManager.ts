// Global tooltip system — attach data-tooltip="Label" to any element
// Replaces ugly browser title= tooltips with a branded dark card + arrow

class TooltipManager {
  private el: HTMLElement | null = null
  private showTimer: ReturnType<typeof setTimeout> | null = null

  init(): void {
    document.addEventListener('mouseover', (e) => {
      const target = this.getTooltipTarget(e.target as HTMLElement)
      if (target) {
        if (this.showTimer) clearTimeout(this.showTimer)
        this.showTimer = setTimeout(() => this.show(target), 350)
      } else {
        this.cancelAndHide()
      }
    })

    document.addEventListener('mouseout', (e) => {
      const related = e.relatedTarget as HTMLElement | null
      if (!related || !this.el?.contains(related)) {
        this.cancelAndHide()
      }
    })

    // Keyboard users get the same hints
    document.addEventListener('focusin', (e) => {
      const target = this.getTooltipTarget(e.target as HTMLElement)
      if (target && (e.target as HTMLElement).matches?.(':focus-visible')) {
        this.showTimer = setTimeout(() => this.show(target), 200)
      }
    })
    document.addEventListener('focusout', () => this.cancelAndHide())

    document.addEventListener('mousedown', () => this.cancelAndHide())
    document.addEventListener('scroll', () => this.cancelAndHide(), { passive: true })
  }

  private getTooltipTarget(el: HTMLElement): HTMLElement | null {
    let current: HTMLElement | null = el
    while (current && current !== document.body) {
      if (current.dataset.tooltip) return current
      current = current.parentElement
    }
    return null
  }

  private show(el: HTMLElement): void {
    this.hide()

    const text = el.dataset.tooltip
    if (!text) return

    this.el = document.createElement('div')
    this.el.className = 'scopiel-tooltip'
    this.el.setAttribute('role', 'tooltip')
    this.el.setAttribute('aria-hidden', 'true')
    // Trailing "[X]" becomes a keycap
    const m = text.match(/^(.*?)\s*\[([^\]]+)\]\s*$/)
    const textEl = document.createElement('span')
    textEl.className = 'scopiel-tooltip__text'
    textEl.append(document.createTextNode(m ? m[1] : text))
    if (m) {
      const kbd = document.createElement('kbd')
      kbd.className = 'scopiel-tooltip__kbd'
      kbd.textContent = m[2]
      textEl.append(kbd)
    }
    this.el.appendChild(textEl)
    document.body.appendChild(this.el)

    // Position after append so we can measure
    requestAnimationFrame(() => {
      if (!this.el) return
      const elRect  = el.getBoundingClientRect()
      const tipRect = this.el.getBoundingClientRect()
      const MARGIN  = 8

      let top  = elRect.top - tipRect.height - 10
      let left = elRect.left + elRect.width / 2 - tipRect.width / 2

      // Flip to bottom if not enough space above
      const flipToBottom = top < MARGIN
      if (flipToBottom) {
        top = elRect.bottom + 10
        this.el.classList.add('scopiel-tooltip--below')
      }

      // Keep within viewport horizontally
      left = Math.max(MARGIN, Math.min(left, window.innerWidth - tipRect.width - MARGIN))

      this.el.style.left = `${left}px`
      this.el.style.top  = `${top}px`
      this.el.classList.add('scopiel-tooltip--visible')
    })
  }

  private hide(): void {
    this.el?.remove()
    this.el = null
  }

  private cancelAndHide(): void {
    if (this.showTimer) { clearTimeout(this.showTimer); this.showTimer = null }
    this.hide()
  }
}

export const tooltipManager = new TooltipManager()
