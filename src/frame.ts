import { mountTodo } from './html-panel'
import './protocol'
const app = mountTodo(document.getElementById('todo')!, {
  storage: orca.storage,
  readContext: () => orca.host.call('workspace.readContext'),
  resolveScope: () => orca.plugin.request('scope.resolve'),
  onContext: callback => orca.on('workspace.changed', event => callback(event.context)),
  onStorage: callback => orca.storage.onDidChange(({ key }) => callback(key))
})
window.addEventListener('pagehide', () => app.dispose(), { once: true })
