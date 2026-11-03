/**
 * The prices people SEE, always in US dollars. What Razorpay actually charges is a rupee amount the admin sets
 * (Admin → Settings → Monthly / Yearly price) and the screen says so.
 */
export const PRICE_USD = { monthly: 4.99, annual: 19.99 } as const

/** "Save 67%" for the yearly plan against twelve months. */
export const YEARLY_SAVING_PCT = Math.round((1 - PRICE_USD.annual / (PRICE_USD.monthly * 12)) * 100)

/** A paid plan shows a Renew option only this close to its end. Before that, a paid account never sees a payment button. */
export const RENEW_WINDOW_DAYS = 14

export const usd = (n: number): string => `$${n.toFixed(2)}`
