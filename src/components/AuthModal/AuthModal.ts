import { authModule } from '@/modules/auth'
import { authConfig } from '@/modules/authConfig'
import { eventBus } from '@/utils/EventBus'
import type { AuthSettings } from '@/modules/authConfig'

type Step = 'email' | 'otp'

export class AuthModal {
  private readonly overlay: HTMLElement
  private readonly panel: HTMLElement
  private step: Step = 'email'
  private pendingEmail = ''
  private settings: AuthSettings = {
    email_otp_enabled:   true,
    google_enabled:      true,
    default_otp_enabled: false,
    default_otp_code:    '000000',
    updated_at:          '',
  }

  constructor() {
    this.overlay = document.createElement('div')
    this.overlay.className = 'modal-overlay'
    this.overlay.setAttribute('role', 'dialog')
    this.overlay.setAttribute('aria-modal', 'true')
    this.overlay.setAttribute('aria-label', 'Sign in to SCOPIEL')

    this.panel = document.createElement('div')
    this.panel.className = 'modal auth-modal'
    this.overlay.appendChild(this.panel)

    eventBus.on('auth:signed-in', () => this.hide())
  }

  async show(): Promise<void> {
    // Load auth settings before rendering
    this.settings = await authConfig.get()
    this.renderEmail()
    document.body.appendChild(this.overlay)
    requestAnimationFrame(() => this.overlay.classList.add('modal-overlay--visible'))
  }

  hide(): void {
    this.overlay.classList.remove('modal-overlay--visible')
    this.overlay.addEventListener('transitionend', () => this.overlay.remove(), { once: true })
  }

  // ─── Step 1: Email / options ──────────────────────────────────────────────

  private renderEmail(): void {
    this.step = 'email'
    const { email_otp_enabled, google_enabled } = this.settings

    // If both disabled — show a message (edge case, admin locked everyone out)
    if (!email_otp_enabled && !google_enabled) {
      this.panel.innerHTML = `
        <span class="auth-modal__logo-text">SCOPIEL</span>
        <h2 class="auth-modal__title">Sign-in unavailable</h2>
        <p class="auth-modal__subtitle">Authentication is currently disabled. Contact the admin.</p>
        <button class="auth-modal__skip" id="skip-btn">Continue without signing in →</button>
      `
      this.panel.querySelector('#skip-btn')!.addEventListener('click', () => {
        authModule.setSkipped(true)
        this.hide()
      })
      return
    }

    this.panel.innerHTML = `
      <span class="auth-modal__logo-text">SCOPIEL</span>
      <h2 class="auth-modal__title">Welcome</h2>
      <p class="auth-modal__subtitle">
        Sign in to sync your workspace.<br>Free for 30 days. No credit card.
      </p>

      ${email_otp_enabled ? `
        <form class="auth-modal__form" id="otp-form" novalidate>
          <input
            class="input auth-modal__email-input"
            type="email"
            id="email-input"
            placeholder="your@email.com"
            autocomplete="email"
            required
            aria-label="Email address"
          />
          <p class="auth-modal__field-error" id="email-error" hidden></p>
          <button type="submit" class="btn btn--primary auth-modal__submit-btn" id="send-otp-btn">
            Continue with Email →
          </button>
        </form>
      ` : ''}

      ${email_otp_enabled && google_enabled ? `
        <div class="auth-modal__divider"><span>or</span></div>
      ` : ''}

      ${google_enabled ? `
        <button class="btn btn--google auth-modal__google-btn" id="google-btn" aria-label="Sign in with Google">
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
          </svg>
          Continue with Google
        </button>
      ` : ''}

      <button class="auth-modal__skip" id="skip-btn" aria-label="Continue without signing in">
        Continue without signing in →
      </button>
    `

    // Email OTP form
    if (email_otp_enabled) {
      const form      = this.panel.querySelector('#otp-form') as HTMLFormElement
      const emailInput = this.panel.querySelector('#email-input') as HTMLInputElement
      const sendBtn   = this.panel.querySelector('#send-otp-btn') as HTMLButtonElement
      const errorEl   = this.panel.querySelector('#email-error') as HTMLElement

      form.addEventListener('submit', async (e) => {
        e.preventDefault()
        const email = emailInput.value.trim()
        if (!email || !email.includes('@')) {
          errorEl.textContent = 'Enter a valid email address.'
          errorEl.hidden = false
          emailInput.focus()
          return
        }
        errorEl.hidden = true
        this.pendingEmail = email

        // If default OTP bypass is enabled — skip email sending entirely
        if (this.settings.default_otp_enabled) {
          this.renderOtp()
          return
        }

        // Normal flow: send OTP via email
        sendBtn.disabled = true
        sendBtn.textContent = 'Sending…'
        const { error } = await authModule.sendOtp(email)
        if (error) {
          errorEl.textContent = error
          errorEl.hidden = false
          sendBtn.disabled = false
          sendBtn.textContent = 'Continue with Email →'
          return
        }
        this.renderOtp()
      })
      requestAnimationFrame(() => emailInput.focus())
    }

    // Google OAuth
    if (google_enabled) {
      const googleBtn = this.panel.querySelector('#google-btn') as HTMLButtonElement
      googleBtn.addEventListener('click', async () => {
        googleBtn.disabled  = true
        googleBtn.innerHTML = `<span class="spinner"></span> Opening Google…`
        await authModule.signInWithGoogle()
        googleBtn.disabled  = false
        googleBtn.innerHTML = `Continue with Google`
      })
    }

    this.panel.querySelector('#skip-btn')!.addEventListener('click', () => {
      authModule.setSkipped(true)
      this.hide()
    })
  }

  // ─── Step 2: OTP input ────────────────────────────────────────────────────

  private renderOtp(): void {
    this.step = 'otp'
    this.panel.innerHTML = `
      <button class="auth-modal__back btn btn--icon" id="back-btn" aria-label="Back">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <polyline points="15 18 9 12 15 6"/>
        </svg>
      </button>

      <span class="auth-modal__logo-text">SCOPIEL</span>
      <h2 class="auth-modal__title">
        ${this.settings.default_otp_enabled ? 'Enter your code' : 'Check your email'}
      </h2>
      <p class="auth-modal__subtitle">
        ${this.settings.default_otp_enabled
          ? `Enter the bypass code to sign in as<br><strong>${this.pendingEmail}</strong>`
          : `6-digit code sent to<br><strong>${this.pendingEmail}</strong>`
        }
      </p>

      <form class="auth-modal__form" id="verify-form" novalidate>
        <input
          class="input auth-modal__otp-input"
          type="text"
          id="otp-input"
          placeholder="${this.settings.default_otp_enabled ? '——————' : '000000'}"
          maxlength="20"
          inputmode="${this.settings.default_otp_enabled ? 'text' : 'numeric'}"
          autocomplete="one-time-code"
          aria-label="Sign-in code"
        />
        <p class="auth-modal__field-error" id="otp-error" hidden></p>
        <button type="submit" class="btn btn--primary auth-modal__submit-btn" id="verify-btn">
          Sign in →
        </button>
      </form>

      ${!this.settings.default_otp_enabled ? `
        <button class="auth-modal__resend" id="resend-btn">Didn't get it? Resend code</button>
      ` : ''}
    `

    const form      = this.panel.querySelector('#verify-form') as HTMLFormElement
    const otpInput  = this.panel.querySelector('#otp-input') as HTMLInputElement
    const verifyBtn = this.panel.querySelector('#verify-btn') as HTMLButtonElement
    const errorEl   = this.panel.querySelector('#otp-error') as HTMLElement

    // Only restrict to digits for real OTP — bypass code can be anything
    if (!this.settings.default_otp_enabled) {
      otpInput.addEventListener('input', () => {
        otpInput.value = otpInput.value.replace(/\D/g, '').slice(0, 6)
      })
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault()
      const token = otpInput.value.trim()
      if (!token) {
        errorEl.textContent = 'Enter your sign-in code.'
        errorEl.hidden = false
        return
      }
      errorEl.hidden = true
      verifyBtn.disabled = true
      verifyBtn.textContent = 'Verifying…'
      const { error } = await authModule.verifyOtp(this.pendingEmail, token)
      if (error) {
        errorEl.textContent = 'Invalid or expired code. Try again.'
        errorEl.hidden = false
        verifyBtn.disabled = false
        verifyBtn.textContent = 'Sign in →'
        otpInput.value = ''
        otpInput.focus()
      }
    })

    this.panel.querySelector('#back-btn')!.addEventListener('click', () => this.renderEmail())

    this.panel.querySelector('#resend-btn')?.addEventListener('click', async () => {
      const btn = this.panel.querySelector('#resend-btn') as HTMLButtonElement
      btn.disabled = true
      btn.textContent = 'Sending…'
      await authModule.sendOtp(this.pendingEmail)
      btn.textContent = 'Code resent!'
      setTimeout(() => { btn.disabled = false; btn.textContent = "Didn't get it? Resend code" }, 6000)
    })

    requestAnimationFrame(() => otpInput.focus())
  }
}
