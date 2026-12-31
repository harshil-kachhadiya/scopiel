import { X } from 'lucide'
import { userPrefs } from '@/modules/userPrefs'
import { accessModule } from '@/modules/access'
import { authModule } from '@/modules/auth'
import { AUTH_ENABLED } from '@/modules/featureFlags'
import { storageManager } from '@/utils/StorageManager'
import { REVIEW_URL } from '@/utils/contact'
import { icon } from '@/utils/icons'

/**
 * Asks for a store review, once ever: two weeks after installing and on the fifth day of use at the earliest.
 * Everyone gets the same question. "Asked" is saved with the settings, so other computers of the same account do not ask again.
 */
const KEY = 'scopiel_use_days'
const WAIT_MS = 14 * 86_400_000, MIN_DAYS = 5
const SEEN_MS = 4000                             // a tab that is left sooner than this does not count: nobody read it
const BUSY = '.modal-overlay,.settings,.cmdk,.ql-folder-overlay,.stylepanel,.welcome,.note-card-overlay,.focus-overlay.focus--active,.once-tip,.drawer--open,.history-panel--open,.toast'

export async function startReviewAsk(): Promise<void> {
  const use = storageManager.get<{ n: number; last: string }>(KEY) ?? { n: 0, last: '' }, today = new Date().toDateString()
  if (use.last !== today) { use.n++; use.last = today; storageManager.set(KEY, use) }
  if (userPrefs.get().reviewAsked || use.n < MIN_DAYS) return
  const { scopiel_installed_at: at } = await chrome.storage.local.get('scopiel_installed_at') as { scopiel_installed_at?: string }
  const since = Date.parse(at ?? '')
  if (!since) { void chrome.storage.local.set({ scopiel_installed_at: new Date().toISOString() }); return }
  if (Date.now() - since < WAIT_MS) return

  const calm = (): boolean => !document.hidden && (!AUTH_ENABLED || (authModule.isAuthenticated() && accessModule.allowed()))
    && !document.querySelector(BUSY) && !(document.activeElement as HTMLInputElement | null)?.value
  const wait = setInterval(() => {
    if (userPrefs.get().reviewAsked) { clearInterval(wait); return }           // answered in another tab
    if (calm()) { clearInterval(wait); show() }
  }, 3000)
}

function show(): void {
  const el = document.createElement('div')
  el.className = 'review-ask'
  el.setAttribute('role', 'status')
  el.innerHTML = `<div class="review-ask__text"><strong>How do you like Startnook?</strong><p>A short review in the store helps other people find it.</p></div>
    <a class="btn btn--primary" href="${REVIEW_URL}" target="_blank" rel="noopener">Write a review</a>
    <button class="review-ask__close" type="button" aria-label="Close. This is not shown again.">${icon(X, 18)}</button>`
  document.body.append(el)
  const done = (): void => { if (!userPrefs.get().reviewAsked) userPrefs.set('reviewAsked', true) }
  let seen = 0
  const watch = setInterval(() => {
    if (!document.hidden && (seen += 500) >= SEEN_MS) { clearInterval(watch); done() }
  }, 500)
  const close = (): void => { clearInterval(watch); done(); el.remove() }
  el.querySelector('a')!.addEventListener('click', () => setTimeout(close))    // after the link has opened
  el.querySelector('button')!.addEventListener('click', close)
}
