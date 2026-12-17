import { test } from 'orca/testing'
import { TodoController, decode, replay } from './model'
import type { Store, Op } from './model'
const assert = (value: unknown) => { if (!value) throw new Error('Assertion failed') }
const ctx = (id: string) => ({ workspaceId: id, displayName: 'Same name' })
function memory() {
  const data = new Map<string, Op>()
  const store: Store = { keys: async () => [...data.keys()], get: async k => data.get(k), set: async (k, v) => { data.set(k, v) } }
  return { store, data }
}
test('move before/after and end survives reopen, conversation changes, edits and completion', async () => {
  const { store } = memory(); const c = new TodoController(store, () => {}); await c.context(ctx('A'))
  for (const text of ['One', 'Two', 'Three']) await c.mutate('add', undefined, text)
  const [a, b, d] = c.view.todos.map(t => t.id)
  await c.move(d, a, 'A'); assert(c.view.todos.map(t => t.text).join() === 'Three,One,Two')
  await c.mutate('done', d, true); await c.mutate('edit', a, 'Edited')
  await c.context(ctx('B')); assert(c.view.todos.length === 0)
  await c.context(ctx('A')); assert(c.view.todos[0].id === d && c.view.todos[0].done)
  await c.move(d, null, 'A'); assert(c.view.todos.map(t => t.id).join() === [a, b, d].join())
  c.dispose(); const fresh = new TodoController(store, () => {}); await fresh.context(ctx('A'))
  assert(fresh.view.todos.map(t => t.id).join() === [a, b, d].join()); assert(fresh.view.todos[2].done)
})
test('cancelled/stale or invalid moves cannot write; save failure retains confirmed order', async () => {
  const { store, data } = memory(); const c = new TodoController(store, () => {}); await c.context(ctx('A'))
  for (const text of ['One', 'Two']) await c.mutate('add', undefined, text)
  const [a, b] = c.view.todos.map(t => t.id), count = data.size
  for (const args of [[a, b, 'A'], [b, b, 'A'], [b, 'missing', 'A'], [b, a, 'B']] as const) assert(!await c.move(args[0], args[1], args[2]))
  assert(count === data.size)
  store.set = async () => { throw new Error('Synthetic failure') }
  assert(!await c.move(b, a, 'A')); assert(c.view.error && c.view.todos[0].id === a)
})
test('a late move save stays in its original workspace after a focus switch', async () => {
  const { store } = memory(); const c = new TodoController(store, () => {}); await c.context(ctx('A'))
  await c.mutate('add', undefined, 'A1'); await c.mutate('add', undefined, 'A2')
  const [a, b] = c.view.todos.map(t => t.id), write = store.set
  let finish!: () => void; const gate = new Promise<void>(resolve => { finish = resolve })
  store.set = async (key, op) => { if (op.kind === 'move') await gate; await write(key, op) }
  const pending = c.move(b, a, 'A'); await c.context(ctx('B')); await c.mutate('add', undefined, 'B only')
  finish(); await pending; assert(c.view.id === 'B' && c.view.todos[0].text === 'B only')
  await c.context(ctx('A')); assert(c.view.todos.map(t => t.text).join() === 'A2,A1')
})
test('relative moves preserve unrelated concurrent adds and never resurrect deleted tasks', () => {
  const op = (id: string, kind: Op['kind'], task: string, extra: Partial<Op> = {}): Op => ({ version: 1, id, at: Number(id), kind, task, ...extra })
  const ops = [op('1', 'add', 'a', { text: 'A' }), op('2', 'add', 'b', { text: 'B' }), op('3', 'add', 'c', { text: 'Concurrent' }), op('4', 'move', 'b', { before: 'a' })]
  assert(replay(ops).map(t => t.id).join() === 'b,a,c')
  ops.push(op('5', 'delete', 'a'), op('6', 'move', 'b', { before: 'a' }), op('7', 'move', 'a', { before: 'c' }))
  assert(replay(ops).map(t => t.id).join() === 'b,c')
  let rejected = false; try { decode(op('8', 'move', 'b')) } catch { rejected = true }; assert(rejected)
})
