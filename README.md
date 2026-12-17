# Workspace Todo

A small, native right-sidebar todo list for **Orca 1.4.309+**. Version 0.1.1 uses native TSX components and an on-demand identity bridge, with no build step.

## 0.1.1: folder-project instance fix

Orca 1.4.309 strips path-bearing workspace IDs from sandboxed panels. Folder-project instances can therefore show their name but have no ID, even though their full internal IDs distinguish instances at the same path. This version resolves those IDs through an on-demand **trusted-worker** bridge. It is an execution-profile change from 0.1.0, requiring renewed approval, not just a cosmetic update. The bridge registers one request handler; it has no event subscriptions, timers, background jobs, filesystem, network or terminal operations.

When the panel receives no ID, the bridge reads current context and workspace inventory, matches the **exact complete ID including its instance suffix**, requires one unambiguous row with a known host and an untruncated inventory, and rechecks focus. It returns a SHA-256 opaque scope derived from host plus full ID, never the path. Failure is visible and editing stays disabled. No names, paths alone or terminal IDs are used as fallback keys.

Existing `identity:` Git IDs and `folder:` IDs retain their storage keys and data. Bridged IDs are stable across conversations, panel restarts and display-name changes, but not guaranteed across path/host relocation. A future Orca update that changes raw IDs to canonical identity IDs may require an explicit migration; this version does not guess or silently merge old scopes.

## Everyday use

- Open the **checkmark** tab in the right sidebar. The workspace name shows the current scope; the info button reveals its ID when needed.
- Each task has its own compact row: checkbox and wrapping text on the left, edit/delete buttons together on the right. Editing and delete confirmation expand within that same task.
- Type a task, then click **Add** (or Tab to the button and press Space/Enter). Enter in the text area adds a newline, not a task, so composition is not used as a submit shortcut.
- Check/uncheck a task, use its pencil to edit, or its trash button to request deletion. Deletion requires **Confirm delete**; **Keep task** cancels.
- The badge counts unfinished tasks. Completed tasks remain in place. Long lists show 30 at a time; long text wraps in native controls. Text is limited to 1,000 characters.
- Switch conversations within a workspace to keep the same list. Different workspace IDs always have different lists, even with identical names. Without an ID, editing is disabled.
- Changes show only after storage confirms them. Keep the panel open while **Saving…** is shown. Unsaved input/edit drafts are cleared on workspace switches and panel closure. A storage error blocks further edits until **Retry reading** succeeds; a failed save keeps the draft while that panel remains open.

## Local trial

Clone this repository and run these commands in its folder (`orca` means your installed Orca CLI):

```sh
orca plugin validate . --json
orca plugin inspect . --json
orca plugin dev watch . --check --json
```

The last command requests permission to load code. Review **trusted-worker** (Node execution, a larger trust boundary than sandboxed-ui) and the two permissions below; only if you want to grant them, run the exact approval command printed by Orca. An existing 0.1.0 development load needs renewed approval too. If plugins are off, enable them yourself in Settings → Plugins. Then use `orca plugin open local.workspace-todo --panel todo --json` or the checkmark sidebar tab. Stop the watch with Ctrl+C to unload the development folder. No build or npm installation is needed to use the plugin.

This repository does **not** auto-install, enable plugins, grant consent, change settings, or publish a marketplace entry.

## Tests (no plugin activation)

```sh
orca plugin types . --json
npm ci --ignore-scripts
npm run typecheck
orca plugin test . --json
orca plugin check . --json
orca plugin validate . --json
```

All fixtures are synthetic. Tests cover CRUD, completion restoration, same-name and prefix-like IDs, absent IDs, duplicate events, fast workspace changes, stale reads, overlapping saves from closed/reopened panels, errors, deletion confirmation and theme events. Bridge tests cover same-path instances, host separation, rename stability, legacy IDs, ambiguous/incomplete inventories, changing focus, worker registration and redacted panel events. Check scenarios include resolved folder instances and rejected ambiguous instances. They use a mock host, never real todo storage.

For a native preview **while Orca is already hidden/minimized**, run:

```sh
orca plugin shot . --scenario dark --width 300 --out .orca/preview-dark.png --json
orca plugin shot . --scenario light --width 360 --out .orca/preview-light.png --json
```

These scenario previews neither load the plugin nor open its sidebar. They refuse to run against a visible Orca window. In v0.1.0 development, offline tests and render-tree checks passed; screenshots and real desktop/IME/focus behavior were not verified because the existing Orca window was visible and was left untouched.

## Permissions and data

Only `workspace:read` (current context, inventory and change events) and `storage:own` (the plugin's own JSON store) are requested. The execution profile is **trusted-worker**, so the worker is trusted Node code, not constrained by the panel sandbox. This implementation uses only the two read-only workspace APIs for its bridge; it does not access the filesystem, network, terminals, external services, AI, global tasks or status bar. Orca starts it on demand for identity resolution and owns its lifetime. Native controls follow Orca's light/dark theme and keyboard behavior.

Data is local to this plugin identity and Orca host/profile, not stored in the Git repository and not synchronized to another machine. A Git-installed plugin and the `local` development plugin have different identities/storage. Workspace names and conversation IDs are not storage keys. Do not expect a new workspace ID to inherit an old list.

Storage schema v1 records each add/edit/check/delete under an immutable, unique `todo.v1.<encoded-workspace-id>.<operation-id>` key. Replaying records prevents whole-list stale overwrites; generation checks reject obsolete reads, and subscriptions refresh the active list when records arrive. Cached immutable records avoid rereading all history on every edit. A failed or malformed read never becomes an empty writable list.

**Deletion removes a task from the UI, not securely from storage:** earlier text and deletion records remain in the append-only history. No compaction, export or migration UI is included in this first version; history grows with use. This is a personal sidebar list, not a transactional multi-user database: simultaneous edits of the same task resolve deterministically by operation order; deletes win. Do not put secrets in tasks.
