import { logger } from './Logger'
import type { ToastType } from '@/types'

interface ToastOptions {
  duration?: number
  action?: { label: string; onClick: () => void }
}

interface ActiveToast {
  el: HTMLElement
  timer: ReturnType<typeof setTimeout>
}

const ICONS: Record<ToastType, string> = {
  success: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`,
  error:   `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`,
  warning: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
  info:    `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`,
}

class ToastManager {
  private container: HTMLElement | null = null
  private queue: ActiveToast[] = []
  private readonly maxVisible = 3

  init(): void {
    this.container = document.createElement('div')
    this.container.className = 'toast-container'
    this.container.setAttribute('aria-live', 'polite')
    this.container.setAttribute('aria-atomic', 'false')
    document.body.appendChild(this.container)
    logger.debug('ToastManager', 'Initialized')
  }

  show(message: string, type: ToastType = 'info', options: ToastOptions = {}): void {
    if (!this.container) {
      logger.warn('ToastManager', 'Not initialized — call init() first')
      return
    }

    if (this.queue.length >= this.maxVisible) this.dismiss(this.queue[0])

    const { duration = 4000, action } = options
    const el = this.build(message, type, action)

    this.container.appendChild(el)
    requestAnimationFrame(() => el.classList.add('toast--visible'))

    const timer = setTimeout(() => {
      const entry = this.queue.find((t) => t.el === el)
      if (entry) this.dismiss(entry)
    }, duration)

    this.queue.push({ el, timer })
  }

  success(msg: string, opts?: ToastOptions): void { this.show(msg, 'success', opts) }
  error  (msg: string, opts?: ToastOptions): void { this.show(msg, 'error',   opts) }
  warning(msg: string, opts?: ToastOptions): void { this.show(msg, 'warning', opts) }
  info   (msg: string, opts?: ToastOptions): void { this.show(msg, 'info',    opts) }

  private build(message: string, type: ToastType, action?: ToastOptions['action']): HTMLElement {
    const el = document.createElement('div')
    el.className = `toast toast--${type}`
    el.setAttribute('role', 'alert')
    el.innerHTML = `
      <span class="toast__icon">${ICONS[type]}</span>
      <span class="toast__message">${message}</span>
      ${action ? `<button class="toast__action btn btn--ghost">${action.label}</button>` : ''}
      <button class="toast__close btn btn--icon" aria-label="Dismiss">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
          <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
        </svg>
      </button>
    `

    el.querySelector('.toast__close')?.addEventListener('click', () => {
      const entry = this.queue.find((t) => t.el === el)
      if (entry) this.dismiss(entry)
    })

    if (action) {
      el.querySelector('.toast__action')?.addEventListener('click', () => {
        action.onClick()
        const entry = this.queue.find((t) => t.el === el)
        if (entry) this.dismiss(entry)
      })
    }

    return el
  }

  private dismiss(entry: ActiveToast): void {
    clearTimeout(entry.timer)
    entry.el.classList.remove('toast--visible')
    entry.el.addEventListener(
      'transitionend',
      () => {
        entry.el.remove()
        this.queue = this.queue.filter((t) => t !== entry)
      },
      { once: true },
    )
  }
}

export const toastManager = new ToastManager()
