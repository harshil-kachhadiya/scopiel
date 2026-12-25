import { Modal } from '@/components/Modal/Modal'

type Row = { keys: string[]; label: string }
type Group = { title: string; rows: Row[]; wide?: boolean }

const GROUPS: Group[] = [
  {
    title: 'Open',
    rows: [
      { keys: ['N'],         label: 'Notes' },
      { keys: ['T'],         label: 'Tasks' },
      { keys: ['R'],         label: 'Pomodoro timer' },
      { keys: ['H'],         label: 'Browsing history' },
      { keys: ['/'],         label: 'Search bookmarks' },
      { keys: ['Ctrl', 'K'], label: 'Command palette — do anything' },
      { keys: ['Ctrl', ','], label: 'Settings' },
    ],
  },
  {
    title: 'Focus & timer',
    rows: [
      { keys: ['F'],   label: 'Focus mode' },
      { keys: ['P'],   label: 'Start / pause the timer' },
      { keys: ['Esc'], label: 'Close the open panel, dialog or focus mode' },
    ],
  },
  {
    title: 'Search',
    rows: [
      { keys: ['Type'],            label: 'Start typing anywhere to search' },
      { keys: ['Enter'],           label: 'Search' },
      { keys: ['Ctrl', 'Enter'],   label: 'Search in a new tab' },
    ],
  },
  {
    title: 'Notes',
    rows: [
      { keys: ['#', 'space'],        label: 'Heading (## and ### are smaller)' },
      { keys: ['-', 'space'],        label: 'List' },
      { keys: ['[\u00a0]', 'space'],   label: 'Checkbox' },
      { keys: [], label: 'Also: 1. for numbers, > for a quote, ``` for code. The Markdown button in a note shows them all.' },
      { keys: ['Ctrl', 'B / I / U'], label: 'Bold, italic, underline' },
      { keys: ['Ctrl', 'Enter'],     label: 'Tick or untick a checkbox' },
      { keys: ['Alt', 'letter'],     label: 'Text colour · add Shift for a highlight' },
      { keys: [], label: 'G green · R red · O orange · P purple · Y yellow · U blue · K pink · C cyan · W white · B black' },
      { keys: ['Alt', '0'],          label: 'Clear colour and highlight' },
      { keys: ['Alt', 'X'],          label: 'Make text normal — nothing selected = whole note' },
    ],
  },
  {
    title: 'Mouse & touch',
    rows: [
      { keys: ['Click left edge'],            label: 'Open notes' },
      { keys: ['Click top right'],            label: 'Open tasks' },
      { keys: ['Click bottom right'],         label: 'Open timer' },
      { keys: ['Click bottom edge'],          label: 'Open history' },
      { keys: ['Ctrl', 'hover search icon'],  label: 'Round search-engine menu' },
      { keys: ['Ctrl', 'hover shortcuts'],    label: 'Most visited and recent sites' },
      { keys: ['Drag a tile'],                label: 'Reorder shortcuts; drop on another to make a group' },
      { keys: ['Right-click a tile'],         label: 'Edit, group or remove a shortcut' },
    ],
  },
  {
    title: 'Help',
    rows: [
      { keys: ['?'],         label: 'Show this list' },
      { keys: ['Ctrl', '.'], label: 'Show this list (works from any field)' },
    ],
  },
]

/** On a Mac the same keys are written with their Mac symbols. */
const MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform)
const keyLabel = (k: string): string => (MAC ? k.replace(/^Ctrl$/, '⌘').replace(/^Alt$/, '⌥').replace(/^Shift$/, '⇧') : k)

let current: Modal | null = null

export function openShortcuts(): void {
  if (current) return
  const body = document.createElement('div')
  body.className = 'shortcuts'
  body.innerHTML = GROUPS.map(g => `
    <section class="shortcuts__group${g.wide ? ' shortcuts__group--wide' : ''}">
      <h4 class="shortcuts__title">${g.title}</h4>
      <ul class="shortcuts__list">
        ${g.rows.map(r => r.keys.length === 0 ? `<li class="shortcuts__hint">${r.label}</li>` : `
          <li class="shortcuts__row">
            <span class="shortcuts__label">${r.label}</span>
            <span class="shortcuts__keys">${r.keys.map(k => `<kbd>${keyLabel(k)}</kbd>`).join('<span class="shortcuts__plus">+</span>')}</span>
          </li>`).join('')}
      </ul>
    </section>`).join('')

  const replay = document.createElement('button')
  replay.type = 'button'
  replay.className = 'shortcuts__replay'
  replay.textContent = 'Replay the welcome tour'
  replay.addEventListener('click', async () => {
    current?.close()
    const { openWelcome } = await import('@/components/Welcome/Welcome')
    setTimeout(() => openWelcome(true), 250)
  })
  body.appendChild(replay)

  current = new Modal({ title: 'Keyboard shortcuts', content: body, size: 'md', onClose: () => { current = null } })
  current.open()
}
