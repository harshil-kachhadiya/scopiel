import { X } from 'lucide'
import { icon } from '@/utils/icons'

interface ModalOptions {
  title: string
  content: HTMLElement | string
  size?: 'sm' | 'md' | 'lg'
  onClose?: () => void
}

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'

export class Modal {
  private readonly overlay: HTMLElement
  private readonly panel: HTMLElement
  private readonly body: HTMLElement
  private readonly onCloseCb?: () => void
  private opener: HTMLElement | null = null
  private closing = false

  constructor({ title, content, size = 'md', onClose }: ModalOptions) {
    this.onCloseCb = onClose

    this.overlay = document.createElement('div')
    this.overlay.className = 'modal-overlay'

    this.panel = document.createElement('div')
    this.panel.className = `modal modal--${size}`
    this.panel.setAttribute('role', 'dialog')
    this.panel.setAttribute('aria-modal', 'true')
    this.panel.setAttribute('aria-label', title)

    const header = document.createElement('div')
    header.className = 'modal__header'
    const titleEl = document.createElement('h3')
    titleEl.className = 'modal__title'
    titleEl.textContent = title
    const closeBtn = document.createElement('button')
    closeBtn.type = 'button'
    closeBtn.className = 'btn btn--icon modal__close'
    closeBtn.setAttribute('aria-label', 'Close')
    closeBtn.setAttribute('data-tooltip', 'Close  [Esc]')
    closeBtn.innerHTML = icon(X, 18)
    header.append(titleEl, closeBtn)

    this.body = document.createElement('div')
    this.body.className = 'modal__body'
    this.setContent(content)

    this.panel.appendChild(header)
    this.panel.appendChild(this.body)
    this.overlay.appendChild(this.panel)

    closeBtn.addEventListener('click', () => this.close())
    this.overlay.addEventListener('mousedown', (e) => { if (e.target === this.overlay) this.close() })
    this.overlay.addEventListener('keydown', (e) => this.onKeyDown(e))
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (e.key === 'Escape') { e.stopPropagation(); this.close(); return }
    if (e.key !== 'Tab') return
    const items = [...this.panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(el => el.offsetParent !== null)
    if (!items.length) return
    const first = items[0]
    const last  = items[items.length - 1]
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
  }

  open(): void {
    this.closing = false
    this.opener = document.activeElement as HTMLElement | null
    document.body.appendChild(this.overlay)
    requestAnimationFrame(() => {
      this.overlay.classList.add('modal-overlay--visible')
      const target = this.panel.querySelector<HTMLElement>('[autofocus]')
        ?? this.panel.querySelector<HTMLElement>('input,textarea,select')
        ?? this.panel.querySelector<HTMLElement>('.modal__body button, .modal__body a')
        ?? this.panel.querySelector<HTMLElement>('.modal__close')
      target?.focus({ preventScroll: true })
    })
  }

  close(): void {
    if (this.closing) return
    this.closing = true
    this.overlay.classList.remove('modal-overlay--visible')
    let done = false
    const finish = () => {
      if (done) return
      done = true
      this.overlay.remove()
      this.opener?.focus?.({ preventScroll: true })
      this.onCloseCb?.()
    }
    this.overlay.addEventListener('transitionend', finish, { once: true })
    setTimeout(finish, 350) // fallback for reduced-motion
  }

  setContent(content: HTMLElement | string): void {
    this.body.innerHTML = ''
    typeof content === 'string'
      ? (this.body.innerHTML = content)
      : this.body.appendChild(content)
  }
}
