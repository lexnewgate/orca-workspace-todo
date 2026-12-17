import { test, mount, mockHost } from 'orca/testing'
import * as panel from './panel'
import type { ScopeResult } from './protocol'
import { prefix } from './model'
const assert = (v: unknown) => { if (!v) throw new Error('Assertion failed') }
const context = (id: string) => ({ workspaceId: id, displayName: 'Synthetic workspace', branch: 'demo', terminals: [] })
test('native panel add, edit, completion, confirmation and theme changes', async () => {
  const host = mockHost({ capabilities: ['workspace:read', 'storage:own'], results: { 'workspace.readContext': context('A') } })
  const p = await mount(panel, { host })
  await p.type({ label: 'New task' }, '示例任务', { submit: true })
  assert(!p.find({ label: '示例任务' })) // Enter does not submit the textarea.
  await p.press({ text: 'Add' }); assert(p.find({ label: '示例任务' }))
  await p.toggle({ label: '示例任务' }); assert(p.valueOf({ label: '示例任务' }) === true)
  await p.press({ label: 'Edit 示例任务' }); await p.type({ label: 'Edit task' }, 'Edited', { replace: true }); await p.press({ text: 'Save' })
  await p.press({ label: 'Delete Edited' }); await p.press({ text: 'Keep task' }); assert(p.find({ label: 'Edited' }))
  await p.press({ label: 'Delete Edited' }); await p.press({ text: 'Confirm delete' }); assert(!p.find({ label: 'Edited' }))
  await p.emit('theme', { colorScheme: 'dark' }); assert(p.errors.length === 0 && p.warnings.length === 0 && p.refusals.length === 0)
  p.unmount()
})
test('redacted folder-project context uses bridge and preserves distinct instance lists', async () => {
  const frame = { displayName: 'Same name', branch: '', terminals: [] }
  let id = 'bridge:v1:synthetic-A'
  const host = mockHost({ capabilities: ['workspace:read', 'storage:own'], results: { 'workspace.readContext': frame }, requests: {
    'scope.resolve': () => ({ context: { workspaceId: id, displayName: frame.displayName }, error: '' })
  } })
  const p = await mount(panel, { host }); await p.type({ label: 'New task' }, 'A only'); await p.press({ text: 'Add' })
  id = 'bridge:v1:synthetic-B'; await p.emit('workspace.changed', { context: frame }); assert(!p.find({ label: 'A only' }))
  await p.type({ label: 'New task' }, 'B only'); await p.press({ text: 'Add' })
  id = 'bridge:v1:synthetic-A'; await p.emit('workspace.changed', { context: frame }); assert(p.find({ label: 'A only' }) && !p.find({ label: 'B only' }))
  await p.type({ label: 'New task' }, 'Draft'); await p.emit('workspace.changed', { context: frame }); assert(p.valueOf({ label: 'New task' }) === 'Draft')
  p.unmount(); const fresh = await mount(panel, { host }); assert(fresh.find({ label: 'A only' })); fresh.unmount()
})
test('late bridge response cannot replace a newer workspace event', async () => {
  let finish!: (r: ScopeResult) => void
  const frame = { displayName: 'Same name', branch: '', terminals: [] }
  const host = mockHost({ capabilities: ['workspace:read', 'storage:own'], results: { 'workspace.readContext': null }, requests: {
    'scope.resolve': () => new Promise<ScopeResult>(resolve => { finish = resolve })
  } })
  const p = await mount(panel, { host })
  const pending = p.emit('workspace.changed', { context: frame })
  // Start the queued bridge handler before delivering a newer event.
  for (let n = 0; n < 20 && !finish; n++) await Promise.resolve()
  const newer = p.emit('workspace.changed', { context: context('B') })
  finish({ context: { workspaceId: 'bridge:v1:old-A', displayName: 'Same name' }, error: '' })
  await Promise.all([pending, newer]); assert(JSON.stringify(p.tree()).includes('Workspace ID:'))
  await p.type({ label: 'New task' }, 'B only'); await p.press({ text: 'Add' })
  const keys = Object.keys(host.data().storage)
  assert(keys.length === 1 && keys.every(key => key.startsWith(prefix('B'))))
  p.unmount()
})
test('workspace switch clears drafts and confirmations, conversations in same ID share list', async () => {
  const host = mockHost({ capabilities: ['workspace:read', 'storage:own'], results: { 'workspace.readContext': context('A') } })
  const p = await mount(panel, { host }); await p.type({ label: 'New task' }, 'Synthetic'); await p.press({ text: 'Add' })
  await p.press({ label: 'Delete Synthetic' }); await p.type({ label: 'New task' }, 'Unsaved')
  await p.emit('workspace.changed', { context: context('B') }); assert(!p.find({ text: 'Confirm delete' })); assert(p.valueOf({ label: 'New task' }) === '')
  await p.emit('workspace.changed', { context: { ...context('A'), terminals: [{ id: 'new-conversation' }] } }); assert(p.find({ label: 'Synthetic' }))
  p.unmount(); const next = await mount(panel, { host }); assert(next.find({ label: 'Synthetic' })); next.unmount()
})
