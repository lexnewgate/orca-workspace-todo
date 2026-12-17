import { atom, read, set, host, on, storage, plugin, Box, Row, Stack, Heading, Text, Badge, Textarea, Button, IconButton, Checkbox, EmptyState, Callout, Spinner, Separator } from 'orca'
import './protocol'
import type { Context } from './model'
import type { PanelContext } from 'orca'
import { TodoController, MAX_TEXT } from './model'
import type { View } from './model'

const state = atom<View>({ id: null, name: '', todos: [], loading: true, saving: false, error: '', clock: 0 })
const draft = atom('')
const editing = atom<string | null>(null)
const editText = atom('')
const deleting = atom<string | null>(null)
const page = atom(1)
const resolving = atom(false)
const showScope = atom(false)
let controller: TodoController
let retryScope: () => Promise<void>

export function setup(ctx: PanelContext) {
  const instance = new TodoController(storage, v => {
    if (read(state).id !== v.id) { set(draft, ''); set(editing, null); set(deleting, null); set(page, 1); set(showScope, false) }
    set(state, v)
  })
  controller = instance
  let eventSeen = false
  let generation = 0
  async function accept(context: Context) {
    const token = ++generation
    if (context && !context.workspaceId) {
      set(resolving, true)
      try {
        const result = await plugin.request('scope.resolve', undefined, { signal: ctx.signal })
        if (ctx.signal.aborted || token !== generation) return
        await instance.context(result.context)
        if (token === generation && result.error) set(state, { ...read(state), error: result.error })
      } catch {
        if (ctx.signal.aborted || token !== generation) return
        await instance.context({ displayName: context.displayName })
        set(state, { ...read(state), error: 'Workspace identity bridge unavailable. Review plugin approval or retry.' })
      } finally {
        if (!ctx.signal.aborted && token === generation) set(resolving, false)
      }
    } else {
      set(resolving, false)
      await instance.context(context)
    }
  }
  retryScope = async () => {
    const before = generation
    set(resolving, true)
    try { const context = await host.call('workspace.readContext'); if (!ctx.signal.aborted && before === generation) await accept(context) }
    catch { if (!ctx.signal.aborted && before === generation) { set(resolving, false); set(state, { ...read(state), loading: false, error: 'Could not read workspace context. Retry.' }) } }
  }
  ctx.subscriptions.push(on('workspace.changed', e => { eventSeen = true; return accept(e.context) }))
  // Subscribe first. A late initial query must not replace a newer event.
  void host.call('workspace.readContext').then(c => { if (!eventSeen && !ctx.signal.aborted) return accept(c) }).catch(() => {
    if (!eventSeen && !ctx.signal.aborted) set(state, { ...read(state), loading: false, error: 'Could not read workspace context. Reopen the panel to retry.' })
  })
  ctx.subscriptions.push(storage.onDidChange(({ key }) => { void instance.changed(key) }))
  return () => { generation++; instance.dispose() }
}

export default function Panel() {
  const v = read(state), text = read(draft), edit = read(editing), remove = read(deleting)
  const checking = read(resolving)
  const disabled = checking || !v.id || v.loading || v.saving || !!v.error
  const visible = checking ? [] : v.todos.slice(0, read(page) * 30)
  return <Box padding="sm" gap="sm" minWidth={0}>
    <Row justify="between" wrap><Heading level={2}>Todo</Heading><Badge tone="accent">{v.todos.filter(t => !t.done).length} open</Badge></Row>
    <Stack gap="xs">
      <Row gap="xs" justify="between">
        <Box grow minWidth={0}><Text size="xs" muted truncate>{checking ? 'Checking workspace…' : (v.name || 'No workspace')}</Text></Box>
        {!checking && v.id && <IconButton icon="info" label="Workspace details" tooltip="Show or hide workspace identity" size="sm" variant="ghost" onPress={() => set(showScope, !read(showScope))} />}
      </Row>
      {!checking && v.id && read(showScope) && <Text size="xs" muted>Workspace ID: {v.id}</Text>}
    </Stack>
    {!checking && v.error && <Callout tone="danger" title="Todo unavailable"><Text>{v.error}</Text><Button size="sm" onPress={() => v.id ? controller.load() : retryScope()}>Retry reading</Button></Callout>}
    {!checking && !v.id && !v.loading && !v.error && <EmptyState icon="folder" title={v.name ? 'Workspace identity unavailable' : 'Select a workspace'} description="A workspace ID is required. No shared or name-based list is created." />}
    {checking && <Spinner label="Resolving workspace identity" />}
    {v.loading && <Spinner label="Loading todos" />}
    <Textarea label="New task" placeholder="What needs doing?" rows={2} value={text} maxLength={MAX_TEXT} disabled={disabled} onChange={s => set(draft, s)} />
    <Row justify="between" wrap><Text muted size="xs">Enter adds a line · Tab to Add</Text><Button icon="add" size="sm" disabled={disabled || !text.trim()} onPress={async () => {
      const id = v.id
      if (await controller.mutate('add', undefined, text) && read(state).id === id && read(draft) === text) set(draft, '')
    }}>Add</Button></Row>
    {v.saving && <Text size="xs" muted>Saving… Keep this panel open until confirmed.</Text>}
    <Separator />
    {!checking && v.id && !v.loading && !v.error && v.todos.length === 0 && <EmptyState icon="check" title="A clear workspace" description="Add your first task above. This list stays with this workspace, across conversations." />}
    <Stack gap="xs">{visible.map(t => <Box key={t.id} gap="xs" padding="xs" border radius="sm" minWidth={0}>
      <Box direction="row" gap="xs" align="start" wrap={false}>
        <Box grow minWidth={0} paddingY="xs">
          <Checkbox label={t.text.length > 200 ? t.text.slice(0, 200) + '…' : t.text} checked={t.done} disabled={disabled} onChange={done => controller.mutate('done', t.id, done)} />
          {t.text.length > 200 && <Text size="sm" muted={t.done}>{t.text.slice(200)}</Text>}
        </Box>
        <Box direction="row" gap="none" shrink={false} width={64}>
          <IconButton icon="edit" label={`Edit ${t.text.slice(0, 80)}`} tooltip="Edit task" size="sm" variant="ghost" disabled={disabled || edit === t.id} onPress={() => { set(editing, t.id); set(editText, t.text); set(deleting, null) }} />
          <IconButton icon="delete" label={`Delete ${t.text.slice(0, 80)}`} tooltip="Delete task" size="sm" variant="ghost" disabled={disabled} onPress={() => { set(deleting, t.id); set(editing, null) }} />
        </Box>
      </Box>
      {edit === t.id ? <Stack gap="xs">
        <Textarea label="Edit task" value={read(editText)} rows={3} maxLength={MAX_TEXT} disabled={disabled} onChange={s => set(editText, s)} />
        <Row gap="xs" wrap><Button size="sm" disabled={disabled || !read(editText).trim()} onPress={async () => { const id = v.id; if (await controller.mutate('edit', t.id, read(editText)) && read(state).id === id) set(editing, null) }}>Save</Button><Button size="sm" variant="ghost" onPress={() => set(editing, null)}>Cancel edit</Button></Row>
      </Stack> : null}
      {remove === t.id && <Callout tone="warning" title="Delete this task?">
        <Text size="sm">This cannot be undone.</Text><Row gap="xs" wrap><Button tone="danger" size="sm" disabled={disabled} onPress={async () => { const id = v.id; if (await controller.mutate('delete', t.id) && read(state).id === id) set(deleting, null) }}>Confirm delete</Button><Button size="sm" variant="ghost" onPress={() => set(deleting, null)}>Keep task</Button></Row>
      </Callout>}
    </Box>)}</Stack>
    {!checking && visible.length < v.todos.length && <Button variant="ghost" size="sm" onPress={() => set(page, read(page) + 1)}>Show 30 more</Button>}
  </Box>
}
