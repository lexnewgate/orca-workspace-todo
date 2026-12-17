import { test, mountWorker, mockHost } from 'orca/testing'
import { resolveScope, opaqueScope } from './scope'
import * as worker from './worker'
const assert = (v: unknown) => { if (!v) throw new Error('Assertion failed') }
const raw = (suffix: string) => `synthetic-repo::/same/path::workspace:${suffix}`
const context = (id?: string) => ({ workspaceId: id, displayName: 'Same name', branch: '', terminals: [] })
const rows = (ids: string[]) => ({ workspaces: ids.map(id => ({ id, hostId: 'local', kind: 'folder', name: 'Same name', project: 'Synthetic project', projectId: 'synthetic-repo', path: '/same/path', branch: null })), truncated: false })
test('same-path folder instances receive different opaque scopes, without exposing paths', async () => {
  const a = await resolveScope({ context: async () => context(raw('A')), list: async () => rows([raw('A'), raw('B')]) })
  const b = await resolveScope({ context: async () => context(raw('B')), list: async () => rows([raw('A'), raw('B')]) })
  assert(!a.error && !b.error && a.context?.workspaceId !== b.context?.workspaceId)
  assert(!JSON.stringify([a, b]).includes('/same/path'))
  assert(opaqueScope('local', raw('A')) !== opaqueScope('ssh:other', raw('A')))
  const again = await resolveScope({ context: async () => ({ ...context(raw('A')), displayName: 'Renamed' }), list: async () => rows([raw('A')]) })
  assert(a.context?.workspaceId === again.context?.workspaceId)
})
test('Git and folder IDs remain unchanged for existing data; no identity is invented', async () => {
  for (const id of ['identity:wt2:local:existing', 'folder:existing']) {
    const result = await resolveScope({ context: async () => context(id), list: async () => { throw new Error('Must not list') } })
    assert(!result.error && result.context?.workspaceId === id)
  }
  for (const c of [null, context(), context('')]) {
    const result = await resolveScope({ context: async () => c, list: async () => rows([]) }); assert(!result.context?.workspaceId)
  }
})
test('missing, ambiguous, unqualified and truncated inventories all fail closed', async () => {
  const id = raw('A')
  for (const listing of [rows([]), rows([id, id]), { workspaces: [{ id, hostId: null }], truncated: false }, { ...rows([id]), truncated: true }]) {
    const r = await resolveScope({ context: async () => context(id), list: async () => listing }); assert(r.error && !r.context?.workspaceId)
  }
})
test('focus switch during inventory and host failures cannot produce a writable scope', async () => {
  let reads = 0
  const r = await resolveScope({ context: async () => context(raw(++reads === 1 ? 'A' : 'B')), list: async () => rows([raw('A')]) })
  assert(r.error && !r.context?.workspaceId)
  const fail = await resolveScope({ context: async () => context(raw('A')), list: async () => { throw new Error('Synthetic failure') } })
  assert(fail.error && !fail.context?.workspaceId)
})
test('real worker registration resolves a synthetic instance via supported host calls only', async () => {
  const host = mockHost({ capabilities: ['workspace:read', 'storage:own'], results: { 'workspace.readContext': context(raw('A')), 'workspace.list': rows([raw('A')]) } })
  const w = await mountWorker(worker, { host }); const r = await w.request('scope.resolve')
  assert(!r.error && r.context?.workspaceId === opaqueScope('local', raw('A')) && w.refusals.length === 0)
  assert(host.calls.every(call => ['workspace.readContext', 'workspace.list'].includes(call.method)))
  await w.deactivate()
})
