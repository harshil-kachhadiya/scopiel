import { Info, MessageSquareText } from 'lucide'
import { MAX_FEEDBACK, feedback, type Answer, type Feedback, type Reason } from './api'
import { panel, type Page } from './page'
import { ago, count, dateTime, empty, html, note, num, when, type Safe } from './ui'

const STEP = 50
const view = { text: false, rows: STEP }

/** The same answers as on website/feedback.html. */
const REASONS: Record<Reason, string> = {
  chrome:  'Prefers Chrome’s own new tab',
  signin:  'Did not want to sign in',
  missing: 'Something is missing',
  broken:  'Something did not work',
  slow:    'Felt slow',
  other:   'Another reason',
}

function reasons(d: Feedback): Safe {
  const all = (Object.keys(REASONS) as Reason[]).map(id => ({ id, n: d.counts[id] ?? 0 })).sort((a, b) => b.n - a.n)
  const sum = all.reduce((s, r) => s + r.n, 0)
  return html`<section class="card" aria-label="Reasons"><div class="card__head"><h2>Why people leave</h2><p>${count(sum, 'answer')} in total</p></div>
    <ul class="why">${all.map(r => html`<li data-key="${r.id}"><span>${REASONS[r.id]}</span><strong>${num(r.n)}</strong><small>${num(Math.round(r.n / sum * 100))}%</small><i aria-hidden="true"><b style="width:${r.n / sum * 100}%"></b></i></li>`)}</ul></section>`
}

const one = (a: Answer): Safe => html`<li data-key="${a.id}">
  <p class="said__top"><strong>${REASONS[a.reason] ?? a.reason}</strong><span><time datetime="${a.created_at}" title="${dateTime(a.created_at)}">${ago(a.created_at)}</time>${a.version && html` · Version ${a.version}`}</span></p>
  ${a.comment && html`<p class="said__text">${a.comment}</p>`}</li>`

function list(d: Feedback): Safe {
  const said = d.rows.filter(a => a.comment), rows = view.text ? said : d.rows, left = rows.length - view.rows
  const tab = (text: boolean, label: string, n: number): Safe => html`<button class="tab" type="button" data-act="show" data-text="${text ? '1' : ''}" data-f="s-${text ? 'text' : 'all'}" aria-pressed="${String(view.text === text)}">${label}<span class="tab__n">${num(n)}</span></button>`
  return html`<section class="card card--flush" aria-label="Answers">
    <div class="tools"><div class="tabs" role="group" aria-label="Show">${tab(false, 'All', d.rows.length)}${tab(true, 'With a comment', said.length)}</div></div>
    ${rows.length ? html`<ul class="said">${rows.slice(0, view.rows).map(one)}</ul>` : empty(MessageSquareText, 'No comments yet', 'Nobody has written anything so far, only chosen a reason.')}
    ${left > 0 && html`<div class="more"><button class="btn" type="button" data-act="more" data-f="more">Show ${num(Math.min(STEP, left))} more</button><span>${num(view.rows)} of ${num(rows.length)}</span></div>`}</section>
    ${d.rows.length >= MAX_FEEDBACK && html`<p class="foot">The list has the newest ${num(MAX_FEEDBACK)} answers. The numbers above count all of them.</p>`}`
}

export const feedbackPage: Page = {
  title: 'Feedback',
  about: 'What people answer after they remove Startnook. Answers have no name or email.',
  sources: () => [feedback],

  draw: () => when(feedback, d =>
    d === false ? note('info', html`<p><strong>The database cannot keep answers yet.</strong> Run <code>docs/schema/13_feedback.sql</code> in the Supabase SQL editor, then press Refresh.</p>`, Info)
    : d.rows.length ? html`${reasons(d)}${list(d)}`
    : html`<section class="card card--flush">${empty(MessageSquareText, 'No answers yet', 'Answers appear here when somebody removes version 1.93 or newer and answers the question on the website.')}</section>`),

  acts: {
    show: el => { view.text = !!el.dataset.text; view.rows = STEP; panel.draw() },
    more: () => { view.rows += STEP; panel.draw() },
  },
}
