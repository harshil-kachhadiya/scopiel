type Variant = 'primary' | 'ghost' | 'icon'

interface ButtonOptions {
  label: string
  ariaLabel?: string
  variant?: Variant
  icon?: string
  disabled?: boolean
  onClick?: (e: MouseEvent) => void
}

export function createButton(opts: ButtonOptions): HTMLButtonElement {
  const { label, ariaLabel, variant = 'primary', icon, disabled, onClick } = opts
  const btn = document.createElement('button')
  btn.type          = 'button'
  btn.className     = `btn btn--${variant}`
  btn.setAttribute('aria-label', ariaLabel ?? label)
  if (disabled) btn.disabled = true
  if (variant === 'icon' && !icon) {
    btn.textContent = label
  } else {
    btn.innerHTML = icon ? `${icon}${variant === 'icon' ? '' : '<span class="btn__label"></span>'}` : '<span class="btn__label"></span>'
    const labelEl = btn.querySelector('.btn__label')
    if (labelEl) labelEl.textContent = label
  }
  if (variant === 'icon') btn.setAttribute('data-tooltip', ariaLabel ?? label)
  if (onClick) btn.addEventListener('click', onClick)
  return btn
}
