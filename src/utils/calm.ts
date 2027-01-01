import { accessModule } from '@/modules/access'
import { authModule } from '@/modules/auth'
import { AUTH_ENABLED } from '@/modules/featureFlags'

/** Small cards at the bottom of the page (an update, what is new, the review question). One at a time, and never over something else. */
const BUSY = '.modal-overlay,.settings,.cmdk,.ql-folder-overlay,.stylepanel,.welcome,.note-card-overlay,.focus-overlay.focus--active,.once-tip,.drawer--open,.history-panel--open,.toast,.notice,.review-ask'

const isCalm = (): boolean => !document.hidden && (!AUTH_ENABLED || (authModule.isAuthenticated() && accessModule.allowed()))
  && !document.querySelector(BUSY) && !(document.activeElement as HTMLInputElement | null)?.value

/** Calls `show` once, when the person is looking at the plain home screen. `stop` is asked first: true = no longer needed. */
export function whenCalm(show: () => void, stop: () => boolean = () => false): void {
  const wait = setInterval(() => {
    if (stop()) { clearInterval(wait); return }
    if (isCalm()) { clearInterval(wait); show() }
  }, 3000)
}

/** Calls `done` when the page has been on screen for this long. Returns a way to stop counting. */
export function whenSeen(ms: number, done: () => void): () => void {
  let seen = 0
  const watch = setInterval(() => {
    if (!document.hidden && (seen += 500) >= ms) { clearInterval(watch); done() }
  }, 500)
  return () => clearInterval(watch)
}
