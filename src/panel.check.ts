import { defineCheck } from 'orca/testing'
import type { JsonValue } from 'orca'
import { prefix } from './model'
const context = { workspaceId: 'demo-workspace', displayName: 'Demo workspace', branch: 'demo', terminals: [] }
const raw = { ...context, workspaceId: 'synthetic-repo::/synthetic::workspace:instance-a' }
const frame = { displayName: 'Demo workspace', branch: '', terminals: [] }
const row = { id: raw.workspaceId, hostId: 'local', kind: 'folder', name: 'Demo workspace', project: 'Synthetic', projectId: 'synthetic-repo', path: '/synthetic', branch: null }
const storage: Record<string, JsonValue> = {
  [prefix(context.workspaceId) + 'a']: { version: 1, id: 'a', task: 'a', at: 1, kind: 'add', text: 'Review the draft' },
  [prefix(context.workspaceId) + 'b']: { version: 1, id: 'b', task: 'b', at: 2, kind: 'add', text: '整理示例清单，检查窄栏中的长文本是否易读。'.repeat(15) },
  [prefix(context.workspaceId) + 'c']: { version: 1, id: 'c', task: 'a', at: 3, kind: 'done', done: true }
}
export default defineCheck({
  empty: { results: { 'workspace.readContext': context } },
  light: { theme: 'light', storage, results: { 'workspace.readContext': context } },
  dark: { theme: 'dark', storage, results: { 'workspace.readContext': context } },
  noWorkspace: { results: { 'workspace.readContext': null } },
  missingId: { results: { 'workspace.readContext': { ...context, workspaceId: undefined } } },
  folderInstance: { results: { 'workspace.readContext': raw, 'workspace.list': { workspaces: [row], truncated: false } }, events: [{ event: 'workspace.changed', payload: { context: frame } }] },
  ambiguousInstance: { results: { 'workspace.readContext': raw, 'workspace.list': { workspaces: [row, { ...row, hostId: 'ssh:synthetic' }], truncated: false } }, events: [{ event: 'workspace.changed', payload: { context: frame } }] },
  corrupt: { storage: { [prefix(context.workspaceId) + 'bad']: { version: 99 } }, results: { 'workspace.readContext': context } }
})
