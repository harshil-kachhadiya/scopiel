import { RefreshCw, X } from 'lucide'
import { startReviewAsk } from '@/components/ReviewAsk/ReviewAsk'
import { NEWS, hasNews, isNewer, markNewsSeen, newsSeen } from '@/modules/news'
import { storageManager } from '@/utils/StorageManager'
import { whenCalm, whenSeen } from '@/utils/calm'
import { icon } from '@/utils/icons'

/** What the home screen may say by itself: an update is ready, what is new, and once the question for a review. */
export async function startNotices(): Promise<void> {
  void watchForUpdate()
  const news = await hasNews().catch(() => false)
  if (news) whenCalm(showNews, newsSeen)
  void startReviewAsk(news)
}

function notice(name: string, html: string): HTMLElement {
  const el = document.createElement('section')
  el.className = `notice notice--${name}`
  el.setAttribute('role', 'status')
  el.innerHTML = html
  document.body.append(el)
  return el
}

// ─── What is new ──────────────────────────────────────────────────────────────
const KEY_VIEWS = 'scopiel_news_views', MAX_VIEWS = 3, SEEN_MS = 4000

/** Stays away after "Got it" or "See all". Left alone, it goes away by itself after three tabs. */
function showNews(): void {
  const el = notice('news', `
    <h2>Startnook is updated</h2>
    <ul>${NEWS.items.slice(0, 3).map(n => `<li>${icon(n.icon, 18)}<span>${n.title}</span></li>`).join('')}</ul>
    <div class="notice__row"><button class="btn btn--ghost" type="button" data-do="all">See all</button><button class="btn btn--primary" type="button" data-do="ok">Got it</button></div>`)
  const stop = whenSeen(SEEN_MS, () => {
    const was = storageManager.get<{ v: string; n: number }>(KEY_VIEWS), n = was?.v === NEWS.version ? was.n + 1 : 1
    storageManager.set(KEY_VIEWS, { v: NEWS.version, n })
    if (n >= MAX_VIEWS) markNewsSeen()
  })
  const close = (): void => { stop(); markNewsSeen(); el.remove() }
  el.querySelector('[data-do="ok"]')!.addEventListener('click', close)
  el.querySelector('[data-do="all"]')!.addEventListener('click', () => { close(); void import('@/components/Notices/NewsModal').then(m => m.openNews()) })
}

// ─── A new version is waiting ─────────────────────────────────────────────────
// Chrome has downloaded it, but installs it only when no Startnook tab is open. The background script leaves its number here.
const KEY_READY = 'scopiel_update_ready', KEY_LATER = 'scopiel_update_later'

async function watchForUpdate(): Promise<void> {
  let asked = ''
  const look = (version: unknown): void => {
    if (typeof version !== 'string' || version === asked || !isNewer(version, chrome.runtime.getManifest().version)) return
    asked = version
    const later = (): boolean => storageManager.get<string>(KEY_LATER) === version
    whenCalm(() => showUpdate(version), later)
  }
  chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && changes[KEY_READY]) look(changes[KEY_READY].newValue) })
  look((await chrome.storage.local.get(KEY_READY))[KEY_READY])
}

function showUpdate(version: string): void {
  const el = notice('update', `${icon(RefreshCw, 18)}<p><strong>A new version is ready.</strong> It takes a second, and everything you saved stays.</p>
    <button class="btn btn--primary" type="button" data-do="now">Update now</button>
    <button class="review-ask__close" type="button" data-do="later" aria-label="Close. Chrome updates later by itself.">${icon(X, 18)}</button>`)
  el.querySelector('[data-do="later"]')!.addEventListener('click', () => { storageManager.set(KEY_LATER, version); el.remove() })
  el.querySelector<HTMLButtonElement>('[data-do="now"]')!.addEventListener('click', e => {
    const b = e.currentTarget as HTMLButtonElement
    b.disabled = true; b.textContent = 'Updating…'
    void chrome.runtime.sendMessage({ type: 'scopiel:update-now' }).catch(() => {})
  })
}
