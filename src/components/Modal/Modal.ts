interface ModalOptions {
  title: string
  content: HTMLElement | string
  size?: 'sm' | 'md' | 'lg'
  onClose?: () => void
}

export class Modal {
  private readonly overlay: HTMLElement
  private readonly panel: HTMLElement
  private readonly body: HTMLElement
  private readonly onCloseCb?: () => void

  constructor({ title, content, size = 'md', onClose }: ModalOptions) {
    this.onCloseCb = onClose

    this.overlay = document.createElement('div')
    this.overlay.className = 'modal-overlay'
    this.overlay.setAttribute('role', 'dialog')
    this.overlay.setAttribute('aria-modal', 'true')
    this.overlay.setAttribute('aria-label', title)

    this.panel = document.createElement('div')
    this.panel.className = `modal modal--${size}`

    const header = document.createElement('div')
    header.className = 'modal__header'
    header.innerHTML = `
      <h3 class="modal__title">${title}</h3>
      <button class="btn btn--icon modal__close" aria-label="Close">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
        </svg>
      </button>
    `

    this.body = document.createElement('div')
    this.body.className = 'modal__body'
    this.setContent(content)

    this.panel.appendChild(header)
    this.panel.appendChild(this.body)
    this.overlay.appendChild(this.panel)

    header.querySelector('.modal__close')!.addEventListener('click', () => this.close())
    this.overlay.addEventListener('click', (e) => { if (e.target === this.overlay) this.close() })

    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') { this.close(); document.removeEventListener('keydown', onKeyDown) } }
    document.addEventListener('keydown', onKeyDown)
  }

  open(): void {
    document.body.appendChild(this.overlay)
    requestAnimationFrame(() => this.overlay.classList.add('modal-overlay--visible'))
  }

  close(): void {
    this.overlay.classList.remove('modal-overlay--visible')
    this.overlay.addEventListener('transitionend', () => {
      this.overlay.remove()
      this.onCloseCb?.()
    }, { once: true })
  }

  setContent(content: HTMLElement | string): void {
    this.body.innerHTML = ''
    typeof content === 'string'
      ? (this.body.innerHTML = content)
      : this.body.appendChild(content)
  }
}
