import { storageManager } from '@/utils/StorageManager'
import { toastManager } from '@/utils/ToastManager'
import { icon } from '@/utils/icons'
import { escapeHtml, faviconImg, hydrateFavicons } from '@/utils/domHelpers'
import { ExternalLink, FolderOutput, Link2, Pencil, Plus, Trash2, Ungroup, X, FolderPlus, FolderOpen } from 'lucide'

interface QuickLink {
  id:         string
  title:      string
  url:        string         // opened when no search text
  searchUrl?: string         // opened with query appended when search bar has text
  color:      string
  isDefault?: boolean        // user can remove defaults too
  items?:     QuickLink[]    // present → this tile is a group (like a phone folder)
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
const isGroup = (l: QuickLink): boolean => Array.isArray(l.items)

/** A group with fewer than two apps is dissolved, like a phone folder. */
function normalise(links: QuickLink[]): QuickLink[] {
  const out: QuickLink[] = []
  for (const l of links) {
    if (!isGroup(l)) out.push(l)
    else if (l.items!.length >= 2) out.push(l)
    else if (l.items!.length === 1) out.push(l.items![0])
  }
  return out
}

function findAny(links: QuickLink[], id: string): QuickLink | undefined {
  for (const l of links) {
    if (l.id === id) return l
    const c = l.items?.find(x => x.id === id)
    if (c) return c
  }
  return undefined
}

/** Take a tile out of wherever it is (home screen or inside a group) and return it. */
function detach(links: QuickLink[], id: string): QuickLink | null {
  const i = links.findIndex(l => l.id === id)
  if (i >= 0) return links.splice(i, 1)[0]
  for (const g of links) {
    const j = g.items?.findIndex(x => x.id === id) ?? -1
    if (j >= 0) return g.items!.splice(j, 1)[0]
  }
  return null
}

type DropMode = 'before' | 'after' | 'merge'
let dragId: string | null = null

// Get current search query from the search bar
function getSearchQuery(): string {
  return (document.getElementById('search-input') as HTMLInputElement | null)?.value?.trim() ?? ''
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

  private async openLink(link: QuickLink): Promise<void> {
    const query = getSearchQuery()
    if (query && link.searchUrl) {
      if (COPY_SERVICES.has(link.id)) {
        await navigator.clipboard.writeText(query).catch(() => {})
        window.open(link.url, '_blank')
        toastManager.info(`Opened ${link.title} — query copied to clipboard.`)
      } else {
        window.open(link.searchUrl + encodeURIComponent(query), '_blank')
      }
    } else {
      window.open(link.url, '_blank')
    }
  }

  private openAll(g: QuickLink): void {
    const urls = (g.items ?? []).map(i => i.url)
    urls.forEach((url, n) => {
      if (n === 0) window.open(url, '_blank')
      else if (typeof chrome !== 'undefined' && chrome.tabs?.create) chrome.tabs.create({ url, active: false })
      else window.open(url, '_blank')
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
      btn.addEventListener('contextmenu', (e) => { e.preventDefault(); this.showCtxMenu(id, e.clientX, e.clientY) })
      this.wireEdit(btn, id)
      this.wireDnd(btn, id, { allowMerge: true })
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
        <span class="ql-card__edit" data-edit="${escapeHtml(l.id)}" role="button" aria-label="Edit ${title}" data-tooltip="Edit">${icon(Pencil, 13)}</span>
      </button>
    `
  }

  private groupCard(g: QuickLink): string {
    const items = g.items ?? []
    const title = escapeHtml(g.title)
    const minis = items.slice(0, 4).map(i => `<span class="ql-mini">${faviconImg(i.url, i.title, 'ql-mini__icon', 64)}</span>`).join('')
    return `
      <button class="ql-card-btn ql-group" type="button" data-id="${escapeHtml(g.id)}" role="listitem"
              aria-label="${title}, group of ${items.length} apps" data-tooltip="${title} • ${items.length} apps"
              style="--ql-color:${escapeHtml(g.color)}">
        <span class="ql-card__tile ql-group__tile">${minis}</span>
        <span class="ql-card__label">${title}</span>
        <span class="ql-card__edit" data-edit="${escapeHtml(g.id)}" role="button" aria-label="Rename ${title}" data-tooltip="Rename">${icon(Pencil, 13)}</span>
      </button>
    `
  }

  // ─── Edit ──────────────────────────────────────────────────────────────────

  private wireEdit(btn: HTMLElement, id: string): void {
    const pencil = btn.querySelector<HTMLElement>('[data-edit]')
    pencil?.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); this.editLink(id) })
    pencil?.setAttribute('draggable', 'false')
  }

  private editLink(id: string): void {
    const links = getLinks()
    const link = findAny(links, id)
    if (!link) return
    if (isGroup(link)) { this.openFolder(link.id, true); return }
    const parent = links.find(g => g.items?.some(x => x.id === id))
    this.showAddModal(parent?.id, id)
  }

  // ─── Drag & drop: reorder, and drop on the middle of a tile to group ─────────

  private wireDnd(el: HTMLElement, id: string, opts: { groupId?: string; allowMerge: boolean }): void {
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
      const dragged = findAny(getLinks(), dragId)
      const rect = el.getBoundingClientRect()
      const rel  = (e.clientX - rect.left) / rect.width
      let mode: DropMode
      if (opts.allowMerge && dragged && !isGroup(dragged)) mode = rel < 0.28 ? 'before' : rel > 0.72 ? 'after' : 'merge'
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
      if (dragId) this.applyDrop(dragId, id, mode, opts.groupId)
      dragId = null
    })
  }

  private applyDrop(dragged: string, targetId: string, mode: DropMode, groupId?: string): void {
    if (dragged === targetId) return
    const links = getLinks()
    const item = findAny(links, dragged)
    const target = findAny(links, targetId)
    if (!item || !target) return
    if (mode === 'merge' && isGroup(item)) mode = 'after'      // groups never nest

    // Home-screen capacity: moving a tile in from a group needs a free slot unless it merges
    const cameFromGroup = !links.some(l => l.id === dragged)
    if (cameFromGroup && !groupId && mode !== 'merge' && links.length >= MAX_TOP) { toastManager.info('The home screen is full — remove a shortcut first.'); return }

    detach(links, dragged)
    let openGroup: string | null = null

    if (groupId) {
      const g = links.find(x => x.id === groupId)
      const ti = g?.items?.findIndex(x => x.id === targetId) ?? -1
      if (!g || ti < 0) return
      g.items!.splice(mode === 'before' ? ti : ti + 1, 0, item)
    } else {
      const ti = links.findIndex(l => l.id === targetId)
      if (ti < 0) return
      if (mode === 'merge') {
        const t = links[ti]
        if (isGroup(t)) {
          if (t.items!.length >= MAX_GROUP) { toastManager.info('That group is full.'); return }
          t.items!.push(item)
        } else {
          const g: QuickLink = { id: crypto.randomUUID(), title: 'Group', url: '', color: t.color, items: [t, item] }
          links[ti] = g
          openGroup = g.id
        }
      } else {
        links.splice(mode === 'before' ? ti : ti + 1, 0, item)
      }
    }

    this.commit(links)
    if (openGroup) this.openFolder(openGroup, true)       // name it straight away
  }

  /** Drop on the dimmed backdrop = take the app out of its group. */
  private moveOut(id: string): void {
    const links = getLinks()
    if (links.some(l => l.id === id)) return
    if (links.length >= MAX_TOP) { toastManager.info('The home screen is full — remove a shortcut first.'); return }
    const item = detach(links, id)
    if (!item) return
    links.push(item)
    this.commit(links)
  }

  // ─── Group popup (like a phone folder) ─────────────────────────────────────

  private openFolder(groupId: string, rename = false): void {
    this.closeFolder(true)
    this.folderId = groupId

    const overlay = document.createElement('div')
    overlay.className = 'ql-folder-overlay'
    overlay.innerHTML = '<div class="ql-folder" role="dialog" aria-modal="true"></div>'
    document.body.appendChild(overlay)
    this.folderEl = overlay

    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) this.closeFolder() })
    overlay.addEventListener('dragover', (e) => {
      if (!dragId || (e.target as HTMLElement).closest('.ql-folder')) return
      e.preventDefault(); overlay.classList.add('is-dragging-out')
    })
    overlay.addEventListener('dragleave', (e) => { if (e.target === overlay) overlay.classList.remove('is-dragging-out') })
    overlay.addEventListener('drop', (e) => {
      if ((e.target as HTMLElement).closest('.ql-folder')) return
      e.preventDefault(); overlay.classList.remove('is-dragging-out')
      if (dragId) this.moveOut(dragId)
      dragId = null
    })

    this.folderKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('.ql-modal-overlay')) return
      e.stopPropagation(); this.closeFolder()
    }
    document.addEventListener('keydown', this.folderKey, true)

    this.renderFolder(rename)
    void overlay.offsetWidth
    overlay.classList.add('is-open')
  }

  private closeFolder(immediate = false): void {
    const el = this.folderEl
    if (this.folderKey) document.removeEventListener('keydown', this.folderKey, true)
    this.folderKey = null; this.folderEl = null; this.folderId = null
    if (!el) return
    el.classList.remove('is-open')
    if (immediate) el.remove(); else setTimeout(() => el.remove(), 260)
  }

  private renderFolder(focusName = false): void {
    const overlay = this.folderEl
    const g = getLinks().find(l => l.id === this.folderId && isGroup(l))
    if (!overlay || !g) { this.closeFolder(); return }
    const panel = overlay.querySelector<HTMLElement>('.ql-folder')!
    const items = g.items ?? []
    panel.setAttribute('aria-label', `${g.title} group`)
    panel.innerHTML = `
      <div class="ql-folder__head">
        <input class="ql-folder__name" type="text" value="${escapeHtml(g.title)}" maxlength="24" aria-label="Group name" spellcheck="false" />
        <button class="ql-folder__open" type="button" data-tooltip="Open every app in new tabs">${icon(FolderOpen, 16)}<span>Open all</span></button>
        <button class="ql-folder__close" type="button" aria-label="Close">${icon(X, 18)}</button>
      </div>
      <div class="ql-folder__grid" role="list">
        ${items.map(i => this.linkCard(i)).join('')}
        ${items.length < MAX_GROUP ? `<button class="quick-links__add ql-folder__add" id="qf-add" type="button" aria-label="Add app to group"><span class="quick-links__add-icon">${icon(Plus, 20, { stroke: 2 })}</span><span class="quick-links__add-label">Add</span></button>` : ''}
      </div>
      <p class="ql-folder__hint">Drag apps to reorder · drag one outside this box to take it out</p>
    `
    hydrateFavicons(panel)

    const name = panel.querySelector<HTMLInputElement>('.ql-folder__name')!
    const saveName = () => {
      const v = name.value.trim() || 'Group'
      if (v === g.title) return
      const links = getLinks()
      const t = links.find(l => l.id === g.id)
      if (t) { t.title = v.slice(0, 24); saveLinks(links); this.render() }
    }
    name.addEventListener('blur', saveName)
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); name.blur() } })
    if (focusName) setTimeout(() => { name.focus(); name.select() }, 60)

    panel.querySelector('.ql-folder__close')?.addEventListener('click', () => this.closeFolder())
    panel.querySelector('.ql-folder__open')?.addEventListener('click', () => this.openAll(g))
    panel.querySelector('#qf-add')?.addEventListener('click', () => this.showAddModal(g.id))

    panel.querySelectorAll<HTMLButtonElement>('.ql-card-btn').forEach(btn => {
      const id = btn.dataset.id!
      const link = items.find(i => i.id === id)
      if (!link) return
      btn.addEventListener('click', () => void this.openLink(link))
      btn.addEventListener('contextmenu', (e) => { e.preventDefault(); this.showCtxMenu(id, e.clientX, e.clientY) })
      this.wireEdit(btn, id)
      this.wireDnd(btn, id, { groupId: g.id, allowMerge: false })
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
          <input class="input" id="ql-url" type="url" placeholder="https://example.com" autocomplete="off" />
        </label>
        <label class="ql-field">
          <span class="ql-field__label">Name</span>
          <input class="input" id="ql-title" type="text" placeholder="Auto-detected from the site" maxlength="20" autocomplete="off" />
        </label>
        <div class="ql-field">
          <span class="ql-field__label">Accent colour</span>
          <div class="ql-colors" role="radiogroup" aria-label="Accent colour">
            ${PALETTE.map((c, i) => `
              <button type="button" class="ql-color-dot" role="radio" aria-checked="${i === 0}"
                      data-color="${c}" style="background:${c}" aria-label="Colour ${i + 1}"></button>
            `).join('')}
          </div>
        </div>
        <button class="btn btn--primary ql-save" id="ql-save" type="button">${editId ? 'Save changes' : 'Add shortcut'}</button>
      </div>
    `

    overlay.appendChild(panel)
    document.body.appendChild(overlay)
    requestAnimationFrame(() => overlay.classList.add('modal-overlay--visible'))

    let selectedColor = PALETTE[0]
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

    panel.querySelectorAll<HTMLButtonElement>('.ql-color-dot').forEach(dot => {
      dot.addEventListener('click', () => {
        panel.querySelectorAll('.ql-color-dot').forEach(d => {
          d.classList.remove('ql-color-dot--active')
          d.setAttribute('aria-checked', 'false')
        })
        dot.classList.add('ql-color-dot--active')
        dot.setAttribute('aria-checked', 'true')
        selectedColor = dot.dataset.color!
      })
    })
    panel.querySelector<HTMLButtonElement>('.ql-color-dot')?.classList.add('ql-color-dot--active')

    const previewRow   = panel.querySelector<HTMLElement>('#ql-preview')!
    const previewIcon  = panel.querySelector<HTMLElement>('#ql-preview-icon')!
    const previewTitle = panel.querySelector<HTMLElement>('#ql-preview-title')!
    const previewBadge = panel.querySelector<HTMLElement>('#ql-preview-badge')!

    let fetchTimer: ReturnType<typeof setTimeout> | null = null

    const autoFetch = async (rawUrl: string) => {
      const url = rawUrl.trim()
      if (!url) {
        previewIcon.innerHTML = icon(Link2, 18)
        previewTitle.textContent = 'Paste a link to preview'
        previewBadge.hidden = true
        previewRow.classList.remove('ql-preview-row--ready')
        return
      }

      let domain: string
      try { domain = new URL(url).hostname } catch { return }

      // Show favicon immediately from Google's API (letter tile if it fails)
      previewIcon.innerHTML = faviconImg(domain, domain, 'ql-preview-icon__img', 64)
      hydrateFavicons(previewIcon)

      // Try to get title from Chrome history (sites the user has visited)
      let title = domain.replace('www.', '')
      try {
        const items = await new Promise<chrome.history.HistoryItem[]>((res) => {
          chrome.history.search({ text: domain, maxResults: 10 }, res)
        })
        // Find best match — prefer exact domain match with a real title
        const match = items.find(i => {
          try { return new URL(i.url ?? '').hostname === domain && i.title && i.title !== domain }
          catch { return false }
        })
        if (match?.title) title = match.title.slice(0, 30)
      } catch { /* fallback to domain */ }

      previewTitle.textContent = title
      previewBadge.hidden = false
      previewRow.classList.add('ql-preview-row--ready')

      // Auto-fill title input if user hasn't typed anything yet
      if (!titleInput.value) titleInput.value = title.slice(0, 20)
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
      selectedColor = existing.color
      panel.querySelectorAll<HTMLElement>('.ql-color-dot').forEach(d => {
        const on = d.dataset.color === existing.color
        d.classList.toggle('ql-color-dot--active', on)
        d.setAttribute('aria-checked', String(on))
      })
      void autoFetch(existing.url)
    }

    panel.querySelector('#ql-save')?.addEventListener('click', () => {
      const url   = urlInput.value.trim()
      const title = titleInput.value.trim()
      if (!url || !title) { toastManager.warning('Enter URL and name.'); return }
      try { new URL(url) } catch { toastManager.error('Invalid URL.'); return }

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
      const group = groupId ? links.find(l => l.id === groupId) : undefined
      if (group?.items) group.items.push(created); else links.push(created)
      saveLinks(links)
      closeModal()
      this.render()
      if (this.folderId) this.renderFolder()
      toastManager.success(`"${title}" added.`)
    })

    requestAnimationFrame(() => urlInput.focus())
  }

  private showCtxMenu(id: string, x: number, y: number): void {
    document.querySelector('.ql-ctx')?.remove()
    const links = getLinks()
    const link = findAny(links, id)
    if (!link) return
    const inGroup = !links.some(l => l.id === id)
    type Item = { label: string; ico: typeof Trash2; danger?: boolean; run: () => void }
    const items: Item[] = []

    if (isGroup(link)) {
      items.push({ label: 'Open all in new tabs', ico: FolderOpen, run: () => this.openAll(link) })
      items.push({ label: 'Rename group', ico: Pencil, run: () => this.openFolder(link.id, true) })
      items.push({ label: 'Ungroup', ico: Ungroup, run: () => {
        const ls = getLinks(); const i = ls.findIndex(l => l.id === id)
        if (i < 0) return
        const kids = ls[i].items ?? []
        if (ls.length - 1 + kids.length > MAX_TOP) { toastManager.info('Not enough room on the home screen to ungroup.'); return }
        ls.splice(i, 1, ...kids); this.commit(ls)
      } })
      items.push({ label: 'Remove group', ico: Trash2, danger: true, run: () => { this.commit(getLinks().filter(l => l.id !== id)); toastManager.info('Group removed.') } })
    } else {
      items.push({ label: 'Edit shortcut', ico: Pencil, run: () => this.editLink(id) })
      items.push({ label: 'Open in new tab', ico: ExternalLink, run: () => { window.open(link.url, '_blank') } })
      if (inGroup) {
        items.push({ label: 'Take out of group', ico: FolderOutput, run: () => this.moveOut(id) })
      } else {
        // Group without dragging: join an existing group, or pair up with another tile
        links.filter(l => isGroup(l)).slice(0, 3).forEach(g => items.push({
          label: `Add to “${g.title}”`, ico: FolderPlus, run: () => this.applyDrop(id, g.id, 'merge'),
        }))
        links.filter(l => !isGroup(l) && l.id !== id).slice(0, 4).forEach(o => items.push({
          label: `Group with ${o.title}`, ico: FolderPlus, run: () => this.applyDrop(id, o.id, 'merge'),
        }))
      }
      items.push({ label: 'Remove', ico: Trash2, danger: true, run: () => {
        const ls = getLinks(); detach(ls, id); this.commit(ls); toastManager.info('Shortcut removed.')
      } })
    }

    const menu = document.createElement('div')
    menu.className = 'ql-ctx card ctx-menu'
    menu.setAttribute('role', 'menu')
    menu.style.cssText = `position:fixed;left:${Math.min(x, window.innerWidth - 230)}px;top:${Math.min(y, window.innerHeight - (items.length * 40 + 16))}px;z-index:900;`
    menu.innerHTML = items.map((it, n) =>
      `<button class="ql-ctx-item${it.danger ? ' ql-ctx-item--danger' : ''}" role="menuitem" data-n="${n}">${icon(it.ico, 16)}<span>${escapeHtml(it.label)}</span></button>`).join('')
    document.body.appendChild(menu)
    menu.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true })

    const close = () => {
      menu.remove()
      document.removeEventListener('click', dismiss)
      document.removeEventListener('keydown', onKey)
    }
    menu.querySelectorAll<HTMLButtonElement>('.ql-ctx-item').forEach(b => b.addEventListener('click', () => {
      const it = items[Number(b.dataset.n)]
      close(); it.run()
    }))
    const dismiss = (e: MouseEvent) => { if (!menu.contains(e.target as Node)) close() }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close() } }
    setTimeout(() => document.addEventListener('click', dismiss), 0)
    document.addEventListener('keydown', onKey)
  }
}
