import { authConfig } from '@/modules/authConfig'
import { toastManager } from '@/utils/ToastManager'
import type { AuthSettings } from '@/modules/authConfig'
import { icon } from '@/utils/icons'
import { Eye, EyeOff, TriangleAlert, Info, Save } from 'lucide'
import { skeletonPanel } from './ui'

export class AuthSettingsPanel {
  private readonly el: HTMLElement
  private settings: AuthSettings | null = null

  constructor() {
    this.el = document.createElement('div')
    this.el.className = 'admin-panel card'
    this.el.innerHTML = skeletonPanel()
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
      <p class="admin-panel__section-label admin-panel__section-label--spaced">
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
              type="password"
              id="default-otp-input"
              value="${default_otp_code}"
              maxlength="20"
              class="input admin-otp-input"
              aria-label="Default OTP code"
            />
            <button class="btn btn--icon admin-icon-btn" id="toggle-otp-visibility" type="button" aria-label="Show code">
              ${icon(Eye, 16)}
            </button>
          </div>
        </div>

      </div>

      <div class="admin-panel__note admin-panel__note--warn" id="default-otp-warning"
           style="${default_otp_enabled ? '' : 'display:none'}">
        ${icon(TriangleAlert, 14)}
        Bypass OTP is ON. Anyone who knows this code can sign in. Use only for testing.
      </div>

      <div class="admin-panel__note">
        ${icon(Info, 14)}
        Same email works for both Email OTP and Google — accounts are auto-linked.
      </div>

      <button class="btn btn--primary admin-panel__save-btn" id="save-auth-settings" type="button">
        ${icon(Save, 16)}<span>Save changes</span>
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
      eyeBtn.innerHTML = icon(isHidden ? EyeOff : Eye, 16)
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
      saveBtn.querySelector('span')!.textContent = 'Saving\u2026'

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
      saveBtn.querySelector('span')!.textContent = 'Save changes'
    })
  }
}
