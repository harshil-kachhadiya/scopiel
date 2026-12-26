import { storageManager } from '@/utils/StorageManager'
import { presetById } from '@/modules/wallpaper'

/** Library wallpapers the user has applied. Shown under "My wallpapers" in the Style panel. */
const KEY = 'scopiel_saved_wallpapers'
const MAX = 24

export const savedWallpapers = {
  /** Without repeats; one that was taken out of the library counts as the one that replaced it. */
  ids(): string[] { return [...new Set((storageManager.get<string[]>(KEY) ?? []).map(id => presetById(id)?.id ?? id))] },
  add(id: string): void {
    storageManager.set(KEY, [id, ...this.ids().filter(x => x !== id)].slice(0, MAX))
  },
  has(id: string): boolean { return this.ids().includes(id) },
  remove(id: string): void {
    storageManager.set(KEY, this.ids().filter(x => x !== id))
  },
}
