# Workspace Todo

A compact, Orca-themed right-sidebar todo list for **Orca 1.4.309+**. No build step or runtime npm dependencies.

## Everyday use

- Open the **checkmark** sidebar tab. The workspace name shows the current scope; the info button reveals its ID.
- Type a task and click **Add**, or Tab to Add and press Space/Enter. Enter in the text area adds a newline, avoiding IME submit shortcuts.
- Each item keeps its checkbox, text and edit/delete controls together. Delete requires **Confirm delete**; **Keep task** cancels.
- Drag the dotted handle above/below another task. A blue insertion line shows the destination. Only the handle starts dragging, not checkboxes, text or action buttons.
- Focus a handle and press **↑ / ↓** to reorder by keyboard. Workspace changes cancel a drag. Completion does not change order; new tasks append at the end.
- The badge counts unfinished tasks. Text wraps, limited to 1,000 characters. Lists show 30 at a time; **Show 30 more** lets you reorder across a longer list.
- Order and tasks persist across conversations and panel reopening in the same workspace. Different IDs stay isolated even with identical names or paths. Missing identity disables writes.
- Changes display after storage confirms them. Keep the panel open during **Saving…**. Unsaved drafts clear on workspace changes/closure. Errors block edits until **Retry reading** succeeds; failed saves keep drafts in that open panel.

## 0.2.0: drag ordering

Moves append relative-position operations rather than overwriting the entire list, preserving unrelated concurrent additions. Existing records are not rewritten. Older versions cannot read move records, so do not downgrade after reordering.

Orca 1.4.309 TSX components do not expose drag/drop events. This version uses an HTML panel with standard controls and Orca theme tokens. The existing on-demand identity bridge and two capabilities are unchanged. No third-party runtime UI library or external resource is loaded.

## Identity bridge (since 0.1.1)

Orca 1.4.309 strips path-bearing IDs from sandboxed panels. Folder-project instances can show their name but lack an ID even though their complete internal IDs distinguish instances at the same path.

An on-demand **trusted-worker** reads current context and workspace inventory. It requires one exact match for the complete ID (including instance suffix), a known host and an untruncated inventory, then rechecks focus. It returns a SHA-256 opaque scope derived from host plus full ID, not the path. Names, paths alone and terminal IDs are never fallback keys. Ambiguity or failure visibly blocks writes.

Existing `identity:` Git and `folder:` keys retain their data. Bridged keys survive conversations, restarts and display-name changes, not necessarily path/host relocation. Future Orca changes to canonical IDs may need explicit migration; this plugin never guesses or silently merges scopes.

## Local trial

Run in a clone of this repository:

```sh
orca plugin validate . --json
orca plugin inspect . --json
orca plugin dev watch . --check --json
```

Review **trusted-worker** (Node with your user account's access) and the permissions below. Only if you want to grant them, run the approval command printed by Orca. Upgrading from 0.1.0 needs renewed approval for Node execution. If plugins are off, enable them yourself in Settings → Plugins. Open the checkmark tab, or run `orca plugin open local.workspace-todo --panel todo --json`. Ctrl+C stops the watch and unloads its development folder. No npm install/build is required to use the plugin. Nothing auto-installs, grants consent or changes global settings.

## Tests (no plugin activation)

```sh
orca plugin types . --json
npm ci --ignore-scripts
npm run typecheck
orca plugin test . --json
orca plugin check . --json
orca plugin validate . --json
```

Fixtures are synthetic. Unit tests cover CRUD/restoration, isolation, late reads/writes, errors, ordering, concurrent additions and the identity bridge. A headless Chromium test exercises the actual HTML panel: pointer drag/drop, keyboard sorting, order/completion after reload, scope changes, stale bridge replies, cancelled cross-workspace dragging, edit/delete confirmation and narrow layouts.

The browser test defaults to installed Windows Edge. Elsewhere set `BROWSER_EXECUTABLE` to a Chromium binary. It creates an isolated browser and temporary localhost server, never targets an existing user window. Run it alone with `node --test tests/browser.test.mjs`.

Synthetic screenshots go to ignored `.orca/drag-dark-280.png` and `.orca/drag-light-420.png`. Plugin check validates this HTML plugin but does not render a components tree; browser tests supply interaction/render coverage. Real Orca embedding and physical IME behavior are separate from headless verification.

## Permissions and data

Only `workspace:read` (context/inventory/change events) and `storage:own` (plugin JSON store) are requested. **trusted-worker** is trusted Node code, not constrained by the panel sandbox. This worker registers one request handler and calls only workspace-read APIs: no timers, event subscriptions, filesystem, network or terminal operations. Orca owns its on-demand lifetime. No AI, global task integration, external service or status-bar item.

Data is local to this plugin identity and Orca host/profile, not in Git or synchronized across machines. Git-installed and `local` development identities have different stores. Names/conversations are not storage keys. New workspace IDs do not inherit another list.

Schema v1 appends add/edit/check/delete/move records under unique `todo.v1.<encoded-workspace-id>.<operation-id>` keys. Generation guards reject stale reads; subscriptions refresh late arrivals; cached immutable records avoid rereading history on each edit. Failed/corrupt reads never become writable empty lists.

**Deletion is not secure erasure:** previous text and tombstones remain in append-only history, which grows with use. No compaction, export or migration UI is included. Concurrent changes resolve deterministically by operation order; delete tombstones win. This is a personal sidebar list, not a multi-user transactional database. Do not store secrets in tasks.
