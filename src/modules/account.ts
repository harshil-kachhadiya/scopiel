import { supabase } from '@/lib/supabase'
import { storageManager } from '@/utils/StorageManager'
import { logger } from '@/utils/Logger'
import type { User } from '@/types'

/**
 * What a new tab needs to know from the account, in one small request (database function sync_state): the plan, the limits,
 * the profile, and one mark per list. A mark changes when anything in that list changes, so lists are only downloaded then.
 */
export type Kind = 'notes' | 'folders' | 'todos' | 'engines' | 'settings'

export interface AccountState {
  uid:    string
  at:     number                    // when it was asked, by this computer's clock
  now:    string                    // the same moment, by the server's clock
  access: Record<string, unknown>
  limits: Record<string, string>
  user:   User
  marks:  Record<Kind, string>
}

const KEY = 'scopiel_account_state'
const FRESH_MS = 60_000

class AccountModule {
  private asking: Promise<AccountState | null> | null = null
  /** The database does not have sync_state yet (docs/schema/10_notes_sync_renewal.sql was not run): ask for each thing on its own, as before. */
  old = false

  /** The last answer, however old it is. */
  known(): AccountState | null { return storageManager.get<AccountState>(KEY) ?? null }

  /** The state of the signed-in account, at most `maxAge` old. Null when signed out, offline or `old`. All open tabs share the answer. */
  async load(maxAge = FRESH_MS): Promise<AccountState | null> {
    const { data: { session } } = await supabase.auth.getSession()
    const uid = session?.user?.id
    if (!uid) return null
    const have = this.known(), age = have ? Date.now() - have.at : Infinity
    if (have?.uid === uid && age >= 0 && age < maxAge) return have
    if (maxAge <= 0) await this.asking            // something was just changed: an answer that is already on its way may be older than that
    return (this.asking ??= this.ask(uid).finally(() => { this.asking = null }))
  }

  private async ask(uid: string): Promise<AccountState | null> {
    if (this.old || !navigator.onLine) return null
    const at = Date.now()
    try {
      const { data, error } = await (supabase as any).rpc('sync_state')
      if (error) throw error
      const state = { ...data, uid, at } as AccountState
      storageManager.set(KEY, state)
      return state
    } catch (err) {
      this.old = /^(PGRST202|42883)$/.test((err as { code?: string }).code ?? '')
      logger.warn('Account', 'Could not read the state of the account', err)
      return null
    }
  }

  forget(): void { storageManager.remove(KEY) }
}

export const account = new AccountModule()
