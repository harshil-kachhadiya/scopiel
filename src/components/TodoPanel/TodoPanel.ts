import { todoModule, TAG_COLORS } from '@/modules/todo'
import { eventBus } from '@/utils/EventBus'
import type { Todo } from '@/types'

export class TodoPanel {
  private readonly el: HTMLElement
  private dragId:   string | null = null
  private formOpen  = false   // track add-form state across renders

  constructor() {
    this.el = document.createElement('div')
    this.el.className = 'todo-panel'
    this.render()

    eventBus.on('todo:added',   () => this.renderKeepScroll())
    eventBus.on('todo:updated', () => this.renderKeepScroll())
    eventBus.on('todo:deleted', () => this.renderKeepScroll())
  }

  mount(target: HTMLElement): void { target.appendChild(this.el) }
  getElement(): HTMLElement        { return this.el }

  private renderKeepScroll(): void {
    // Save drawer scroll position so adding a todo doesn't jump the view
    const drawer    = this.el.closest('.drawer') as HTMLElement | null
    const scrollTop = drawer?.scrollTop ?? 0
    this.render()
    if (drawer) drawer.scrollTop = scrollTop
  }

  private render(): void {
    const todos   = todoModule.getAll()
    const pending = todos.filter(t => !t.is_done)
    const done    = todos.filter(t => t.is_done)

    this.el.innerHTML = `
      <div class="panel-header">
        <button class="btn btn--icon drawer-back-btn" aria-label="Close panel">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
               stroke="currentColor" stroke-width="2" aria-hidden="true">
            <polyline points="15 18 9 12 15 6"/>
          </svg>
        </button>
        <h3 class="panel-title">Tasks</h3>
        <div style="display:flex;gap:var(--space-2);align-items:center">
          ${done.length ? `
            <button class="btn btn--ghost" id="clear-done" style="font-size:var(--text-xs);padding:var(--space-1) var(--space-3)">
              Clear done (${done.length})
            </button>` : ''}
          <button class="btn btn--primary" id="add-todo-btn" aria-label="Add task">+</button>
        </div>
      </div>

      <form class="todo-add-form" id="todo-form" style="display:none" novalidate>
        <div style="display:flex;flex-direction:column;gap:var(--space-2)">
          <input class="input" type="text" id="todo-input"
                 placeholder="What needs to get done?" maxlength="120" />
          <div style="display:flex;gap:var(--space-2)">
            <div class="tag-color-picker">
              ${TAG_COLORS.map(c => `
                <button type="button" class="tag-color-dot" data-color="${c}"
                        style="background:${c}" aria-label="Color ${c}"></button>
              `).join('')}
            </div>
            <input class="input" type="text" id="tag-input"
                   placeholder="Tag name (optional)" maxlength="20"
                   style="flex:1;font-size:var(--text-xs)" />
          </div>
          <div style="display:flex;gap:var(--space-2)">
            <button type="submit" class="btn btn--primary" style="flex:1">Add →</button>
            <button type="button" class="btn btn--ghost" id="cancel-add">Cancel</button>
          </div>
        </div>
      </form>

      <div class="todo-list" id="todo-list">
        ${pending.length === 0 && done.length === 0
          ? `<div class="empty-state">
               <div class="empty-state__icon">✦</div>
               Nothing on your plate. Enjoy the calm while it lasts.
             </div>`
          : `
            ${pending.map(t => this.taskRow(t)).join('')}
            ${done.length ? `
              <div class="todo-done-section">
                ${done.map(t => this.taskRow(t)).join('')}
              </div>` : ''}
          `
        }
      </div>
    `

    this.wireAddForm()
    this.wireTaskRows()
    this.wireBackBtn()

    this.el.querySelector('#clear-done')?.addEventListener('click', async () => {
      await todoModule.clearCompleted()
    })
  }

  private taskRow(todo: Todo): string {
    const tagStyle = todo.tag_color
      ? `background:${todo.tag_color}22;color:${todo.tag_color};border:1px solid ${todo.tag_color}44`
      : ''
    return `
      <div class="todo-item ${todo.is_done ? 'todo-item--done' : ''}"
           draggable="true" data-id="${todo.id}">
        <button class="todo-check ${todo.is_done ? 'todo-check--done' : ''}"
                data-toggle="${todo.id}" aria-label="${todo.is_done ? 'Mark incomplete' : 'Mark complete'}">
          ${todo.is_done
            ? `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`
            : ''}
        </button>
        <div class="todo-item__content">
          <span class="todo-item__title">${todo.title}</span>
          ${todo.tag_name ? `<span class="tag" style="${tagStyle}">${todo.tag_name}</span>` : ''}
          ${(todo.subtasks?.length ?? 0) > 0
            ? `<span class="todo-item__subtask-count">${todo.subtasks!.filter(s=>!s.is_done).length}/${todo.subtasks!.length}</span>`
            : ''}
        </div>
        <div class="todo-item__actions">
          <button class="btn btn--icon todo-subtask-btn" data-add-sub="${todo.id}"
                  aria-label="Add subtask" title="Add subtask">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
              <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
            </svg>
          </button>
          <button class="btn btn--icon todo-delete-btn" data-delete="${todo.id}"
                  aria-label="Delete task">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
              <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/>
            </svg>
          </button>
        </div>
      </div>
      ${(todo.subtasks ?? []).map(s => this.subtaskRow(s)).join('')}
    `
  }

  private subtaskRow(sub: Todo): string {
    return `
      <div class="todo-item todo-item--sub ${sub.is_done ? 'todo-item--done' : ''}" data-id="${sub.id}">
        <button class="todo-check ${sub.is_done ? 'todo-check--done' : ''}"
                data-toggle="${sub.id}" aria-label="${sub.is_done ? 'Mark incomplete' : 'Mark complete'}"
                style="margin-left:var(--space-6)">
          ${sub.is_done ? `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>` : ''}
        </button>
        <span class="todo-item__title" style="font-size:var(--text-sm)">${sub.title}</span>
        <button class="btn btn--icon todo-delete-btn" data-delete="${sub.id}" aria-label="Delete" style="margin-left:auto">
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
          </svg>
        </button>
      </div>
    `
  }

  private wireAddForm(): void {
    const addBtn    = this.el.querySelector('#add-todo-btn') as HTMLButtonElement
    const form      = this.el.querySelector('#todo-form')   as HTMLFormElement
    const input     = this.el.querySelector('#todo-input')  as HTMLInputElement
    const tagInput  = this.el.querySelector('#tag-input')   as HTMLInputElement
    const cancelBtn = this.el.querySelector('#cancel-add')  as HTMLButtonElement
    let selectedColor: string | null = null

    // Restore form open state after re-render
    if (this.formOpen) {
      form.style.display = 'block'
      addBtn.style.display = 'none'
    }

    addBtn.addEventListener('click', () => {
      this.formOpen = true
      form.style.display = 'block'
      addBtn.style.display = 'none'
      requestAnimationFrame(() => input.focus())
    })

    cancelBtn.addEventListener('click', () => {
      this.formOpen = false
      form.style.display = 'none'
      addBtn.style.display = ''
      input.value = tagInput.value = ''
      selectedColor = null
      this.el.querySelectorAll('.tag-color-dot--active').forEach(d => d.classList.remove('tag-color-dot--active'))
    })

    this.el.querySelectorAll<HTMLButtonElement>('.tag-color-dot').forEach(dot => {
      dot.addEventListener('click', () => {
        this.el.querySelectorAll('.tag-color-dot--active').forEach(d => d.classList.remove('tag-color-dot--active'))
        dot.classList.add('tag-color-dot--active')
        selectedColor = dot.dataset.color!
      })
    })

    form.addEventListener('submit', async (e) => {
      e.preventDefault()
      const title = input.value.trim()
      if (!title) { input.focus(); return }
      this.formOpen = false
      await todoModule.add(title, {
        tag_name:  tagInput.value.trim() || null,
        tag_color: selectedColor,
      })
      input.value = tagInput.value = ''
      selectedColor = null
      this.el.querySelectorAll('.tag-color-dot--active').forEach(d => d.classList.remove('tag-color-dot--active'))
      form.style.display = 'none'
      addBtn.style.display = ''
    })
  }

  private wireTaskRows(): void {
    // Toggle complete
    this.el.querySelectorAll<HTMLButtonElement>('[data-toggle]').forEach(btn => {
      btn.addEventListener('click', () => todoModule.toggle(btn.dataset.toggle!))
    })

    // Delete
    this.el.querySelectorAll<HTMLButtonElement>('[data-delete]').forEach(btn => {
      btn.addEventListener('click', () => todoModule.remove(btn.dataset.delete!))
    })

    // Add subtask
    this.el.querySelectorAll<HTMLButtonElement>('[data-add-sub]').forEach(btn => {
      btn.addEventListener('click', () => {
        const title = prompt('Subtask:')
        if (title?.trim()) todoModule.add(title.trim(), { parent_id: btn.dataset.addSub })
      })
    })

    // Drag-to-reorder
    const list = this.el.querySelector('#todo-list')!
    this.el.querySelectorAll<HTMLElement>('.todo-item:not(.todo-item--sub)').forEach(item => {
      item.addEventListener('dragstart', () => { this.dragId = item.dataset.id!; item.classList.add('todo-item--dragging') })
      item.addEventListener('dragend',   () => { item.classList.remove('todo-item--dragging'); this.dragId = null })
      item.addEventListener('dragover',  (e) => { e.preventDefault(); item.classList.add('todo-item--over') })
      item.addEventListener('dragleave', () => item.classList.remove('todo-item--over'))
      item.addEventListener('drop', async () => {
        item.classList.remove('todo-item--over')
        if (!this.dragId || this.dragId === item.dataset.id) return
        const items = [...list.querySelectorAll<HTMLElement>('.todo-item:not(.todo-item--sub)')]
        const ids   = items.map(i => i.dataset.id!)
        const from  = ids.indexOf(this.dragId)
        const to    = ids.indexOf(item.dataset.id!)
        if (from === -1 || to === -1) return
        ids.splice(from, 1)
        ids.splice(to, 0, this.dragId)
        await todoModule.reorder(ids)
      })
    })
  }

  private wireBackBtn(): void {
    this.el.querySelector('.drawer-back-btn')?.addEventListener('click', () => {
      closeParentDrawer(this.el)
    })
  }
}

function closeParentDrawer(el: HTMLElement): void {
  const drawer = el.closest('.drawer') as HTMLElement | null
  if (!drawer) return
  drawer.classList.remove('drawer--open')
  drawer.hidden = true
}
