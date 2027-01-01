import { Globe2, Mail, MousePointerClick, ScanSearch, Mountain } from 'lucide'
import { userPrefs } from '@/modules/userPrefs'

/**
 * What is new, told once after an update.
 *
 * For a release with something people will notice: change `version` to that release and put its news first in `items`.
 * For a release with small fixes only: change nothing, and nobody is told anything.
 */
type Icon = typeof Globe2
export const NEWS: { version: string; items: { icon: Icon; title: string; text: string }[] } = {
  version: '1.95.0',
  items: [                                       // the card shows the first three, "See all" shows every one
    { icon: Globe2,            title: 'The time in other cities', text: 'Search for a city and see its time under your clock. You find it in Settings → Home screen.' },
    { icon: ScanSearch,        title: 'Search with a picture',    text: 'Click the Google Lens icon in the search bar.' },
    { icon: MousePointerClick, title: 'Your own top bar',         text: 'Add a site with +, drag to change the order, right-click to edit or remove.' },
    { icon: Mountain,          title: 'Live wallpapers',          text: 'Golden Dune and Misty Forest move softly behind your page. You find them with the other wallpapers.' },
    { icon: Mail,              title: 'Write to us',              text: 'Report a problem or suggest an idea in Settings → Help.' },
  ],
}

/** Is version a newer than version b? */
export function isNewer(a: string, b: string): boolean {
  const x = a.split('.').map(Number), y = b.split('.').map(Number)
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0)
  return false
}

/** Saved with the settings, so other computers of the same account do not tell it again. */
export const newsSeen = (): boolean => !isNewer(NEWS.version, userPrefs.get().newsSeen || '0')
export const markNewsSeen = (): void => { if (!newsSeen()) userPrefs.set('newsSeen', NEWS.version) }

/** Somebody who installed this version, or a later one, is not told: everything is new to them. */
export async function hasNews(): Promise<boolean> {
  if (newsSeen()) return false
  const { scopiel_version: first } = await chrome.storage.local.get('scopiel_version') as { scopiel_version?: string }
  return isNewer(NEWS.version, first ?? '0')
}
