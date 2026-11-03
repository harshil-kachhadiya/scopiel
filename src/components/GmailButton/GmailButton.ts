import { userPrefs } from '@/modules/userPrefs'

const GMAIL_LOGO = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
  <path fill="#4285F4" d="M2 6.2V18a2 2 0 0 0 2 2h3V10.6L2 6.2z"/>
  <path fill="#34A853" d="M17 20h3a2 2 0 0 0 2-2V6.2l-5 4.4V20z"/>
  <path fill="#FBBC04" d="M17 4.6v6l5-4.4V5.5c0-1.9-2.2-3-3.7-1.8L17 4.6z"/>
  <path fill="#EA4335" d="M7 10.6V4.6l5 3.9 5-3.9v6l-5 3.9-5-3.9z"/>
  <path fill="#C5221F" d="M2 5.5v.7l5 4.4v-6L5.7 3.7C4.2 2.5 2 3.6 2 5.5z"/>
</svg>`

/** A link in the header that opens Gmail, like Chrome's own new tab. Shown or hidden, and pointed at an account, from Settings. */
export class GmailButton {
  private readonly el = document.createElement('a')

  constructor() {
    this.el.className = 'btn btn--icon header-btn gmail-btn'
    this.el.setAttribute('aria-label', 'Open Gmail')
    this.el.dataset.tooltip = 'Gmail'
    this.el.rel = 'noopener'
    this.el.innerHTML = GMAIL_LOGO
    this.sync()
    window.addEventListener('scopiel:prefs-changed', () => this.sync())
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }

  private sync(): void {
    const { gmailOn, gmailAccount } = userPrefs.get()
    const n = Number.isInteger(gmailAccount) && gmailAccount >= 0 && gmailAccount <= 9 ? gmailAccount : 0
    this.el.hidden = !gmailOn
    this.el.href = `https://mail.google.com/mail/u/${n}/`
  }
}
