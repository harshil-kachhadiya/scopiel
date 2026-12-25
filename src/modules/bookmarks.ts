import { isAvailable } from '@/modules/browserAccess'
import { hostOf } from '@/utils/domHelpers'
import Fuse from 'fuse.js'
import { storageManager } from '@/utils/StorageManager'
import { logger } from '@/utils/Logger'

export interface BookmarkItem {
  id:         string
  title:      string
  url:        string
  isPinned:   boolean
  visitCount: number
  dateAdded:  number
}

const KEY_PINNED = 'scopiel_pinned_bookmarks'

class BookmarksModule {
  private all:    BookmarkItem[] = []
  private fuse:   Fuse<BookmarkItem> | null = null
  private pinned: Set<string> = new Set()

  private loading: Promise<void> | null = null

  init(): Promise<void> {
    return this.loading ??= (() => {
      this.pinned = new Set(storageManager.get<string[]>(KEY_PINNED) ?? [])
      return this.loadAll()
    })()
  }

  getAll():    BookmarkItem[] { return this.all }
  getPinned(): BookmarkItem[] { return this.all.filter(b => this.pinned.has(b.id)) }
  getTopSites(): BookmarkItem[] {
    return [...this.all].sort((a, b) => b.visitCount - a.visitCount).slice(0, 5)
  }
  getRecent(): BookmarkItem[] {
    return [...this.all].sort((a, b) => b.dateAdded - a.dateAdded).slice(0, 5)
  }

  /** Bookmarks that contain every word come first (in the name before the address), then near misses. */
  search(query: string, limit = 50): BookmarkItem[] {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    if (!words.length) return this.all.slice(0, limit)
    const rank = (b: BookmarkItem): number => {
      const title = b.title.toLowerCase(), url = b.url.toLowerCase()
      if (!words.every(w => title.includes(w) || url.includes(w))) return 0
      return title.startsWith(words[0]) ? 3 : words.every(w => title.includes(w)) ? 2 : 1
    }
    const found = this.all.map(b => ({ b, r: rank(b) })).filter(x => x.r).sort((x, y) => y.r - x.r).map(x => x.b)
    if (found.length < limit) {
      const have = new Set(found)
      for (const { item } of this.fuse?.search(query, { limit }) ?? []) if (!have.has(item)) found.push(item)
    }
    return found.slice(0, limit)
  }

  togglePin(id: string): void {
    this.pinned.has(id) ? this.pinned.delete(id) : this.pinned.add(id)
    storageManager.set(KEY_PINNED, [...this.pinned])
  }

  isPinned(id: string): boolean { return this.pinned.has(id) }

  async addBookmark(title: string, url: string): Promise<void> {
    await chrome.bookmarks.create({ title, url })
    await this.loadAll()
  }

  async removeBookmark(id: string): Promise<void> {
    await chrome.bookmarks.remove(id)
    this.pinned.delete(id)
    storageManager.set(KEY_PINNED, [...this.pinned])
    await this.loadAll()
  }

  private async loadAll(): Promise<void> {
    if (!isAvailable('bookmarks')) return          // not allowed (yet): nothing to read
    try {
      const [tree, topSites] = await Promise.all([
        chrome.bookmarks.getTree(),
        chrome.topSites ? chrome.topSites.get().catch(() => [] as chrome.topSites.MostVisitedURL[]) : Promise.resolve([] as chrome.topSites.MostVisitedURL[]),
      ])

      const visitMap = new Map<string, number>(
        topSites.map(s => [s.url, 1])
      )

      this.all = this.flattenTree(tree, visitMap)
      this.fuse = new Fuse(this.all, {
        keys: ['title', 'url'],
        threshold: 0.3,
        ignoreLocation: true,              // a match may sit anywhere in a long name or address
      })

      logger.info('Bookmarks', `Loaded ${this.all.length} bookmarks`)
    } catch (err) {
      logger.error('Bookmarks', 'Failed to load', err)
    }
  }

  private flattenTree(
    nodes: chrome.bookmarks.BookmarkTreeNode[],
    visitMap: Map<string, number>,
    result: BookmarkItem[] = [],
  ): BookmarkItem[] {
    for (const node of nodes) {
      if (node.url && !node.url.startsWith('javascript:')) {        // Chrome does not run bookmarklets from this page
        result.push({
          id:         node.id,
          title:      node.title || hostOf(node.url) || node.url,
          url:        node.url,
          isPinned:   this.pinned.has(node.id),
          visitCount: visitMap.get(node.url) ?? 0,
          dateAdded:  node.dateAdded ?? 0,
        })
      }
      if (node.children) this.flattenTree(node.children, visitMap, result)
    }
    return result
  }
}

export const bookmarksModule = new BookmarksModule()
