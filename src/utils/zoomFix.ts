/**
 * The page runs at 90% (CSS `zoom` on <html>, see boot.js and Settings → Interface size).
 * Chrome then reports positions in real screen pixels (getBoundingClientRect, mouse clientX/Y, innerWidth)
 * while CSS lengths are in zoomed pixels, so a menu placed at `left: rect.left` lands in the wrong spot (the round
 * search menu appeared off to the side). This makes every position the page reads use the same pixels as its CSS,
 * once, here, so no menu, tooltip or popup needs its own correction.
 */
const zoom = (): number => {
  const z = parseFloat(document.documentElement.style.zoom)
  return z > 0 && z !== 1 ? z : 1
}

const rectOf = (r: DOMRect, z: number): DOMRect => new DOMRect(r.x / z, r.y / z, r.width / z, r.height / z)

const elRect = Element.prototype.getBoundingClientRect
Element.prototype.getBoundingClientRect = function (this: Element): DOMRect {
  const r = elRect.call(this), z = zoom()
  return z === 1 ? r : rectOf(r, z)
}

const rangeRect = Range.prototype.getBoundingClientRect
Range.prototype.getBoundingClientRect = function (this: Range): DOMRect {
  const r = rangeRect.call(this), z = zoom()
  return z === 1 ? r : rectOf(r, z)
}

for (const name of ['clientX', 'clientY'] as const) {
  const desc = Object.getOwnPropertyDescriptor(MouseEvent.prototype, name)
  if (desc?.get) {
    const get = desc.get
    Object.defineProperty(MouseEvent.prototype, name, { configurable: true, enumerable: true, get(this: MouseEvent) { return (get.call(this) as number) / zoom() } })
  }
}

for (const name of ['innerWidth', 'innerHeight'] as const) {
  const desc = Object.getOwnPropertyDescriptor(window, name)
  if (desc?.get) {
    const get = desc.get
    Object.defineProperty(window, name, { configurable: true, enumerable: true, get() { return (get.call(window) as number) / zoom() } })
  }
}
