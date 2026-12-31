import { storageManager } from '@/utils/StorageManager'
import { appSettings } from '@/modules/appSettings'

/**
 * The user's own shortcuts in the top bar, next to Gmail. Added with the + there, dragged into order,
 * changed or removed with a right-click.
 * How many are allowed is the admin's choice (app_settings: max_top_links).
 */

export interface TopLink {
  id:    string
  title: string
  url:   string
}

export const TOP_LINKS_KEY = 'scopiel_top_links'
export const TOP_LINKS_EVENT = 'scopiel:top-links-changed'
export const DEFAULT_MAX_TOP_LINKS = 10
const BAD_ADDRESS = 'Enter a web address, for example youtube.com'

let max = DEFAULT_MAX_TOP_LINKS

/** Only web addresses. "youtube.com" is accepted and becomes https://youtube.com/. */
export function webAddress(input: string): string | null {
  const text = input.trim()
  if (!text || /\s/.test(text)) return null
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`)
    const web = u.protocol === 'http:' || u.protocol === 'https:'
    return web && (u.hostname.includes('.') || u.hostname === 'localhost') ? u.href : null
  } catch { return null }
}

const nameFor = (title: string, url: string): string => (title.trim() || new URL(url).hostname.replace(/^www\./, '')).slice(0, 40)

const announce = (): void => { window.dispatchEvent(new CustomEvent(TOP_LINKS_EVENT)) }

/** Everything saved, including any above the current limit (kept, so raising the limit brings them back). */
function all(): TopLink[] {
  const saved = storageManager.get<TopLink[]>(TOP_LINKS_KEY)
  return Array.isArray(saved) ? saved.filter(l => l && l.id && webAddress(String(l.url))) : []
}

export const topLinks = {
  max: (): number => max,

  list: (): TopLink[] => all().slice(0, max),

  /** Reads the admin's limit. Keeps the default when it cannot be reached. */
  async loadLimit(): Promise<void> {
    const next = (await appSettings.get()).max_top_links ?? DEFAULT_MAX_TOP_LINKS
    if (next === max) return
    max = next
    announce()
  },

  /** Returns null when added, otherwise the reason it was not. */
  add(title: string, address: string): string | null {
    const url = webAddress(address)
    if (!url) return BAD_ADDRESS
    const links = all()
    if (links.length >= max) return `You can add up to ${max} shortcuts.`
    storageManager.set(TOP_LINKS_KEY, [...links, { id: crypto.randomUUID(), title: nameFor(title, url), url }])
    announce()
    return null
  },

  /** Returns null when changed, otherwise the reason it was not. */
  update(id: string, title: string, address: string): string | null {
    const url = webAddress(address)
    if (!url) return BAD_ADDRESS
    storageManager.set(TOP_LINKS_KEY, all().map(l => {
      if (l.id !== id) return l
      const automatic = title === l.title && title === nameFor('', l.url)      // never named by the user: follows the new address
      return { ...l, title: nameFor(automatic ? '' : title, url), url }
    }))
    announce()
    return null
  },

  /** Saves a new order, given as ids. Shortcuts that are not named (above the current limit) stay at the end. */
  reorder(ids: string[]): void {
    const place = (l: TopLink): number => { const at = ids.indexOf(l.id); return at < 0 ? ids.length : at }
    storageManager.set(TOP_LINKS_KEY, all().sort((a, b) => place(a) - place(b)))
    announce()
  },

  /** Puts a removed shortcut back where it was. */
  restore(link: TopLink, at: number): void {
    const links = all().filter(l => l.id !== link.id)
    links.splice(at, 0, link)
    storageManager.set(TOP_LINKS_KEY, links)
    announce()
  },

  remove(id: string): void {
    storageManager.set(TOP_LINKS_KEY, all().filter(l => l.id !== id))
    announce()
  },
}
