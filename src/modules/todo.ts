import { storageManager } from '@/utils/StorageManager'
import { eventBus } from '@/utils/EventBus'
import { logger } from '@/utils/Logger'
import type { Todo } from '@/types'

// Lazy import to avoid circular dep
async function queueTodoSync(op: 'upsert' | 'delete', payload: Record<string, unknown>) {
  const { syncManager } = await import('@/modules/syncManager')
  await syncManager.enqueue('todos', op, payload).catch(() => {})
}

export const TAG_COLORS = [
  '#f87171','#fb923c','#fbbf24','#4ade80',
  '#34d399','#38bdf8','#818cf8','#c084fc','#f472b6',
]

const LOCAL_UID_KEY = 'scopiel_local_uid'

function localUserId(): string {
  const existing = storageManager.get<string>(LOCAL_UID_KEY)
  if (existing) return existing
  const id = crypto.randomUUID()
  storageManager.set(LOCAL_UID_KEY, id)
  return id
}

function now(): string { return new Date().toISOString() }

class TodoModule {
  private items: Todo[] = []

  async init(): Promise<void> {
    this.items = await storageManager.idbGetAll<Todo>('todos')
    logger.info('Todo', `Loaded ${this.items.length} todos`)
  }

  getAll(): Todo[] {
    return this.items
      .filter(t => !t.parent_id)
      .sort((a, b) => a.priority - b.priority)
      .map(t => ({
        ...t,
        subtasks: this.items
          .filter(s => s.parent_id === t.id)
          .sort((a, b) => a.priority - b.priority),
      }))
  }

  async add(title: string, opts: Partial<Pick<Todo,'tag_name'|'tag_color'|'parent_id'>> = {}): Promise<Todo> {
    const maxPriority = Math.max(0, ...this.items.map(t => t.priority))
    const todo: Todo = {
      id:         crypto.randomUUID(),
      user_id:    localUserId(),
      parent_id:  opts.parent_id ?? null,
      title:      title.trim(),
      is_done:    false,
      priority:   maxPriority + 1,
      tag_name:   opts.tag_name ?? null,
      tag_color:  opts.tag_color ?? null,
      due_date:   null,
      created_at: now(),
      updated_at: now(),
    }
    this.items.push(todo)
    await storageManager.idbPut('todos', todo)
    eventBus.emit('todo:added', { todo })
    queueTodoSync('upsert', todo as unknown as Record<string, unknown>)
    return todo
  }

  async toggle(id: string): Promise<void> {
    const todo = this.items.find(t => t.id === id)
    if (!todo) return
    todo.is_done  = !todo.is_done
    todo.updated_at = now()
    await storageManager.idbPut('todos', todo)
    eventBus.emit('todo:updated', { todo })
    queueTodoSync('upsert', todo as unknown as Record<string, unknown>)
  }

  async update(id: string, changes: Partial<Pick<Todo,'title'|'tag_name'|'tag_color'>>): Promise<void> {
    const todo = this.items.find(t => t.id === id)
    if (!todo) return
    Object.assign(todo, changes, { updated_at: now() })
    await storageManager.idbPut('todos', todo)
    eventBus.emit('todo:updated', { todo })
    queueTodoSync('upsert', todo as unknown as Record<string, unknown>)
  }

  async remove(id: string): Promise<void> {
    const subtaskIds = this.items.filter(t => t.parent_id === id).map(t => t.id)
    for (const sid of subtaskIds) {
      this.items = this.items.filter(t => t.id !== sid)
      await storageManager.idbDelete('todos', sid)
      queueTodoSync('delete', { id: sid })
    }
    this.items = this.items.filter(t => t.id !== id)
    await storageManager.idbDelete('todos', id)
    eventBus.emit('todo:deleted', { id })
    queueTodoSync('delete', { id })
  }

  async reorder(orderedIds: string[]): Promise<void> {
    orderedIds.forEach((id, idx) => {
      const todo = this.items.find(t => t.id === id)
      if (todo) { todo.priority = idx; todo.updated_at = now() }
    })
    await Promise.all(
      orderedIds.map(id => {
        const todo = this.items.find(t => t.id === id)
        return todo ? storageManager.idbPut('todos', todo) : Promise.resolve()
      })
    )
  }

  async clearCompleted(): Promise<void> {
    const done = this.items.filter(t => t.is_done)
    for (const t of done) await this.remove(t.id)
  }
}

export const todoModule = new TodoModule()
