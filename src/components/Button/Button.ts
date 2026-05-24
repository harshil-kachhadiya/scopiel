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
  btn.className     = `btn btn--${variant}`
  btn.setAttribute('aria-label', ariaLabel ?? label)
  if (disabled) btn.disabled = true
  btn.innerHTML = icon ? `${icon}<span>${label}</span>` : label
  if (onClick) btn.addEventListener('click', onClick)
  return btn
}
