import { test } from 'orca/testing'
import { TodoController, prefix } from './model'
import type { Store, Op } from './model'
const assert = (v: unknown, message = 'Assertion failed') => { if (!v) throw new Error(message) }
const ctx = (workspaceId?: string) => ({ workspaceId, displayName: 'Same name' })
function memory() {
  const data = new Map<string, Op>()
  const store: Store = { keys: async () => [...data.keys()], get: async k => data.get(k), set: async (k, v) => { data.set(k, v) } }
  return { data, store }
}
function deferred<T>() { let resolve!: (v: T) => void; const promise = new Promise<T>(r => { resolve = r }); return { promise, resolve } }

test('CRUD, done/undone and reopening use durable synthetic data', async () => {
  const { store } = memory(); const c = new TodoController(store, () => {})
  await c.context(ctx('A')); assert(await c.mutate('add', undefined, ' 合成待办 '))
  const id = c.view.todos[0].id
  await c.mutate('edit', id, 'Edited'); await c.mutate('done', id, true)
  c.dispose(); const reopened = new TodoController(store, () => {}); await reopened.context(ctx('A'))
  assert(reopened.view.todos[0].text === 'Edited' && reopened.view.todos[0].done)
  await reopened.mutate('done', id, false); assert(!reopened.view.todos[0].done)
  await reopened.mutate('delete', id); assert(reopened.view.todos.length === 0)
})
test('same-name IDs, prefix-like IDs, empty and missing ID never share or write', async () => {
  const { store, data } = memory(); const c = new TodoController(store, () => {})
  for (const id of ['a', 'a.b', 'a.', '中文']) { await c.context(ctx(id)); assert(c.view.todos.length === 0); await c.mutate('add', undefined, id) }
  for (const id of ['a', 'a.b', 'a.', '中文']) { await c.context(ctx(id)); assert(c.view.todos.length === 1 && c.view.todos[0].text === id) }
  const size = data.size
  for (const context of [null, ctx(), ctx(''), ctx(' ')]) { await c.context(context); assert(!await c.mutate('add', undefined, 'No')); assert(c.view.todos.length === 0) }
  assert(data.size === size)
})
test('late A read cannot replace B; duplicate events retain loaded list', async () => {
  const gate = deferred<unknown>(); const { store, data } = memory()
  data.set(prefix('A') + 'a', { version: 1, id: 'a', task: 'a', at: 1, kind: 'add', text: 'A task' })
  store.get = async k => k.startsWith(prefix('A')) ? gate.promise : data.get(k)
  const c = new TodoController(store, () => {}); const pending = c.context(ctx('A'))
  await c.context(ctx('B')); await c.mutate('add', undefined, 'B task'); await c.context(ctx('B'))
  gate.resolve(data.get(prefix('A') + 'a')); await pending
  assert(c.view.id === 'B' && c.view.todos.length === 1 && c.view.todos[0].text === 'B task')
})
test('late writes and reopen overlap do not overwrite or cross workspaces', async () => {
  const { store, data } = memory(); const gate = deferred<void>(); const set = store.set
  store.set = async (k, v) => { if (v.text === 'Old panel') await gate.promise; await set(k, v) }
  const old = new TodoController(store, () => {}); await old.context(ctx('A'))
  const pending = old.mutate('add', undefined, 'Old panel'); await old.context(ctx('B')); await old.mutate('add', undefined, 'B task'); old.dispose()
  const fresh = new TodoController(store, () => {}); await fresh.context(ctx('A')); await fresh.mutate('add', undefined, 'New panel')
  gate.resolve(); await pending; await fresh.changed([...data.keys()].find(k => data.get(k)?.text === 'Old panel')!)
  assert(fresh.view.todos.length === 2)
  await fresh.context(ctx('B')); assert(fresh.view.todos.length === 1 && fresh.view.todos[0].text === 'B task')
})
test('out-of-order refreshes cannot erase a newer read', async () => {
  const { store } = memory(); const gate = deferred<string[]>(); const keys = store.keys; let first = true
  const c = new TodoController(store, () => {}); await c.context(ctx('A')); await c.mutate('add', undefined, 'Keep')
  store.keys = async () => { if (first) { first = false; return gate.promise } return keys() }
  const late = c.load(); await c.load(); gate.resolve([]); await late; assert(c.view.todos.length === 1)
})
test('read, corrupt-data and write failures are visible and block edits until retry', async () => {
  const { store, data } = memory(); const c = new TodoController(store, () => {}); const keys = store.keys
  store.keys = async () => { throw new Error('Synthetic read failure') }; await c.context(ctx('A')); assert(c.view.error); assert(!await c.mutate('add', undefined, 'No'))
  store.keys = keys; await c.load(); store.set = async () => { throw new Error('Synthetic write failure') }
  assert(!await c.mutate('add', undefined, 'Keep draft')); assert(c.view.error && c.view.todos.length === 0)
  data.set(prefix('A') + 'bad', {} as Op); await c.load(); assert(c.view.error)
})
test('immutable history is cached, changed keys are reread, stale notifications are harmless', async () => {
  const { store, data } = memory(); let reads = 0; const get = store.get
  store.get = async k => { reads++; return get(k) }
  const c = new TodoController(store, () => {}); await c.context(ctx('A'))
  await c.mutate('add', undefined, 'One'); await c.mutate('add', undefined, 'Two'); assert(reads === 2)
  await c.load(); assert(reads === 2)
  const key = [...data.keys()][0]; await c.changed(key); assert(reads === 3)
  await c.changed(prefix('Other') + 'ignored'); assert(reads === 3)
})
