import { Modal } from '@/components/Modal/Modal'

type Row = { keys: string[]; label: string }
type Group = { title: string; rows: Row[] }

const GROUPS: Group[] = [
  {
    title: 'Open',
    rows: [
      { keys: ['N'],        label: 'Notes' },
      { keys: ['T'],        label: 'Tasks' },
      { keys: ['R'],        label: 'Pomodoro timer' },
      { keys: ['H'],        label: 'Browsing history' },
      { keys: ['/'],        label: 'Search bookmarks' },
      { keys: ['Ctrl', 'K'], label: 'Command palette — do anything' },
      { keys: ['Ctrl', ','], label: 'Settings' },
    ],
  },
  {
    title: 'Focus',
    rows: [
      { keys: ['F'],        label: 'Focus mode' },
      { keys: ['P'],        label: 'Start / pause the timer' },
      { keys: ['Esc'],      label: 'Close the open panel or exit focus mode' },
    ],
  },
  {
    title: 'Search',
    rows: [
      { keys: ['Type'],     label: 'Start typing anywhere to search' },
      { keys: ['Enter'],    label: 'Search (Ctrl + Enter opens in a new tab)' },
      { keys: ['↑', '↓'],   label: 'Move through suggestions' },
    ],
  },
  {
    title: 'Mouse',
    rows: [
      { keys: ['Click left edge'],   label: 'Open notes' },
      { keys: ['Click top right'],    label: 'Open tasks' },
      { keys: ['Click bottom right'], label: 'Open timer' },
      { keys: ['Click bottom edge'], label: 'Open history' },
    ],
  },
  {
    title: 'Help',
    rows: [
      { keys: ['?'],                label: 'Show this list' },
      { keys: ['Ctrl', '.'],        label: 'Show this list (works from any field)' },
    ],
  },
]

let current: Modal | null = null

export function openShortcuts(): void {
  if (current) return
  const body = document.createElement('div')
  body.className = 'shortcuts'
  body.innerHTML = GROUPS.map(g => `
    <section class="shortcuts__group">
      <h4 class="shortcuts__title">${g.title}</h4>
      <ul class="shortcuts__list">
        ${g.rows.map(r => `
          <li class="shortcuts__row">
            <span class="shortcuts__label">${r.label}</span>
            <span class="shortcuts__keys">${r.keys.map(k => `<kbd>${k}</kbd>`).join('<span class="shortcuts__plus">+</span>')}</span>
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
