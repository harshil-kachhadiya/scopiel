/** The Premium switch: how it looks on the pages, and the question before it is turned. */
import { ExternalLink, Sun, Sunset } from 'lucide'
import { premium, premiumOn, renewals, saveSetting, setting } from './api'
import { panel } from './page'
import { ask, count, html, icon, inr, note, toast, type Safe } from './ui'

const razorpay = (): Safe => html`<a class="link" href="https://dashboard.razorpay.com/app/subscriptions" target="_blank" rel="noopener noreferrer">Open Razorpay${icon(ExternalLink, 13, 2.2)}</a>`

/** The Startnook icon: a page with the sun on its horizon. The sun rises when Premium is on. */
const scene = (on: boolean): Safe => html`
  <svg class="scene${on ? ' is-up' : ''}" viewBox="0 0 128 128" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="sc-sun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffc13d"/><stop offset="1" stop-color="#ff6a8c"/></linearGradient>
      <linearGradient id="sc-fold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d9ccff"/><stop offset="1" stop-color="#b7a1ff"/></linearGradient>
      <radialGradient id="sc-glow"><stop offset="0" stop-color="#ffb35c" stop-opacity=".55"/><stop offset="1" stop-color="#ffb35c" stop-opacity="0"/></radialGradient>
      <clipPath id="sc-page"><path d="M42 21h26l36 36v32a18 18 0 0 1-18 18H42a18 18 0 0 1-18-18V39a18 18 0 0 1 18-18z"/></clipPath>
    </defs>
    <path d="M42 21h26l36 36v32a18 18 0 0 1-18 18H42a18 18 0 0 1-18-18V39a18 18 0 0 1 18-18z" fill="#fff"/>
    <g clip-path="url(#sc-page)"><g class="scene__sun"><circle cx="64" cy="106" r="52" fill="url(#sc-glow)"/><circle cx="64" cy="106" r="31" fill="url(#sc-sun)"/></g></g>
    <path d="M68 21l36 36H82a14 14 0 0 1-14-14z" fill="url(#sc-fold)"/>
  </svg>`

/** The dark card with the sun. `control` is the switch itself, or a link to it. */
export function premiumCard(control: Safe, title: Safe): Safe {
  const on = premiumOn(), days = Number(setting('trial_days')?.value ?? NaN), month = Number(setting('price_monthly_inr')?.value), year = Number(setting('price_annual_inr')?.value)
  const start = !Number.isFinite(days) ? 'New accounts get the free trial' : days > 0 ? `New accounts get ${count(days, 'free day')}` : 'New accounts get no free trial'
  return html`<div class="hero${on ? ' is-on' : ''}" data-key="hero">
    <div class="hero__text">${title}
      <p>${on ? html`${start}, then choose a plan${month && year ? html`: ${inr(month)} a month or ${inr(year)} a year` : ''}.` : 'Everything is free for everyone: no trial, no prices, no payment screen. The app limits still apply.'}</p>
      ${control}</div>
    ${scene(on)}</div>`
}

const who = (n: number): string => n === 1 ? '1 customer still has' : `${count(n, 'customer')} still have`

/** Razorpay goes on charging although everything is free: the admin has to know. */
export function renewalWarning(): Safe | null {
  if (premium.data !== false) return null
  if (renewals.problem && renewals.data === null) return note('warn', html`<p><strong>It is not known whether automatic renewals still run.</strong> ${renewals.problem.message} If some do, Razorpay keeps charging those customers. ${razorpay()}</p>`)
  const n = renewals.data ?? 0
  return n < 1 ? null : note('warn', html`<p><strong>${who(n)} automatic renewal on, so Razorpay keeps charging.</strong> Cancel ${n === 1 ? 'it' : 'them'} at Razorpay under Subscriptions, or ask ${n === 1 ? 'that customer' : 'those customers'} to turn it off in Settings. ${razorpay()}</p>`)
}

async function renewalsFirst(): Promise<Safe | null> {
  await renewals.load(true)
  if (renewals.problem) return note('warn', html`<p>It is not known whether automatic renewals are running. If some are, Razorpay keeps charging: check there after switching off.</p>`)
  const n = renewals.data ?? 0
  return n ? note('warn', html`<p><strong>${count(n, 'automatic renewal')} will go on.</strong> Razorpay keeps charging ${n === 1 ? 'this customer' : 'these customers'} until you cancel ${n === 1 ? 'it' : 'them'} there.</p>`) : null
}

/** Asks, then turns the switch for everyone. */
export async function turnPremium(on: boolean): Promise<void> {
  const row = setting('premium_enabled')
  if (!row) return
  const days = Number(setting('trial_days')?.value), month = Number(setting('price_monthly_inr')?.value), year = Number(setting('price_annual_inr')?.value)
  const done = await ask(on ? {
    icon: Sun, title: 'Switch Premium on for everyone?', yes: 'Switch on',
    body: html`<ul class="facts">
        <li>New accounts get a free trial${days > 0 ? ` of ${count(days, 'day')}` : ''}, then choose a plan.</li>
        ${month && year ? html`<li>Prices: ${inr(month)} a month, ${inr(year)} a year.</li>` : ''}
        <li>Anyone whose trial or plan had already ended sees the payment screen until they pay.</li>
        <li>Other people keep the days they had left when Premium was switched off.</li></ul>
      ${note('warn', html`<p>The Chrome Web Store page and the website say that Startnook is free. <strong>Change those texts first.</strong></p>`)}`,
    run: () => saveSetting(row, 'true'),
  } : {
    icon: Sunset, title: 'Switch Premium off for everyone?', yes: 'Switch off', bad: true,
    body: html`<ul class="facts">
        <li>Everything becomes free for everyone. Nobody sees a trial, a price or the payment screen.</li>
        <li>Trial and paid time stand still. People have the same days left when you switch it on again.</li></ul>`,
    more: renewalsFirst(),
    run: () => saveSetting(row, 'false'),
  })
  if (!done) return
  panel.draw()                                                           // the sun moves at once, the lists follow
  toast(on ? 'Premium is on. New tabs follow within a minute.' : 'Premium is off. Everything is free.')
  await panel.refresh()
}
