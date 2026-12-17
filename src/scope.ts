import { createHash } from 'node:crypto'
import type { ScopeResult } from './protocol'
type Context = { workspaceId?: string; displayName: string } | null
type Listing = { workspaces: { id: string; hostId: string | null }[]; truncated: boolean }
export type ScopeHost = { context(): Promise<Context>; list(): Promise<Listing> }
export const opaqueScope = (host: string, id: string) => 'bridge:v1:' + createHash('sha256').update(JSON.stringify([host, id])).digest('base64url')
const publicId = (id: string) => id.startsWith('identity:') || id.startsWith('folder:')

// No filesystem lookup, terminal correlation, name matching or path canonicalization.
export async function resolveScope(host: ScopeHost): Promise<ScopeResult> {
  let context: Context = null
  try {
    context = await host.context()
    if (!context) return { context: null, error: '' }
    const id = context.workspaceId
    if (!id?.trim()) return { context, error: 'Orca did not provide a workspace identity. No changes were made.' }
    if (publicId(id)) return { context: { workspaceId: id, displayName: context.displayName }, error: '' }
    const list = await host.list()
    const matches = list.workspaces.filter(row => row.id === id)
    if (list.truncated || matches.length !== 1 || !matches[0].hostId) {
      return { context: { displayName: context.displayName }, error: 'Workspace identity is ambiguous or its host is unavailable. No changes were made.' }
    }
    // Recheck after listing: never label a newer focus with an older request's identity.
    const latest = await host.context()
    if (latest?.workspaceId !== id) return { context: latest ? { displayName: latest.displayName } : null, error: 'Workspace changed while resolving its identity. Retry or switch back.' }
    return { context: { workspaceId: opaqueScope(matches[0].hostId, id), displayName: latest.displayName }, error: '' }
  } catch {
    return { context: context ? { displayName: context.displayName } : null, error: 'Could not resolve the workspace identity. Retry; no changes were made.' }
  }
}
