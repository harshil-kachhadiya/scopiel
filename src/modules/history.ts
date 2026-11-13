import { isAvailable } from '@/modules/browserAccess'
import { faviconUrl } from '@/utils/domHelpers'
import { storageManager } from '@/utils/StorageManager'
import { logger } from '@/utils/Logger'

export interface SiteVisit {
  url:        string
  domain:     string
  title:      string
  favicon:    string
  visitCount: number
  lastVisit:  number
}

export interface DayStat {
  label:  string   // "Mon", "Tue", etc.
  date:   string   // YYYY-MM-DD
  visits: number
}

export interface HistoryData {
  topSites:     SiteVisit[]
  recentSites:  SiteVisit[]
  suggestions:  SiteVisit[]
  weekStats:    DayStat[]
}

const KEY_CACHE = 'scopiel_history_cache_v2'
const CACHE_TTL = 15 * 60 * 1000  // 15 minutes
const DAYS      = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat']

class HistoryModule {
  async analyze(): Promise<HistoryData> {
    const cached = storageManager.get<{ data: HistoryData; ts: number }>(KEY_CACHE)
    if (cached && Date.now() - cached.ts < CACHE_TTL) return cached.data
    if (!isAvailable('history')) return { topSites: [], recentSites: [], suggestions: [], weekStats: [] }

    try {
      const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000
      const items = await chrome.history.search({
        text: '', startTime: sevenDaysAgo, maxResults: 2000,
      })

      const domainMap = new Map<string, { visits: SiteVisit; lastVisit: number }>()

      for (const item of items) {
        if (!item.url || !item.lastVisitTime) continue
        let domain: string
        try { domain = new URL(item.url).hostname } catch { continue }
        if (domain.startsWith('chrome') || domain === 'newtab') continue

        const existing = domainMap.get(domain)
        if (!existing || item.lastVisitTime > existing.lastVisit) {
          domainMap.set(domain, {
            visits: {
              url:        item.url,
              domain,
              title:      item.title || domain,
              favicon:    faviconUrl(domain, 32),
              visitCount: (existing?.visits.visitCount ?? 0) + (item.visitCount ?? 1),
              lastVisit:  item.lastVisitTime,
            },
            lastVisit: item.lastVisitTime,
          })
        } else {
          existing.visits.visitCount += item.visitCount ?? 1
        }
      }

      const allSites = [...domainMap.values()].map(v => v.visits)

      const topSites = [...allSites]
        .sort((a, b) => b.visitCount - a.visitCount)
        .slice(0, 10)

      const recentSites = [...allSites]
        .sort((a, b) => b.lastVisit - a.lastVisit)
        .slice(0, 10)

      const oneDayAgo   = Date.now() - 24 * 60 * 60 * 1000
      const twoDaysAgo  = Date.now() - 48 * 60 * 60 * 1000
      const suggestions = allSites
        .filter(s => s.visitCount >= 3 && s.lastVisit < oneDayAgo && s.lastVisit > twoDaysAgo)
        .sort((a, b) => b.visitCount - a.visitCount)
        .slice(0, 3)

      const weekStats = this.buildWeekStats(items)

      const data: HistoryData = { topSites, recentSites, suggestions, weekStats }
      storageManager.set(KEY_CACHE, { data, ts: Date.now() })
      logger.info('History', `Analyzed ${allSites.length} domains`)
      return data

    } catch (err) {
      logger.error('History', 'Failed to analyze', err)
      return { topSites: [], recentSites: [], suggestions: [], weekStats: [] }
    }
  }

  private buildWeekStats(items: chrome.history.HistoryItem[]): DayStat[] {
    const buckets = new Map<string, number>()
    const now     = new Date()

    for (let i = 6; i >= 0; i--) {
      const d   = new Date(now)
      d.setDate(d.getDate() - i)
      const key = d.toISOString().slice(0, 10)
      buckets.set(key, 0)
    }

    for (const item of items) {
      if (!item.lastVisitTime) continue
      const key = new Date(item.lastVisitTime).toISOString().slice(0, 10)
      if (buckets.has(key)) buckets.set(key, (buckets.get(key) ?? 0) + 1)
    }

    return [...buckets.entries()].map(([date, visits]) => ({
      label: DAYS[new Date(date + 'T12:00:00').getDay()],
      date,
      visits,
    }))
  }
}

export const historyModule = new HistoryModule()
