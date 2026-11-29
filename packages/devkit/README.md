# @edhspace/devkit

Local CLI for reviewed EDHspace extensions. Requires Node 22.12+.

```sh
edhspace check extensions/my-extension
edhspace build extensions/my-extension
edhspace dev extensions/my-extension
edhspace sideload extensions/my-extension
edhspace check-all extensions
edhspace build-all extensions
edhspace inspect-dependency node_modules/<package>
```

Check validates package manifests, strict TypeScript and dependency/import policy.
Build additionally rejects escaped/symlinked imports, emits externalized ESM and
declarations, enforces 256 KiB per artifact, and records hashes in `dist/build.json`.
All commands fail explicitly on policy violations. They do not publish or install.
Third-party libraries require reviewed exact versions, matching registry lock
integrity and installed file hashes, transitive approval, and retained licenses.
The inspection command reads files without executing or approving the package.
See [dependency review](../../DEPENDENCIES.md).

Dev bundles a native React workbench at `127.0.0.1:5186` with synthetic deck data,
mock inspection and a light/dark switch. It has no account connection or production
storage. API requests use the host's consent dialog before any outgoing data is
sent. Unsupported capabilities reject. Stop with Ctrl+C; generated workbench
assets stay in `.local/dev`, separate from distributable `dist`.

Sideload builds `dist/sideload.edhspace-extension.json` for the site's development
upload. From the public repository root, use
`npm run build:sideload -- extensions/my-extension`.
Each declared panel includes its own React/API/UI runtime, styles, and inlined
assets; no private site packages or local server are needed. Source, manifest,
dependency, and import checks still apply. Native `build` outputs remain unchanged.
The bootstrap renders mana/rules symbols as text tokens so shared UI does not
request external images from the sandbox.
Choose or drop the file through Workspace > Extensions > Test an extension using an
ordinary EDHspace account and a disposable owned test deck. Rebuild and reopen
Manage test extension to upload your changes or remove the build.

Sideload bundles are unreviewed code. The host must render them only in an opaque
sandboxed iframe and keep grants, host actions, and network approvals outside it.
Do not import or execute an uploaded bundle in the application context.

The policy catches common violations, not malicious JavaScript in general.
Contributions require source/artifact review before native application inclusion.
See the [API reference](../../API.md) and [contribution guide](../../CONTRIBUTING.md).
