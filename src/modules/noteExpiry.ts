import { notesModule, isBlank, openLock } from '@/modules/notes'
import type { Note } from '@/modules/notes'
import { userPrefs } from '@/modules/userPrefs'
import { syncManager } from '@/modules/syncManager'
import { account } from '@/modules/account'
import { accessModule } from '@/modules/access'
import { AUTH_ENABLED } from '@/modules/featureFlags'
import { toastManager } from '@/utils/ToastManager'
import { logger } from '@/utils/Logger'

/**
 * Notes that are not in a folder can delete themselves some time after their last change. Off until it is switched on in Settings.
 * Notes in a folder, pinned notes and the note that is open always stay.
 *
 * Deleting is for good and on every device, so it is careful:
 *  - only a tab that is on screen deletes, so the message with Undo is seen;
 *  - the account is asked first: the note, its folder or this setting may have been changed on another computer.
 */

export const UNITS = { minutes: 1, hours: 60, days: 24 * 60 } as const
export type Unit = keyof typeof UNITS
export const MAX_MINUTES = 365 * UNITS.days

const CHECK_MS = 20_000
const AGAIN_MS = 60_000        // the account could not be asked: try again after this

/** 90 → 90 minutes, 120 → 2 hours, 1440 → 1 day. */
export function inUnits(minutes: number): { n: number; unit: Unit } {
  const unit: Unit = minutes % UNITS.days === 0 ? 'days' : minutes % UNITS.hours === 0 ? 'hours' : 'minutes'
  return { n: minutes / UNITS[unit], unit }
}

/** The time a note without a folder is kept, in words: "1 hour". Null when notes are not deleted automatically. */
export function keptFor(): string | null {
  const p = userPrefs.get()
  if (!p.notesExpire) return null
  const { n, unit } = inUnits(p.notesExpireAfter)
  return `${n.toLocaleString()} ${n === 1 ? unit.slice(0, -1) : unit}`
}

/** Now, but never later than the server says: with a clock that runs ahead, notes would go too early. */
function clock(): number {
  const state = account.known()
  return state ? Math.min(Date.now(), Date.now() - state.at + Date.parse(state.now)) : Date.now()
}

/** Says for a note how many ms it has left, or null if it stays. */
export function expiry(): (note: Note) => number | null {
  const p = userPrefs.get()
  if (!p.notesExpire) return () => null
  const pinned = new Set(notesModule.getPinnedNotes().map(n => n.id)), only = notesModule.getNotes().length === 1, now = clock()
  return n => {
    if (n.folder_id || pinned.has(n.id) || (only && isBlank(n))) return null          // the empty note to start with stays too
    const left = Math.max(Date.parse(n.updated_at), Date.parse(p.notesExpireSince)) + p.notesExpireAfter * 60_000 - now
    return Number.isFinite(left) ? left : null
  }
}

/** "42 min", "3 h", "5 days" */
export function shortTime(ms: number): string {
  const min = Math.ceil(ms / 60_000)
  if (min < 1) return 'soon'
  if (min < 60) return `${min} min`
  if (min < 48 * 60) return `${Math.round(min / 60)} h`
  return `${Math.round(min / UNITS.days)} days`
}

class NoteExpiry {
  private busy = false
  private notBefore = 0

  init(): void {
    setInterval(() => void this.run(), CHECK_MS)
    document.addEventListener('visibilitychange', () => void this.run())
    window.addEventListener('scopiel:notes-changed', () => void this.run())        // sync may bring notes whose time is up
    void this.run()
  }

  /** Notes whose time is up and that are not open, in this tab or another. */
  private async due(): Promise<Note[]> {
    const left = expiry(), due = notesModule.getNotes().filter(n => (left(n) ?? 1) <= 0)
    if (!due.length) return due
    const open = new Set((await navigator.locks.query()).held?.map(l => l.name))
    return due.filter(n => !open.has(openLock(n.id)))
  }

  private async run(): Promise<void> {
    if (this.busy || document.hidden || Date.now() < this.notBefore) return
    if (!accessModule.allowed() || document.querySelector('.settings')) return          // the time may be being changed right now
    this.busy = true
    try {
      if (!(await this.due()).length) return
      await navigator.locks.request('scopiel-note-expiry', { ifAvailable: true }, async lock => {
        if (!lock) return
        if (AUTH_ENABLED && !(await syncManager.syncAll(true))) { this.notBefore = Date.now() + AGAIN_MS; return }
        await notesModule.refresh()
        const due = await this.due()
        if (!due.length || document.querySelector('.settings')) return
        const written = due.filter(n => !isBlank(n))
        const undo = await notesModule.expire(due)
        if (written.length) toastManager.undo(written.length === 1 ? `“${notesModule.titleOf(written[0])}” was deleted automatically` : `${written.length} notes were deleted automatically`, undo)
        logger.info('NoteExpiry', `${due.length} deleted`)
      })
    } catch (err) {
      this.notBefore = Date.now() + AGAIN_MS
      logger.warn('NoteExpiry', 'Could not delete old notes', err)
    } finally { this.busy = false }
  }
}

export const noteExpiry = new NoteExpiry()
