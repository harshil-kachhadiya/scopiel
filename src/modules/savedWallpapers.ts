import { storageManager } from '@/utils/StorageManager'

/** Library wallpapers the user has applied. Shown under "My wallpapers" in the Style panel. */
const KEY = 'scopiel_saved_wallpapers'
const MAX = 24

export const savedWallpapers = {
  ids(): string[] { return storageManager.get<string[]>(KEY) ?? [] },
  add(id: string): void {
    storageManager.set(KEY, [id, ...this.ids().filter(x => x !== id)].slice(0, MAX))
  },
  has(id: string): boolean { return this.ids().includes(id) },
  remove(id: string): void {
    storageManager.set(KEY, this.ids().filter(x => x !== id))
  },
}
