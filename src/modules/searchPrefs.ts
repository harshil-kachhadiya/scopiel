import { storageManager } from '@/utils/StorageManager'

/**
 * How the search-engine picker is shown on a normal hover or click.
 *   'list'   — the classic dropdown list (default)
 *   'radial' — a round menu, one slice per engine, "+" in the centre
 *
 * Holding Ctrl while hovering or clicking shows the OTHER style, so both are always one key away.
 * The future Settings page only needs to call setEngineMenuStyle().
 */
export type EngineMenuStyle = 'radial' | 'list'

const KEY = 'scopiel_engine_menu_style'

export function getEngineMenuStyle(): EngineMenuStyle {
  return storageManager.get<EngineMenuStyle>(KEY) === 'radial' ? 'radial' : 'list'
}

/** The style to show right now: the saved one, or the other one while Ctrl is held. */
export function effectiveEngineMenuStyle(ctrlHeld: boolean): EngineMenuStyle {
  const saved = getEngineMenuStyle()
  return ctrlHeld ? (saved === 'list' ? 'radial' : 'list') : saved
}

export function setEngineMenuStyle(style: EngineMenuStyle): void {
  storageManager.set(KEY, style)
}
