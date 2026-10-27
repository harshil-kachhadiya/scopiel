import { logger } from './Logger'

type IDBStoreName = 'todos' | 'wallpapers' | 'sync_queue' | 'notes_backup'

const DB_NAME    = 'scopiel_db'
const DB_VERSION = 1

class StorageManager {
  private db: IDBDatabase | null = null

  private initPromise: Promise<void> | null = null

  /** Set by the sync layer; called after every localStorage write/remove so changes can be pushed to the account. */
  onChange: ((key: string) => void) | null = null

  /** Resolves when IndexedDB is open. Every idb* call awaits this, so callers never need to. */
  private async whenReady(): Promise<void> {
    if (this.initPromise) { try { await this.initPromise } catch { /* idb unavailable: calls below degrade gracefully */ } }
  }

  /** Start opening IndexedDB. Safe to call without awaiting. */
  init(): Promise<void> {
    if (!this.initPromise) this.initPromise = this.openDb()
    return this.initPromise
  }

  private async openDb(): Promise<void> {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION)

      req.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result

        if (!db.objectStoreNames.contains('todos')) {
          db.createObjectStore('todos', { keyPath: 'id' })
        }
        if (!db.objectStoreNames.contains('wallpapers')) {
          db.createObjectStore('wallpapers', { keyPath: 'id' })
        }
        if (!db.objectStoreNames.contains('sync_queue')) {
          const store = db.createObjectStore('sync_queue', { keyPath: 'id', autoIncrement: true })
          store.createIndex('table', 'table', { unique: false })
        }
        if (!db.objectStoreNames.contains('notes_backup')) {
          db.createObjectStore('notes_backup', { keyPath: 'user_id' })
        }
      }

      req.onsuccess = () => {
        this.db = req.result
        logger.info('StorageManager', 'IndexedDB ready')
        resolve()
      }

      req.onerror = () => {
        logger.error('StorageManager', 'IndexedDB failed', req.error)
        reject(req.error)
      }
    })
  }

  // ─── localStorage ──────────────────────────────────────────────────────────

  get<T>(key: string, fallback?: T): T | undefined {
    try {
      const raw = localStorage.getItem(key)
      return raw === null ? fallback : (JSON.parse(raw) as T)
    } catch {
      return fallback
    }
  }

  set(key: string, value: unknown): void {
    try {
      localStorage.setItem(key, JSON.stringify(value))
      this.onChange?.(key)
    } catch (e) {
      logger.warn('StorageManager', `localStorage.set failed: ${key}`, e)
    }
  }

  remove(key: string): void {
    localStorage.removeItem(key)
    this.onChange?.(key)
  }

  clearAll(): void {
    localStorage.clear()
  }

  // ─── IndexedDB ──────────────────────────────────────────────────────────────

  async idbGet<T>(store: IDBStoreName, key: IDBValidKey): Promise<T | undefined> {
    await this.whenReady()
    return new Promise((resolve, reject) => {
      if (!this.db) return resolve(undefined)
      const tx  = this.db.transaction(store, 'readonly')
      const req = tx.objectStore(store).get(key)
      req.onsuccess = () => resolve(req.result as T)
      req.onerror   = () => reject(req.error)
    })
  }

  async idbGetAll<T>(store: IDBStoreName): Promise<T[]> {
    await this.whenReady()
    return new Promise((resolve, reject) => {
      if (!this.db) return resolve([])
      const tx  = this.db.transaction(store, 'readonly')
      const req = tx.objectStore(store).getAll()
      req.onsuccess = () => resolve(req.result as T[])
      req.onerror   = () => reject(req.error)
    })
  }

  async idbPut(store: IDBStoreName, value: unknown): Promise<void> {
    await this.whenReady()
    return new Promise((resolve, reject) => {
      if (!this.db) return reject(new Error('IDB not initialized'))
      const tx  = this.db.transaction(store, 'readwrite')
      const req = tx.objectStore(store).put(value)
      req.onsuccess = () => resolve()
      req.onerror   = () => reject(req.error)
    })
  }

  async idbDelete(store: IDBStoreName, key: IDBValidKey): Promise<void> {
    await this.whenReady()
    return new Promise((resolve, reject) => {
      if (!this.db) return reject(new Error('IDB not initialized'))
      const tx  = this.db.transaction(store, 'readwrite')
      const req = tx.objectStore(store).delete(key)
      req.onsuccess = () => resolve()
      req.onerror   = () => reject(req.error)
    })
  }

  async idbClear(store: IDBStoreName): Promise<void> {
    await this.whenReady()
    return new Promise((resolve, reject) => {
      if (!this.db) return reject(new Error('IDB not initialized'))
      const tx  = this.db.transaction(store, 'readwrite')
      const req = tx.objectStore(store).clear()
      req.onsuccess = () => resolve()
      req.onerror   = () => reject(req.error)
    })
  }
}

export const storageManager = new StorageManager()
