import { authModule } from '@/modules/auth'
import { authConfig } from '@/modules/authConfig'
import { eventBus } from '@/utils/EventBus'
import type { AuthSettings } from '@/modules/authConfig'
import { icon } from '@/utils/icons'
import { trapFocus } from './focusTrap'
import { ArrowRight, ArrowLeft, Mail, KeyRound, Check, ShieldCheck, ShieldOff } from 'lucide'

const BRAND_MARK = `<img class="auth-brand__mark" src="/icons/icon.svg" alt="" width="40" height="40">`
const GOOGLE_SVG = `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg>`
const escapeHtml = (v: string): string =>
  v.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))
const errorMarkup = (id: string): string =>
  `<p class="auth-modal__field-error" id="${id}" role="alert" aria-live="polite" hidden></p>`
const RESEND_SECONDS = 30

type Step = 'email' | 'otp' | 'profile'

export class AuthModal {
  private readonly overlay: HTMLElement
  private readonly panel:   HTMLElement
  private step: Step = 'email'
  private releaseTrap: (() => void) | null = null
  private resendTimer: number | null = null
  private pendingEmail = ''
  private useCode = false                       // signing in with the admin access code instead of the emailed one
  private readonly required: boolean           // true: the app cannot be used without signing in (no skip, no backdrop dismiss)
  private settings: AuthSettings = {
    email_otp_enabled:   true,
    google_enabled:      true,
    default_otp_enabled: false,
    default_otp_code:    '',
    updated_at:          '',
    bypass_available:    false,
    premium:             null,
  }

  constructor(opts: { required?: boolean } = {}) {
    this.required = !!opts.required
    this.overlay = document.createElement('div')
    this.overlay.className = 'modal-overlay'
    this.overlay.setAttribute('role', 'dialog')
    this.overlay.setAttribute('aria-modal', 'true')
    this.overlay.setAttribute('aria-label', 'Sign in to Startnook')
    this.overlay.classList.add('modal-overlay--auth')

    this.panel = document.createElement('div')
    this.panel.className = 'modal auth-modal'
    this.overlay.appendChild(this.panel)

    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay && !this.required) this.skipAndHide()
    })

    this.stopListening = eventBus.on('auth:signed-in', () => {
      const user = authModule.getUser()
      if (user && !user.display_name) {
        this.renderProfile()
      } else {
        this.hide()
      }
    })
  }

  async show(): Promise<void> {
    this.settings = await authConfig.get()
    this.renderEmail()
    document.body.appendChild(this.overlay)
    this.releaseTrap = trapFocus(this.panel, () => { if (!this.required) this.skipAndHide() })
    requestAnimationFrame(() => this.overlay.classList.add('modal-overlay--visible'))
  }

  private readonly stopListening: () => void

  hide(): void {
    this.stopListening()
    this.releaseTrap?.()
    this.releaseTrap = null
    this.clearResendTimer()
    this.overlay.classList.remove('modal-overlay--visible')
    setTimeout(() => this.overlay.remove(), 400)          // not transitionend: it never fires when animations are off
  }

  private clearResendTimer(): void {
    if (this.resendTimer !== null) { window.clearInterval(this.resendTimer); this.resendTimer = null }
  }

  private skipAndHide(): void {
    if (this.required) return
    authModule.setSkipped(true)
    this.hide()
  }

  // ─── Step 1: Email ────────────────────────────────────────────────────────

  private renderEmail(): void {
    this.step = 'email'
    const { email_otp_enabled, google_enabled } = this.settings

    if (!email_otp_enabled && !google_enabled) {
      this.panel.innerHTML = `
        <div class="auth-modal__body">
          <div class="auth-modal__step-icon auth-modal__step-icon--muted">${icon(ShieldOff, 26)}</div>
          <h2 class="auth-modal__title">Sign-in unavailable</h2>
          <p class="auth-modal__subtitle">Authentication is currently disabled by the admin.</p>
          ${this.required ? '' : `<button class="auth-modal__skip" id="skip-btn">Continue without signing in ${icon(ArrowRight, 14)}</button>`}
        </div>
      `
      this.panel.querySelector('#skip-btn')?.addEventListener('click', () => this.skipAndHide())
      return
    }

    this.panel.innerHTML = `
      <div class="auth-modal__body">
        <div class="auth-modal__brand-wrap">
          ${BRAND_MARK}
          <span class="auth-modal__brand-name">Startnook</span>
        </div>

        <h2 class="auth-modal__title">Welcome to Startnook</h2>
        <p class="auth-modal__subtitle">Sign in to start. Your notes, shortcuts and settings stay in sync on every device.</p>
        <p class="auth-modal__perk">${icon(ShieldCheck, 14)}<span>${this.settings.premium === null ? '' : this.settings.premium ? 'Starts with a free trial &middot; ' : 'Everything is free &middot; '}No credit card</span></p>

        ${email_otp_enabled ? `
          <form class="auth-modal__form" id="otp-form" novalidate>
            <input class="input auth-modal__email-input" type="email" id="email-input"
                   placeholder="you@example.com" autocomplete="email" required aria-label="Email address"
                   aria-describedby="email-error" />
            ${errorMarkup('email-error')}
            <button type="submit" class="btn btn--primary auth-modal__submit-btn" id="send-otp-btn">
              <span class="auth-modal__btn-label">Continue with Email</span>${icon(ArrowRight, 16, { stroke: 2 })}
            </button>
          </form>
        ` : ''}

        ${email_otp_enabled && google_enabled ? `
          <div class="auth-modal__divider"><span>or</span></div>
        ` : ''}

        ${google_enabled ? `
          <button class="btn btn--google auth-modal__google-btn" id="google-btn" aria-label="Sign in with Google">
            ${GOOGLE_SVG}
            <span>Continue with Google</span>
          </button>
          ${errorMarkup('google-error')}
        ` : ''}

        ${this.settings.bypass_available ? `<button class="auth-modal__skip" id="code-link" type="button">Have an access code?</button>` : ''}
        ${this.required ? '' : `<button class="auth-modal__skip" id="skip-btn">Continue without signing in ${icon(ArrowRight, 14)}</button>`}
      </div>
    `

    this.panel.querySelector('#code-link')?.addEventListener('click', () => {
      const mail = (this.panel.querySelector('#email-input') as HTMLInputElement | null)?.value.trim() ?? ''
      const err = this.panel.querySelector('#email-error') as HTMLElement | null
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) { if (err) { err.textContent = 'Enter your email first.'; err.hidden = false } return }
      this.pendingEmail = mail; this.useCode = true; this.renderOtp()
    })

    if (email_otp_enabled) {
      const form        = this.panel.querySelector('#otp-form') as HTMLFormElement
      const emailInput  = this.panel.querySelector('#email-input') as HTMLInputElement
      const sendBtn     = this.panel.querySelector('#send-otp-btn') as HTMLButtonElement
      const errorEl     = this.panel.querySelector('#email-error') as HTMLElement

      form.addEventListener('submit', async (e) => {
        e.preventDefault()
        const email = emailInput.value.trim()
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          errorEl.textContent = 'Enter a valid email address.'
          errorEl.hidden = false
          emailInput.setAttribute('aria-invalid', 'true')
          emailInput.focus()
          return
        }
        errorEl.hidden = true
        this.pendingEmail = email

        sendBtn.disabled = true
        sendBtn.classList.add('is-loading')
        sendBtn.querySelector('.auth-modal__btn-label')!.textContent = 'Sending…'
        const { error } = await authModule.sendOtp(email)
        if (error) {
          errorEl.textContent = error
          errorEl.hidden = false
          sendBtn.disabled = false
          sendBtn.classList.remove('is-loading')
          sendBtn.querySelector('.auth-modal__btn-label')!.textContent = 'Continue with Email'
          return
        }
        this.renderOtp()
      })

      emailInput.addEventListener('input', () => {
        errorEl.hidden = true
        emailInput.removeAttribute('aria-invalid')
      })
      requestAnimationFrame(() => emailInput.focus())
    }

    if (google_enabled) {
      const googleBtn = this.panel.querySelector('#google-btn') as HTMLButtonElement
      const googleErr = this.panel.querySelector('#google-error') as HTMLElement

      googleBtn.addEventListener('click', async () => {
        googleErr.hidden = true
        googleBtn.disabled = true
        googleBtn.innerHTML = `<span class="spinner auth-modal__spinner"></span><span>Opening Google…</span>`

        const { error } = await authModule.signInWithGoogle()

        googleBtn.disabled = false
        googleBtn.innerHTML = `${GOOGLE_SVG}<span>Continue with Google</span>`

        if (error) {
          googleErr.textContent = error
          googleErr.hidden = false
        }
        // On success → auth:signed-in fires
      })
    }

    this.panel.querySelector('#skip-btn')?.addEventListener('click', () => this.skipAndHide())
  }

  // ─── Step 2: OTP ─────────────────────────────────────────────────────────

  private renderOtp(): void {
    this.step = 'otp'
    this.clearResendTimer()
    const isBypass = this.useCode

    this.panel.innerHTML = `
      <div class="auth-modal__body">
        <button class="auth-modal__back btn btn--icon" id="back-btn" type="button" aria-label="Go back">
          ${icon(ArrowLeft, 18, { stroke: 2 })}
        </button>

        <div class="auth-modal__step-icon">
          ${isBypass ? icon(KeyRound, 26) : icon(Mail, 26)}
        </div>

        <h2 class="auth-modal__title">${isBypass ? 'Enter access code' : 'Check your inbox'}</h2>
        <p class="auth-modal__subtitle">
          ${isBypass
            ? `Enter your access code for<br><strong>${escapeHtml(this.pendingEmail)}</strong>`
            : `We sent a 6-digit code to<br><strong>${escapeHtml(this.pendingEmail)}</strong>`
          }
        </p>

        <form class="auth-modal__form" id="verify-form" novalidate>
          ${isBypass
            ? `<input class="input auth-modal__otp-input" type="text" id="otp-input"
                      placeholder="access code" maxlength="64"
                      autocomplete="one-time-code" aria-label="Access code" aria-describedby="otp-error" />`
            : `<div class="auth-otp-grid" id="otp-grid" role="group" aria-label="6-digit verification code">
                ${Array.from({ length: 6 }, (_, i) => `
                  <input class="auth-otp-cell" type="text" inputmode="numeric" maxlength="1"
                         data-index="${i}" aria-label="Digit ${i + 1}"
                         autocomplete="${i === 0 ? 'one-time-code' : 'off'}" />
                `).join('')}
               </div>`
          }
          ${errorMarkup('otp-error')}
          <button type="submit" class="btn btn--primary auth-modal__submit-btn" id="verify-btn">
            <span class="auth-modal__btn-label">Sign in</span>${icon(ArrowRight, 16, { stroke: 2 })}
          </button>
        </form>

        ${!isBypass ? `
          <button class="auth-modal__resend" id="resend-btn" type="button">Resend code</button>
        ` : ''}
      </div>
    `

    const form      = this.panel.querySelector('#verify-form') as HTMLFormElement
    const errorEl   = this.panel.querySelector('#otp-error') as HTMLElement
    const verifyBtn = this.panel.querySelector('#verify-btn') as HTMLButtonElement
    const verifyLbl = verifyBtn.querySelector('.auth-modal__btn-label') as HTMLElement
    const grid      = this.panel.querySelector('#otp-grid') as HTMLElement | null

    const setError = (msg: string): void => {
      errorEl.textContent = msg
      errorEl.hidden = false
      grid?.classList.add('auth-otp-grid--error')
    }
    const clearError = (): void => {
      errorEl.hidden = true
      grid?.classList.remove('auth-otp-grid--error')
    }

    let getToken: () => string

    if (isBypass) {
      const input = this.panel.querySelector('#otp-input') as HTMLInputElement
      getToken = () => input.value.trim()
      input.addEventListener('input', clearError)
      requestAnimationFrame(() => input.focus())
    } else {
      const cells = Array.from(this.panel.querySelectorAll<HTMLInputElement>('.auth-otp-cell'))
      const sync = (): void => cells.forEach(c => c.classList.toggle('is-filled', !!c.value))

      cells.forEach((cell, i) => {
        cell.addEventListener('input', () => {
          clearError()
          cell.value = cell.value.replace(/\D/g, '').slice(-1)
          sync()
          if (cell.value && i < cells.length - 1) cells[i + 1].focus()
          if (cells.every(c => c.value)) form.requestSubmit()
        })
        cell.addEventListener('focus', () => cell.select())
        cell.addEventListener('keydown', (e: KeyboardEvent) => {
          if (e.key === 'Backspace' && !cell.value && i > 0) {
            cells[i - 1].value = ''
            sync()
            cells[i - 1].focus()
          }
          if (e.key === 'ArrowLeft'  && i > 0)                cells[i - 1].focus()
          if (e.key === 'ArrowRight' && i < cells.length - 1) cells[i + 1].focus()
        })
        cell.addEventListener('paste', (e: ClipboardEvent) => {
          e.preventDefault()
          clearError()
          const digits = e.clipboardData?.getData('text')?.replace(/\D/g, '').slice(0, 6) ?? ''
          digits.split('').forEach((ch, j) => { if (cells[j]) cells[j].value = ch })
          sync()
          cells[Math.min(digits.length, cells.length - 1)]?.focus()
          if (digits.length === 6) form.requestSubmit()
        })
      })

      getToken = () => cells.map(c => c.value).join('')
      requestAnimationFrame(() => { if (!cells.includes(document.activeElement as HTMLInputElement)) cells[0].focus() })      // on a slow computer typing may have begun
    }

    let verifying = false
    form.addEventListener('submit', async (e) => {
      e.preventDefault()
      if (verifying) return
      const token = getToken()
      if (!token || (!isBypass && token.length < 6)) {
        setError('Enter the complete sign-in code.')
        return
      }
      clearError()
      verifying = true
      verifyBtn.disabled = true
      verifyBtn.classList.add('is-loading')
      verifyLbl.textContent = 'Verifying…'

      const { error } = isBypass ? await authModule.signInWithAccessCode(this.pendingEmail, token) : await authModule.verifyOtp(this.pendingEmail, token)
      verifying = false
      if (error) {
        setError(isBypass ? 'That access code did not work.' : 'Invalid or expired code. Try again.')
        verifyBtn.disabled = false
        verifyBtn.classList.remove('is-loading')
        verifyLbl.textContent = 'Sign in'
        if (!isBypass) {
          const cells = Array.from(this.panel.querySelectorAll<HTMLInputElement>('.auth-otp-cell'))
          cells.forEach(c => { c.value = ''; c.classList.remove('is-filled') })
          cells[0]?.focus()
        }
      }
      // On success → auth:signed-in fires → renderProfile or hide
    })

    this.panel.querySelector('#back-btn')?.addEventListener('click', () => {
      this.clearResendTimer()
      this.useCode = false
      this.renderEmail()
    })

    const resendBtn = this.panel.querySelector('#resend-btn') as HTMLButtonElement | null
    if (resendBtn) {
      const startCountdown = (): void => {
        this.clearResendTimer()
        let left = RESEND_SECONDS
        resendBtn.disabled = true
        resendBtn.textContent = `Resend code in ${left}s`
        this.resendTimer = window.setInterval(() => {
          left -= 1
          if (left <= 0) {
            this.clearResendTimer()
            resendBtn.disabled = false
            resendBtn.textContent = 'Resend code'
          } else {
            resendBtn.textContent = `Resend code in ${left}s`
          }
        }, 1000)
      }
      startCountdown()

      resendBtn.addEventListener('click', async () => {
        resendBtn.disabled = true
        resendBtn.textContent = 'Sending…'
        const { error } = await authModule.sendOtp(this.pendingEmail)
        if (error) {
          setError(error)
          resendBtn.disabled = false
          resendBtn.textContent = 'Resend code'
          return
        }
        clearError()
        startCountdown()
      })
    }
  }

  // ─── Step 3: Profile completion ───────────────────────────────────────────

  private renderProfile(): void {
    this.step = 'profile'
    this.clearResendTimer()
    const user         = authModule.getUser()
    const emailPrefix  = user?.email?.split('@')[0] ?? ''
    const suggested    = emailPrefix.replace(/[._\-]/g, ' ').replace(/\b\w/g, l => l.toUpperCase())

    this.panel.innerHTML = `
      <div class="auth-modal__body">
        <div class="auth-modal__success-icon">${icon(Check, 28, { stroke: 2.5 })}</div>

        <h2 class="auth-modal__title">You're in</h2>
        <p class="auth-modal__subtitle">What should we call you?</p>

        <form class="auth-modal__form" id="profile-form" novalidate>
          <input class="input auth-modal__email-input" type="text" id="name-input"
                 placeholder="Your name" maxlength="40" aria-label="Display name"
                 aria-describedby="name-error"
                 value="${escapeHtml(suggested)}" autocomplete="name" />
          ${errorMarkup('name-error')}
          <button type="submit" class="btn btn--primary auth-modal__submit-btn" id="save-btn">
            <span class="auth-modal__btn-label">Save &amp; continue</span>${icon(ArrowRight, 16, { stroke: 2 })}
          </button>
        </form>

        <button class="auth-modal__skip" id="skip-profile" type="button">Skip for now ${icon(ArrowRight, 14)}</button>
      </div>
    `

    const form      = this.panel.querySelector('#profile-form') as HTMLFormElement
    const nameInput = this.panel.querySelector('#name-input') as HTMLInputElement
    const saveBtn   = this.panel.querySelector('#save-btn') as HTMLButtonElement
    const saveLbl   = saveBtn.querySelector('.auth-modal__btn-label') as HTMLElement
    const errorEl   = this.panel.querySelector('#name-error') as HTMLElement

    nameInput.addEventListener('input', () => { errorEl.hidden = true })

    form.addEventListener('submit', async (e) => {
      e.preventDefault()
      const name = nameInput.value.trim()
      if (!name) { errorEl.textContent = 'Enter a name.'; errorEl.hidden = false; nameInput.focus(); return }
      errorEl.hidden = true
      saveBtn.disabled = true
      saveBtn.classList.add('is-loading')
      saveLbl.textContent = 'Saving…'
      const { error } = await authModule.updateProfile(name)
      if (error) {
        errorEl.textContent = error
        errorEl.hidden = false
        saveBtn.disabled = false
        saveBtn.classList.remove('is-loading')
        saveLbl.textContent = 'Save & continue'
        return
      }
      this.hide()
    })

    this.panel.querySelector('#skip-profile')!.addEventListener('click', () => this.hide())

    requestAnimationFrame(() => {
      nameInput.focus()
      nameInput.select()
    })
  }
}
