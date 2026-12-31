/** Where people can write to: VITE_SUPPORT_EMAIL in .env. Without it, Settings → Help shows no contact card. */
export const SUPPORT_EMAIL: string = import.meta.env.VITE_SUPPORT_EMAIL ?? ''
export const REVIEW_URL = 'https://chromewebstore.google.com/detail/oacblkmnpkpfkpnceieoajibabgookip/reviews'

/** An email that already says which version it is about. Nothing is sent until the person sends it. */
export function mailLink(kind: 'problem' | 'idea'): string {
  const version = chrome.runtime.getManifest().version
  const ask = kind === 'problem' ? 'What happened, and what were you doing just before?' : 'What would you like Startnook to do?'
  const subject = `${kind === 'problem' ? 'Problem' : 'Idea'} (Startnook ${version})`
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(`${ask}\r\n\r\n\r\n\r\n--\r\nStartnook ${version}`)}`
}
