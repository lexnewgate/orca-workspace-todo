import { TodoController, MAX_TEXT } from './model'
import type { Context, Store, View } from './model'
import type { ScopeResult } from './protocol'
type Disposable = { dispose(): void }
export type Services = {
  storage: Store
  readContext(): Promise<Context>
  resolveScope(): Promise<ScopeResult>
  onContext(callback: (context: Context) => void): Disposable
  onStorage(callback: (key: string) => void): Disposable
}
const icons = {
  edit: '<path d="m15 3 6 6M4 20l4-1L21 6l-5-5L3 14l-1 8z"/>',
  delete: '<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7"/>'
}
export function mountTodo(root: HTMLElement, services: Services) {
  const doc = root.ownerDocument
  root.innerHTML = '<header><h1>Todo</h1><span id="count"></span></header><div class="scope"><span class="scope-name"></span><button id="scope-toggle" aria-label="Workspace details" title="Workspace details">ⓘ</button></div><div id="scope-id" hidden></div><div id="error" role="alert" hidden></div><label for="new-task">New task</label><textarea id="new-task" rows="2" placeholder="What needs doing?"></textarea><div class="composer-footer"><span class="hint">Enter adds a line · Tab to Add</span><button id="add">＋ Add</button></div><div id="status" role="status" aria-live="polite"></div><div id="list" role="list" aria-label="Todo list"></div><button id="more" hidden>Show 30 more</button>'
  const get = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!
  const input = get<HTMLTextAreaElement>('#new-task'), add = get<HTMLButtonElement>('#add'), list = get('#list')
  input.maxLength = MAX_TEXT
  let view: View, editing: string | null = null, editText = '', deleting: string | null = null
  let checking = false, generation = 0, seen = false, alive = true, limit = 30, shownScope = false
  let drag: { task: string; scope: string; epoch: number } | null = null
  const jobs = new Set<Promise<unknown>>()
  function track<T>(promise: Promise<T>) {
    const job = promise.catch(() => { if (alive) { view = { ...view, error: 'Could not update Todo. Retry reading storage.' }; render() } }).finally(() => jobs.delete(job))
    jobs.add(job); return job
  }
  function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') {
    const node = doc.createElement(tag); node.className = className; node.textContent = text; return node
  }
  function button(label: string, action: () => unknown, className = '') {
    const node = el('button', className, label); node.type = 'button'; node.disabled = blocked(); node.onclick = action; return node
  }
  function blocked() { return checking || !view.id || view.loading || view.saving || !!view.error }
  function clearDrag() {
    drag = null
    list.querySelectorAll('.drop-before,.drop-after,.dragging').forEach(n => n.classList.remove('drop-before', 'drop-after', 'dragging'))
  }
  function validDrag() { return drag && !blocked() && drag.scope === view.id && drag.epoch === generation }
  const controller = new TodoController(services.storage, next => {
    if (view?.id !== next.id) { input.value = ''; editing = null; deleting = null; limit = 30; shownScope = false; clearDrag() }
    view = next; render()
  })
  view = controller.view
  function render() {
    if (!alive) return
    const active = doc.activeElement as HTMLInputElement | HTMLTextAreaElement | null
    const focus = active?.dataset.focus, start = active?.selectionStart, end = active?.selectionEnd
    get('#count').textContent = `${view.todos.filter(t => !t.done).length} open`
    get('.scope-name').textContent = checking ? 'Checking workspace…' : view.name || 'No workspace'
    get('#scope-id').textContent = view.id ? `Workspace ID: ${view.id}` : ''
    get('#scope-id').hidden = !shownScope || !view.id || checking
    get('#scope-toggle').hidden = !view.id || checking
    input.disabled = blocked(); add.disabled = blocked() || !input.value.trim()
    const error = get('#error'); error.hidden = !view.error || checking; error.replaceChildren()
    if (view.error) {
      error.append(el('div', '', view.error), button('Retry reading', () => track(view.id ? controller.load() : refresh())))
      error.querySelector('button')!.disabled = checking || view.saving
    }
    get('#status').textContent = checking ? 'Resolving workspace identity…' : view.loading ? 'Loading todos…' : view.saving ? 'Saving…' : ''
    list.replaceChildren()
    if (!checking) for (const task of view.todos.slice(0, limit)) {
      const item = el('section', `item${task.done ? ' completed' : ''}`); item.dataset.task = task.id; item.setAttribute('role', 'listitem')
      const row = el('div', 'item-main'), label = el('label', 'task-label'), checkbox = el('input')
      checkbox.type = 'checkbox'; checkbox.checked = task.done; checkbox.disabled = blocked(); checkbox.setAttribute('aria-label', task.text)
      checkbox.onchange = () => track(controller.mutate('done', task.id, checkbox.checked))
      label.append(checkbox, el('span', 'task-text', task.text))
      const handle = button('⠿', () => {}, 'icon grip'); handle.draggable = !blocked(); handle.dataset.focus = `grip:${task.id}`
      handle.title = 'Drag to reorder · ↑/↓ to move'; handle.setAttribute('aria-label', `Reorder ${task.text}`); handle.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown')
      handle.ondragstart = event => {
        if (blocked() || !view.id || !event.dataTransfer) { event.preventDefault(); return }
        drag = { task: task.id, scope: view.id, epoch: generation }
        event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', task.id); item.classList.add('dragging')
      }
      handle.ondragend = clearDrag
      handle.onkeydown = event => {
        if (blocked() || !view.id || !['ArrowUp', 'ArrowDown', 'Escape'].includes(event.key)) return
        event.preventDefault()
        if (event.key === 'Escape') { clearDrag(); return }
        const index = view.todos.findIndex(t => t.id === task.id)
        if (event.key === 'ArrowUp' && index > 0) track(controller.move(task.id, view.todos[index - 1].id, view.id))
        if (event.key === 'ArrowDown' && index < view.todos.length - 1) track(controller.move(task.id, view.todos[index + 2]?.id ?? null, view.id))
      }
      function insertion(event: DragEvent) {
        return event.clientY < item.getBoundingClientRect().top + item.getBoundingClientRect().height / 2 ? task.id : view.todos[view.todos.findIndex(t => t.id === task.id) + 1]?.id ?? null
      }
      item.ondragover = event => {
        if (!validDrag() || drag!.task === task.id) return
        event.preventDefault(); if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
        list.querySelectorAll('.drop-before,.drop-after').forEach(n => n.classList.remove('drop-before', 'drop-after'))
        item.classList.add(insertion(event) === task.id ? 'drop-before' : 'drop-after')
      }
      item.ondragleave = event => { if (!item.contains(event.relatedTarget as Node | null)) item.classList.remove('drop-before', 'drop-after') }
      item.ondrop = event => {
        event.preventDefault()
        if (!validDrag()) { clearDrag(); return }
        const moving = drag!, before = insertion(event)
        clearDrag(); track(controller.move(moving.task, before, moving.scope))
      }
      const actions = el('div', 'actions')
      for (const kind of ['edit', 'delete'] as const) {
        const control = button('', () => {
          if (kind === 'edit') { editing = task.id; editText = task.text; deleting = null }
          else { deleting = task.id; editing = null }
          render(); if (kind === 'edit') get<HTMLTextAreaElement>('.edit-area textarea').focus()
        }, 'icon')
        control.setAttribute('aria-label', `${kind === 'edit' ? 'Edit' : 'Delete'} ${task.text}`); control.title = kind === 'edit' ? 'Edit task' : 'Delete task'
        control.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[kind]}</svg>`; actions.append(control)
      }
      row.append(handle, label, actions); item.append(row)
      if (editing === task.id) {
        const area = el('div', 'edit-area'), field = el('textarea'), controls = el('div', 'edit-actions')
        field.value = editText; field.rows = 3; field.maxLength = MAX_TEXT; field.disabled = blocked(); field.dataset.focus = `edit:${task.id}`; field.setAttribute('aria-label', 'Edit task')
        const scope = view.id
        const save = button('Save', () => track(controller.mutate('edit', task.id, editText).then(ok => { if (ok && view.id === scope) { editing = null; render() } })))
        save.disabled ||= !editText.trim(); field.oninput = () => { editText = field.value; save.disabled = blocked() || !editText.trim() }
        controls.append(save, button('Cancel edit', () => { editing = null; render() })); area.append(field, controls); item.append(area)
      }
      if (deleting === task.id) {
        const confirm = el('div', 'confirm', 'Delete this task? This cannot be undone.'), controls = el('div', 'confirm-actions'), scope = view.id
        controls.append(button('Confirm delete', () => track(controller.mutate('delete', task.id).then(ok => { if (ok && view.id === scope) { deleting = null; render() } })), 'danger'), button('Keep task', () => { deleting = null; render() }))
        confirm.append(controls); item.append(confirm)
      }
      list.append(item)
    }
    if (!checking && !view.loading && !view.error && !view.todos.length) list.append(el('div', 'empty', view.id ? 'A clear workspace. Add your first task above.' : 'Select a workspace. A workspace ID is required.'))
    get('#more').hidden = checking || limit >= view.todos.length
    if (focus) {
      const target = Array.from(root.querySelectorAll<HTMLElement>('[data-focus]')).find(n => n.dataset.focus === focus)
      target?.focus()
      if (target?.tagName === 'TEXTAREA' && start != null && end != null) (target as HTMLTextAreaElement).setSelectionRange(start, end)
    }
  }
  async function accept(context: Context) {
    const token = ++generation; clearDrag(); checking = !!context && !context.workspaceId; render()
    try {
      const result = checking ? await services.resolveScope() : { context, error: '' }
      if (!alive || token !== generation) return
      checking = false; await controller.context(result.context)
      if (token === generation && result.error) { view = { ...view, error: result.error }; render() }
    } catch {
      if (!alive || token !== generation) return
      checking = false; await controller.context(null); view = { ...view, error: 'Workspace identity bridge unavailable. Retry reading.' }; render()
    }
  }
  async function refresh() {
    const token = generation; checking = true; render()
    try { const c = await services.readContext(); if (alive && token === generation) await accept(c) }
    catch { if (alive && token === generation) { checking = false; view = { ...view, error: 'Could not read workspace context. Retry reading.' }; render() } }
  }
  input.oninput = () => { add.disabled = blocked() || !input.value.trim() }
  add.onclick = () => {
    const text = input.value, scope = view.id
    track(controller.mutate('add', undefined, text).then(ok => { if (ok && view.id === scope && input.value === text) input.value = ''; render(); input.focus() }))
  }
  get('#scope-toggle').onclick = () => { shownScope = !shownScope; render() }
  get('#more').onclick = () => { limit += 30; render() }
  const subscriptions = [services.onContext(c => { seen = true; return track(accept(c)) }), services.onStorage(key => track(Promise.resolve(controller.changed(key))))]
  track(services.readContext().then(c => { if (!seen && alive) return accept(c) }).catch(() => { if (!seen && alive) { view = { ...view, error: 'Could not read workspace context. Retry reading.' }; render() } }))
  render()
  return {
    async settled() { while (jobs.size) await Promise.all([...jobs]) },
    dispose() { alive = false; generation++; clearDrag(); controller.dispose(); subscriptions.forEach(s => s.dispose()) }
  }
}
