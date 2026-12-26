import { logger } from './Logger'

type IDBStoreName = 'todos' | 'notes' | 'wallpapers' | 'sync_queue' | 'notes_backup'

const DB_NAME    = 'scopiel_db'
const DB_VERSION = 2       // 2: added 'notes'

/** Compares moments, not text: this device writes "…123Z" and the database answers "…123+00:00" for the same moment. */
export const isNewer = (a: string, b: string): boolean => Date.parse(a) > Date.parse(b)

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
        if (!db.objectStoreNames.contains('notes')) {
          db.createObjectStore('notes', { keyPath: 'id' })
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
        this.db.onversionchange = () => this.db?.close()      // a newer Startnook in another tab must be able to upgrade the database
        logger.info('StorageManager', 'IndexedDB ready')
        resolve()
      }

      req.onblocked = () => logger.warn('StorageManager', 'Waiting for another Startnook tab to let go of the database')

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

  /** False if it could not be kept (the storage for settings is full). */
  set(key: string, value: unknown): boolean {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch (e) {
      logger.warn('StorageManager', `localStorage.set failed: ${key}`, e)
      return false
    }
    this.onChange?.(key)
    return true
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

  /**
   * Runs changes in one transaction. Resolves only once Chrome has really kept them, and rejects if it had to undo
   * them (for example, no space left). A request can succeed and still be undone, so its own success is not enough.
   */
  private async write(store: IDBStoreName, change: (s: IDBObjectStore) => void, commitNow = true): Promise<void> {
    await this.whenReady()
    return new Promise((resolve, reject) => {
      if (!this.db) return reject(new Error('IDB not initialized'))
      const tx = this.db.transaction(store, 'readwrite')
      tx.oncomplete = () => resolve()
      tx.onabort    = () => reject(tx.error ?? new Error('The browser cancelled the save'))
      try {
        change(tx.objectStore(store))
        if (commitNow) tx.commit()      // do not wait for the page: it may be closing
      } catch (err) {                   // something that cannot be stored: keep none of it
        reject(err)
        tx.abort()
      }
    })
  }

  idbPut(store: IDBStoreName, value: unknown): Promise<void> {
    return this.write(store, s => { s.put(value) })
  }

  /** All of them or none of them. */
  idbPutAll(store: IDBStoreName, values: unknown[]): Promise<void> {
    return this.write(store, s => { for (const v of values) s.put(v) })
  }

  /** Like idbPutAll, but never replaces a copy that is newer than the one given. */
  idbPutNewer(store: IDBStoreName, rows: Array<{ id: string; updated_at: string }>): Promise<void> {
    return this.write(store, s => {
      for (const row of rows) {
        const have = s.get(row.id)
        have.onsuccess = () => { if (!have.result || !isNewer(have.result.updated_at, row.updated_at)) s.put(row) }
      }
    }, false)
  }

  /** Swaps the whole store in one step: if the new content does not fit, the old content stays. */
  idbReplaceAll(store: IDBStoreName, values: unknown[]): Promise<void> {
    return this.write(store, s => { s.clear(); for (const v of values) s.put(v) })
  }

  idbDelete(store: IDBStoreName, ...keys: IDBValidKey[]): Promise<void> {
    return this.write(store, s => { for (const k of keys) s.delete(k) })
  }

  idbClear(store: IDBStoreName): Promise<void> {
    return this.write(store, s => { s.clear() })
  }
}

export const storageManager = new StorageManager()
