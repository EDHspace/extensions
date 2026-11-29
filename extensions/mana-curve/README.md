# Mana curve & draw calculator

Read-only extension using `@edhspace/api` and `@edhspace/ui`.
Requests one deck read and permission-gated native card inspection; never saves
or changes the deck.

SDK 0.3.0 requests a desktop sidebar with `defaultWidth: 360` in `package.json`.
On a supporting host, drag its divider to resize; on phones, choose it in **Active tool**.
The mock workbench previews the component, not the site's responsive layout.

The curve counts quantities and excludes commanders/land fronts. Draw probability
uses sampling without replacement and no mulligans. The default model counts the
library and its land-front cards, excluding commanders; controls can adjust the
model independently. Invalid inputs remove the result and explain the problem.

From the community monorepo root run `npm run build`, then
`npm run dev -- extensions/mana-curve`. The mock workbench needs no login.
In EDHspace open Workspace > Extensions with an owned deck and approve access.

To test your local changes inside the hosted site without private-source access:

```sh
npm run build:sideload -- extensions/mana-curve
```

Open a disposable test deck you own in EDHspace, then Workspace > Extensions > Test an extension.
In the dialog, choose or drop `extensions/mana-curve/dist/sideload.edhspace-extension.json`
and approve its permissions. Rebuild and reopen Manage test extension to upload
your changes. The build is temporary and runs in a sandboxed panel; it is not
added to the reviewed catalog. See the [sideloading guide](../../README.md#test-inside-edhspace).
