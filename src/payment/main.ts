import '@fontsource-variable/inter'
import '@fontsource-variable/manrope'
import '@/styles/design-tokens.css'
import '@/styles/base.css'
import '@/styles/components.css'
import './payment.css'

import { PaymentApp } from './PaymentApp'

// Dark by default; follow the OS when it explicitly prefers light.
if (window.matchMedia?.('(prefers-color-scheme: light)').matches) {
  document.documentElement.dataset.theme = 'light'
}

new PaymentApp().init().catch(err => {
  console.error('[SCOPIEL Payment] Fatal:', err)
  const root = document.getElementById('payment-root')
  if (root) {
    root.innerHTML = `
      <div class="pay-loading">
        <p>Something went wrong loading the payment page.</p>
        <button class="btn btn--primary pay-btn" onclick="location.reload()">Retry</button>
      </div>
    `
  }
})
