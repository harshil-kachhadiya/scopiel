/* Shows the visitor's own time in the preview on the home page. Nothing is stored or sent. */
(() => {
  const el = id => document.getElementById(id)
  const h = el('c-h'), m = el('c-m'), g = el('c-g'), d = el('c-d')
  if (!h || !m || !g || !d) return
  const two = n => String(n).padStart(2, '0')
  const tick = () => {
    const now = new Date(), hour = now.getHours()
    h.textContent = two(hour)
    m.textContent = two(now.getMinutes())
    g.textContent = hour < 5 || hour > 20 ? 'Good night' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
    const part = o => now.toLocaleDateString('en-GB', o)
    d.textContent = `${part({ weekday: 'long' })}, ${part({ day: 'numeric', month: 'long' })}`
    setTimeout(tick, 60000 - (now.getSeconds() * 1000 + now.getMilliseconds()) + 20)
  }
  tick()
})()
