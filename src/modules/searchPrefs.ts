import { storageManager } from '@/utils/StorageManager'

/**
 * What a CLICK on the engine button opens.
 *   'list'   — the classic dropdown list (default)
 *   'radial' — a round menu, one slice per engine, "+" in the centre
 *
 * Independently of this setting, hovering the button with Ctrl held shows the round menu.
 * The future Settings page only needs to call setEngineMenuStyle().
 */
export type EngineMenuStyle = 'radial' | 'list'

const KEY = 'scopiel_engine_menu_style'

export function getEngineMenuStyle(): EngineMenuStyle {
  return storageManager.get<EngineMenuStyle>(KEY) === 'radial' ? 'radial' : 'list'
}


export function setEngineMenuStyle(style: EngineMenuStyle): void {
  storageManager.set(KEY, style)
}
