import { storageManager } from '@/utils/StorageManager'

/**
 * How the search-engine picker is shown.
 *   'radial' — a round menu, one slice per engine, "+" in the centre (default)
 *   'list'   — the classic dropdown list
 *
 * The future Settings page only needs to call setEngineMenuStyle().
 */
export type EngineMenuStyle = 'radial' | 'list'

const KEY = 'scopiel_engine_menu_style'

export function getEngineMenuStyle(): EngineMenuStyle {
  return storageManager.get<EngineMenuStyle>(KEY) === 'list' ? 'list' : 'radial'
}

export function setEngineMenuStyle(style: EngineMenuStyle): void {
  storageManager.set(KEY, style)
}
