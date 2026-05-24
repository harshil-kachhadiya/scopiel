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

  init(): void {
    this.mode = storageManager.get<ThemeMode>(KEY_THEME) ?? 'auto'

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
    const effectiveDark = this.mode === 'auto' ? palette.isDark : this.mode === 'dark'
    const finalPalette  = { ...palette, isDark: effectiveDark }
    applyPalette(finalPalette)
    storageManager.set(KEY_PALETTE, finalPalette)
    eventBus.emit('theme:changed', { palette: finalPalette })
    logger.debug('ThemeEngine', `Applied palette`, finalPalette)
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
