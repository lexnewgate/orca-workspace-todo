import { test, mount, mockHost } from 'orca/testing'
import * as panel from './panel'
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
test('workspace switch clears drafts and confirmations, conversations in same ID share list', async () => {
  const host = mockHost({ capabilities: ['workspace:read', 'storage:own'], results: { 'workspace.readContext': context('A') } })
  const p = await mount(panel, { host }); await p.type({ label: 'New task' }, 'Synthetic'); await p.press({ text: 'Add' })
  await p.press({ label: 'Delete Synthetic' }); await p.type({ label: 'New task' }, 'Unsaved')
  await p.emit('workspace.changed', { context: context('B') }); assert(!p.find({ text: 'Confirm delete' })); assert(p.valueOf({ label: 'New task' }) === '')
  await p.emit('workspace.changed', { context: { ...context('A'), terminals: [{ id: 'new-conversation' }] } }); assert(p.find({ label: 'Synthetic' }))
  p.unmount(); const next = await mount(panel, { host }); assert(next.find({ label: 'Synthetic' })); next.unmount()
})
