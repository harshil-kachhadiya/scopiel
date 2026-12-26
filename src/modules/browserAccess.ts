/**
 * Bookmarks, history and most-visited sites are optional permissions: Chrome asks for each only when the user turns the
 * feature on (a smaller install warning, and Startnook reads nothing it was not given). Chrome only creates chrome.bookmarks and
 * chrome.history once the permission is granted, so "available" is simply "the API exists".
 */
export type BrowserData = 'bookmarks' | 'history'

const PERMISSIONS: Record<BrowserData, string[]> = {
  bookmarks: ['bookmarks'],
  history:   ['history', 'topSites'],          // top sites ride with history (the sites you visit most)
}

const inExtension = (): boolean => typeof chrome !== 'undefined' && !!chrome.runtime?.id

export function isAvailable(what: BrowserData): boolean {
  if (!inExtension()) return true                // plain web page (dev server): nothing to ask for
  return what === 'bookmarks' ? !!chrome.bookmarks : !!chrome.history
}

/** Must be called from a click: Chrome shows its own Allow prompt. Reloads the page when granted so every feature picks it up. */
export function requestAccess(what: BrowserData): Promise<boolean> {
  return new Promise(resolve => {
    chrome.permissions.request({ permissions: PERMISSIONS[what] } as chrome.permissions.Permissions, (granted) => {
      if (granted) location.reload()
      resolve(!!granted)
    })
  })
}

export function revokeAccess(what: BrowserData): Promise<boolean> {
  return new Promise(resolve => chrome.permissions.remove({ permissions: PERMISSIONS[what] } as chrome.permissions.Permissions, (ok) => { if (ok) location.reload(); resolve(!!ok) }))
}

/** A small Allow card shown where a feature has nothing to show because access was not given yet. */
export function accessPromptHtml(what: BrowserData): string {
  const text = what === 'bookmarks' ? 'Allow Startnook to read your bookmarks so you can search them here.' : 'Allow Startnook to read your history to show your most visited and recent sites.'
  return `<div class="access-prompt"><p>${text} It stays on your device.</p><button type="button" class="btn btn--primary" data-allow="${what}">Allow access</button></div>`
}

export function wireAccessPrompt(root: HTMLElement): void {
  root.querySelectorAll<HTMLButtonElement>('[data-allow]').forEach(b => b.addEventListener('click', () => { void requestAccess(b.dataset.allow as BrowserData) }))
}
