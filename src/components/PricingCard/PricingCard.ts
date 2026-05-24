import type { Plan } from '@/modules/payment'

interface PricingCardOptions {
  plan:      Plan
  selected:  boolean
  onClick:   () => void
}

export function createPricingCard({ plan, selected, onClick }: PricingCardOptions): HTMLElement {
  const el = document.createElement('button')
  el.className = `pricing-card ${selected ? 'pricing-card--selected' : ''} ${plan.popular ? 'pricing-card--popular' : ''}`
  el.setAttribute('aria-pressed', String(selected))
  el.setAttribute('aria-label', `${plan.label} plan — $${plan.priceUSD}${plan.period}`)

  el.innerHTML = `
    ${plan.popular ? `<span class="pricing-card__badge">Most Popular</span>` : ''}
    <div class="pricing-card__plan">${plan.label}</div>
    <div class="pricing-card__price">
      <span class="pricing-card__amount">$${plan.priceUSD}</span>
      <span class="pricing-card__period">${plan.period}</span>
    </div>
    ${plan.savings
      ? `<div class="pricing-card__savings">${plan.savings}</div>`
      : `<div class="pricing-card__savings pricing-card__savings--empty"> </div>`
    }
    <div class="pricing-card__inr">≈ ₹${plan.priceINR} INR</div>
  `

  el.addEventListener('click', onClick)
  return el
}
