import { authModule } from '@/modules/auth'
import { authConfig } from '@/modules/authConfig'
import { eventBus } from '@/utils/EventBus'
import type { AuthSettings } from '@/modules/authConfig'

type Step = 'email' | 'otp' | 'profile'

export class AuthModal {
  private readonly overlay: HTMLElement
  private readonly panel:   HTMLElement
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

    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.skipAndHide()
    })

    eventBus.on('auth:signed-in', () => {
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
    requestAnimationFrame(() => this.overlay.classList.add('modal-overlay--visible'))
  }

  hide(): void {
    this.overlay.classList.remove('modal-overlay--visible')
    this.overlay.addEventListener('transitionend', () => this.overlay.remove(), { once: true })
  }

  private skipAndHide(): void {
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
          <span class="auth-modal__logo-text">SCOPIEL</span>
          <h2 class="auth-modal__title">Sign-in unavailable</h2>
          <p class="auth-modal__subtitle">Authentication is currently disabled by the admin.</p>
          <button class="auth-modal__skip" id="skip-btn">Continue without signing in →</button>
        </div>
      `
      this.panel.querySelector('#skip-btn')!.addEventListener('click', () => this.skipAndHide())
      return
    }

    this.panel.innerHTML = `
      <div class="auth-modal__body">
        <div class="auth-modal__brand-wrap">
          <svg width="44" height="44" viewBox="0 0 44 44" fill="none" aria-hidden="true">
            <rect width="44" height="44" rx="12" fill="var(--color-accent-primary)"/>
            <path d="M22 10 L30 18 H14 Z M22 34 L14 26 H30 Z M10 22 L18 14 V30 Z M34 22 L26 30 V14 Z"
                  fill="white" opacity="0.9"/>
          </svg>
          <span class="auth-modal__brand-name">SCOPIEL</span>
        </div>

        <h2 class="auth-modal__title">Welcome back</h2>
        <p class="auth-modal__subtitle">Sign in to sync your workspace across devices.<br>Free 30-day trial · No credit card.</p>

        ${email_otp_enabled ? `
          <form class="auth-modal__form" id="otp-form" novalidate>
            <input class="input auth-modal__email-input" type="email" id="email-input"
                   placeholder="your@email.com" autocomplete="email" required aria-label="Email address" />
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
          <p class="auth-modal__field-error" id="google-error" hidden></p>
        ` : ''}

        <button class="auth-modal__skip" id="skip-btn">Continue without signing in →</button>
      </div>
    `

    if (email_otp_enabled) {
      const form        = this.panel.querySelector('#otp-form') as HTMLFormElement
      const emailInput  = this.panel.querySelector('#email-input') as HTMLInputElement
      const sendBtn     = this.panel.querySelector('#send-otp-btn') as HTMLButtonElement
      const errorEl     = this.panel.querySelector('#email-error') as HTMLElement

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

        if (this.settings.default_otp_enabled) {
          this.renderOtp()
          return
        }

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

    if (google_enabled) {
      const googleBtn = this.panel.querySelector('#google-btn') as HTMLButtonElement
      const googleErr = this.panel.querySelector('#google-error') as HTMLElement

      googleBtn.addEventListener('click', async () => {
        googleErr.hidden = true
        googleBtn.disabled = true
        googleBtn.innerHTML = `<span class="spinner" style="width:16px;height:16px;border-width:2px;margin-right:8px"></span>Opening Google…`

        const { error } = await authModule.signInWithGoogle()

        googleBtn.disabled = false
        googleBtn.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg>Continue with Google`

        if (error) {
          googleErr.textContent = error
          googleErr.hidden = false
        }
        // On success → auth:signed-in fires
      })
    }

    this.panel.querySelector('#skip-btn')!.addEventListener('click', () => this.skipAndHide())
  }

  // ─── Step 2: OTP ─────────────────────────────────────────────────────────

  private renderOtp(): void {
    this.step = 'otp'
    const isBypass = this.settings.default_otp_enabled

    this.panel.innerHTML = `
      <div class="auth-modal__body">
        <button class="auth-modal__back btn btn--icon" id="back-btn" aria-label="Go back">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <polyline points="15 18 9 12 15 6"/>
          </svg>
        </button>

        <div class="auth-modal__step-icon">
          ${isBypass
            ? `<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="var(--color-accent-primary)" stroke-width="1.5" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`
            : `<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="var(--color-accent-primary)" stroke-width="1.5" aria-hidden="true"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>`
          }
        </div>

        <h2 class="auth-modal__title">${isBypass ? 'Enter access code' : 'Check your inbox'}</h2>
        <p class="auth-modal__subtitle">
          ${isBypass
            ? `Enter the bypass code to sign in.`
            : `We sent a 6-digit code to<br><strong>${this.pendingEmail}</strong>`
          }
        </p>

        <form class="auth-modal__form" id="verify-form" novalidate>
          ${isBypass
            ? `<input class="input auth-modal__otp-input" type="text" id="otp-input"
                      placeholder="bypass code" maxlength="20"
                      autocomplete="one-time-code" aria-label="Access code" />`
            : `<div class="auth-otp-grid" id="otp-grid" role="group" aria-label="6-digit verification code">
                ${Array.from({ length: 6 }, (_, i) => `
                  <input class="auth-otp-cell" type="text" inputmode="numeric" maxlength="1"
                         data-index="${i}" aria-label="Digit ${i + 1}"
                         autocomplete="${i === 0 ? 'one-time-code' : 'off'}" />
                `).join('')}
               </div>`
          }
          <p class="auth-modal__field-error" id="otp-error" hidden></p>
          <button type="submit" class="btn btn--primary auth-modal__submit-btn" id="verify-btn">
            Sign in →
          </button>
        </form>

        ${!isBypass ? `
          <button class="auth-modal__resend" id="resend-btn">Didn't receive it? Resend code</button>
        ` : ''}
      </div>
    `

    const form      = this.panel.querySelector('#verify-form') as HTMLFormElement
    const errorEl   = this.panel.querySelector('#otp-error') as HTMLElement
    const verifyBtn = this.panel.querySelector('#verify-btn') as HTMLButtonElement

    let getToken: () => string

    if (isBypass) {
      const input = this.panel.querySelector('#otp-input') as HTMLInputElement
      getToken = () => input.value.trim()
      requestAnimationFrame(() => input.focus())
    } else {
      const cells = Array.from(this.panel.querySelectorAll<HTMLInputElement>('.auth-otp-cell'))

      cells.forEach((cell, i) => {
        cell.addEventListener('input', () => {
          cell.value = cell.value.replace(/\D/g, '').slice(-1)
          if (cell.value && i < cells.length - 1) cells[i + 1].focus()
          if (cells.every(c => c.value)) form.dispatchEvent(new Event('submit'))
        })
        cell.addEventListener('keydown', (e: KeyboardEvent) => {
          if (e.key === 'Backspace' && !cell.value && i > 0) {
            cells[i - 1].value = ''
            cells[i - 1].focus()
          }
          if (e.key === 'ArrowLeft'  && i > 0)              cells[i - 1].focus()
          if (e.key === 'ArrowRight' && i < cells.length - 1) cells[i + 1].focus()
        })
        cell.addEventListener('paste', (e: ClipboardEvent) => {
          e.preventDefault()
          const digits = e.clipboardData?.getData('text')?.replace(/\D/g, '').slice(0, 6) ?? ''
          digits.split('').forEach((ch, j) => { if (cells[j]) cells[j].value = ch })
          cells[Math.min(digits.length, cells.length - 1)]?.focus()
          if (digits.length === 6) form.dispatchEvent(new Event('submit'))
        })
      })

      getToken = () => cells.map(c => c.value).join('')
      requestAnimationFrame(() => cells[0].focus())
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault()
      const token = getToken()
      if (!token || (!isBypass && token.length < 6)) {
        errorEl.textContent = 'Enter the complete sign-in code.'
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
        if (!isBypass) {
          const cells = Array.from(this.panel.querySelectorAll<HTMLInputElement>('.auth-otp-cell'))
          cells.forEach(c => c.value = '')
          cells[0]?.focus()
        }
      }
      // On success → auth:signed-in fires → renderProfile or hide
    })

    this.panel.querySelector('#back-btn')?.addEventListener('click', () => this.renderEmail())

    this.panel.querySelector('#resend-btn')?.addEventListener('click', async () => {
      const btn = this.panel.querySelector('#resend-btn') as HTMLButtonElement
      btn.disabled = true
      btn.textContent = 'Sending…'
      await authModule.sendOtp(this.pendingEmail)
      btn.textContent = 'Code resent!'
      setTimeout(() => { btn.disabled = false; btn.textContent = "Didn't receive it? Resend code" }, 6000)
    })
  }

  // ─── Step 3: Profile completion ───────────────────────────────────────────

  private renderProfile(): void {
    this.step = 'profile'
    const user         = authModule.getUser()
    const emailPrefix  = user?.email?.split('@')[0] ?? ''
    const suggested    = emailPrefix.replace(/[._\-]/g, ' ').replace(/\b\w/g, l => l.toUpperCase())

    this.panel.innerHTML = `
      <div class="auth-modal__body">
        <div class="auth-modal__success-icon">
          <svg width="48" height="48" viewBox="0 0 48 48" fill="none" aria-hidden="true">
            <circle cx="24" cy="24" r="24" fill="rgba(74,222,128,0.12)"/>
            <polyline points="14,25 21,32 34,18" stroke="#4ade80" stroke-width="3"
                      stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </div>

        <h2 class="auth-modal__title">You're in!</h2>
        <p class="auth-modal__subtitle">What should we call you?</p>

        <form class="auth-modal__form" id="profile-form" novalidate>
          <input class="input auth-modal__email-input" type="text" id="name-input"
                 placeholder="Your name" maxlength="40" aria-label="Display name"
                 value="${suggested}" autocomplete="name" />
          <p class="auth-modal__field-error" id="name-error" hidden></p>
          <button type="submit" class="btn btn--primary auth-modal__submit-btn" id="save-btn">
            Save &amp; continue →
          </button>
        </form>

        <button class="auth-modal__skip" id="skip-profile">Skip for now →</button>
      </div>
    `

    const form      = this.panel.querySelector('#profile-form') as HTMLFormElement
    const nameInput = this.panel.querySelector('#name-input') as HTMLInputElement
    const saveBtn   = this.panel.querySelector('#save-btn') as HTMLButtonElement
    const errorEl   = this.panel.querySelector('#name-error') as HTMLElement

    form.addEventListener('submit', async (e) => {
      e.preventDefault()
      const name = nameInput.value.trim()
      if (!name) { errorEl.textContent = 'Enter a name.'; errorEl.hidden = false; return }
      errorEl.hidden = true
      saveBtn.disabled = true
      saveBtn.textContent = 'Saving…'
      const { error } = await authModule.updateProfile(name)
      if (error) {
        errorEl.textContent = error
        errorEl.hidden = false
        saveBtn.disabled = false
        saveBtn.textContent = 'Save & continue →'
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
