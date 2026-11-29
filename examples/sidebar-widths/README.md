# Sidebar width examples

Three panels in one disposable bundle: host default (no hint), compact (240px),
and wide (520px). Each has a counter and note field to test state retention.
The package is private, outside the release workspaces, and requests no permissions.

From the repository root:

```sh
npm ci
npm run build:sidebar-examples
```

On a host supporting SDK 0.3.0 sidebar sizing, open an owned disposable deck,
then **Workspace → Extensions → Test an extension**. Upload or drop
`examples/sidebar-widths/dist/sideload.edhspace-extension.json`. Open each panel
from the dialog and approve SDK access for each panel. On desktop, use **Sidebar tool** to switch
examples and drag or keyboard-resize the divider. Enter restores the default.

On phones, choose a panel in **Active tool**. Its desktop width hint is ignored.
Increase a counter and enter a note, then change viewport size and switch tools:
the values should remain. Uploads are discarded on refresh or sign-out.
