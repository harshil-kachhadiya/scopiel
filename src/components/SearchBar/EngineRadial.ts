import { icon } from '@/utils/icons'
import { escapeHtml } from '@/utils/domHelpers'
import { Plus, Check, Pencil, Pin, PinOff, Trash2, SquareArrowOutUpRight } from 'lucide'

/**
 * Round search-engine picker — appears in place around the engine button on hover.
 * A small glass ring cut into one slice per engine; "+" in the middle adds an engine.
 * The tiny toolbar underneath switches to the list view, toggles "open in new tab",
 * and has an Edit mode for pinning or deleting engines.
 */

export interface RadialEngine {
  id: string
  name: string
  isCustom?: boolean
}

export interface RadialCtx {
  engines:   () => RadialEngine[]
  activeId:  () => string
  pinned:    () => string[]
  maxPinned: number
  canAdd:    () => boolean
  openNew:   () => boolean
  /** HTML for an engine's logo tile */
  mark:      (e: RadialEngine) => string
  hydrate:   (root: ParentNode) => void

  onSelect:    (id: string) => void
  onAdd:       () => void
  onTogglePin: (id: string) => void
  onEdit?:     (id: string) => void
  onRemove:    (id: string) => Promise<void> | void
  onNewTab:    (v: boolean) => void
  onClose:     () => void
}

const SIZE   = 216                 // px, stage width/height
const HALF   = SIZE / 2
const R_OUT  = HALF - 4
const R_IN   = 36
const R_ICON = (R_OUT + R_IN) / 2 + 1
const GAP    = 0.02                // radians between slices
const CLOSE_DELAY = 260            // ms of grace when the pointer leaves

const pt = (r: number, a: number): [number, number] => [r * Math.cos(a), r * Math.sin(a)]

function sector(a0: number, a1: number): string {
  const [x0, y0] = pt(R_OUT, a0), [x1, y1] = pt(R_OUT, a1)
  const [x2, y2] = pt(R_IN, a1),  [x3, y3] = pt(R_IN, a0)
  const large = a1 - a0 > Math.PI ? 1 : 0
  return `M${x0.toFixed(2)},${y0.toFixed(2)} A${R_OUT},${R_OUT} 0 ${large} 1 ${x1.toFixed(2)},${y1.toFixed(2)} ` +
         `L${x2.toFixed(2)},${y2.toFixed(2)} A${R_IN},${R_IN} 0 ${large} 0 ${x3.toFixed(2)},${y3.toFixed(2)} Z`
}

const FULL_RING =
  `M${R_OUT},0 A${R_OUT},${R_OUT} 0 1 1 ${-R_OUT},0 A${R_OUT},${R_OUT} 0 1 1 ${R_OUT},0 Z ` +
  `M${R_IN},0 A${R_IN},${R_IN} 0 1 0 ${-R_IN},0 A${R_IN},${R_IN} 0 1 0 ${R_IN},0 Z`

export interface RadialHandle {
  close: () => void
  refresh: () => void
}

/**
 * @param anchor  the engine button — the ring is centred on it
 * @param opts.focus  move keyboard focus into the ring (true when opened by click / keyboard)
 */
export function openEngineRadial(ctx: RadialCtx, anchor: HTMLElement, opts: { focus: boolean }): RadialHandle {
  const root = document.createElement('div')
  root.className = 'erad'
  root.setAttribute('role', 'menu')
  root.setAttribute('aria-label', 'Choose a search engine')

  let editing = false
  let editId: string | null = null
  let closed = false
  let closeTimer: ReturnType<typeof setTimeout> | null = null

  const label = (id: string) => ctx.engines().find(e => e.id === id)?.name ?? ''

  function place(): void {
    const r = anchor.getBoundingClientRect()
    const cx = r.left + r.width / 2
    const cy = r.top + r.height / 2
    const left = Math.max(8, Math.min(cx - HALF, window.innerWidth - SIZE - 8))
    const top  = Math.max(8, Math.min(cy - HALF, window.innerHeight - SIZE - 120))
    root.style.left = `${left}px`
    root.style.top = `${top}px`
    // grow out of the exact spot of the button
    root.style.setProperty('--ox', `${cx - left}px`)
    root.style.setProperty('--oy', `${cy - top}px`)
  }

  function render(): void {
    const engines = ctx.engines()
    const n = engines.length
    const step = (Math.PI * 2) / n
    const active = ctx.activeId()
    const pinned = new Set(ctx.pinned())

    const wedges = engines.map((e, i) => {
      const mid = -Math.PI / 2 + i * step
      const d = n === 1 ? FULL_RING : sector(mid - step / 2 + GAP, mid + step / 2 - GAP)
      const on = e.id === active
      const sel = editing && editId === e.id
      return `<path class="erad__wedge ${on ? 'is-active' : ''} ${sel ? 'is-selected' : ''}" d="${d}" fill-rule="evenodd"
                    data-id="${escapeHtml(e.id)}" tabindex="0" role="menuitemradio" aria-checked="${on}"
                    aria-label="${escapeHtml(e.name)}${pinned.has(e.id) ? ', pinned' : ''}" />`
    }).join('')

    const icons = engines.map((e, i) => {
      const mid = -Math.PI / 2 + i * step
      const [x, y] = pt(n === 1 ? (R_OUT + R_IN) / 2 : R_ICON, n === 1 ? -Math.PI / 2 : mid)
      const on = e.id === active
      return `<span class="erad__ico ${on ? 'is-active' : ''}" style="--x:${x.toFixed(1)}px;--y:${y.toFixed(1)}px">
                ${ctx.mark(e)}
                ${on ? `<span class="erad__tick">${icon(Check, 9, { stroke: 3.4 })}</span>` : ''}
                ${pinned.has(e.id) ? `<span class="erad__pin">${icon(Pin, 8, { fill: true })}</span>` : ''}
              </span>`
    }).join('')

    const sel = editId ? engines.find(e => e.id === editId) : null
    const editBar = editing ? `
      <div class="erad__editbar">
        ${sel ? `
          <button type="button" class="erad__pill" data-act="pin">${icon(pinned.has(sel.id) ? PinOff : Pin, 14)}<span>${pinned.has(sel.id) ? 'Unpin' : 'Pin'}</span></button>
          ${sel.isCustom ? `<button type="button" class="erad__pill" data-act="rename">${icon(Pencil, 14)}<span>Edit</span></button>` : ''}
          ${sel.isCustom ? `<button type="button" class="erad__pill erad__pill--danger" data-act="del">${icon(Trash2, 14)}<span>Delete</span></button>` : ''}
        ` : `<span class="erad__hint">Choose an engine</span>`}
      </div>` : ''

    root.innerHTML = `
      <div class="erad__stage">
        <div class="erad__disc"></div>
        <svg class="erad__svg" viewBox="${-HALF} ${-HALF} ${SIZE} ${SIZE}" aria-hidden="false">${wedges}</svg>
        ${icons}
        <button type="button" class="erad__center ${ctx.canAdd() ? '' : 'is-disabled'}" data-act="add"
                aria-label="Add a search engine" data-tooltip="Add a search engine" ${ctx.canAdd() ? '' : 'disabled'}>${icon(Plus, 22, { stroke: 2.2 })}</button>
      </div>
      <div class="erad__under">
        <div class="erad__name" id="erad-name" aria-live="polite">${escapeHtml(label(active))}</div>
        ${editBar}
        <div class="erad__dock">
          <button type="button" class="erad__tool ${editing ? 'is-on' : ''}" data-act="edit" aria-pressed="${editing}" aria-label="${editing ? 'Done editing' : 'Edit engines'}" data-tooltip="${editing ? 'Done' : 'Edit engines'}">${icon(Pencil, 15)}</button>
          <button type="button" class="erad__tool ${ctx.openNew() ? 'is-on' : ''}" data-act="newtab" aria-pressed="${ctx.openNew()}" aria-label="Open results in a new tab" data-tooltip="Open in new tab">${icon(SquareArrowOutUpRight, 15)}</button>
        </div>
      </div>`
    ctx.hydrate(root)
    wire()
  }

  function setName(id: string | null): void {
    const el = root.querySelector<HTMLElement>('#erad-name')
    if (el) el.textContent = label(id ?? ctx.activeId())
  }

  function focusWedge(id: string): void {
    root.querySelector<SVGPathElement>(`.erad__wedge[data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true })
  }

  function wire(): void {
    root.querySelectorAll<SVGPathElement>('.erad__wedge').forEach(w => {
      const id = w.getAttribute('data-id')!
      w.addEventListener('mouseenter', () => setName(id))
      w.addEventListener('mouseleave', () => setName(null))
      w.addEventListener('focus', () => setName(id))
      w.addEventListener('blur', () => setName(null))
      const act = () => {
        if (editing) { editId = id; render(); focusWedge(id) }
        else ctx.onSelect(id)
      }
      w.addEventListener('click', act)
      w.addEventListener('keydown', (e) => {
        const k = (e as KeyboardEvent).key
        if (k === 'Enter' || k === ' ') { e.preventDefault(); act() }
      })
    })

    root.querySelectorAll<HTMLElement>('[data-act]').forEach(b => {
      b.addEventListener('click', async () => {
        const a = b.dataset.act
        if (a === 'add') ctx.onAdd()
        else if (a === 'edit') { editing = !editing; editId = null; render() }
        else if (a === 'newtab') { ctx.onNewTab(!ctx.openNew()); render() }
        else if (a === 'rename' && editId) { ctx.onEdit?.(editId) }
        else if (a === 'pin' && editId) { ctx.onTogglePin(editId); render(); focusWedge(editId) }
        else if (a === 'del' && editId) { const id = editId; editId = null; await ctx.onRemove(id); if (!closed) render() }
      })
    })
  }

  // ─── Hover behaviour: stay open while the pointer is on the button or the ring ───
  const cancelClose = () => { if (closeTimer) { clearTimeout(closeTimer); closeTimer = null } }
  const scheduleClose = () => {
    cancelClose()
    closeTimer = setTimeout(() => {
      // The ring can appear under a motionless pointer, which fires "leave" without a matching "enter".
      if (root.matches(':hover') || anchor.matches(':hover')) return
      close()
    }, CLOSE_DELAY)
  }
  root.addEventListener('pointerenter', cancelClose)
  root.addEventListener('pointerleave', scheduleClose)
  anchor.addEventListener('pointerenter', cancelClose)
  anchor.addEventListener('pointerleave', scheduleClose)
  // Opened by hover (or Ctrl) under a motionless pointer, the browser sends no enter/leave pair for the ring,
  // so also watch real pointer movement: anything outside the button + ring starts the close timer.
  const onMove = (e: PointerEvent) => {
    const t = e.target as Node
    if (root.contains(t) || anchor.contains(t)) cancelClose()
    else if (!closeTimer) scheduleClose()
  }
  if (!opts.focus) document.addEventListener('pointermove', onMove)

  // ─── Keyboard (only while focus is inside the ring, so typing is never hijacked) ───
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(); return }
    if (!root.contains(document.activeElement)) return
    const wedges = [...root.querySelectorAll<SVGPathElement>('.erad__wedge')]
    if (!wedges.length) return
    const i = wedges.findIndex(w => w === document.activeElement)
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); wedges[(i + 1 + wedges.length) % wedges.length].focus() }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); wedges[(i - 1 + wedges.length) % wedges.length].focus() }
    else if (/^[1-9]$/.test(e.key) && !editing) {
      const w = wedges[Number(e.key) - 1]
      if (w) { e.preventDefault(); ctx.onSelect(w.getAttribute('data-id')!) }
    }
  }
  const onOutside = (e: MouseEvent) => {
    const t = e.target as Node
    if (!root.contains(t) && !anchor.contains(t)) close()
  }
  const onScroll = () => place()

  function close(): void {
    if (closed) return
    closed = true
    cancelClose()
    document.removeEventListener('keydown', onKey, true)
    document.removeEventListener('mousedown', onOutside, true)
    document.removeEventListener('pointermove', onMove)
    window.removeEventListener('resize', onScroll)
    anchor.removeEventListener('pointerenter', cancelClose)
    anchor.removeEventListener('pointerleave', scheduleClose)
    root.classList.remove('is-open')
    root.classList.add('is-closing')
    setTimeout(() => root.remove(), 180)
    ctx.onClose()
  }

  document.body.appendChild(root)
  place()
  render()
  document.addEventListener('keydown', onKey, true)
  document.addEventListener('mousedown', onOutside, true)
  window.addEventListener('resize', onScroll)
  void root.offsetWidth                       // commit the closed state, then animate in (no frame callback needed)
  root.classList.add('is-open')
  if (opts.focus) focusWedge(ctx.activeId())

  return { close, refresh: () => { if (!closed) render() } }
}
