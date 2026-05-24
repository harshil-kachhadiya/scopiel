// Chrome Extension Service Worker — Manifest V3
// Minimal by design: service workers terminate when idle.
// Heavy logic lives in the newtab page.

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === chrome.runtime.OnInstalledReason.INSTALL) {
    chrome.storage.local.set({
      scopiel_installed_at: new Date().toISOString(),
      scopiel_version: chrome.runtime.getManifest().version,
    })
  }
})

// Pomodoro end notification — triggered from newtab via chrome.alarms
chrome.alarms.onAlarm.addListener((alarm) => {
  if (!alarm.name.startsWith('pomodoro:')) return

  const label = alarm.name === 'pomodoro:work'
    ? 'Focus session complete — time for a break.'
    : 'Break over — back to focus.'

  chrome.notifications.create({
    type:    'basic',
    iconUrl: 'icons/icon128.png',
    title:   'SCOPIEL',
    message: label,
    silent:  false,
  })
})

// Keep service worker alive during OAuth flow
chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.type === 'SW_PING') reply({ type: 'SW_PONG' })
  return true
})

export {}
