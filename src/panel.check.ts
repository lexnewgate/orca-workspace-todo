import { defineCheck } from 'orca/testing'
import type { JsonValue } from 'orca'
import { prefix } from './model'
const context = { workspaceId: 'demo-workspace', displayName: 'Demo workspace', branch: 'demo', terminals: [] }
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
  corrupt: { storage: { [prefix(context.workspaceId) + 'bad']: { version: 99 } }, results: { 'workspace.readContext': context } }
})
