import { userPrefs } from '@/modules/userPrefs'
import { RENEW_WINDOW_DAYS } from '@/modules/pricing'
import type { Prefs, DailyPool, PinStyle, PinLook, UiScale } from '@/modules/userPrefs'
import { applyDailyWallpaper } from '@/modules/dailyWallpaper'
import { AGE_UNITS, MAX_TARGET_AGE, MIN_TARGET_AGE, UNIT_LABEL, clampAge, currentAge, formatDate, parseBirth, remaining, targetDate } from '@/modules/ageCountdown'
import type { AgeUnit } from '@/modules/ageCountdown'
import { AUTH_ENABLED } from '@/modules/featureFlags'
import { callServer } from '@/lib/supabase'
import { accessModule } from '@/modules/access'
import { hadPlan, openPaywall, planDate } from '@/components/AccessGate/AccessGate'
import { paymentModule } from '@/modules/payment'
import { syncManager } from '@/modules/syncManager'
import { customEngines } from '@/modules/customEngines'
import { isAvailable, requestAccess, revokeAccess } from '@/modules/browserAccess'
import type { BrowserData } from '@/modules/browserAccess'
import { exportBackup, parseBackup, applyBackup, BackupError } from '@/modules/backup'
import type { BackupFile, BackupPreview, ImportMode } from '@/modules/backup'
import { SPOTIFY_FEATURE, spotify, spotifyClientId, spotifyClientIdFromBuild, setSpotifyClientId, spotifyRedirectUri, SpotifyError } from '@/modules/spotify'
import { authModule } from '@/modules/auth'
import { notesModule } from '@/modules/notes'
import { MAX_MINUTES, UNITS, expiry, inUnits, keptFor } from '@/modules/noteExpiry'
import type { Unit } from '@/modules/noteExpiry'
import { topLinks } from '@/modules/topLinks'
import { escapeHtml, faviconImg, hydrateFavicons } from '@/utils/domHelpers'
import { toastManager } from '@/utils/ToastManager'
import { icon } from '@/utils/icons'
import {
  X, UserRound, MousePointer2, Search, Keyboard, Sparkles, RotateCcw, Command, Settings as GearIcon, House, HardDrive, LifeBuoy,
  PanelLeft, Hourglass, Check, Minus, Plus, AudioLines, Download, Upload, ArchiveRestore,
} from 'lucide'

/**
 * Settings — a menu of pages on the left, cards of options on the right. Every control applies instantly and is saved on this device.
 * Opened from the gear button, Ctrl + ",", or the command palette.
 */

let current: SettingsPanel | null = null

type Page = 'general' | 'home' | 'search' | 'gestures' | 'account' | 'data' | 'help'

const PAGES: Array<{ id: Page; label: string; title: string; node: typeof X }> = [
  { id: 'general',  label: 'General',              title: 'General Settings',     node: GearIcon },
  { id: 'home',     label: 'Home screen',          title: 'Home Screen',          node: House },
  { id: 'search',   label: 'Search',               title: 'Search',               node: Search },
  { id: 'gestures', label: 'Gestures & keys',      title: 'Gestures & Keys',      node: MousePointer2 },
  ...(AUTH_ENABLED ? [{ id: 'account' as const, label: 'Account', title: 'Account', node: UserRound }] : []),
  { id: 'data',     label: 'Data & backup',        title: 'Data & Backup',        node: HardDrive },
  { id: 'help',     label: 'Help',                 title: 'Help',                 node: LifeBuoy },
]

export function openSettings(page: Page = 'general'): void {
  if (current) return
  current = new SettingsPanel(page)
  current.open()
}

class SettingsPanel {
  private readonly root: HTMLElement
  private readonly opener = document.activeElement as HTMLElement | null
  private confirmDelete = false
  private confirmStop = false
  private stopping = false
  private addingLink = false
  private pendingImport: { file: BackupFile; preview: BackupPreview; name: string; confirmReplace: boolean } | null = null

  constructor(private page: Page) {
    this.root = document.createElement('div')
    this.root.className = 'settings'
    this.root.setAttribute('role', 'dialog')
    this.root.setAttribute('aria-modal', 'true')
    this.root.setAttribute('aria-label', 'Settings')
  }

  open(): void {
    document.body.appendChild(this.root)
    this.render()
    this.root.querySelector<HTMLElement>('[data-page][aria-current]')?.focus({ preventScroll: true })
    void topLinks.loadLimit().then(() => { if (current === this) this.rerender() })
    void this.root.offsetWidth
    this.root.classList.add('is-open')
    document.addEventListener('keydown', this.onKey, true)
  }

  close(): void {
    document.removeEventListener('keydown', this.onKey, true)
    this.root.classList.remove('is-open')
    this.root.classList.add('is-closing')
    setTimeout(() => this.root.remove(), 240)
    current = null
    this.opener?.focus?.({ preventScroll: true })
  }

  private onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close() }
    else if (e.key === 'Tab') {
      const items = [...this.root.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]')].filter(el => el.offsetParent !== null)
      if (!items.length) return
      const first = items[0], last = items[items.length - 1]
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }
  }

  // ─── Building blocks ────────────────────────────────────────────────────────

  private row(opts: { title: string; desc: string; control: string; id?: string }): string {
    return `<div class="set-row" ${opts.id ? `data-row="${opts.id}"` : ''}>
      <div class="set-row__text"><div class="set-row__title">${opts.title}</div><div class="set-row__desc">${opts.desc}</div></div>
      <div class="set-row__ctl">${opts.control}</div>
    </div>`
  }

  private toggle(key: keyof Prefs, on: boolean, label: string): string {
    return `<button type="button" class="set-switch ${on ? 'is-on' : ''}" role="switch" aria-checked="${on}" aria-label="${escapeHtml(label)}" data-toggle="${key}"><span></span></button>`
  }

  private seg<T extends string>(key: keyof Prefs, value: T, options: Array<[T, string]>, label: string): string {
    return `<div class="set-seg" role="radiogroup" aria-label="${escapeHtml(label)}">${options.map(([v, text]) =>
      `<button type="button" role="radio" aria-checked="${v === value}" class="${v === value ? 'is-on' : ''}" data-seg="${key}" data-value="${v}">${text}</button>`).join('')}</div>`
  }

  private section(title: string, body: string): string {
    return `<section class="set-card"><h4 class="set-card__title">${title}</h4><div class="set-card__body">${body}</div></section>`
  }

  // ─── Render ─────────────────────────────────────────────────────────────────

  private render(): void {
    const p = userPrefs.get()
    const acct = authModule.getUser()?.display_name?.split(' ')[0] ?? ''

    const appearance =
      this.row({ title: 'Interface size', desc: 'How large everything looks. Medium (90%) is the default. Compact fits more on screen; Large is the classic size.',
        control: this.seg('uiScale', p.uiScale, [['0.8', 'Compact'], ['0.9', 'Medium'], ['1', 'Large']] as Array<[UiScale, string]>, 'Interface size') }) +
      this.row({ title: 'Clock format', desc: 'Show the time as 12-hour (3:45) or 24-hour (15:45).',
        control: this.seg('clock24', p.clock24 ? '24' : '12', [['12', '12-hour'], ['24', '24-hour']], 'Clock format') }) +
      (p.clock24 ? '' : this.row({ title: 'Show AM / PM', desc: 'Adds AM or PM beside the 12-hour clock.', control: this.toggle('clockAmPm', p.clockAmPm, 'Show AM / PM') })) +
      this.row({ title: 'Wallpaper of the day', desc: 'A new wallpaper each day, chosen for you. Your own pick stays until tomorrow.',
        control: this.toggle('dailyWallpaper', p.dailyWallpaper, 'Wallpaper of the day') }) +
      (p.dailyWallpaper ? this.row({ id: 'pool', title: 'Choose from', desc: 'Which kind of wallpaper the daily pick uses.',
        control: this.seg('dailyPool', p.dailyPool, [['all', 'Any'], ['dark', 'Dark'], ['light', 'Light']] as Array<[DailyPool, string]>, 'Wallpaper pool') }) : '')

    const greeting =
      this.row({ title: 'Show my name', desc: 'Greet you by name under the clock.', control: this.toggle('showName', p.showName, 'Show my name') }) +
      (p.showName ? this.row({ id: 'name', title: 'Name to show', desc: acct ? `Leave empty to use “${escapeHtml(acct)}” from your account.` : 'Leave empty to show just the greeting.',
        control: `<input class="set-input" id="set-name" type="text" maxlength="24" value="${escapeHtml(p.greetingName)}" placeholder="${escapeHtml(acct || 'Your name')}" autocomplete="off" aria-label="Name to show" />` }) : '')

    const keep = inUnits(p.notesExpireAfter)
    const notesSec =
      this.row({ title: 'Delete notes automatically', desc: 'For quick notes you do not need for long. Deletes notes that are not in a folder, for good and on all your computers. Notes in folders and pinned notes always stay.',
        control: this.toggle('notesExpire', p.notesExpire, 'Delete notes automatically') }) +
      (p.notesExpire ? this.row({ id: 'keep', title: 'Delete after', desc: '',
        control: `<div class="set-inline"><input class="set-input set-input--num" id="set-keep-n" type="number" inputmode="numeric" min="1" step="1" value="${keep.n}" aria-label="Delete after" />
          <select class="set-input set-input--unit" id="set-keep-unit" aria-label="Unit">${(Object.keys(UNITS) as Unit[]).map(u => `<option value="${u}"${u === keep.unit ? ' selected' : ''}>${u}</option>`).join('')}</select></div>` }) : '')

    const search =
      this.row({ title: 'Engine menu', desc: 'What clicking the search-engine icon opens.',
        control: this.seg('engineMenu', p.engineMenu, [['list', 'List'], ['radial', 'Round']], 'Engine menu style') }) +
      this.row({ title: 'Back to my default engine', desc: 'After each search, the search bar goes back to your default engine, so a quick one-off search with another engine never changes it.',
        control: this.toggle('engineResets', p.engineResets, 'Back to my default engine') }) +
      (p.engineResets ? this.row({ title: 'Default engine', desc: 'The engine the search bar returns to.',
        control: `<select class="set-input" id="set-default-engine" aria-label="Default engine">${[{ id: '', name: 'Your Chrome search engine' }, ...customEngines.listLocal()].map(e => `<option value="${escapeHtml(e.id)}" ${p.defaultEngineId === e.id || (!p.defaultEngineId && e.id === '') ? 'selected' : ''}>${escapeHtml(e.name)}</option>`).join('')}</select>` }) : '')

    const pins =
      this.row({ title: 'Pinned notes style', desc: 'How notes you pin appear on the home screen: a fan of coloured cards, or a folder whose notes pop out on hover.',
        control: this.seg('pinStyle', p.pinStyle, [['fan', 'Fan'], ['folder', 'Folder'], ['off', 'Hidden']] as Array<[PinStyle, string]>, 'Pinned notes style') }) +
      this.row({ title: 'Pinned notes look', desc: 'Bright coloured cards, or transparent frosted glass that blends into your wallpaper.',
        control: this.seg('pinLook', p.pinLook, [['color', 'Colourful'], ['glass', 'Transparent']] as Array<[PinLook, string]>, 'Pinned notes look') })

    const spConnected = spotify.isConnected()
    const spId = spotifyClientId()
    const spotifySection =
      this.row({ title: 'Use Spotify', desc: 'Show a Spotify card on your home screen. Sign in with Spotify to see what you are playing, your playlists and Liked Songs.',
        control: this.toggle('spotifyOn', p.spotifyOn, 'Use Spotify') }) +
      (p.spotifyOn && !spotifyClientIdFromBuild() ? `<div class="age-set">
        <div class="age-set__field">
          <label class="age-set__label" for="set-sp-id">Spotify Client ID</label>
          <div class="set-inline"><input class="set-input set-input--wide" id="set-sp-id" type="text" spellcheck="false" autocomplete="off" placeholder="Paste your Client ID" value="${escapeHtml(spId)}" /><button type="button" class="set-btn" data-act="spotify-id">Save</button></div>
          <div class="age-set__hint">Create a free app at <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noopener noreferrer">developer.spotify.com/dashboard</a> and add this Redirect URI: <code>${escapeHtml(spotifyRedirectUri() || 'https://<extension-id>.chromiumapp.org/')}</code>. Then paste its Client ID here.</div>
        </div></div>` : '') +
      (p.spotifyOn && spId ? this.row({ title: 'Spotify account', desc: spConnected ? 'Signed in. Your playlists and Liked Songs are on the card.' : 'Not signed in yet. You can also sign in from the card on your home screen.',
          control: spConnected ? `<button type="button" class="set-btn" data-act="spotify-off">Sign out</button>` : `<button type="button" class="set-btn set-btn--accent" data-act="spotify-on">${icon(AudioLines, 16)}<span>Sign in with Spotify</span></button>` }) : '')

    const links = topLinks.list()
    const full = links.length >= topLinks.max()
    const linksSec =
      this.row({ title: 'Your shortcuts', desc: `Icons beside Gmail for the sites you use every day. ${links.length} of ${topLinks.max()} added.`,
        control: `<button type="button" class="set-btn" data-act="link-new" aria-expanded="${this.addingLink && !full}" ${full ? 'disabled' : ''}>${icon(Plus, 16)}<span>Add</span></button>` }) +
      (links.length ? `<ul class="set-links">${links.map(l => `<li class="set-links__item">${faviconImg(l.url, l.title, 'set-links__icon', 64)}
          <span class="set-links__text"><strong>${escapeHtml(l.title)}</strong><small>${escapeHtml(l.url)}</small></span>
          <button type="button" class="settings__close" data-link-remove="${escapeHtml(l.id)}" aria-label="Remove ${escapeHtml(l.title)}">${icon(X, 16)}</button></li>`).join('')}</ul>` : '') +
      (this.addingLink && !full ? `<form class="set-links__form" id="set-link-form">
          <input class="set-input" id="set-link-title" type="text" maxlength="40" placeholder="Name (optional)" aria-label="Shortcut name" autocomplete="off" />
          <input class="set-input set-links__url" id="set-link-url" type="text" placeholder="youtube.com" aria-label="Web address" autocomplete="off" spellcheck="false" />
          <button type="submit" class="set-btn set-btn--brand">Save</button>
        </form>` : '')

    const topBar = linksSec +
      this.row({ title: 'Gmail button', desc: 'Show a Gmail icon in the top bar that opens your inbox, like Chrome’s own new tab.',
        control: this.toggle('gmailOn', p.gmailOn, 'Gmail button') }) +
      (p.gmailOn ? this.row({ title: 'Gmail account', desc: 'If you are signed in to several Google accounts, pick which one Gmail opens: 1 is the first account you signed in with in Chrome.',
        control: `<select class="set-input" id="set-gmail-acct" aria-label="Gmail account">${[0,1,2,3,4,5,6,7,8,9].map(n => `<option value="${n}"${n === p.gmailAccount ? ' selected' : ''}>Account ${n + 1}</option>`).join('')}</select>` }) : '')

    const ageSection =
      this.row({ title: 'Show age countdown', desc: 'A live countdown on the home screen to the birthday you choose. Your date of birth is stored with your settings in your account and shown to nobody else.',
        control: this.toggle('ageOn', p.ageOn, 'Show age countdown') }) +
      (p.ageOn ? `<div class="age-set">
        <div class="age-set__field">
          <label class="age-set__label" for="set-birth">Date of birth</label>
          <input class="set-date" id="set-birth" type="date" value="${escapeHtml(p.birthDate)}" min="1900-01-01" max="${this.todayISO()}" />
          <div class="age-set__hint" id="set-birth-hint"></div>
        </div>
        <div class="age-set__field">
          <span class="age-set__label" id="set-target-label">Count down to age</span>
          <div class="age-step" role="group" aria-labelledby="set-target-label">
            <button type="button" data-age-step="-1" aria-label="Younger target age">${icon(Minus, 18)}</button>
            <input id="set-target" type="number" inputmode="numeric" min="${MIN_TARGET_AGE}" max="${MAX_TARGET_AGE}" value="${p.targetAge}" aria-label="Target age" />
            <button type="button" data-age-step="1" aria-label="Older target age">${icon(Plus, 18)}</button>
          </div>
          <div class="age-chips" role="group" aria-label="Quick target ages">${[18, 21, 25, 30, 40, 50, 60].map(n =>
            `<button type="button" class="age-chip ${p.targetAge === n ? 'is-on' : ''}" data-age-pick="${n}">${n}</button>`).join('')}</div>
        </div>
        <div class="age-set__field">
          <span class="age-set__label">Show these units</span>
          <div class="age-chips" role="group" aria-label="Time units">${AGE_UNITS.map(u =>
            `<button type="button" class="age-unit-pick" role="checkbox" aria-checked="${p.ageUnits.includes(u)}" data-age-unit="${u}"><span class="box">${icon(Check, 14, { stroke: 3 })}</span>${UNIT_LABEL[u]}</button>`).join('')}</div>
        </div>
        <div class="age-preview" id="set-age-preview" aria-live="polite"></div>
      </div>` : '')

    const user = authModule.getUser()
    const last = syncManager.getLastSync()
    const acc = accessModule.get(), left = accessModule.daysLeft()
    const planName = acc.plan === 'monthly' ? 'Monthly plan' : acc.plan === 'annual' ? 'Yearly plan' : 'Paid plan'
    const planLine = acc.status === 'lifetime' ? 'Free access for life.'
      : acc.status === 'paid' ? (acc.renewal === 'on' ? `${planName}. Renews by itself on ${planDate(acc.renewsAt)}.`
        : acc.renewal === 'failing' ? `${planName}. The last automatic payment did not go through.`
        : `${planName}${acc.endsAt ? `, active until ${planDate(acc.endsAt)}. It does not renew by itself` : ' active'}.`)
      : acc.status === 'trial' ? `Free trial · ${left} day${left === 1 ? '' : 's'} left.`
      : acc.status === 'expired' ? (hadPlan(acc) ? 'Your plan has ended.' : 'Your free trial has ended.') : ''
    const allFree = acc.status === 'free'                                    // Premium is switched off: only a renewal that still runs is worth showing
    const canPay = !allFree && (acc.status === 'trial' || acc.status === 'expired' || acc.renewal === 'failing' || (acc.status === 'paid' && !acc.renewal && left !== null && left <= RENEW_WINDOW_DAYS))
    const payLabel = acc.renewal === 'failing' ? 'Pay now' : acc.status === 'paid' || hadPlan(acc) ? 'Renew' : 'Upgrade'
    const accountSec = user
      ? this.row({ title: user.display_name ? escapeHtml(user.display_name) : 'Signed in', desc: `${escapeHtml(user.email)}<br>${planLine ? `<strong>${escapeHtml(planLine)}</strong><br>` : ''}Everything syncs to your account automatically, as you make changes. ${last ? 'Last synced ' + escapeHtml(new Date(last).toLocaleString()) + '.' : 'Not synced yet.'}${syncManager.getLastError() ? `<br><span class="sync-problem">Problem: ${escapeHtml(syncManager.getLastError()!)}</span>` : ''}`,
          control: `<div class="set-actions-inline">${canPay ? `<button type="button" class="set-btn set-btn--brand" data-act="upgrade">${payLabel}</button>` : ''}<button type="button" class="set-btn set-btn--quiet" data-act="sign-out">Sign out</button></div>` }) +
        (acc.renewal ? this.row({ title: 'Automatic renewal', desc: `${allFree ? 'Startnook is free now, but ' : ''}Razorpay ${allFree ? 'still ' : ''}charges you again by itself${acc.renewsAt ? `, next on ${planDate(acc.renewsAt)}` : ''}. When you turn it off, nothing is charged any more${allFree ? '' : ' and you keep the time you have paid for'}.`,
          control: `<button type="button" class="set-btn ${this.confirmStop ? 'set-btn--danger' : 'set-btn--quiet'}" data-act="stop-renewal"${this.stopping ? ' disabled' : ''}>${this.stopping ? 'Turning off…' : this.confirmStop ? 'Click again to turn it off' : 'Turn off'}</button>` }) : '') +
        this.row({ title: 'Delete my account', desc: 'Permanently erases your account and everything synced to it from our database. Nothing is kept. The copy on this device stays until you remove it.',
          control: `<button type="button" class="set-btn ${this.confirmDelete ? 'set-btn--danger' : 'set-btn--quiet'}" data-act="delete-account">${this.confirmDelete ? 'Click again to delete for good' : 'Delete account…'}</button>` })
      : this.row({ title: 'Sync across devices', desc: 'Sign in with Google to keep your notes, tasks, shortcuts, search engines and settings on all your computers.',
          control: `<button type="button" class="set-btn set-btn--brand" data-act="sign-in">${icon(UserRound, 16)}<span>Sign in with Google</span></button>` })

    const pi = this.pendingImport
    const when = pi?.preview.exportedAt ? new Date(pi.preview.exportedAt).toLocaleString() : 'unknown date'
    const plural = (n: number, w: string): string => `${n} ${w}${n === 1 ? '' : 's'}`
    const backupSec =
      this.row({ title: 'Export a backup', desc: 'Save your notes, tasks, shortcuts, search engines and settings to one file you can keep or move to another computer. Wallpapers you uploaded are not included.',
        control: `<button type="button" class="set-btn" data-act="backup-export">${icon(Download, 16)}<span>Export</span></button>` }) +
      this.row({ title: 'Import a backup', desc: 'Load a file made by Export. You choose whether to replace what you have or only add what is missing.',
        control: `<button type="button" class="set-btn" data-act="backup-pick">${icon(Upload, 16)}<span>Import…</span></button><input type="file" id="set-import-file" accept=".json,application/json" hidden />` }) +
      (pi ? `<div class="backup-box" role="group" aria-label="Import options">
        <div class="backup-box__title">${icon(ArchiveRestore, 18)}<span>${escapeHtml(pi.name)}</span></div>
        <p class="backup-box__text">Made ${escapeHtml(when)}${pi.preview.appVersion ? ` with Startnook ${escapeHtml(pi.preview.appVersion)}` : ''}.<br>
          Contains ${plural(pi.preview.notes, 'note')}, ${plural(pi.preview.folders, 'folder')}, ${plural(pi.preview.tasks, 'task')}, ${plural(pi.preview.shortcuts, 'shortcut')} and ${plural(pi.preview.engines, 'search engine')}${pi.preview.hasSettings ? ', plus your settings' : ''}.</p>
        <div class="backup-box__actions">
          <button type="button" class="set-btn set-btn--accent" data-act="import-merge">Add to what I have</button>
          <button type="button" class="set-btn ${pi.confirmReplace ? 'set-btn--danger' : ''}" data-act="import-replace">${pi.confirmReplace ? 'Click again to replace everything' : 'Replace everything'}</button>
          <button type="button" class="set-btn set-btn--quiet" data-act="import-cancel">Cancel</button>
        </div>
        <p class="backup-box__hint">Adding keeps your current settings and skips items you already have. Replacing overwrites your notes, tasks, shortcuts and settings. Export a backup first if you are not sure.</p>
      </div>` : '')

    const gestures =
      this.row({ title: 'Click the page edges', desc: 'Left edge → Notes, right edge → Tasks (top) or Timer (bottom), bottom edge → History. Keys N, T, R and H keep working when this is off.',
        control: this.toggle('edgeZones', p.edgeZones, 'Click the page edges') }) +
      this.row({ title: 'Single-letter shortcuts', desc: 'N notes, T tasks, R timer, H history, F focus, P pause/start. Turn off if you often start typing a search with one of these letters while the page has focus.',
        control: this.toggle('letterKeys', p.letterKeys, 'Single-letter shortcuts') }) +
      this.row({ title: 'Ctrl + hover search icon', desc: 'Hold Ctrl and hover the engine icon for the round engine menu.',
        control: this.toggle('ctrlEngineMenu', p.ctrlEngineMenu, 'Ctrl and hover the search icon') }) +
      this.row({ title: 'Ctrl + hover shortcuts', desc: 'Hold Ctrl and hover your shortcuts to see your most visited and recent sites.',
        control: this.toggle('ctrlLaunchpad', p.ctrlLaunchpad, 'Ctrl and hover shortcuts') })

    const browserData =
      this.row({ title: 'Bookmarks', desc: 'Lets you search your Chrome bookmarks here. Read on your device only.', control: `<button type="button" class="set-btn" data-perm="bookmarks">…</button>` }) +
      this.row({ title: 'History & most visited', desc: 'Powers Browsing Intelligence and the sites shown when you Ctrl+hover your shortcuts. Read on your device only.', control: `<button type="button" class="set-btn" data-perm="history">…</button>` })

    const help = `
      <div class="set-actions">
        <button type="button" class="set-btn" data-act="tour">${icon(Sparkles, 16)}<span>Replay welcome tour</span></button>
        <button type="button" class="set-btn" data-act="keys">${icon(Keyboard, 16)}<span>Keyboard shortcuts</span></button>
        <button type="button" class="set-btn" data-act="palette">${icon(Command, 16)}<span>Command palette</span></button>
        <button type="button" class="set-btn set-btn--quiet" data-act="reset">${icon(RotateCcw, 16)}<span>Reset all settings</span></button>
      </div>`

    const pages: Record<Page, string> = {
      general:  this.section('Appearance', appearance) + this.section('Greeting', greeting) + this.section('Notes', notesSec),
      home:     this.section('Top bar', topBar) + this.section('Pinned notes', pins) + this.section('Age countdown', ageSection) +
                (SPOTIFY_FEATURE ? this.section('Spotify', spotifySection) : ''),
      search:   this.section('Search bar', search),
      gestures: this.section('Mouse and keyboard', gestures),
      account:  this.section('Account & sync', accountSec),
      data:     this.section('Browser data', browserData) + this.section('Backup', backupSec),
      help:     this.section('Help', help),
    }
    const page = PAGES.find(x => x.id === this.page) ?? PAGES[0]

    this.root.innerHTML = `
      <div class="settings__scrim"></div>
      <div class="settings__panel">
        <aside class="settings__side">
          <h2 class="settings__brand">Settings</h2>
          <nav class="settings__nav" aria-label="Settings pages">${PAGES.map(x =>
            `<button type="button" class="settings__tab" data-page="${x.id}" ${x === page ? 'aria-current="page"' : ''}>${icon(x.node, 20)}<span>${escapeHtml(x.label)}</span></button>`).join('')}</nav>
        </aside>
        <div class="settings__main">
          <button type="button" class="settings__close settings__close--main" data-act="close" aria-label="Close settings" data-tooltip="Close  [Esc]">${icon(X, 20)}</button>
          <h3 class="settings__title">${escapeHtml(page.title)}</h3>
          <div class="settings__scroll">
            ${pages[page.id]}
            <p class="settings__note">${icon(PanelLeft, 14)}<span>Settings are saved on this device and apply instantly.</span></p>
          </div>
        </div>
      </div>`
    hydrateFavicons(this.root)
    this.root.querySelector('[data-page][aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })      // narrow windows: the menu is a strip
    this.wire()
  }

  private wire(): void {
    const r = this.root
    r.querySelector('.settings__scrim')!.addEventListener('mousedown', () => this.close())
    r.querySelector('[data-act="close"]')!.addEventListener('click', () => this.close())

    r.querySelectorAll<HTMLButtonElement>('[data-page]').forEach(b => b.addEventListener('click', () => this.showPage(b.dataset.page as Page)))

    r.querySelectorAll<HTMLButtonElement>('[data-toggle]').forEach(b => b.addEventListener('click', () => {
      const key = b.dataset.toggle as keyof Prefs
      const next = !(userPrefs.get()[key] as boolean)
      userPrefs.set(key, next as never)
      if (key === 'dailyWallpaper' && next) void applyDailyWallpaper(true)
      this.rerender()
    }))

    r.querySelectorAll<HTMLButtonElement>('[data-seg]').forEach(b => b.addEventListener('click', () => {
      const key = b.dataset.seg as keyof Prefs
      const v = b.dataset.value!
      if (key === 'clock24') userPrefs.set('clock24', v === '24')
      else userPrefs.set(key, v as never)
      if (key === 'dailyPool') void applyDailyWallpaper(true)
      this.rerender()
    }))

    const name = r.querySelector<HTMLInputElement>('#set-name')
    name?.addEventListener('input', () => userPrefs.set('greetingName', name.value.trim()))

    this.wireKeep()
    this.wireAge()
    this.wireTopLinks()
    r.querySelector<HTMLSelectElement>('#set-gmail-acct')?.addEventListener('change', (e) => userPrefs.set('gmailAccount', parseInt((e.target as HTMLSelectElement).value, 10) || 0))
    r.querySelector<HTMLSelectElement>('#set-default-engine')?.addEventListener('change', (e) => userPrefs.set('defaultEngineId', (e.target as HTMLSelectElement).value))
    this.wireBackup()
    r.querySelectorAll<HTMLButtonElement>('[data-perm]').forEach(b => {
      const what = b.dataset.perm as BrowserData
      const on = isAvailable(what)
      b.textContent = on ? 'Turn off' : 'Allow'
      b.addEventListener('click', () => { void (on ? revokeAccess(what) : requestAccess(what)) })
    })

    r.querySelector('[data-act="sign-in"]')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget as HTMLButtonElement
      btn.disabled = true
      const { error } = await authModule.signInWithGoogle()
      if (error) toastManager.error(error)
      this.rerender()
    })
    r.querySelector('[data-act="upgrade"]')?.addEventListener('click', () => { this.close(); setTimeout(openPaywall, 260) })
    r.querySelector('[data-act="stop-renewal"]')?.addEventListener('click', async () => {
      if (!this.confirmStop) { this.confirmStop = true; this.rerender(); return }
      this.confirmStop = false; this.stopping = true; this.rerender()
      const problem = await paymentModule.stopRenewal()
      this.stopping = false; this.rerender()
      if (problem) toastManager.error(problem, { duration: 8000 })
      else { const until = accessModule.get().endsAt; toastManager.success(`Automatic renewal is off. ${until ? `You keep your plan until ${planDate(until)}.` : 'Nothing is charged any more.'}`, { duration: 7000 }) }
    })
    r.querySelector('[data-act="sign-out"]')?.addEventListener('click', async () => { await authModule.signOut(); this.rerender() })
    r.querySelector('[data-act="delete-account"]')?.addEventListener('click', async (e) => {
      if (!this.confirmDelete) { this.confirmDelete = true; this.rerender(); return }
      const btn = e.currentTarget as HTMLButtonElement
      btn.disabled = true
      const answer = await callServer('delete-account', {}, 'Could not delete the account right now. Try again, or email support and we will do it.')
      if ('error' in answer) toastManager.error(answer.error, { duration: 9000 })
      else {
        await syncManager.accountDeleted()
        await authModule.signOut(true)
        toastManager.success('Your account and all synced data were deleted.')
      }
      this.confirmDelete = false
      this.rerender()
    })

    r.querySelector('[data-act="spotify-on"]')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget as HTMLButtonElement
      btn.disabled = true
      try { await spotify.connect(); toastManager.success('Spotify connected.') }
      catch (err) { toastManager.info(err instanceof SpotifyError ? err.message : 'Could not connect to Spotify.') }
      this.rerender()
    })
    r.querySelector('[data-act="spotify-off"]')?.addEventListener('click', () => { spotify.disconnect(); toastManager.info('Signed out of Spotify.'); this.rerender() })
    r.querySelector('[data-act="spotify-id"]')?.addEventListener('click', () => {
      const v = (r.querySelector<HTMLInputElement>('#set-sp-id')?.value ?? '').trim()
      if (v && !/^[a-f0-9]{32}$/i.test(v)) { toastManager.info('That does not look like a Spotify Client ID (32 letters and numbers).'); return }
      setSpotifyClientId(v); toastManager.success(v ? 'Client ID saved.' : 'Client ID removed.'); this.rerender()
    })

    r.querySelector('[data-act="tour"]')?.addEventListener('click', async () => {
      this.close(); const { openWelcome } = await import('@/components/Welcome/Welcome'); setTimeout(() => openWelcome(true), 260)
    })
    r.querySelector('[data-act="keys"]')?.addEventListener('click', async () => {
      this.close(); const { openShortcuts } = await import('@/components/ShortcutsModal/ShortcutsModal'); setTimeout(() => openShortcuts(), 260)
    })
    r.querySelector('[data-act="palette"]')?.addEventListener('click', async () => {
      this.close(); const { openPalette } = await import('@/components/CommandPalette/CommandPalette'); setTimeout(() => openPalette(), 260)
    })
    r.querySelector('[data-act="reset"]')?.addEventListener('click', () => {
      const back = userPrefs.reset(); this.rerender()
      toastManager.undo('All settings are back to normal.', () => { back(); if (current === this) this.rerender() })
    })
  }

  private showPage(page: Page): void {
    if (page === this.page) return
    this.page = page
    this.confirmDelete = false
    this.confirmStop = false
    this.addingLink = false
    this.render()                                          // a new page starts at the top
    this.root.querySelector<HTMLElement>(`[data-page="${page}"]`)?.focus()
  }

  private wireTopLinks(): void {
    const r = this.root
    const focusName = (): void => r.querySelector<HTMLInputElement>('#set-link-title')?.focus()
    r.querySelector('[data-act="link-new"]')?.addEventListener('click', () => { this.addingLink = !this.addingLink; this.rerender(); focusName() })
    r.querySelector('#set-link-form')?.addEventListener('submit', (e) => {
      e.preventDefault()
      const problem = topLinks.add(r.querySelector<HTMLInputElement>('#set-link-title')!.value, r.querySelector<HTMLInputElement>('#set-link-url')!.value)
      if (problem) { toastManager.info(problem); return }
      this.addingLink = false
      this.rerender()
    })
    r.querySelectorAll<HTMLButtonElement>('[data-link-remove]').forEach(b => b.addEventListener('click', () => { topLinks.remove(b.dataset.linkRemove!); this.rerender() }))
  }

  private wireBackup(): void {
    const r = this.root
    r.querySelector('[data-act="backup-export"]')?.addEventListener('click', async () => {
      try { const name = await exportBackup(); toastManager.success(`Saved ${name}`) }
      catch { toastManager.error('Could not create the backup.') }
    })
    const input = r.querySelector<HTMLInputElement>('#set-import-file')
    r.querySelector('[data-act="backup-pick"]')?.addEventListener('click', () => input?.click())
    input?.addEventListener('change', async () => {
      const f = input.files?.[0]
      input.value = ''
      if (!f) return
      try {
        const { file, preview } = parseBackup(await f.text())
        this.pendingImport = { file, preview, name: f.name, confirmReplace: false }
        this.rerender()
        r.querySelector('.backup-box')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      } catch (e) {
        toastManager.error(e instanceof BackupError ? e.message : 'That file could not be read.')
      }
    })
    r.querySelector('[data-act="import-cancel"]')?.addEventListener('click', () => { this.pendingImport = null; this.rerender() })
    const run = async (mode: ImportMode) => {
      const p = this.pendingImport
      if (!p) return
      try {
        const { added } = await applyBackup(p.file, mode)
        toastManager.success(mode === 'replace' ? 'Backup restored. Reloading…' : `Added ${added} item${added === 1 ? '' : 's'}. Reloading…`)
        this.pendingImport = null
        setTimeout(() => location.reload(), 900)
      } catch (e) { toastManager.error(e instanceof BackupError ? e.message : 'The import did not work. Try again, or check that the file is a Startnook backup.') }
    }
    r.querySelector('[data-act="import-merge"]')?.addEventListener('click', () => void run('merge'))
    r.querySelector('[data-act="import-replace"]')?.addEventListener('click', () => {
      const p = this.pendingImport
      if (!p) return
      if (!p.confirmReplace) { p.confirmReplace = true; this.rerender(); return }
      void run('replace')
    })
  }

  /** How long notes without a folder are kept. Updates in place, so the arrows of the number can be held down. */
  private wireKeep(): void {
    const n = this.root.querySelector<HTMLInputElement>('#set-keep-n'), unit = this.root.querySelector<HTMLSelectElement>('#set-keep-unit')
    if (!n || !unit) return
    const describe = (): void => {
      for (const o of unit.options) o.textContent = n.value === '1' ? o.value.slice(0, -1) : o.value
      const left = expiry(), count = notesModule.getNotes().filter(x => left(x) !== null).length
      this.root.querySelector('[data-row="keep"] .set-row__desc')!.textContent = 'Counted from your last change to a note.' + (count
        ? ` You have ${count === 1 ? '1 note' : `${count} notes`} without a folder now. ${count === 1 ? 'It' : 'They'} will be deleted ${keptFor()} from now, unless you move ${count === 1 ? 'it' : 'them'} to a folder or pin ${count === 1 ? 'it' : 'them'}.` : '')
    }
    const save = (): void => {
      const before = inUnits(userPrefs.get().notesExpireAfter), size = UNITS[unit.value as Unit]
      const typed = Math.round(Number(n.value))
      const count = typed >= 1 ? Math.min(typed, MAX_MINUTES / size) : before.n                      // empty or 0: as it was
      n.value = String(count)
      if (count * size !== userPrefs.get().notesExpireAfter) userPrefs.set('notesExpireAfter', count * size)
      describe()
    }
    n.addEventListener('change', save)
    unit.addEventListener('change', save)
    describe()
  }

  private todayISO(): string {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }

  /** Age countdown controls update in place (no re-render), so typing and keyboard focus are never interrupted. */
  private wireAge(): void {
    const r = this.root
    const birth = r.querySelector<HTMLInputElement>('#set-birth')
    if (!birth) return
    const hint = r.querySelector<HTMLElement>('#set-birth-hint')!
    const target = r.querySelector<HTMLInputElement>('#set-target')!
    const preview = r.querySelector<HTMLElement>('#set-age-preview')!

    const refresh = () => {
      const p = userPrefs.get()
      const valid = p.birthDate ? parseBirth(p.birthDate) : null
      const age = valid ? currentAge(p.birthDate) : null
      hint.removeAttribute('data-bad')
      hint.textContent = !p.birthDate ? 'Pick the day you were born.' : valid ? `You are ${age} years old today.` : ''
      if (p.birthDate && !valid) { hint.dataset.bad = 'true'; hint.textContent = 'Choose a real date in the past (1900 or later).' }

      const t = valid ? targetDate(p.birthDate, p.targetAge) : null
      const units = AGE_UNITS.filter(u => p.ageUnits.includes(u))
      let msg = 'Add your date of birth to see your countdown.'
      if (t) {
        const rem = remaining(p.birthDate, p.targetAge, units.length ? units : ['days'])
        msg = rem?.done
          ? `You reached ${p.targetAge} on ${formatDate(t)}. Pick an older age to keep counting.`
          : `Your ${p.targetAge}th birthday is ${formatDate(t)} · ${Math.max(0, rem?.parts.days ?? Math.ceil((t.getTime() - Date.now()) / 86400000)).toLocaleString()} days away.`
        if (!units.length) msg = 'Choose at least one time unit to show the countdown.'
      }
      preview.innerHTML = `${icon(Hourglass, 16)}<span></span>`
      preview.querySelector('span')!.textContent = msg
      r.querySelectorAll<HTMLElement>('[data-age-pick]').forEach(b => b.classList.toggle('is-on', Number(b.dataset.agePick) === p.targetAge))
    }

    birth.addEventListener('change', () => {
      userPrefs.set('birthDate', parseBirth(birth.value) ? birth.value : '')
      if (birth.value && !parseBirth(birth.value)) { hint.dataset.bad = 'true'; hint.textContent = 'Choose a real date in the past (1900 or later).'; preview.querySelector('span')!.textContent = 'Add your date of birth to see your countdown.'; return }
      refresh()
    })

    const setAge = (n: number, syncInput = true) => {
      const v = clampAge(n)
      userPrefs.set('targetAge', v)
      if (syncInput) target.value = String(v)
      refresh()
    }
    target.addEventListener('input', () => { if (target.value !== '' && Number(target.value) >= MIN_TARGET_AGE) setAge(Number(target.value), false) })
    target.addEventListener('blur', () => { target.value = String(userPrefs.get().targetAge) })
    r.querySelectorAll<HTMLButtonElement>('[data-age-step]').forEach(b => b.addEventListener('click', () => setAge(userPrefs.get().targetAge + Number(b.dataset.ageStep))))
    r.querySelectorAll<HTMLButtonElement>('[data-age-pick]').forEach(b => b.addEventListener('click', () => setAge(Number(b.dataset.agePick))))

    r.querySelectorAll<HTMLButtonElement>('[data-age-unit]').forEach(b => b.addEventListener('click', () => {
      const u = b.dataset.ageUnit as AgeUnit
      const cur = userPrefs.get().ageUnits
      const next = cur.includes(u) ? cur.filter(x => x !== u) : [...cur, u]
      if (!next.length) { toastManager.info('Keep at least one unit — or switch the countdown off.'); return }
      userPrefs.set('ageUnits', AGE_UNITS.filter(x => next.includes(x)))
      b.setAttribute('aria-checked', String(next.includes(u)))
      refresh()
    }))
    refresh()
  }

  /** Re-draw but keep the scroll position and focus on the control that was used. */
  private rerender(): void {
    const sc = this.root.querySelector<HTMLElement>('.settings__scroll')
    const top = sc?.scrollTop ?? 0
    const focused = document.activeElement as HTMLElement | null
    const sig = focused?.dataset?.toggle ?? (focused?.dataset?.seg ? `${focused.dataset.seg}|${focused.dataset.value}` : null)
    const tab = focused?.dataset?.page
    this.render()
    if (tab) this.root.querySelector<HTMLElement>(`[data-page="${tab}"]`)?.focus({ preventScroll: true })
    const sc2 = this.root.querySelector<HTMLElement>('.settings__scroll')
    if (sc2) sc2.scrollTop = top
    if (sig) {
      const sel = sig.includes('|') ? `[data-seg="${sig.split('|')[0]}"][data-value="${sig.split('|')[1]}"]` : `[data-toggle="${sig}"]`
      this.root.querySelector<HTMLElement>(sel)?.focus({ preventScroll: true })
    }
  }
}
