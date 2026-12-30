import { wallpaperModule, PRESETS } from '@/modules/wallpaper'
import { themeEngine } from '@/modules/themeEngine'
import { userPrefs } from '@/modules/userPrefs'
import { storageManager } from '@/utils/StorageManager'

/**
 * "Wallpaper of the day": the first time the new tab opens on a new day, a fresh wallpaper is applied.
 * The pick is deterministic per calendar day (so every new tab that day agrees), skips whatever is
 * showing now, and only draws from the built-in library — never from the user's own uploads, and never a live one (it would download a video unasked).
 */

const KEY = 'scopiel_daily_wallpaper'

function today(): string {
  const d = new Date()
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}
function dayNumber(): number { return Math.floor(Date.now() / 86_400_000) }

/** @param force apply a new one now even if one was already applied today (used when the setting is turned on) */
export async function applyDailyWallpaper(force = false): Promise<void> {
  const p = userPrefs.get()
  if (!p.dailyWallpaper) return
  const saved = storageManager.get<{ date: string; pool: string }>(KEY)
  if (!force && saved?.date === today() && saved.pool === p.dailyPool) return

  const pool = PRESETS.filter(w => w.type === 'preset' && !w.live && (p.dailyPool === 'all' || w.theme === p.dailyPool))
  if (!pool.length) return

  let i = dayNumber() % pool.length
  if (pool[i].id === wallpaperModule.getCurrent().id) i = (i + 1) % pool.length   // never "change" to what is already showing
  const pick = pool[i]

  await wallpaperModule.setPreset(pick)
  themeEngine.applyForWallpaper(pick)
  storageManager.set(KEY, { date: today(), pool: p.dailyPool })
}
