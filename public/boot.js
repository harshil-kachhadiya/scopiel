/* SCOPIEL boot — runs before the app bundle, so the first paint already looks like YOUR new tab:
   saved theme + accent colour, and a blurred preview of the last wallpaper (replaced by the sharp one when ready). */
(function () {
  try {
    var d = document.documentElement
    var pal = JSON.parse(localStorage.getItem('scopiel_palette') || 'null')
    if (pal) {
      d.setAttribute('data-theme', pal.isDark ? 'dark' : 'light')
      if (pal.primary)   d.style.setProperty('--color-accent-primary', pal.primary)
      if (pal.secondary) d.style.setProperty('--color-accent-secondary', pal.secondary)
      if (pal.glow)      d.style.setProperty('--color-accent-glow', pal.glow)
    }
    var prefs = JSON.parse(localStorage.getItem('scopiel_prefs') || 'null')
    var scale = parseFloat(prefs && prefs.uiScale)
    d.style.zoom = String(scale >= 0.6 && scale <= 1.2 ? scale : 0.8)      // interface size: compact (80%) unless the user chose otherwise
    var bg = localStorage.getItem('scopiel_boot_bg')
    if (bg) {
      d.style.background = bg
      d.style.backgroundSize = 'cover'
      d.classList.add('boot-bg')
    }
  } catch (e) { /* storage unavailable — the app falls back to its defaults */ }
})()
