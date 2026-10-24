/**
 * Note colour shortcuts.
 *   Alt + <letter>          → text colour
 *   Alt + Shift + <letter>  → highlight colour, text turns black (white on dark highlights)
 *   Alt + 0                 → clear colour and highlight
 * Keys use the physical key (KeyboardEvent.code), so they work on any keyboard layout and on Mac.
 */
export interface NoteColor {
  code:  string      // KeyboardEvent.code
  key:   string      // letter shown to the user
  name:  string
  text:  string      // text colour
  mark:  string      // highlight colour
  onMark: string     // text colour used on top of the highlight
}

const DARK = '#111827'
const LIGHT = '#ffffff'

export const NOTE_COLORS: NoteColor[] = [
  { code: 'KeyG', key: 'G', name: 'Green',  text: '#22c55e', mark: '#4ade80', onMark: DARK },
  { code: 'KeyR', key: 'R', name: 'Red',    text: '#ef4444', mark: '#f87171', onMark: DARK },
  { code: 'KeyO', key: 'O', name: 'Orange', text: '#f97316', mark: '#fb923c', onMark: DARK },
  { code: 'KeyP', key: 'P', name: 'Purple', text: '#a855f7', mark: '#c084fc', onMark: DARK },
  { code: 'KeyY', key: 'Y', name: 'Yellow', text: '#eab308', mark: '#fde047', onMark: DARK },
  { code: 'KeyU', key: 'U', name: 'Blue',   text: '#3b82f6', mark: '#60a5fa', onMark: DARK },
  { code: 'KeyK', key: 'K', name: 'Pink',   text: '#ec4899', mark: '#f472b6', onMark: DARK },
  { code: 'KeyC', key: 'C', name: 'Cyan',   text: '#06b6d4', mark: '#22d3ee', onMark: DARK },
  { code: 'KeyW', key: 'W', name: 'White',  text: '#ffffff', mark: '#ffffff', onMark: DARK },
  { code: 'KeyB', key: 'B', name: 'Black',  text: '#111827', mark: '#111827', onMark: LIGHT },
]

export const noteColorByCode = (code: string): NoteColor | undefined => NOTE_COLORS.find(c => c.code === code)
