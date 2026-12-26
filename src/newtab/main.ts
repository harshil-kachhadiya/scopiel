import '@/utils/zoomFix'
import '@fontsource-variable/inter'
import '@fontsource-variable/manrope'
import '@/styles/design-tokens.css'
import '@/styles/base.css'
import '@/styles/layout.css'
import '@/styles/components.css'
import '@/styles/polish.css'
import '@/styles/newtab.css'
import '@/styles/panels.css'
import '@/styles/notes.css'
import '@/styles/modals.css'
import '@/styles/finish.css'
import '@/styles/wallpapers.css'
import '@/styles/radial.css'
import '@/styles/launchpad.css'
import '@/styles/welcome.css'
import '@/styles/cmdk.css'
import '@/styles/settings.css'
import '@/styles/pinnedNote.css'
import '@/styles/quicklinkGroups.css'
import '@/styles/ageCountdown.css'
import '@/styles/spotify.css'
import '@/styles/access.css'

import { storageManager } from '@/utils/StorageManager'
import { toastManager } from '@/utils/ToastManager'
import { errorHandler, registerToastFn } from '@/utils/ErrorHandler'
import { tooltipManager } from '@/utils/TooltipManager'
import { logger } from '@/utils/Logger'
import { App } from './App'
import { userPrefs } from '@/modules/userPrefs'

/** Interface size: boot.js applies it before first paint; this keeps it live when changed in Settings. */
window.addEventListener('scopiel:prefs-changed', () => {
  const v = parseFloat(userPrefs.get().uiScale)
  document.documentElement.style.zoom = String(v >= 0.6 && v <= 1.2 ? v : 0.9)
})

async function bootstrap(): Promise<void> {
  performance.mark('scopiel:boot')
  // Init centralized handlers first — order matters
  toastManager.init()
  registerToastFn((msg, type) => toastManager[type](msg))
  errorHandler.init()
  tooltipManager.init()

  void storageManager.init()      // opens in the background; idb calls wait for it internally

  const app = new App()
  await app.init()
  performance.mark('scopiel:ready')

  logger.info('main', `Startnook v${import.meta.env.VITE_APP_VERSION} ready`)
}

bootstrap().catch((err) => {
  console.error('[Startnook] Fatal bootstrap error:', err)
})
