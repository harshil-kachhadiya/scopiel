import { todoModule, TAG_COLORS } from '@/modules/todo'
import { eventBus } from '@/utils/EventBus'
import { icon } from '@/utils/icons'
import { ChevronLeft, Plus, X, Trash, Check, ListChecks, ListPlus, GripVertical, CornerDownRight } from 'lucide'
import type { Todo } from '@/types'

export class TodoPanel {
  private readonly el: HTMLElement
  private dragId:   string | null = null
  private keepFocus = false   // keep the add field focused across renders for rapid entry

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
    const total   = todos.length
    const pct     = total ? Math.round((done.length / total) * 100) : 0

    this.el.innerHTML = `
      <div class="panel-header">
        <button class="btn btn--icon drawer-back-btn" aria-label="Close panel" data-tooltip="Close">${icon(ChevronLeft, 18)}</button>
        <h3 class="panel-title">Tasks</h3>
        <div class="panel-header__actions">
          ${done.length ? `
            <button class="chip-btn" id="clear-done" data-tooltip="Remove completed tasks">
              ${icon(Trash, 14)}<span>Clear ${done.length}</span>
            </button>` : ''}
        </div>
      </div>

      <form class="todo-add-form" id="todo-form" novalidate>
        <div class="todo-add__row">
          <input class="input todo-add__input" type="text" id="todo-input"
                 placeholder="Add a task and press Enter" maxlength="120" autocomplete="off"
                 aria-label="New task" />
          <button type="submit" class="btn btn--primary todo-add__submit" id="add-todo-btn"
                  aria-label="Add task" data-tooltip="Add task">${icon(Plus, 18, { stroke: 2.25 })}</button>
        </div>
        <div class="todo-add__extra">
          <div class="tag-color-picker" role="group" aria-label="Tag colour">
            ${TAG_COLORS.map(c => `
              <button type="button" class="tag-color-dot" data-color="${c}"
                      style="background:${c}" aria-label="Color ${c}"></button>
            `).join('')}
          </div>
          <input class="input todo-add__tag" type="text" id="tag-input"
                 placeholder="Tag (optional)" maxlength="20" aria-label="Tag name" />
          <button type="button" class="chip-btn" id="cancel-add" aria-label="Clear form" data-tooltip="Clear">${icon(X, 14)}</button>
        </div>
      </form>

      ${total ? `
        <div class="todo-progress" aria-label="${done.length} of ${total} tasks done">
          <div class="todo-progress__text"><span>${pending.length} to do</span><span>${pct}%</span></div>
          <div class="todo-progress__bar"><span style="width:${pct}%"></span></div>
        </div>` : ''}

      <div class="todo-list" id="todo-list">
        ${pending.length === 0 && done.length === 0
          ? `<div class="empty-state">
               <div class="empty-state__icon">${icon(ListChecks, 28)}</div>
               <p>Nothing on your plate. Enjoy the calm.</p>
               <button class="btn btn--ghost" id="empty-add">${icon(Plus, 16)} Add your first task</button>
             </div>`
          : `
            ${pending.map(t => this.taskRow(t)).join('')}
            ${done.length ? `
              <div class="todo-done-section">
                <p class="section-label">Completed</p>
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
    this.el.querySelector('#empty-add')?.addEventListener('click', () => {
      this.el.querySelector<HTMLInputElement>('#todo-input')?.focus()
    })
  }

  private taskRow(todo: Todo): string {
    const tagStyle = todo.tag_color
      ? `background:${todo.tag_color}22;color:${todo.tag_color};border:1px solid ${todo.tag_color}44`
      : ''
    const subs = todo.subtasks ?? []
    return `
      <div class="todo-item ${todo.is_done ? 'todo-item--done' : ''}"
           draggable="true" data-id="${todo.id}">
        <span class="todo-item__grip" aria-hidden="true">${icon(GripVertical, 14)}</span>
        <button class="todo-check ${todo.is_done ? 'todo-check--done' : ''}"
                data-toggle="${todo.id}" aria-label="${todo.is_done ? 'Mark incomplete' : 'Mark complete'}">
          ${icon(Check, 12, { stroke: 3.25 })}
        </button>
        <div class="todo-item__content">
          <span class="todo-item__title">${todo.title}</span>
          ${todo.tag_name ? `<span class="tag" style="${tagStyle}">${todo.tag_name}</span>` : ''}
          ${subs.length > 0
            ? `<span class="todo-item__subtask-count">${icon(ListChecks, 12)}${subs.filter(s => s.is_done).length}/${subs.length}</span>`
            : ''}
        </div>
        <div class="todo-item__actions">
          <button class="btn btn--icon todo-subtask-btn" data-add-sub="${todo.id}"
                  aria-label="Add subtask" data-tooltip="Add subtask">${icon(ListPlus, 16)}</button>
          <button class="btn btn--icon todo-delete-btn" data-delete="${todo.id}"
                  aria-label="Delete task" data-tooltip="Delete">${icon(Trash, 16)}</button>
        </div>
      </div>
      ${subs.map(s => this.subtaskRow(s)).join('')}
    `
  }

  private subtaskRow(sub: Todo): string {
    return `
      <div class="todo-item todo-item--sub ${sub.is_done ? 'todo-item--done' : ''}" data-id="${sub.id}">
        <span class="todo-item__sub-arrow" aria-hidden="true">${icon(CornerDownRight, 14)}</span>
        <button class="todo-check todo-check--sm ${sub.is_done ? 'todo-check--done' : ''}"
                data-toggle="${sub.id}" aria-label="${sub.is_done ? 'Mark incomplete' : 'Mark complete'}">
          ${icon(Check, 10, { stroke: 3.5 })}
        </button>
        <span class="todo-item__title">${sub.title}</span>
        <div class="todo-item__actions">
          <button class="btn btn--icon todo-delete-btn" data-delete="${sub.id}" aria-label="Delete subtask">${icon(X, 14)}</button>
        </div>
      </div>
    `
  }

  private wireAddForm(): void {
    const form      = this.el.querySelector('#todo-form')   as HTMLFormElement
    const input     = this.el.querySelector('#todo-input')  as HTMLInputElement
    const tagInput  = this.el.querySelector('#tag-input')   as HTMLInputElement
    const cancelBtn = this.el.querySelector('#cancel-add')  as HTMLButtonElement
    let selectedColor: string | null = null

    const reset = () => {
      input.value = tagInput.value = ''
      selectedColor = null
      this.el.querySelectorAll('.tag-color-dot--active').forEach(d => d.classList.remove('tag-color-dot--active'))
    }

    if (this.keepFocus) {
      this.keepFocus = false
      requestAnimationFrame(() => input.focus())
    }

    cancelBtn.addEventListener('click', () => { reset(); input.focus() })

    this.el.querySelectorAll<HTMLButtonElement>('.tag-color-dot').forEach(dot => {
      dot.addEventListener('click', () => {
        const same = dot.classList.contains('tag-color-dot--active')
        this.el.querySelectorAll('.tag-color-dot--active').forEach(d => d.classList.remove('tag-color-dot--active'))
        if (same) { selectedColor = null; return }
        dot.classList.add('tag-color-dot--active')
        selectedColor = dot.dataset.color!
      })
    })

    form.addEventListener('submit', async (e) => {
      e.preventDefault()
      const title = input.value.trim()
      if (!title) { input.focus(); return }
      this.keepFocus = true
      await todoModule.add(title, {
        tag_name:  tagInput.value.trim() || null,
        tag_color: selectedColor,
      })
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
