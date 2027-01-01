import { storageManager } from '@/utils/StorageManager'
import { getEngineMenuStyle, setEngineMenuStyle } from '@/modules/searchPrefs'
import type { EngineMenuStyle } from '@/modules/searchPrefs'
import type { AgeUnit } from '@/modules/ageCountdown'

/**
 * User preferences shown on the Settings page.
 * Stored on this device. Every change fires `scopiel:prefs-changed`, so the clock, gestures and
 * wallpaper pick it up immediately — no reload.
 */

export type DailyPool = 'all' | 'dark' | 'light'
export type PinStyle = 'fan' | 'folder' | 'off'
export type PinLook  = 'color' | 'glass'
export type UiScale  = '0.8' | '0.9' | '1'

export interface Prefs {
  letterKeys:     boolean           // single-letter shortcuts (N, R, H, F, P)
  engineResets:   boolean           // after a search, go back to the default engine
  defaultEngineId:string            // the engine to go back to ('' = the one chosen in Chrome)
  uiScale:        UiScale           // interface size: 0.8 compact, 0.9 medium (default), 1 large
  clock24:        boolean       // 24-hour clock
  clockAmPm:      boolean       // show AM or PM beside the 12-hour clock
  showName:       boolean       // show a name in the greeting
  greetingName:   string        // '' = use the account's first name
  edgeZones:      boolean       // click the page edges to open Notes / Timer / History
  ctrlEngineMenu: boolean       // Ctrl + hover the engine icon → round menu
  ctrlLaunchpad:  boolean       // Ctrl + hover shortcuts → top & recent sites
  dailyWallpaper: boolean       // a new wallpaper every day
  dailyPool:      DailyPool
  engineMenu:     EngineMenuStyle   // what a click on the engine icon opens
  pinStyle:       PinStyle          // how pinned notes are arranged on the home screen
  pinLook:        PinLook           // coloured cards or transparent glass
  spotifyOn:      boolean           // use Spotify: show the Spotify card on the home screen
  gmailOn:        boolean           // show the Gmail button in the top bar
  gmailAccount:   number            // which signed-in Google account Gmail opens (0 = first)
  worldClocks:    string[]          // cities whose time stands under the clock ('' = none), see modules/worldClocks.ts
  reviewAsked:    boolean           // the question for a store review was shown: never again
  newsSeen:       string            // the last version whose news was told ('' = none), see modules/news.ts
  ageOn:          boolean           // show the age countdown on the home screen
  birthDate:      string            // YYYY-MM-DD, '' = not set (synced with the other settings)
  targetAge:      number            // the birthday to count down to
  ageUnits:       AgeUnit[]         // which units the countdown shows
  notesExpire:      boolean         // delete notes without a folder automatically (modules/noteExpiry.ts)
  notesExpireAfter: number          // this many minutes after their last change
  notesExpireSince: string          // when the two above were last changed: no note's time starts before that
}

const KEY = 'scopiel_prefs'

const DEFAULTS: Omit<Prefs, 'engineMenu'> = {
  uiScale: '0.9',
  letterKeys: true,
  engineResets: true,
  defaultEngineId: '',
  clock24: false,
  clockAmPm: false,
  showName: true,
  greetingName: '',
  edgeZones: true,
  ctrlEngineMenu: true,
  ctrlLaunchpad: true,
  dailyWallpaper: false,
  dailyPool: 'all',
  pinStyle: 'fan',
  pinLook: 'color',
  spotifyOn: false,
  gmailOn: true,
  gmailAccount: 0,
  worldClocks: [],
  reviewAsked: false,
  newsSeen: '',
  ageOn: false,
  birthDate: '',
  targetAge: 30,
  ageUnits: ['days', 'hours', 'minutes', 'seconds'],
  notesExpire: false,
  notesExpireAfter: 60,
  notesExpireSince: '',
}

function read(): Omit<Prefs, 'engineMenu'> {
  const saved = storageManager.get<Partial<Prefs>>(KEY) ?? {}
  // The clock format used to live in the synced settings object — honour it until the user changes it here.
  const legacy24 = storageManager.get<{ clock_format?: string }>('scopiel_settings')?.clock_format === '24h'
  return { ...DEFAULTS, clock24: legacy24, ...saved }
}

export const userPrefs = {
  get(): Prefs {
    return { ...read(), engineMenu: getEngineMenuStyle() }
  },

  set<K extends keyof Prefs>(key: K, value: Prefs[K]): void {
    if (key === 'engineMenu') setEngineMenuStyle(value as EngineMenuStyle)
    else storageManager.set(KEY, {
      ...(storageManager.get<Partial<Prefs>>(KEY) ?? {}), [key]: value,
      ...(key === 'notesExpire' || key === 'notesExpireAfter' ? { notesExpireSince: new Date().toISOString() } : {}),      // notes you already have get the full time
    })
    window.dispatchEvent(new CustomEvent('scopiel:prefs-changed', { detail: { key, value } }))
  },

  /** Everything back to normal. Returns the way back. */
  reset(): () => void {
    const before = storageManager.get<Partial<Prefs>>(KEY), menu = getEngineMenuStyle()
    const { reviewAsked, newsSeen } = before ?? {}                              // not settings: do not ask or tell again
    if (reviewAsked || newsSeen) storageManager.set(KEY, { ...(reviewAsked ? { reviewAsked } : {}), ...(newsSeen ? { newsSeen } : {}) })
    else storageManager.remove(KEY)
    setEngineMenuStyle('list')
    window.dispatchEvent(new CustomEvent('scopiel:prefs-changed', { detail: { key: '*', value: null } }))
    return () => {
      if (before) storageManager.set(KEY, before)
      setEngineMenuStyle(menu)
      window.dispatchEvent(new CustomEvent('scopiel:prefs-changed', { detail: { key: '*', value: null } }))
    }
  },
}

export const edgeZonesOn = () => userPrefs.get().edgeZones
