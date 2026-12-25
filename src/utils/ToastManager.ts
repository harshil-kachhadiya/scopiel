import { logger } from './Logger'
import { CircleCheck, CircleX, Info, TriangleAlert, X } from 'lucide'
import type { IconNode } from 'lucide'
import type { ToastType } from '@/types'
import { icon } from './icons'

interface ToastOptions {
  duration?: number
  action?: { label: string; onClick: () => void }
}

interface ActiveToast {
  el: HTMLElement
  message: string
  timer: ReturnType<typeof setTimeout>
}

const ICONS: Record<ToastType, IconNode> = {
  success: CircleCheck,
  error:   CircleX,
  warning: TriangleAlert,
  info:    Info,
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

    if (!options.action && this.queue.some(t => t.message === message)) return      // it is on screen already
    if (this.queue.length >= this.maxVisible) this.dismiss(this.queue[0])

    const { duration = 4000, action } = options
    const el = this.build(message, type, action)
    el.style.setProperty('--toast-duration', `${duration}ms`)

    this.container.appendChild(el)
    requestAnimationFrame(() => el.classList.add('toast--visible'))

    const timer = setTimeout(() => {
      const entry = this.queue.find((t) => t.el === el)
      if (entry) this.dismiss(entry)
    }, duration)

    this.queue.push({ el, message, timer })
  }

  success(msg: string, opts?: ToastOptions): void { this.show(msg, 'success', opts) }
  error  (msg: string, opts?: ToastOptions): void { this.show(msg, 'error',   opts) }
  warning(msg: string, opts?: ToastOptions): void { this.show(msg, 'warning', opts) }
  info   (msg: string, opts?: ToastOptions): void { this.show(msg, 'info',    opts) }

  /** After a delete: says what happened and offers the way back, long enough to read and reach the button. */
  undo(msg: string, onUndo: () => void): void {
    this.show(msg, 'info', { duration: 8000, action: { label: 'Undo', onClick: onUndo } })
  }

  private build(message: string, type: ToastType, action?: ToastOptions['action']): HTMLElement {
    const el = document.createElement('div')
    el.className = `toast toast--${type}`
    el.setAttribute('role', 'alert')
    el.innerHTML = `
      <span class="toast__icon">${icon(ICONS[type], 18)}</span>
      <span class="toast__message"></span>
      ${action ? '<button class="toast__action" type="button"></button>' : ''}
      <button class="toast__close" type="button" aria-label="Dismiss">${icon(X, 14)}</button>
      <span class="toast__progress" aria-hidden="true"></span>
    `
    el.querySelector('.toast__message')!.textContent = message
    if (action) el.querySelector('.toast__action')!.textContent = action.label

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
    this.queue = this.queue.filter((t) => t !== entry)
    let removed = false
    const finish = () => { if (removed) return; removed = true; entry.el.remove() }
    entry.el.addEventListener('transitionend', finish, { once: true })
    setTimeout(finish, 450) // fallback: reduced-motion / interrupted transitions
  }
}

export const toastManager = new ToastManager()
