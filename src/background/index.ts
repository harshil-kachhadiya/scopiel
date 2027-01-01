// Chrome Extension Service Worker — Manifest V3
// Minimal by design: service workers terminate when idle.
// Heavy logic lives in the newtab page.

const SITE = 'https://startnook.extention.in'

chrome.runtime.onInstalled.addListener(({ reason }) => {
  void reopenTabs()
  // Opened by Chrome when Startnook is removed: one question, answered only by those who want to. Only the version goes along.
  void chrome.runtime.setUninstallURL(`${SITE}/feedback.html?v=${chrome.runtime.getManifest().version}`)

  if (reason === chrome.runtime.OnInstalledReason.INSTALL) {
    chrome.storage.local.set({
      scopiel_installed_at: new Date().toISOString(),
      scopiel_version: chrome.runtime.getManifest().version,
    })
    void chrome.tabs.create({ url: `${SITE}/welcome.html` })     // once, never after an update
  }
})

// ─── Updates ──────────────────────────────────────────────────────────────────
// Chrome holds a new version back while a Startnook tab is open. The tab then offers it (components/Notices).
chrome.runtime.onUpdateAvailable.addListener(({ version }) => { void chrome.storage.local.set({ scopiel_update_ready: version }) })

/** Chrome closes the tabs of an extension that restarts, and the window with them. So they step aside first, to
 *  Chrome's own new tab page, and come back after it. (Not about:blank: opened from here, it still counts as ours and is closed.) */
async function updateNow(): Promise<void> {
  const open = () => chrome.runtime.getContexts({ contextTypes: [chrome.runtime.ContextType.TAB] })
  const tabs = (await open()).map(c => ({ id: c.tabId, url: c.documentUrl?.includes('/src/newtab/') ? 'chrome://newtab/' : c.documentUrl }))
  await chrome.storage.local.set({ scopiel_reopen: tabs })
  await Promise.all(tabs.map(t => chrome.tabs.update(t.id, { url: 'chrome://new-tab-page/' }).catch(() => {})))
  for (let i = 0; i < 20 && (await open()).length; i++) await new Promise(r => setTimeout(r, 100))
  chrome.runtime.reload()
}

async function reopenTabs(): Promise<void> {
  const { scopiel_reopen: tabs = [] } = await chrome.storage.local.get('scopiel_reopen') as { scopiel_reopen?: { id: number; url?: string }[] }
  await chrome.storage.local.remove(['scopiel_reopen', 'scopiel_update_ready'])
  for (const t of tabs) await chrome.tabs.update(t.id, { url: t.url ?? 'chrome://newtab/' }).catch(() => {})      // closed in the meantime
}

// ─── Timer: "time is up" ──────────────────────────────────────────────────────
// The alarm is set by the new tab (modules/pomodoro.ts), which also leaves here what to say and how. So it works with no tab open.

const ID = 'scopiel-pomodoro'          // one fixed id: a second alert replaces the first instead of stacking
const LATE_MS = 10 * 60_000            // Chrome was closed when the time was up: do not tell hours later

interface TimerAlert { alert: 'both' | 'popup' | 'sound' | 'off'; sound: string; title: string; message: string; button: string }

chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name.startsWith('pomodoro:') && Date.now() - alarm.scheduledTime < LATE_MS) void timeIsUp()
})

async function timeIsUp(): Promise<void> {
  const { scopiel_timer: t } = await chrome.storage.local.get('scopiel_timer') as { scopiel_timer?: TimerAlert }
  const { alert = 'both', sound = 'chime', title = 'Time is up', message = 'Your timer has finished.', button } = t ?? {}
  if (alert === 'both' || alert === 'popup') {
    await chrome.notifications.create(ID, {
      type: 'basic', iconUrl: chrome.runtime.getURL('icons/icon128.png'), title, message,
      silent: true,                    // our own sound is played below, if one is wanted
      requireInteraction: true,        // stays until you have seen it
      ...(button ? { buttons: [{ title: button }] } : {}),
    })
  }
  if (alert === 'both' || alert === 'sound') await play(sound)
}

async function play(sound: string): Promise<void> {
  await chrome.offscreen.closeDocument().catch(() => {})                       // still playing the last one
  await chrome.offscreen.createDocument({
    url: `src/offscreen/index.html#${sound}`, reasons: [chrome.offscreen.Reason.AUDIO_PLAYBACK], justification: 'Plays the sound when the timer is finished.',
  }).catch(() => {})
}

/** Goes to the Startnook tab, or opens one. */
async function openTab(): Promise<void> {
  void chrome.notifications.clear(ID)
  const tabs = (await chrome.runtime.getContexts({ contextTypes: [chrome.runtime.ContextType.TAB] })).filter(c => c.documentUrl?.includes('/src/newtab/'))
  const tab = tabs[tabs.length - 1]
  if (!tab) { await chrome.tabs.create({}); return }
  await chrome.tabs.update(tab.tabId, { active: true })
  await chrome.windows.update(tab.windowId, { focused: true })
}
chrome.notifications.onClicked.addListener(id => { if (id === ID) void openTab() })
chrome.notifications.onButtonClicked.addListener(id => {
  if (id === ID) void chrome.storage.local.set({ scopiel_timer_start: Date.now() }).then(openTab)      // the tab starts the next part
})

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.type === 'SW_PING') reply({ type: 'SW_PONG' })
  if (msg?.type === 'scopiel:try-timer-alert') void timeIsUp().then(() => reply({ ok: true }))
  if (msg?.type === 'scopiel:update-now') void updateNow()
  return true
})

export {}
