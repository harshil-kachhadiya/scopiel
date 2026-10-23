import { extractPalette, applyPalette } from '@/utils/colorUtils'
import { storageManager } from '@/utils/StorageManager'
import { eventBus } from '@/utils/EventBus'
import { logger } from '@/utils/Logger'
import type { ColorPalette } from '@/types'
import type { WallpaperEntry } from './wallpaper'

const KEY_THEME    = 'scopiel_theme_mode'
const KEY_PALETTE  = 'scopiel_palette'

type ThemeMode = 'dark' | 'light' | 'auto'

class ThemeEngine {
  private mode: ThemeMode = 'auto'
  /** Result of measuring the live wallpaper (true = dark wallpaper → light text). null = not measured yet. */
  private measuredDark: boolean | null = null

  init(): void {
    // The manual toggle was removed: the theme always follows the wallpaper's brightness.
    this.mode = 'auto'
    storageManager.set(KEY_THEME, 'auto')

    const savedPalette = storageManager.get<ColorPalette>(KEY_PALETTE)
    if (savedPalette) applyPalette(savedPalette)

    // Listen for wallpaper changes
    eventBus.on('wallpaper:changed', () => {
      // Theme is applied by applyForWallpaper called from WallpaperPicker
    })
  }

  applyForWallpaper(entry: WallpaperEntry): void {
    if (entry.type === 'custom') {
      // Extract from image — need to wait for it to load
      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.onload = () => {
        const palette = extractPalette(img)
        this.applyPaletteWithMode(palette)
      }
      // Extract data URL from background CSS value
      const match = entry.background.match(/url\("(.+?)"\)/)
      if (match) img.src = match[1]
      else this.applyPaletteWithMode(entry.palette)
    } else {
      this.applyPaletteWithMode(entry.palette)
    }
  }

  applyPaletteWithMode(palette: ColorPalette): void {
    const effectiveDark = this.mode === 'auto' ? (this.measuredDark ?? palette.isDark) : this.mode === 'dark'
    const finalPalette  = { ...palette, isDark: effectiveDark }
    applyPalette(finalPalette)
    storageManager.set(KEY_PALETTE, finalPalette)
    eventBus.emit('theme:changed', { palette: finalPalette })
    logger.debug('ThemeEngine', `Applied palette`, finalPalette)
  }

  /** Called by wallpaperAdaptive: in Auto mode the UI follows the wallpaper's real brightness. */
  setMeasuredDark(isDark: boolean): void {
    if (this.measuredDark === isDark) return
    this.measuredDark = isDark
    if (this.mode !== 'auto') return
    const current = storageManager.get<ColorPalette>(KEY_PALETTE)
    if (current) this.applyPaletteWithMode(current)
  }

  setMode(mode: ThemeMode): void {
    this.mode = mode
    storageManager.set(KEY_THEME, mode)
    // Re-apply current palette with new mode
    const current = storageManager.get<ColorPalette>(KEY_PALETTE)
    if (current) this.applyPaletteWithMode(current)
  }

  getMode(): ThemeMode { return this.mode }
}

export const themeEngine = new ThemeEngine()
