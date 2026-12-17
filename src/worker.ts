import type { OrcaWorkerApi } from 'orca/worker'
import './protocol'
import { resolveScope } from './scope'

// On-demand host-API adapter only. No event subscriptions, polling or external I/O.
export default function activate(orca: OrcaWorkerApi) {
  orca.panels.handle('scope.resolve', () => resolveScope({
    context: () => orca.host.call('workspace.readContext'),
    list: () => orca.host.call('workspace.list')
  }))
}
