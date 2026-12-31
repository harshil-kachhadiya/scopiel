import { storageManager } from '@/utils/StorageManager'
import { logger } from '@/utils/Logger'
import { notesModule, isBlank } from '@/modules/notes'
import { authModule } from '@/modules/auth'

/**
 * What a new person finds on their first day: a folder with their name holding a welcome note and a short guide.
 * Ordinary notes: everything can be edited or deleted, and nothing comes back.
 */

const KEY = 'scopiel_starters'          // the id of the welcome note; also says that this was done here

const MAC = /Mac|iPhone|iPad/i.test(navigator.platform)
const CTRL = MAC ? '⌘' : 'Ctrl', ALT = MAC ? '⌥' : 'Alt'

const welcome = (name: string): string => `# ${name ? `Hi ${name}, good to have you` : 'Good to have you'} 👋

Thank you for giving Startnook a place in your day. You will see this page every time you open a new tab, so we made it calm, quick and **yours**.

## Try these first
- [x] Open my first note
- [ ] Tick this box: click it
- [ ] Write one thing on my mind at the end of this note
- [ ] Press \`R\` on the home screen to try the focus timer

## Good to know
- Start typing on the home screen to search the web.
- Press \`?\` there to see every shortcut.
- Your notes save by themselves and follow your account to your other computers.

> This note is yours. Change it, or delete it when you no longer need it.

## On my mind
`

const guide = `Notes turn simple signs into formatting while you type. Everything below is real, so click in and change it.

## Write
| Type this, then a space | You get |
| --- | --- |
| \`#\` | A heading |
| \`-\` | A list |
| \`[ ]\` | A box to tick |
| \`1.\` | A numbered list |
| \`>\` | A quote |

Select any text to make it **bold**, *italic*, a link or <mark>highlighted</mark>.

## Quick keys
- \`${CTRL} + B\` makes text bold
- \`${CTRL} + Enter\` ticks a box
- \`${ALT} + G\` makes the selected text <span style="color:#22c55e">green</span>, \`${ALT} + R\` <span style="color:#ef4444">red</span>
- \`${CTRL} + V\` also pastes pictures

## Stay organised
- **New note:** the + at the top of the list
- **Folders:** drag a note onto a folder. Double-click a folder to rename it
- **Pin:** the pin at the top of a note keeps it on your home screen
- **Find:** the search box looks inside every note

## Practice here
- [ ] Tick me
- [ ] Select this line and make it bold

The **Markdown** button below this note lists every sign.
`

/** The name to greet with, without signs that would format the note. */
function firstName(): string {
  return (authModule.getUser()?.display_name ?? '').trim().split(/\s+/)[0].replace(/[\\`*_~<>[\]#|&]/g, '').slice(0, 40)
}

/** Puts the first notes in place. Only for someone who has none at all; at most once on this computer. */
export async function addStarters(): Promise<void> {
  if (storageManager.get<string>(KEY) !== undefined) return
  try {
    await notesModule.init()
    const blank = notesModule.getNotes()
    if (notesModule.getFolders().length || !blank.every(isBlank)) return
    storageManager.set(KEY, 'started')

    const name = firstName(), at = (ago: number): string => new Date(Date.now() - ago).toISOString()
    const folder = notesModule.createFolder(name || 'My notes')
    notesModule.createNote(folder.id, { title: 'How to use notes', content_md: guide, created_at: at(1000), updated_at: at(1000) })
    const first = notesModule.createNote(folder.id, { title: 'Welcome', content_md: welcome(name) })       // the newest, so it is on top
    storageManager.set(KEY, first.id)
    for (const n of blank) notesModule.deleteNote(n.id)                       // the empty note is not needed any more
  } catch (err) {
    logger.warn('Starters', 'Could not add the first notes', err)
  }
}

/** The welcome note, for as long as it exists. */
export function welcomeNoteId(): string | null {
  const id = storageManager.get<string>(KEY)
  return id && notesModule.getNoteById(id) ? id : null
}
