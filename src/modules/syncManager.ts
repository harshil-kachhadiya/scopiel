import { supabase } from '@/lib/supabase'
import { storageManager } from '@/utils/StorageManager'
import { eventBus } from '@/utils/EventBus'
import { logger } from '@/utils/Logger'
import { todoModule } from '@/modules/todo'
import { notesModule } from '@/modules/notes'
import type { Todo, SyncQueueEntry } from '@/types'

const KEY_LAST_SYNC = 'scopiel_last_sync'

class SyncManager {
  private flushing = false
  private online   = navigator.onLine

  init(): void {
    window.addEventListener('online',  () => { this.online = true;  this.flush() })
    window.addEventListener('offline', () => { this.online = false })

    // Sync on auth sign-in
    eventBus.on('auth:signed-in', async ({ user }) => {
      logger.info('Sync', `Auth sign-in — starting sync for ${user.email}`)
      await this.pullAndMerge(user.id)
      await this.flush()
      eventBus.emit('sync:completed')
    })

    logger.debug('Sync', `Initialized — online: ${this.online}`)
  }

  // ─── Enqueue ────────────────────────────────────────────────────────────────

  async enqueue(table: string, operation: 'upsert' | 'delete', payload: Record<string, unknown>): Promise<void> {
    const entry: SyncQueueEntry = {
      table,
      operation,
      payload,
      queued_at: new Date().toISOString(),
    }
    await storageManager.idbPut('sync_queue', entry)
    if (this.online) this.flush()
  }

  // ─── Flush queue to Supabase ────────────────────────────────────────────────

  async flush(): Promise<void> {
    if (this.flushing || !this.online) return
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return

    this.flushing = true
    eventBus.emit('sync:started')

    try {
      const queue = await storageManager.idbGetAll<SyncQueueEntry & { id: number }>('sync_queue')
      if (queue.length === 0) { this.flushing = false; return }

      logger.info('Sync', `Flushing ${queue.length} queued operations`)

      for (const entry of queue) {
        try {
          if (entry.operation === 'upsert') {
            const { error } = await (supabase as any).from(entry.table).upsert(entry.payload)
            if (error) throw error
          } else {
            // Soft delete — update deleted_at instead of hard delete
            const { error } = await (supabase as any)
              .from(entry.table)
              .update({ deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
              .eq('id', (entry.payload as any).id)
            if (error) throw error
          }
          if (entry.id) await storageManager.idbDelete('sync_queue', entry.id)
        } catch (err) {
          logger.warn('Sync', `Failed to flush ${entry.table} op`, err)
        }
      }

      storageManager.set(KEY_LAST_SYNC, new Date().toISOString())
      logger.info('Sync', 'Flush complete')
      eventBus.emit('sync:completed')
    } catch (err) {
      logger.error('Sync', 'Flush error', err)
      eventBus.emit('sync:error', { error: err as Error })
    } finally {
      this.flushing = false
    }
  }

  // ─── Pull & merge from Supabase ─────────────────────────────────────────────

  async pullAndMerge(userId: string): Promise<void> {
    if (!this.online) return
    logger.info('Sync', 'Pulling remote data')

    await Promise.allSettled([
      this.syncTodos(userId),
      this.syncNotes(userId),
      this.syncSettings(userId),
    ])
  }

  // ─── Todos sync ─────────────────────────────────────────────────────────────

  private async syncTodos(userId: string): Promise<void> {
    try {
      // Get local todos (update user_id to real ID for first sync)
      const localTodos = (await storageManager.idbGetAll<Todo>('todos'))
        .map(t => ({ ...t, user_id: userId }))

      // Pull remote todos
      const { data: remoteTodos, error } = await (supabase as any)
        .from('todos').select('*').eq('user_id', userId)
      if (error) throw error

      const remoteMap = new Map<string, Todo>(
        (remoteTodos as Todo[]).map((t: Todo) => [t.id, t])
      )
      const localMap  = new Map<string, Todo>(localTodos.map(t => [t.id, t]))

      const toUpsert: Todo[] = []

      // Local → remote: push newer local items
      for (const local of localTodos) {
        const remote = remoteMap.get(local.id)
        if (!remote || local.updated_at > remote.updated_at) {
          toUpsert.push({ ...local, user_id: userId })
        }
      }

      // Remote → local: pull newer remote items
      for (const remote of (remoteTodos as Todo[])) {
        const local = localMap.get(remote.id)
        if (!local || remote.updated_at > local.updated_at) {
          await storageManager.idbPut('todos', remote)
        }
      }

      if (toUpsert.length) {
        const { error: upsertErr } = await (supabase as any).from('todos').upsert(toUpsert)
        if (upsertErr) throw upsertErr
      }

      await todoModule.init()
      logger.info('Sync', `Todos synced — ${toUpsert.length} pushed, ${(remoteTodos as Todo[]).length} pulled`)
    } catch (err) {
      logger.error('Sync', 'Todo sync failed', err)
    }
  }

  // ─── Notes sync ─────────────────────────────────────────────────────────────

  private async syncNotes(userId: string): Promise<void> {
    try {
      const localContent  = notesModule.getContent()
      const localUpdated  = storageManager.get<string>('scopiel_notes_updated_at')
                         ?? new Date(0).toISOString()

      const { data: remote, error } = await (supabase as any)
        .from('notes').select('*').eq('user_id', userId).single()

      if (error && error.code !== 'PGRST116') throw error  // PGRST116 = no rows

      const now = new Date().toISOString()

      if (!remote || localUpdated >= remote.updated_at) {
        // Local is newer — push to Supabase
        await (supabase as any).from('notes').upsert({
          user_id: userId, content: localContent, updated_at: now,
        })
      } else {
        // Remote is newer — update local
        notesModule.setContent(remote.content)
        storageManager.set('scopiel_notes_updated_at', remote.updated_at)
      }

      logger.info('Sync', 'Notes synced')
    } catch (err) {
      logger.error('Sync', 'Notes sync failed', err)
    }
  }

  // ─── Settings sync ──────────────────────────────────────────────────────────

  private async syncSettings(userId: string): Promise<void> {
    try {
      const localSettings = storageManager.get<Record<string, unknown>>('scopiel_settings') ?? {}
      const localUpdated  = (localSettings.updated_at as string) ?? new Date(0).toISOString()

      const { data: remote, error } = await (supabase as any)
        .from('user_settings').select('*').eq('user_id', userId).single()

      if (error && error.code !== 'PGRST116') throw error

      if (!remote || localUpdated >= remote.updated_at) {
        await (supabase as any).from('user_settings').upsert({
          ...localSettings, user_id: userId, updated_at: new Date().toISOString(),
        })
      } else {
        storageManager.set('scopiel_settings', remote)
      }

      logger.info('Sync', 'Settings synced')
    } catch (err) {
      logger.error('Sync', 'Settings sync failed', err)
    }
  }
}

export const syncManager = new SyncManager()
