import type { Plan } from '@/modules/payment'
import { icon } from '@/utils/icons'
import { Check, Sparkles } from 'lucide'

interface PricingCardOptions {
  plan:      Plan
  selected:  boolean
  onClick:   () => void
}

export function createPricingCard({ plan, selected, onClick }: PricingCardOptions): HTMLElement {
  const el = document.createElement('button')
  el.type = 'button'
  el.className = `pricing-card ${selected ? 'pricing-card--selected' : ''} ${plan.popular ? 'pricing-card--popular' : ''}`
  el.setAttribute('role', 'radio')
  el.setAttribute('aria-checked', String(selected))
  el.setAttribute('aria-pressed', String(selected))
  el.setAttribute('aria-label', `${plan.label} plan — $${plan.priceUSD}${plan.period}${plan.savings ? `, ${plan.savings}` : ''}`)

  el.innerHTML = `
    ${plan.popular ? `<span class="pricing-card__badge">${icon(Sparkles, 11, { stroke: 2.25 })}Best value</span>` : ''}
    <span class="pricing-card__radio" aria-hidden="true">${icon(Check, 12, { stroke: 3 })}</span>
    <div class="pricing-card__plan">${plan.label}</div>
    <div class="pricing-card__price">
      <span class="pricing-card__amount">$${plan.priceUSD}</span>
      <span class="pricing-card__period">${plan.period}</span>
    </div>
    ${plan.savings
      ? `<div class="pricing-card__savings">${plan.savings}</div>`
      : `<div class="pricing-card__savings pricing-card__savings--empty">&nbsp;</div>`
    }
    <div class="pricing-card__inr">&asymp; &#8377;${plan.priceINR} INR</div>
  `

  el.addEventListener('click', onClick)
  return el
}
