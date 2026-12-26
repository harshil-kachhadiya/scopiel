/* Startnook admin panel — runs before the page is drawn, so it never flashes in the wrong colours.
   The choice is made at the bottom of the side menu; without one the panel follows the computer. */
(function () {
  var mode = null
  try { mode = localStorage.getItem('scopiel_admin_theme') } catch (e) { /* storage unavailable */ }
  var light = mode === 'light' || (mode !== 'dark' && window.matchMedia('(prefers-color-scheme: light)').matches)
  document.documentElement.setAttribute('data-theme', light ? 'light' : 'dark')
})()
