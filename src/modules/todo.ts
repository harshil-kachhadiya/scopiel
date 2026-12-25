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
  private otherTabs = new BroadcastChannel('scopiel-todos')

  constructor() { this.otherTabs.onmessage = () => { void this.init().then(() => window.dispatchEvent(new CustomEvent('scopiel:todos-changed'))) } }

  async init(): Promise<void> {
    this.items = await storageManager.idbGetAll<Todo>('todos')
    logger.info('Todo', `Loaded ${this.items.length} todos`)
  }

  /** Tasks were changed in storage by sync: read them again, here and in the other open tabs. */
  async changedInStorage(): Promise<void> {
    await this.init()
    window.dispatchEvent(new CustomEvent('scopiel:todos-changed'))
    this.otherTabs.postMessage('changed')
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
    this.sync('upsert', todo)
    return todo
  }

  async toggle(id: string): Promise<void> {
    const todo = this.items.find(t => t.id === id)
    if (!todo) return
    todo.is_done  = !todo.is_done
    todo.updated_at = now()
    await storageManager.idbPut('todos', todo)
    eventBus.emit('todo:updated', { todo })
    this.sync('upsert', todo)
  }

  async update(id: string, changes: Partial<Pick<Todo,'title'|'tag_name'|'tag_color'>>): Promise<void> {
    const todo = this.items.find(t => t.id === id)
    if (!todo) return
    Object.assign(todo, changes, { updated_at: now() })
    await storageManager.idbPut('todos', todo)
    eventBus.emit('todo:updated', { todo })
    this.sync('upsert', todo)
  }

  /** Deletes tasks for good, with their subtasks, here and on the account. Returns how to undo that. */
  async remove(...ids: string[]): Promise<() => Promise<void>> {
    const gone = this.items.filter(t => ids.includes(t.id) || (!!t.parent_id && ids.includes(t.parent_id)))
    this.items = this.items.filter(t => !gone.includes(t))
    await storageManager.idbDelete('todos', ...gone.map(t => t.id))
    eventBus.emit('todo:deleted', { id: ids[0] })
    this.sync('delete', ...gone)
    return () => this.restore(gone)
  }

  private async restore(tasks: Todo[]): Promise<void> {
    const parentExists = (id: string | null) => [...this.items, ...tasks].some(t => t.id === id)
    const back = tasks
      .filter(t => !this.items.some(i => i.id === t.id))
      .map(t => ({ ...t, parent_id: parentExists(t.parent_id) ? t.parent_id : null, updated_at: now() }))
      .sort((a, b) => Number(!!a.parent_id) - Number(!!b.parent_id))        // tasks before their subtasks: the database refuses a subtask without its task
    if (!back.length) return
    this.items.push(...back)
    await storageManager.idbPutAll('todos', back)
    eventBus.emit('todo:added', { todo: back[0] })
    this.sync('upsert', ...back)
  }

  async reorder(orderedIds: string[]): Promise<void> {
    const moved: Todo[] = []
    orderedIds.forEach((id, idx) => {
      const todo = this.items.find(t => t.id === id)
      if (todo && todo.priority !== idx) { todo.priority = idx; todo.updated_at = now(); moved.push(todo) }
    })
    if (!moved.length) return
    eventBus.emit('todo:updated', { todo: moved[0] })
    await storageManager.idbPutAll('todos', moved)
    this.sync('upsert', ...moved)
  }

  /** Tells the account and the other open tabs. Only the id goes into the queue: the task is sent as it is stored by then. */
  private sync(op: 'upsert' | 'delete', ...tasks: Todo[]): void {
    this.otherTabs.postMessage('changed')
    for (const t of tasks) void queueTodoSync(op, { id: t.id })
  }

  clearCompleted(): Promise<() => Promise<void>> {
    return this.remove(...this.items.filter(t => t.is_done).map(t => t.id))
  }
}

export const todoModule = new TodoModule()
