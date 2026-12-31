import { todoModule, TAG_COLORS } from '@/modules/todo'
import { eventBus } from '@/utils/EventBus'
import { toastManager } from '@/utils/ToastManager'
import { escapeHtml } from '@/utils/domHelpers'
import { icon } from '@/utils/icons'
import { showTipOnce } from '@/utils/tip'
import { ChevronLeft, Plus, X, Trash, Check, ListChecks, ListPlus, GripVertical, CornerDownRight, Pencil } from 'lucide'
import type { Todo } from '@/types'

export class TodoPanel {
  private readonly el: HTMLElement
  private dragId:   string | null = null
  private editId:   string | null = null   // the task whose row is a form right now
  private keepFocus = false   // keep the add field focused across renders for rapid entry

  constructor() {
    this.el = document.createElement('div')
    this.el.className = 'todo-panel'
    this.render()

    eventBus.on('todo:added',   () => this.renderKeepScroll())
    eventBus.on('todo:updated', () => this.renderKeepScroll())
    eventBus.on('todo:deleted', () => this.renderKeepScroll())
    window.addEventListener('scopiel:todos-changed', () => this.showChanges())
  }

  /** Changes from another tab or device: not while something is being typed here. */
  private showChanges(): void {
    const field = this.el.contains(document.activeElement) ? document.activeElement : null
    if (this.editId || this.dragId || (field instanceof HTMLInputElement && field.value)) { setTimeout(() => this.showChanges(), 2000); return }
    this.renderKeepScroll()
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
          ${this.colorPicker(null)}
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
      const undo = await todoModule.clearCompleted()
      toastManager.undo('Completed tasks deleted', undo)
    })
    this.el.querySelector('#empty-add')?.addEventListener('click', () => {
      this.el.querySelector<HTMLInputElement>('#todo-input')?.focus()
    })
  }

  private colorPicker(selected: string | null): string {
    return `
      <div class="tag-color-picker" role="group" aria-label="Tag colour">
        ${TAG_COLORS.map(c => `
          <button type="button" class="tag-color-dot ${c === selected ? 'tag-color-dot--active' : ''}" data-color="${c}"
                  style="background:${c}" aria-label="Color ${c}"></button>
        `).join('')}
      </div>`
  }

  /** Clicking a colour picks it, clicking it again clears it. Returns the picked colour. */
  private wireColorPicker(root: HTMLElement): () => string | null {
    const active = () => root.querySelector<HTMLElement>('.tag-color-dot--active')
    root.querySelectorAll<HTMLButtonElement>('.tag-color-dot').forEach(dot => {
      dot.addEventListener('click', () => {
        const before = active()
        before?.classList.remove('tag-color-dot--active')
        if (before !== dot) dot.classList.add('tag-color-dot--active')
      })
    })
    return () => active()?.dataset.color ?? null
  }

  private taskRow(todo: Todo): string {
    const color = escapeHtml(todo.tag_color ?? '')
    const tagStyle = color ? `background:${color}22;color:${color};border:1px solid ${color}44` : ''
    const subs = todo.subtasks ?? []
    if (this.editId === todo.id) return this.editForm(todo) + subs.map(s => this.subtaskRow(s)).join('')
    return `
      <div class="todo-item ${todo.is_done ? 'todo-item--done' : ''}"
           draggable="true" data-id="${todo.id}">
        <span class="todo-item__grip" aria-hidden="true">${icon(GripVertical, 14)}</span>
        <button class="todo-check ${todo.is_done ? 'todo-check--done' : ''}"
                data-toggle="${todo.id}" aria-label="${todo.is_done ? 'Mark incomplete' : 'Mark complete'}">
          ${icon(Check, 12, { stroke: 3.25 })}
        </button>
        <div class="todo-item__content">
          <span class="todo-item__title" data-edit-title="${todo.id}">${escapeHtml(todo.title)}</span>
          ${todo.tag_name ? `<span class="tag" style="${tagStyle}">${escapeHtml(todo.tag_name)}</span>` : ''}
          ${subs.length > 0
            ? `<span class="todo-item__subtask-count">${icon(ListChecks, 12)}${subs.filter(s => s.is_done).length}/${subs.length}</span>`
            : ''}
        </div>
        <div class="todo-item__actions">
          <button class="btn btn--icon todo-subtask-btn" data-add-sub="${todo.id}"
                  aria-label="Add subtask" data-tooltip="Add subtask">${icon(ListPlus, 16)}</button>
          <button class="btn btn--icon" data-edit="${todo.id}"
                  aria-label="Edit task" data-tooltip="Edit">${icon(Pencil, 15)}</button>
          <button class="btn btn--icon todo-delete-btn" data-delete="${todo.id}"
                  aria-label="Delete task" data-tooltip="Delete">${icon(Trash, 16)}</button>
        </div>
      </div>
      ${subs.map(s => this.subtaskRow(s)).join('')}
    `
  }

  private subtaskRow(sub: Todo): string {
    if (this.editId === sub.id) return this.editForm(sub)
    return `
      <div class="todo-item todo-item--sub ${sub.is_done ? 'todo-item--done' : ''}" data-id="${sub.id}">
        <span class="todo-item__sub-arrow" aria-hidden="true">${icon(CornerDownRight, 14)}</span>
        <button class="todo-check todo-check--sm ${sub.is_done ? 'todo-check--done' : ''}"
                data-toggle="${sub.id}" aria-label="${sub.is_done ? 'Mark incomplete' : 'Mark complete'}">
          ${icon(Check, 10, { stroke: 3.5 })}
        </button>
        <span class="todo-item__title" data-edit-title="${sub.id}">${escapeHtml(sub.title)}</span>
        <div class="todo-item__actions">
          <button class="btn btn--icon" data-edit="${sub.id}" aria-label="Edit subtask">${icon(Pencil, 14)}</button>
          <button class="btn btn--icon todo-delete-btn" data-delete="${sub.id}" aria-label="Delete subtask">${icon(X, 14)}</button>
        </div>
      </div>
    `
  }

  /** Takes the place of a task's row while it is edited. A subtask only has a name. */
  private editForm(todo: Todo): string {
    return `
      <form class="todo-add-form todo-edit-form" data-edit-form="${todo.id}" novalidate>
        <div class="todo-add__row">
          <input class="input todo-add__input" type="text" name="title" value="${escapeHtml(todo.title)}"
                 maxlength="120" autocomplete="off" aria-label="Task name" />
          <button type="submit" class="btn btn--primary todo-add__submit"
                  aria-label="Save task" data-tooltip="Save">${icon(Check, 18, { stroke: 2.25 })}</button>
        </div>
        ${todo.parent_id ? '' : `
          <div class="todo-add__extra">
            ${this.colorPicker(todo.tag_color)}
            <input class="input todo-add__tag" type="text" name="tag" value="${escapeHtml(todo.tag_name ?? '')}"
                   placeholder="Tag (optional)" maxlength="20" autocomplete="off" aria-label="Tag name" />
          </div>`}
      </form>
    `
  }

  private startEdit(id: string): void {
    this.editId = id
    this.renderKeepScroll()
    const input = this.el.querySelector<HTMLInputElement>('[data-edit-form] [name="title"]')
    input?.focus()
    input?.select()
  }

  /** Enter or clicking elsewhere saves, Escape leaves the task as it was. */
  private wireEditForm(): void {
    const form = this.el.querySelector<HTMLFormElement>('[data-edit-form]')
    if (!form) return
    const id    = form.dataset.editForm!
    const title = form.querySelector<HTMLInputElement>('[name="title"]')!
    const tag   = form.querySelector<HTMLInputElement>('[name="tag"]')
    const color = this.wireColorPicker(form)
    const before = [title.value, tag?.value, color()].join('\n')
    let open = true

    const finish = async (save: boolean, byKeyboard: boolean) => {
      if (!open) return
      open = false
      if (this.editId === id) this.editId = null
      const changed = [title.value, tag?.value, color()].join('\n') !== before
      if (save && changed && title.value.trim()) {
        await todoModule.update(id, {
          title: title.value.trim(),
          ...(tag ? { tag_name: tag.value.trim() || null, tag_color: color() } : {}),
        })
      } else this.renderKeepScroll()
      if (byKeyboard) this.el.querySelector<HTMLElement>(`[data-edit="${id}"]`)?.focus()
    }

    form.addEventListener('submit', (e) => { e.preventDefault(); void finish(true, true) })
    form.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); void finish(false, true) }
    })
    // Wait a moment: saving redraws the list, and the click that left the form must still reach what was clicked
    form.addEventListener('focusout', () => {
      setTimeout(() => { if (!form.contains(document.activeElement)) void finish(true, false) }, 200)
    })
  }

  private wireAddForm(): void {
    const form      = this.el.querySelector('#todo-form')   as HTMLFormElement
    const input     = this.el.querySelector('#todo-input')  as HTMLInputElement
    const tagInput  = this.el.querySelector('#tag-input')   as HTMLInputElement
    const cancelBtn = this.el.querySelector('#cancel-add')  as HTMLButtonElement
    const color     = this.wireColorPicker(form)

    const reset = () => {
      input.value = tagInput.value = ''
      form.querySelector('.tag-color-dot--active')?.classList.remove('tag-color-dot--active')
    }

    if (this.keepFocus) {
      this.keepFocus = false
      requestAnimationFrame(() => input.focus())
    }

    cancelBtn.addEventListener('click', () => { reset(); input.focus() })

    form.addEventListener('submit', async (e) => {
      e.preventDefault()
      const title = input.value.trim()
      if (!title) { input.focus(); return }
      this.keepFocus = true
      const added = await todoModule.add(title, {
        tag_name:  tagInput.value.trim() || null,
        tag_color: color(),
      })
      showTipOnce('task', () => this.el.querySelector<HTMLElement>(`.todo-item[data-id="${added.id}"]`))
    })
  }

  private wireTaskRows(): void {
    // Edit: the pencil, or a double-click on the name
    this.wireEditForm()
    this.el.querySelectorAll<HTMLButtonElement>('[data-edit]').forEach(btn => {
      btn.addEventListener('click', () => this.startEdit(btn.dataset.edit!))
    })
    this.el.querySelectorAll<HTMLElement>('[data-edit-title]').forEach(title => {
      title.addEventListener('dblclick', () => this.startEdit(title.dataset.editTitle!))
    })

    // Toggle complete
    this.el.querySelectorAll<HTMLButtonElement>('[data-toggle]').forEach(btn => {
      btn.addEventListener('click', () => todoModule.toggle(btn.dataset.toggle!))
    })

    // Delete
    this.el.querySelectorAll<HTMLButtonElement>('[data-delete]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const undo = await todoModule.remove(btn.dataset.delete!)
        toastManager.undo('Task deleted', undo)
      })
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
