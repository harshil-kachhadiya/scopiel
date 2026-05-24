import { authConfig } from '@/modules/authConfig'
import { toastManager } from '@/utils/ToastManager'
import type { AuthSettings } from '@/modules/authConfig'

export class AuthSettingsPanel {
  private readonly el: HTMLElement
  private settings: AuthSettings | null = null

  constructor() {
    this.el = document.createElement('div')
    this.el.className = 'admin-panel card'
    this.el.innerHTML = `<div class="spinner" style="margin:auto"></div>`
    this.load()
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }
  getElement(): HTMLElement { return this.el }

  private async load(): Promise<void> {
    this.settings = await authConfig.get()
    this.render()
  }

  private render(): void {
    if (!this.settings) return
    const { email_otp_enabled, google_enabled, default_otp_enabled, default_otp_code } = this.settings

    this.el.innerHTML = `
      <div class="panel-header">
        <h3 class="panel-title">Authentication Settings</h3>
      </div>
      <p class="admin-panel__desc">
        Control which sign-in methods are available to users.
        Changes take effect within 5 minutes.
      </p>

      <!-- ── Sign-in Methods ── -->
      <p class="admin-panel__section-label">Sign-in Methods</p>
      <div class="admin-toggle-list">

        <div class="admin-toggle-row">
          <div class="admin-toggle-row__info">
            <span class="admin-toggle-row__label">Email OTP</span>
            <span class="admin-toggle-row__sub">6-digit code sent to user's email</span>
          </div>
          <label class="toggle" aria-label="Toggle Email OTP">
            <input type="checkbox" id="toggle-email" ${email_otp_enabled ? 'checked' : ''} />
            <span class="toggle__track"></span>
          </label>
        </div>

        <div class="admin-toggle-row">
          <div class="admin-toggle-row__info">
            <span class="admin-toggle-row__label">Google OAuth</span>
            <span class="admin-toggle-row__sub">Sign in via Google account</span>
          </div>
          <label class="toggle" aria-label="Toggle Google OAuth">
            <input type="checkbox" id="toggle-google" ${google_enabled ? 'checked' : ''} />
            <span class="toggle__track"></span>
          </label>
        </div>

      </div>

      <!-- ── Default / Bypass OTP ── -->
      <p class="admin-panel__section-label" style="margin-top:var(--space-6)">
        Default Bypass OTP
      </p>
      <div class="admin-toggle-list">

        <div class="admin-toggle-row">
          <div class="admin-toggle-row__info">
            <span class="admin-toggle-row__label">Enable Default OTP</span>
            <span class="admin-toggle-row__sub">
              Any user can sign in using the bypass code below — no email needed
            </span>
          </div>
          <label class="toggle" aria-label="Toggle Default OTP">
            <input type="checkbox" id="toggle-default-otp" ${default_otp_enabled ? 'checked' : ''} />
            <span class="toggle__track"></span>
          </label>
        </div>

        <div class="admin-toggle-row admin-toggle-row--code" id="default-otp-row"
             style="${default_otp_enabled ? '' : 'opacity:0.4;pointer-events:none'}">
          <div class="admin-toggle-row__info">
            <span class="admin-toggle-row__label">Bypass Code</span>
            <span class="admin-toggle-row__sub">User enters this instead of their email OTP</span>
          </div>
          <div class="admin-otp-code-input">
            <input
              class="input"
              type="password"
              id="default-otp-input"
              value="${default_otp_code}"
              maxlength="20"
              style="width:140px;text-align:center;letter-spacing:0.2em;font-family:var(--font-mono)"
              aria-label="Default OTP code"
            />
            <button class="btn btn--icon" id="toggle-otp-visibility" aria-label="Show/hide code"
              style="flex-shrink:0">
              <svg id="eye-icon" width="16" height="16" viewBox="0 0 24 24" fill="none"
                   stroke="currentColor" stroke-width="2" aria-hidden="true">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                <circle cx="12" cy="12" r="3"/>
              </svg>
            </button>
          </div>
        </div>

      </div>

      <div class="admin-panel__note" id="default-otp-warning"
           style="${default_otp_enabled ? '' : 'display:none'}">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
             stroke-width="2" aria-hidden="true">
          <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
          <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
        </svg>
        Bypass OTP is ON. Anyone who knows this code can sign in. Use only for testing.
      </div>

      <div class="admin-panel__note">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
             stroke-width="2" aria-hidden="true">
          <circle cx="12" cy="12" r="10"/>
          <line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>
        </svg>
        Same email works for both Email OTP and Google — accounts are auto-linked.
      </div>

      <button class="btn btn--primary admin-panel__save-btn" id="save-auth-settings"
              style="width:100%;justify-content:center;margin-top:var(--space-6)">
        Save changes
      </button>
    `

    // ── Toggle default OTP row enabled state ──────────────────────────────────
    const defaultOtpToggle = this.el.querySelector('#toggle-default-otp') as HTMLInputElement
    const defaultOtpRow    = this.el.querySelector('#default-otp-row')    as HTMLElement
    const defaultOtpWarn   = this.el.querySelector('#default-otp-warning') as HTMLElement

    defaultOtpToggle.addEventListener('change', () => {
      const on = defaultOtpToggle.checked
      defaultOtpRow.style.opacity        = on ? '1'     : '0.4'
      defaultOtpRow.style.pointerEvents  = on ? 'all'   : 'none'
      defaultOtpWarn.style.display       = on ? ''      : 'none'
    })

    // ── Show/hide OTP code ────────────────────────────────────────────────────
    const otpInput     = this.el.querySelector('#default-otp-input')      as HTMLInputElement
    const eyeBtn       = this.el.querySelector('#toggle-otp-visibility')  as HTMLButtonElement

    eyeBtn.addEventListener('click', () => {
      const isHidden = otpInput.type === 'password'
      otpInput.type  = isHidden ? 'text' : 'password'
      eyeBtn.setAttribute('aria-label', isHidden ? 'Hide code' : 'Show code')
    })

    // ── Save ──────────────────────────────────────────────────────────────────
    this.el.querySelector('#save-auth-settings')!.addEventListener('click', async () => {
      const emailToggle  = this.el.querySelector('#toggle-email')       as HTMLInputElement
      const googleToggle = this.el.querySelector('#toggle-google')      as HTMLInputElement
      const saveBtn      = this.el.querySelector('#save-auth-settings') as HTMLButtonElement
      const newCode      = otpInput.value.trim()

      if (!newCode) {
        toastManager.error('Bypass code cannot be empty.')
        return
      }

      saveBtn.disabled    = true
      saveBtn.textContent = 'Saving…'

      const { error } = await authConfig.update({
        email_otp_enabled:   emailToggle.checked,
        google_enabled:      googleToggle.checked,
        default_otp_enabled: defaultOtpToggle.checked,
        default_otp_code:    newCode,
      })

      if (error) {
        toastManager.error(`Failed to save: ${error}`)
      } else {
        toastManager.success('Auth settings saved.')
        this.settings = {
          ...this.settings!,
          email_otp_enabled:   emailToggle.checked,
          google_enabled:      googleToggle.checked,
          default_otp_enabled: defaultOtpToggle.checked,
          default_otp_code:    newCode,
        }
      }

      saveBtn.disabled    = false
      saveBtn.textContent = 'Save changes'
    })
  }
}
