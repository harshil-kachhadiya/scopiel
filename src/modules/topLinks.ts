import { storageManager } from '@/utils/StorageManager'
import { appSettings } from '@/modules/appSettings'

/**
 * The user's own shortcuts in the top bar, next to Gmail. Added with the + there or in Settings, removed in Settings.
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
    if (!url) return 'Enter a web address, for example youtube.com'
    const links = all()
    if (links.length >= max) return `You can add up to ${max} shortcuts.`
    const name = title.trim() || new URL(url).hostname.replace(/^www\./, '')
    storageManager.set(TOP_LINKS_KEY, [...links, { id: crypto.randomUUID(), title: name.slice(0, 40), url }])
    announce()
    return null
  },

  remove(id: string): void {
    storageManager.set(TOP_LINKS_KEY, all().filter(l => l.id !== id))
    announce()
  },
}
