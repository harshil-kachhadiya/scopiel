/** What every page of the panel offers to the frame around it (main.ts), and the other way round. */
import type { Safe } from './ui'
import type { Source } from './api'

export type PageId = 'overview' | 'users' | 'payments' | 'feedback' | 'free' | 'settings'

export interface Page {
  title: string
  about: string
  /** The lists it shows. Asked again before each load, because Premium decides about some of them. */
  sources(): Source<unknown>[]
  draw(): Safe
  /** Listeners on the page itself. Called once each time the page is opened. */
  bind?(body: HTMLElement): void
  /** Buttons: data-act="name". */
  acts?: Record<string, (el: HTMLElement) => void>
  /** False: stay here (something is not saved). */
  leave?(): Promise<boolean>
  /** Something is typed but not saved: the browser asks before the tab is closed. */
  dirty?(): boolean
}

/** Filled in by main.ts. */
export const panel = {
  go:      (_to: PageId): void => {},
  /** Loads the lists of the open page again. */
  refresh: async (): Promise<void> => {},
  draw:    (): void => {},
}
