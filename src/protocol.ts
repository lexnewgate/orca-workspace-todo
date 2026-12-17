import type { Context } from './model'
export type ScopeResult = { context: Context; error: string }
declare module 'orca' {
  interface PluginRequests {
    'scope.resolve': { input: undefined; output: ScopeResult }
  }
}
