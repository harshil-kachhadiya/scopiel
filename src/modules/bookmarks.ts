import { isAvailable } from '@/modules/browserAccess'
import { faviconUrl } from '@/utils/domHelpers'
import Fuse from 'fuse.js'
import { storageManager } from '@/utils/StorageManager'
import { logger } from '@/utils/Logger'

export interface BookmarkItem {
  id:         string
  title:      string
  url:        string
  favicon:    string
  isPinned:   boolean
  visitCount: number
  dateAdded:  number
}

const KEY_PINNED = 'scopiel_pinned_bookmarks'

class BookmarksModule {
  private all:    BookmarkItem[] = []
  private fuse:   Fuse<BookmarkItem> | null = null
  private pinned: Set<string> = new Set()

  async init(): Promise<void> {
    const saved = storageManager.get<string[]>(KEY_PINNED) ?? []
    this.pinned = new Set(saved)
    await this.loadAll()
  }

  getAll():    BookmarkItem[] { return this.all }
  getPinned(): BookmarkItem[] { return this.all.filter(b => this.pinned.has(b.id)) }
  getTopSites(): BookmarkItem[] {
    return [...this.all].sort((a, b) => b.visitCount - a.visitCount).slice(0, 5)
  }
  getRecent(): BookmarkItem[] {
    return [...this.all].sort((a, b) => b.dateAdded - a.dateAdded).slice(0, 5)
  }

  search(query: string): BookmarkItem[] {
    if (!query.trim()) return this.all
    return this.fuse?.search(query).map(r => r.item) ?? []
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

  favicon(url: string): string {
    try {
      const domain = new URL(url).hostname
      // Use Google's favicon service — works reliably for all domains
      return faviconUrl(domain, 32)
    } catch {
      return ''
    }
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
        threshold: 0.4,
        includeScore: true,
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
      if (node.url) {
        result.push({
          id:         node.id,
          title:      node.title || new URL(node.url).hostname,
          url:        node.url,
          favicon:    this.favicon(node.url),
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
