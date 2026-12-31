import { storageManager } from '@/utils/StorageManager'
import { openUrl, onMiddleClick } from '@/utils/openUrl'
import { toastManager } from '@/utils/ToastManager'
import { icon } from '@/utils/icons'
import { openMenu } from '@/utils/menu'
import { showTipOnce } from '@/utils/tip'
import type { MenuItem } from '@/utils/menu'
import { escapeHtml, faviconImg, hostOf, hydrateFavicons } from '@/utils/domHelpers'
import { webAddress } from '@/modules/topLinks'
import { trapFocus } from '@/components/AuthModal/focusTrap'
import { ArrowLeft, CornerDownRight, ExternalLink, Folder, FolderOutput, Link2, Pencil, Plus, Trash2, Ungroup, X, FolderPlus, FolderOpen } from 'lucide'

interface QuickLink {
  id:         string
  title:      string
  url:        string         // opened when no search text
  searchUrl?: string         // opened with query appended when search bar has text
  color:      string
  isDefault?: boolean        // user can remove defaults too
  items?:     QuickLink[]    // present → this tile is a group (like a phone folder)
  keep?:      boolean        // made with the former "New group" button: stays even while it has fewer than two apps
}

const KEY = 'scopiel_quick_links'

const PALETTE = ['#7c6eff','#f97316','#4ade80','#38bdf8','#f87171','#c084fc','#fbbf24','#34d399']

function getLinks(): QuickLink[] {
  return storageManager.get<QuickLink[]>(KEY) ?? []
}

function saveLinks(links: QuickLink[]): void {
  storageManager.set(KEY, links)
}

const MAX_TOP   = 8        // tiles on the home screen
const MAX_GROUP = 12       // apps inside one group
const MAX_DEPTH = 3        // folder → subfolder → subfolder → apps
const isGroup = (l: QuickLink): boolean => Array.isArray(l.items)

const hasSubgroup = (g: QuickLink): boolean => !!g.items?.some(isGroup)

/**
 * A group with fewer than two apps is dissolved, like a phone folder, unless it is marked
 * to keep or holds another group.
 */
function normalise(links: QuickLink[]): QuickLink[] {
  const out: QuickLink[] = []
  for (const l of links) {
    if (!isGroup(l)) { out.push(l); continue }
    l.items = normalise(l.items!)
    if (l.items.length >= 2 || l.keep || hasSubgroup(l)) out.push(l)
    else out.push(...l.items)
  }
  return out
}

function findAny(links: QuickLink[], id: string): QuickLink | undefined {
  for (const l of links) {
    if (l.id === id) return l
    const c = l.items && findAny(l.items, id)
    if (c) return c
  }
  return undefined
}

/** The group that directly holds `id`; undefined when it is on the home screen (or gone). */
function findParent(links: QuickLink[], id: string): QuickLink | undefined {
  for (const g of links) {
    if (!g.items) continue
    if (g.items.some(x => x.id === id)) return g
    const deeper = findParent(g.items, id)
    if (deeper) return deeper
  }
  return undefined
}

/** The groups around `id`, the one on the home screen first. */
function pathTo(links: QuickLink[], id: string): QuickLink[] {
  const parent = findParent(links, id)
  return parent ? [...pathTo(links, parent.id), parent] : []
}

/** How many groups are inside each other here: 0 for an app, 1 for a group with only apps. */
const height = (l: QuickLink): number => (isGroup(l) ? 1 + Math.max(0, ...l.items!.map(height)) : 0)

/** Would `item` not go deeper than MAX_DEPTH in `into` (the home screen if there is none), nor into itself? */
const fits = (links: QuickLink[], item: QuickLink, into?: QuickLink): boolean =>
  !into || (pathTo(links, into.id).length + 1 + height(item) <= MAX_DEPTH && item.id !== into.id && !findAny(item.items ?? [], into.id))

/** Take a tile out of wherever it is and return it. */
function detach(links: QuickLink[], id: string): QuickLink | null {
  const list = findParent(links, id)?.items ?? links
  const i = list.findIndex(l => l.id === id)
  return i >= 0 ? list.splice(i, 1)[0] : null
}

/** github.com → "Github", mail.google.com → "Mail". A name to start from; the user can change it. */
function siteName(url: string): string {
  const parts = hostOf(url).split('.')
  const name = parts.length > 2 && !/^(co|com|org|net|ac|gov|edu)$/.test(parts[parts.length - 2]) ? parts[0] : parts[Math.max(0, parts.length - (parts.length > 2 ? 3 : 2))]
  return name ? name[0].toUpperCase() + name.slice(1) : hostOf(url)
}

/** "(3) Inbox - me@example.com - Gmail" is no name for a tile: the part that names the site wins, otherwise the first one. */
function shortTitle(title: string, site: string): string {
  const parts = title.replace(/^\(\d+\)\s*/, '').split(/\s+[-–—|·•:]\s+|:\s+/).map(p => p.trim()).filter(Boolean)
  return parts.find(p => p.toLowerCase().replace(/\s/g, '') === site.toLowerCase()) ?? parts.find(p => p.length <= 20) ?? site
}

/** Every app in a group, including the ones in its sub-groups. */
const appsIn = (g: QuickLink): QuickLink[] => (g.items ?? []).flatMap(i => isGroup(i) ? appsIn(i) : [i])

type DropMode = 'before' | 'after' | 'merge'
let dragId: string | null = null

// Get current search query from the search bar
function getSearchQuery(): string {
  return (document.getElementById('search-input') as HTMLInputElement | null)?.value?.trim() ?? ''
}

function clearSearchBox(): void {
  const input = document.getElementById('search-input') as HTMLInputElement | null
  if (input) { input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true })) }
}

// Services where the query can't be appended to URL — copy to clipboard instead
const COPY_SERVICES = new Set(['chatgpt', 'claude'])

export class QuickLinks {
  private readonly el: HTMLElement
  private folderId: string | null = null
  private folderEl:  HTMLElement | null = null
  private folderKey: ((e: KeyboardEvent) => void) | null = null

  constructor() {
    this.el = document.createElement('div')
    this.el.className = 'quick-links'
    this.el.setAttribute('aria-label', 'Quick links')
    this.render()
    window.addEventListener('scopiel:quicklinks-changed', () => { this.render(); if (this.folderId) this.renderFolder() })
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }
  getElement(): HTMLElement        { return this.el }

  // ─── Opening ───────────────────────────────────────────────────────────────

  private async openLink(link: QuickLink, newTab = false): Promise<void> {
    const query = getSearchQuery()
    if (query && link.searchUrl) {
      if (COPY_SERVICES.has(link.id)) {
        await navigator.clipboard.writeText(query).catch(() => {})
        openUrl(link.url, newTab)
        toastManager.info(`Opened ${link.title} — query copied to clipboard.`)
      } else {
        openUrl(link.searchUrl + encodeURIComponent(query), newTab)
      }
    } else {
      openUrl(link.url, newTab)
    }
    if (query && link.searchUrl) clearSearchBox()          // the text was used, so leave the box empty
  }

  private openAll(g: QuickLink): void {
    const urls = appsIn(g).map(i => i.url)
    urls.forEach((url, n) => {
      if (n === 0) window.open(url, '_blank', 'noopener,noreferrer')
      else if (typeof chrome !== 'undefined' && chrome.tabs?.create) chrome.tabs.create({ url, active: false })
      else window.open(url, '_blank', 'noopener,noreferrer')
    })
    toastManager.info(`Opened ${urls.length} apps from “${g.title}”.`)
  }

  private commit(links: QuickLink[]): void {
    saveLinks(normalise(links))
    this.render()
    if (this.folderId) this.renderFolder()
  }

  // ─── Home screen tiles ─────────────────────────────────────────────────────

  private render(): void {
    const links = getLinks()

    this.el.innerHTML = `
      <div class="quick-links__row" role="list">
        ${links.map(l => isGroup(l) ? this.groupCard(l) : this.linkCard(l)).join('')}
        ${links.length < MAX_TOP
          ? `<button class="quick-links__add" id="ql-add" type="button"
                    aria-label="Add shortcut" data-tooltip="Add a shortcut">
              <span class="quick-links__add-icon">${icon(Plus, 20, { stroke: 2 })}</span>
              <span class="quick-links__add-label">${links.length ? 'Add' : 'Add shortcut'}</span>
            </button>`
          : ''}
      </div>
    `
    hydrateFavicons(this.el)

    this.el.querySelectorAll<HTMLButtonElement>('.ql-card-btn').forEach(btn => {
      const id = btn.dataset.id!
      const link = links.find(l => l.id === id)
      if (!link) return

      btn.addEventListener('click', () => { isGroup(link) ? this.openFolder(link.id) : void this.openLink(link) })
      if (!isGroup(link)) onMiddleClick(btn, () => void this.openLink(link, true))
      btn.addEventListener('contextmenu', (e) => { e.preventDefault(); this.showCtxMenu(id, e.clientX, e.clientY) })
      this.wireDnd(btn, id)
    })

    this.el.querySelector('#ql-add')?.addEventListener('click', () => this.showAddModal())
  }

  private linkCard(l: QuickLink): string {
    const hasSearch = !!l.searchUrl
    const title = escapeHtml(l.title)
    return `
      <button class="ql-card-btn" type="button" data-id="${escapeHtml(l.id)}" role="listitem"
              aria-label="${title}${hasSearch ? ' (search or open)' : ''}"
              data-tooltip="${title}${hasSearch ? ' • search or open' : ''}"
              style="--ql-color:${escapeHtml(l.color)}">
        <span class="ql-card__tile">${faviconImg(l.url, l.title, 'ql-card__icon', 64)}</span>
        <span class="ql-card__label">${title}</span>
      </button>
    `
  }

  private groupCard(g: QuickLink): string {
    const items = g.items ?? []
    const title = escapeHtml(g.title)
    const minis = items.slice(0, 4).map(i => isGroup(i)
      ? `<span class="ql-mini ql-mini--group">${icon(Folder, 14)}</span>`
      : `<span class="ql-mini">${faviconImg(i.url, i.title, 'ql-mini__icon', 64)}</span>`).join('')
    const count = `${items.length} ${hasSubgroup(g) ? 'items' : 'apps'}`
    return `
      <button class="ql-card-btn ql-group" type="button" data-id="${escapeHtml(g.id)}" role="listitem"
              aria-label="${title}, group of ${count}" data-tooltip="${title} • ${count}"
              style="--ql-color:${escapeHtml(g.color)}">
        <span class="ql-card__tile ql-group__tile">${minis}</span>
        <span class="ql-card__label">${title}</span>
      </button>
    `
  }

  // ─── Edit ──────────────────────────────────────────────────────────────────

  private editLink(id: string): void {
    const links = getLinks()
    const link = findAny(links, id)
    if (!link) return
    if (isGroup(link)) { this.openFolder(link.id, true); return }
    this.showAddModal(findParent(links, id)?.id, id)
  }

  // ─── Drag & drop: reorder, and drop on the middle of a tile to group ─────────

  private wireDnd(el: HTMLElement, id: string): void {
    el.draggable = true
    el.addEventListener('dragstart', (e) => {
      dragId = id
      e.dataTransfer!.effectAllowed = 'move'
      e.dataTransfer!.setData('text/plain', id)
      setTimeout(() => el.classList.add('is-dragging'), 0)
    })
    el.addEventListener('dragend', () => {
      dragId = null
      document.querySelectorAll('.is-dragging').forEach(n => n.classList.remove('is-dragging'))
      document.querySelectorAll<HTMLElement>('[data-drop]').forEach(n => delete n.dataset.drop)
      this.folderEl?.classList.remove('is-dragging-out')
    })
    el.addEventListener('dragover', (e) => {
      if (!dragId || dragId === id) return
      e.preventDefault(); e.stopPropagation()
      const links = getLinks()
      const dragged = findAny(links, dragId)
      const target  = findAny(links, id)
      const rect = el.getBoundingClientRect()
      const rel  = (e.clientX - rect.left) / rect.width
      let mode: DropMode
      if (dragged && target && this.canMerge(links, dragged, target)) mode = rel < 0.28 ? 'before' : rel > 0.72 ? 'after' : 'merge'
      else if (dragged && !fits(links, dragged, findParent(links, id))) return
      else mode = rel < 0.5 ? 'before' : 'after'
      el.dataset.drop = mode
    })
    el.addEventListener('dragleave', (e) => {
      if (!el.contains(e.relatedTarget as Node | null)) delete el.dataset.drop
    })
    el.addEventListener('drop', (e) => {
      e.preventDefault(); e.stopPropagation()
      const mode = (el.dataset.drop as DropMode | undefined) ?? 'after'
      delete el.dataset.drop
      if (dragId) this.applyDrop(dragId, id, mode)
      dragId = null
    })
  }

  /** Can `item` be dropped into `target` (joining it, or pairing up into a new group)? */
  private canMerge(links: QuickLink[], item: QuickLink, target: QuickLink): boolean {
    if (isGroup(target)) return fits(links, item, target)
    return !isGroup(item) && pathTo(links, target.id).length < MAX_DEPTH        // one app onto another makes a group there
  }

  private applyDrop(dragged: string, targetId: string, mode: DropMode): void {
    if (dragged === targetId) return
    const links = getLinks()
    const item = findAny(links, dragged)
    const target = findAny(links, targetId)
    if (!item || !target) return
    if (mode === 'merge' && !this.canMerge(links, item, target)) mode = 'after'

    const from = findParent(links, dragged)
    const into = mode === 'merge' ? (isGroup(target) ? target : undefined) : findParent(links, targetId)
    if (into && from?.id !== into.id) {
      if (!fits(links, item, into)) return
      if (into.items!.length >= MAX_GROUP) { toastManager.info('That group is full.'); return }
    }
    // Home-screen capacity: moving a tile out of a group onto the home screen needs a free slot
    if (from && !into && mode !== 'merge' && links.length >= MAX_TOP) { toastManager.info('The home screen is full — remove a shortcut first.'); return }

    detach(links, dragged)
    let openGroup: string | null = null

    if (mode === 'merge') {
      if (into) into.items!.push(item)
      else {
        const list = findParent(links, targetId)?.items ?? links
        const ti = list.findIndex(l => l.id === targetId)
        if (ti < 0) return
        const g: QuickLink = { id: crypto.randomUUID(), title: 'Group', url: '', color: target.color, items: [target, item] }
        list[ti] = g
        openGroup = g.id
      }
    } else {
      const list = into?.items ?? links
      const ti = list.findIndex(l => l.id === targetId)
      if (ti < 0) return
      list.splice(mode === 'before' ? ti : ti + 1, 0, item)
    }

    this.commit(links)
    if (openGroup) this.openFolder(openGroup, true)       // name it straight away
  }

  private removeTile(id: string): void {
    const links = getLinks()
    const before = JSON.stringify(links)
    const tile = findAny(links, id)
    if (!tile) return
    const parent = findParent(links, id)?.id
    const at = (findParent(links, id)?.items ?? links).findIndex(l => l.id === id)
    detach(links, id)
    this.commit(links)
    const after = JSON.stringify(getLinks())
    toastManager.undo(isGroup(tile) ? `Group “${tile.title}” removed.` : `“${tile.title}” removed.`, () => {
      const now = getLinks()
      if (JSON.stringify(now) === after) { this.commit(JSON.parse(before)); return }       // nothing else changed: exactly as it was
      const home = parent ? findAny(now, parent) : undefined
      const list = home?.items && home.items.length < MAX_GROUP ? home.items : now
      if (list === now && now.length >= MAX_TOP) { toastManager.info('The home screen is full — remove a shortcut first.'); return }
      list.splice(Math.min(at, list.length), 0, tile)
      this.commit(now)
    })
  }

  /** Move a tile one level up: out of its sub-group, or from its group to the home screen. `to`: into this group further up instead. */
  private moveOut(id: string, to?: string): void {
    const links = getLinks()
    const parent = findParent(links, id)
    if (!parent) return
    const above = to ? findAny(links, to) : findParent(links, parent.id)
    if (above && above.items!.length >= MAX_GROUP) { toastManager.info('That group is full.'); return }
    if (!above && links.length >= MAX_TOP) { toastManager.info('The home screen is full — remove a shortcut first.'); return }
    const item = detach(links, id)
    if (!item) return
    ;(above?.items ?? links).push(item)
    this.commit(links)
  }

  // ─── Group popup (like a phone folder) ─────────────────────────────────────

  private openFolder(groupId: string, rename = false): void {
    this.closeFolder(true)
    this.folderId = groupId

    const overlay = document.createElement('div')
    overlay.className = 'ql-folder-overlay'
    // A sub-group lies in front of the groups it is in: their cards look out above it. Click one to go there, or drop an app on it.
    overlay.innerHTML = '<div class="ql-stack"><div class="ql-ups"></div><div class="ql-folder" role="dialog" aria-modal="true"></div></div>'
    document.body.appendChild(overlay)
    this.folderEl = overlay

    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) this.closeFolder() })
    const upAt = (e: Event): HTMLElement | null => (e.target as HTMLElement).closest<HTMLElement>('.ql-up')
    overlay.querySelector('.ql-ups')!.addEventListener('click', (e) => { const up = upAt(e); if (up) this.showGroup(up.dataset.up!) })
    overlay.addEventListener('dragover', (e) => {
      if (!dragId || (e.target as HTMLElement).closest('.ql-folder')) return
      e.preventDefault(); overlay.classList.add('is-dragging-out')
      const ups = [...overlay.querySelectorAll<HTMLElement>('.ql-up')], to = upAt(e) ?? ups[ups.length - 1]        // beside the cards: one level up
      ups.forEach(u => u.classList.toggle('is-target', u === to))
      overlay.dataset.out = to ? `Drop here to move it to “${to.innerText.trim()}”` : 'Drop here to take it out of the group'
    })
    overlay.addEventListener('dragleave', (e) => { if (e.target === overlay) overlay.classList.remove('is-dragging-out') })
    overlay.addEventListener('drop', (e) => {
      if ((e.target as HTMLElement).closest('.ql-folder')) return
      e.preventDefault(); overlay.classList.remove('is-dragging-out')
      if (dragId) this.moveOut(dragId, upAt(e)?.dataset.up)
      dragId = null
    })

    this.folderKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('.ql-modal-overlay')) return
      e.stopPropagation()
      const parent = this.folderId ? findParent(getLinks(), this.folderId) : undefined
      parent ? this.showGroup(parent.id) : this.closeFolder()
    }
    document.addEventListener('keydown', this.folderKey, true)

    this.renderFolder(rename)
    this.releaseFocus = trapFocus(overlay, () => {})          // Escape is handled above; this keeps Tab inside
    if (!rename) overlay.querySelector<HTMLElement>('.ql-folder .ql-card-btn, #qf-close')?.focus({ preventScroll: true })
    void overlay.offsetWidth
    overlay.classList.add('is-open')
  }

  private releaseFocus: (() => void) | null = null

  private closeFolder(immediate = false): void {
    const el = this.folderEl
    if (this.folderKey) document.removeEventListener('keydown', this.folderKey, true)
    this.folderKey = null; this.folderEl = null; this.folderId = null
    this.releaseFocus?.(); this.releaseFocus = null
    if (!el) return
    el.classList.remove('is-open')
    if (immediate) el.remove(); else setTimeout(() => el.remove(), 260)
  }

  /** Swap the open popup to another group (into a sub-group, or back). */
  private showGroup(id: string): void {
    this.folderId = id
    this.renderFolder()
  }

  private renderFolder(focusName = false): void {
    const overlay = this.folderEl
    const all = getLinks()
    const g = this.folderId ? findAny(all, this.folderId) : undefined
    if (!overlay || !g || !isGroup(g)) { this.closeFolder(); return }
    const path = pathTo(all, g.id), parent = path[path.length - 1]
    const panel = overlay.querySelector<HTMLElement>('.ql-folder')!
    const items = g.items ?? []
    panel.setAttribute('aria-label', parent ? `${g.title}, subfolder of ${parent.title}` : `${g.title} group`)
    panel.classList.toggle('ql-folder--sub', !!parent)
    overlay.querySelector('.ql-ups')!.innerHTML = path.map((up, i) =>
      `<button class="ql-up" type="button" data-up="${escapeHtml(up.id)}" style="--in:${path.length - i}" aria-label="Back to ${escapeHtml(up.title)}">${icon(Folder, 15)}<span>${escapeHtml(up.title)}</span></button>`).join('')
    panel.innerHTML = `
      <div class="ql-folder__head">
        ${parent ? `<button class="ql-folder__close ql-folder__back" type="button" aria-label="Back to ${escapeHtml(parent.title)}" data-tooltip="Back to ${escapeHtml(parent.title)}">${icon(ArrowLeft, 18)}</button>` : ''}
        <div class="ql-folder__title">
          ${parent ? `<span class="ql-folder__kind">${icon(CornerDownRight, 13, { stroke: 2.5 })}<span>Subfolder of ${path.map(up => escapeHtml(up.title)).join(' › ')}</span></span>` : ''}
          <input class="ql-folder__name" type="text" value="${escapeHtml(g.title)}" maxlength="24" aria-label="Group name" spellcheck="false" />
        </div>
        <button class="ql-folder__open" type="button" data-tooltip="Open every app in new tabs">${icon(FolderOpen, 16)}<span>Open all</span></button>
        <button class="ql-folder__close" id="qf-close" type="button" aria-label="Close">${icon(X, 18)}</button>
      </div>
      <div class="ql-folder__grid" role="list">
        ${items.map(i => isGroup(i) ? this.groupCard(i) : this.linkCard(i)).join('')}
        ${items.length < MAX_GROUP ? `<button class="quick-links__add ql-folder__add" id="qf-add" type="button" aria-label="Add app to group"><span class="quick-links__add-icon">${icon(Plus, 20, { stroke: 2 })}</span><span class="quick-links__add-label">Add</span></button>` : ''}
      </div>
      <p class="ql-folder__hint">${path.length + 1 < MAX_DEPTH ? 'Drag one app onto another to group them' : 'Drag to reorder'} · drag it outside this box to ${parent ? `move it to ${escapeHtml(parent.title)}` : 'take it out'}</p>
    `
    hydrateFavicons(panel)

    const name = panel.querySelector<HTMLInputElement>('.ql-folder__name')!
    const saveName = () => {
      const v = name.value.trim() || 'Group'
      if (v === g.title) return
      const links = getLinks()
      const t = findAny(links, g.id)
      if (t) { t.title = v.slice(0, 24); saveLinks(links); this.render() }
    }
    name.addEventListener('blur', saveName)
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); name.blur() } })
    if (focusName) setTimeout(() => { name.focus(); name.select() }, 60)

    panel.querySelector('#qf-close')?.addEventListener('click', () => this.closeFolder())
    panel.querySelector('.ql-folder__back')?.addEventListener('click', () => this.showGroup(parent!.id))
    panel.querySelector('.ql-folder__open')?.addEventListener('click', () => this.openAll(g))
    panel.querySelector('#qf-add')?.addEventListener('click', () => this.showAddModal(g.id))

    panel.querySelectorAll<HTMLButtonElement>('.ql-card-btn').forEach(btn => {
      const id = btn.dataset.id!
      const link = items.find(i => i.id === id)
      if (!link) return
      btn.addEventListener('click', () => { isGroup(link) ? this.showGroup(link.id) : void this.openLink(link) })
      if (!isGroup(link)) onMiddleClick(btn, () => void this.openLink(link, true))
      btn.addEventListener('contextmenu', (e) => { e.preventDefault(); this.showCtxMenu(id, e.clientX, e.clientY) })
      this.wireDnd(btn, id)
    })
  }

  private showAddModal(groupId?: string, editId?: string): void {
    document.querySelector('.ql-modal-overlay')?.remove()

    const overlay = document.createElement('div')
    overlay.className = 'modal-overlay ql-modal-overlay'

    const panel = document.createElement('div')
    panel.className = 'modal modal--sm ql-modal'
    panel.setAttribute('role', 'dialog')
    panel.setAttribute('aria-modal', 'true')
    panel.setAttribute('aria-label', 'Add shortcut')
    panel.innerHTML = `
      <div class="modal__header">
        <h3 class="modal__title">${editId ? 'Edit shortcut' : groupId ? 'Add to group' : 'Add shortcut'}</h3>
        <button class="btn btn--icon modal__close" type="button" aria-label="Close">${icon(X, 18)}</button>
      </div>
      <div class="modal__body ql-form">

        <!-- Preview row — auto-filled -->
        <div class="ql-preview-row" id="ql-preview">
          <span class="ql-preview-icon" id="ql-preview-icon">${icon(Link2, 18)}</span>
          <span class="ql-preview-title" id="ql-preview-title">Paste a link to preview</span>
          <span class="ql-preview-badge" id="ql-preview-badge" hidden>Auto-detected</span>
        </div>

        <label class="ql-field">
          <span class="ql-field__label">Website</span>
          <input class="input" id="ql-url" type="text" inputmode="url" placeholder="example.com" autocomplete="off" spellcheck="false" />
        </label>
        <label class="ql-field">
          <span class="ql-field__label">Name</span>
          <input class="input" id="ql-title" type="text" placeholder="Auto-detected from the site" maxlength="20" autocomplete="off" />
        </label>
        <button class="btn btn--primary ql-save" id="ql-save" type="button">${editId ? 'Save changes' : 'Add shortcut'}</button>
      </div>
    `

    overlay.appendChild(panel)
    document.body.appendChild(overlay)
    requestAnimationFrame(() => overlay.classList.add('modal-overlay--visible'))

    let selectedColor = PALETTE[getLinks().length % PALETTE.length]
    const urlInput    = panel.querySelector<HTMLInputElement>('#ql-url')!
    const titleInput  = panel.querySelector<HTMLInputElement>('#ql-title')!

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); closeModal() }
      else if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') {
        e.preventDefault()
        panel.querySelector<HTMLButtonElement>('#ql-save')?.click()
      }
    }
    const closeModal = () => {
      document.removeEventListener('keydown', onKey, true)
      overlay.classList.remove('modal-overlay--visible')
      setTimeout(() => overlay.remove(), 240)
    }
    document.addEventListener('keydown', onKey, true)

    panel.querySelector('.modal__close')?.addEventListener('click', closeModal)
    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) closeModal() })

    const previewRow   = panel.querySelector<HTMLElement>('#ql-preview')!
    const previewIcon  = panel.querySelector<HTMLElement>('#ql-preview-icon')!
    const previewTitle = panel.querySelector<HTMLElement>('#ql-preview-title')!
    const previewBadge = panel.querySelector<HTMLElement>('#ql-preview-badge')!

    let fetchTimer: ReturnType<typeof setTimeout> | null = null

    let ownName = false          // the name was typed by the user: never replace it
    let latest = ''
    titleInput.addEventListener('input', () => { ownName = !!titleInput.value.trim() })

    const autoFetch = async (rawUrl: string) => {
      const url = webAddress(rawUrl)
      latest = url ?? ''
      if (!url) {
        previewIcon.innerHTML = icon(Link2, 18)
        previewTitle.textContent = 'Paste a link to preview'
        previewBadge.hidden = true
        previewRow.classList.remove('ql-preview-row--ready')
        return
      }

      const domain = new URL(url).hostname
      previewIcon.innerHTML = faviconImg(url, domain, 'ql-preview-icon__img', 64)
      hydrateFavicons(previewIcon)

      let title = siteName(url)
      try {
        const items = await new Promise<chrome.history.HistoryItem[]>((res) => {
          chrome.history.search({ text: domain, maxResults: 10 }, res)
        })
        // Only the page itself: the title of another page of the same site would be the wrong name
        const same = (u: string) => u.replace(/^https?:\/\/(www\.)?|[/#?]+$/g, '')
        const page = items.find(i => i.title && same(i.url ?? '') === same(url))?.title
        if (page) title = shortTitle(page, title)
      } catch { /* history is not allowed: the site's name will do */ }
      if (latest !== url) return             // the address changed meanwhile

      previewTitle.textContent = title
      previewBadge.hidden = false
      previewRow.classList.add('ql-preview-row--ready')

      if (!ownName) titleInput.value = title.slice(0, 20)
    }

    urlInput.addEventListener('input', () => {
      if (fetchTimer) clearTimeout(fetchTimer)
      fetchTimer = setTimeout(() => autoFetch(urlInput.value), 600)
    })

    urlInput.addEventListener('blur', () => autoFetch(urlInput.value))

    // Editing: start from what is saved
    const existing = editId ? findAny(getLinks(), editId) : undefined
    if (existing) {
      urlInput.value = existing.url
      titleInput.value = existing.title
      ownName = true
      selectedColor = existing.color      // the tile colour is not user-facing; keep whatever it already has
      void autoFetch(existing.url)
    }

    panel.querySelector('#ql-save')?.addEventListener('click', () => {
      const url = webAddress(urlInput.value)
      if (!url) { toastManager.warning('Enter a web address, for example youtube.com'); urlInput.focus(); return }
      const title = titleInput.value.trim() || siteName(url).slice(0, 20)

      const links = getLinks()
      if (editId) {
        const target = findAny(links, editId)
        if (target) {
          const sameSite = (() => { try { return new URL(target.url).hostname === new URL(url).hostname } catch { return false } })()
          target.title = title
          target.color = selectedColor
          if (!sameSite) delete target.searchUrl          // an old "search on this site" link no longer applies
          target.url = url
        }
        saveLinks(links)
        closeModal()
        this.render()
        if (this.folderId) this.renderFolder()
        toastManager.success(`"${title}" updated.`)
        return
      }
      const created: QuickLink = {
        id:        crypto.randomUUID(),
        title, url, color: selectedColor,
      }
      const group = groupId ? findAny(links, groupId) : undefined
      if (group?.items) group.items.push(created); else links.push(created)
      saveLinks(links)
      closeModal()
      this.render()
      if (this.folderId) this.renderFolder()
      toastManager.success(`"${title}" added.`)
      if (!group) showTipOnce('homeLink', () => this.el.querySelector<HTMLElement>(`[data-id="${CSS.escape(created.id)}"]`))
    })

    requestAnimationFrame(() => urlInput.focus())
  }

  private showCtxMenu(id: string, x: number, y: number): void {
    const links = getLinks()
    const link = findAny(links, id)
    if (!link) return
    const parent = findParent(links, id)
    const items: MenuItem[] = []

    if (isGroup(link)) {
      items.push({ label: 'Open all in new tabs', ico: FolderOpen, run: () => this.openAll(link) })
      items.push({ label: 'Rename group', ico: Pencil, run: () => this.openFolder(link.id, true) })
      if (parent) items.push({ label: 'Take out of group', ico: FolderOutput, run: () => this.moveOut(id) })
      ;(parent?.items ?? links).filter(l => isGroup(l) && fits(links, link, l)).slice(0, 4).forEach(g => items.push({
        label: `Move into “${g.title}”`, ico: FolderPlus, run: () => this.applyDrop(id, g.id, 'merge'),
      }))
      items.push({ label: 'Ungroup', ico: Ungroup, run: () => {
        const ls = getLinks(); const up = findParent(ls, id); const list = up?.items ?? ls
        const i = list.findIndex(l => l.id === id)
        if (i < 0) return
        const kids = list[i].items ?? []
        if (list.length - 1 + kids.length > (up ? MAX_GROUP : MAX_TOP)) { toastManager.info(`Not enough room ${up ? 'in that group' : 'on the home screen'} to ungroup.`); return }
        list.splice(i, 1, ...kids); this.commit(ls)
      } })
      items.push({ label: 'Remove group', ico: Trash2, danger: true, run: () => this.removeTile(id) })
    } else {
      items.push({ label: 'Edit shortcut', ico: Pencil, run: () => this.editLink(id) })
      items.push({ label: 'Open in new tab', ico: ExternalLink, run: () => { window.open(link.url, '_blank', 'noopener,noreferrer') } })
      if (parent) {
        items.push({ label: 'Take out of group', ico: FolderOutput, run: () => this.moveOut(id) })
        parent.items!.filter(l => l.id !== id && this.canMerge(links, link, l)).slice(0, 5).forEach(o => items.push({
          label: isGroup(o) ? `Add to “${o.title}”` : `Group with ${o.title}`, ico: FolderPlus, run: () => this.applyDrop(id, o.id, 'merge'),
        }))
      } else {
        // Group without dragging: join an existing group, or pair up with another tile
        links.filter(l => isGroup(l)).slice(0, 3).forEach(g => items.push({
          label: `Add to “${g.title}”`, ico: FolderPlus, run: () => this.applyDrop(id, g.id, 'merge'),
        }))
        links.filter(l => !isGroup(l) && l.id !== id).slice(0, 4).forEach(o => items.push({
          label: `Group with ${o.title}`, ico: FolderPlus, run: () => this.applyDrop(id, o.id, 'merge'),
        }))
      }
      items.push({ label: 'Remove', ico: Trash2, danger: true, run: () => this.removeTile(id) })
    }

    openMenu(x, y, items)
  }
}
