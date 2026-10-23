import '@/styles/design-tokens.css'
import '@/styles/base.css'
import '@/styles/components.css'
import './payment.css'

import { PaymentApp } from './PaymentApp'

new PaymentApp().init().catch(err => {
  console.error('[SCOPIEL Payment] Fatal:', err)
  const root = document.getElementById('payment-root')
  if (root) {
    root.innerHTML = `
      <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;
                  min-height:100vh;gap:var(--space-4);color:var(--color-text-secondary);font-size:var(--text-sm)">
        <p>Something went wrong loading the payment page.</p>
        <button class="btn btn--primary" onclick="location.reload()">Retry</button>
      </div>
    `
  }
})
