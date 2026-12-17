// Append-only records avoid stale snapshot overwrites across panel lifetimes.
export type Todo = { id: string; text: string; done: boolean }
export type Op = { version: 1; id: string; task: string; at: number; kind: 'add' | 'edit' | 'done' | 'delete'; text?: string; done?: boolean }
export type Store = { keys(): Promise<string[]>; get(key: string): Promise<unknown>; set(key: string, value: Op): Promise<void> }
export type Context = { workspaceId?: string; displayName: string } | null
export type View = { id: string | null; name: string; todos: Todo[]; loading: boolean; saving: boolean; error: string; clock: number }
export const prefix = (id: string) => `todo.v1.${Array.from(id, c => c.codePointAt(0)!.toString(16)).join('-')}.`
export const MAX_TEXT = 1000
const empty = (id: string | null, name: string): View => ({ id, name, todos: [], loading: !!id, saving: false, error: '', clock: 0 })
const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`

export function decode(value: unknown): Op {
  const o = value as Op | null
  if (!o || o.version !== 1 || typeof o.id !== 'string' || !o.id || typeof o.task !== 'string' || !o.task || !Number.isSafeInteger(o.at) || o.at < 0 ||
    !['add', 'edit', 'done', 'delete'].includes(o.kind) ||
    (['add', 'edit'].includes(o.kind) && (typeof o.text !== 'string' || !o.text.trim() || o.text.length > MAX_TEXT)) ||
    (o.kind === 'done' && typeof o.done !== 'boolean')) throw new Error('Invalid todo data. Existing records were not changed.')
  return o
}
export function replay(ops: Op[]): Todo[] {
  const tasks = new Map<string, Todo>()
  const deleted = new Set<string>()
  for (const o of [...ops].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id))) {
    if (o.kind === 'delete') { deleted.add(o.task); tasks.delete(o.task) }
    else if (!deleted.has(o.task)) {
      if (o.kind === 'add' && !tasks.has(o.task)) tasks.set(o.task, { id: o.task, text: o.text!, done: false })
      const t = tasks.get(o.task)
      if (t && o.kind === 'edit') t.text = o.text!
      if (t && o.kind === 'done') t.done = o.done!
    }
  }
  return [...tasks.values()]
}

export class TodoController {
  view = empty(null, '')
  private entries = new Map<string, View>()
  private generations = new Map<string, number>()
  private records = new Map<string, Map<string, Op>>()
  private active = true
  constructor(private store: Store, private notify: (view: View) => void) {}
  private publish(v: View) {
    if (v.id) this.entries.set(v.id, v)
    if (this.active && this.view.id === v.id) { this.view = v; this.notify(v) }
  }
  async context(context: Context) {
    const id = typeof context?.workspaceId === 'string' && context.workspaceId.trim() ? context.workspaceId : null
    const name = context?.displayName || ''
    if (this.view.id === id && id) { this.publish({ ...this.view, name }); return }
    this.view = empty(id, name)
    this.notify(this.view)
    if (id) await this.load(id)
  }
  async load(id = this.view.id): Promise<void> {
    if (!id || !this.active) return
    const generation = (this.generations.get(id) || 0) + 1
    this.generations.set(id, generation)
    const current = this.entries.get(id) || empty(id, this.view.name)
    this.publish({ ...current, loading: true, error: '' })
    try {
      const keys = (await this.store.keys()).filter(k => k.startsWith(prefix(id)))
      const cache = new Map(this.records.get(id))
      const missing = keys.filter(k => !cache.has(k))
      // Reuse immutable records; routine edits must not re-read the entire history.
      for (let start = 0; start < missing.length; start += 20) {
        const batch = missing.slice(start, start + 20)
        const values = await Promise.all(batch.map(k => this.store.get(k)))
        values.forEach((value, i) => cache.set(batch[i], decode(value)))
        if (this.generations.get(id) !== generation || !this.active) return
      }
      const ops = keys.map(k => cache.get(k)!)
      if (this.generations.get(id) !== generation || !this.active) return
      const latest = this.entries.get(id) || current
      this.records.set(id, cache)
      this.publish({ ...latest, todos: replay(ops), clock: ops.reduce((n, o) => Math.max(n, o.at), 0), loading: false, error: '' })
    } catch {
      if (this.generations.get(id) === generation && this.active) this.publish({ ...(this.entries.get(id) || current), loading: false, error: 'Could not read todo storage. Retry before making changes.' })
    }
  }
  changed(key: string) {
    for (const cache of this.records.values()) cache.delete(key)
    if (this.view.id && key.startsWith(prefix(this.view.id))) return this.load()
  }
  async mutate(kind: Op['kind'], task?: string, value?: string | boolean): Promise<boolean> {
    const v = this.view
    if (!v.id || v.loading || v.saving || v.error || !this.active) return false
    if ((kind === 'add' || kind === 'edit') && (typeof value !== 'string' || !value.trim() || value.trim().length > MAX_TEXT)) return false
    if (kind !== 'add' && !v.todos.some(t => t.id === task)) return false
    const id = uid()
    const op: Op = { version: 1, id, task: task || id, at: Math.max(Date.now(), v.clock + 1), kind }
    if (kind === 'add' || kind === 'edit') op.text = (value as string).trim()
    if (kind === 'done') op.done = value as boolean
    this.publish({ ...v, saving: true })
    try {
      // Capture the key before awaiting. Never redirect a late save to the new workspace.
      await this.store.set(prefix(v.id) + id, op)
      const latest = this.entries.get(v.id) || v
      this.publish({ ...latest, saving: false })
      if (this.active) await this.load(v.id)
      return true
    } catch {
      this.publish({ ...(this.entries.get(v.id) || v), saving: false, error: 'Save not confirmed. Retry reading storage to check whether it arrived; your draft is kept.' })
      return false
    }
  }
  dispose() { this.active = false }
}
