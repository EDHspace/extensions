# Extension API reference

Use this reference for manifest fields, SDK permissions, host integration,
and shared UI behavior. Start with the [README](README.md) to create and run
your first extension.

## Extension manifest

Each extension is an ordinary ESM npm package. The executable specification is
[`extensionPackageSchema`](packages/api/src/manifest.ts); SDK request/result
schemas live in [`contracts.ts`](packages/api/src/contracts.ts).

```json
{
    "name": "@edhspace-extension/mana-curve",
    "version": "0.4.0",
    "type": "module",
    "publishConfig": {
        "access": "public",
        "registry": "https://registry.npmjs.org/"
    },
    "title": "Mana curve & draw calculator",
    "description": "Inspect a curve and calculate draw probabilities.",
    "author": "EDHspace",
    "icon": "assets/icon.svg",
    "apiVersion": 1,
    "permissions": ["deck.read", "cards.inspect"],
    "panels": [
        {
            "id": "mana-curve",
            "title": "Mana curve & draw calculator",
            "entry": "src/index.tsx",
            "location": "workspace"
        }
    ],
    "commands": [],
    "preferences": [
        { "id": "show-cards", "title": "Show card list", "type": "boolean", "default": true }
    ],
    "exports": {
        ".": { "types": "./dist/index.d.ts", "import": "./dist/mana-curve.js" },
        "./package.json": "./package.json"
    },
    "peerDependencies": {
        "@edhspace/api": "^0.4.0",
        "@edhspace/ui": "^0.4.0",
        "react": "^19.0.0"
    }
}
```

Use relative icon/source paths confined to the extension directory. Panels have
unique IDs, titles, TSX entries and preferred `workspace`/`sidebar` locations.
Commands have unique IDs, titles and TS entries, bundled as `command-<id>.js`.
Preferences support text, boolean, finite number and select values; select
defaults must name a declared option. Npm fields such as scripts, files and
license remain ordinary metadata. See the reference package for a complete
buildable manifest.

## Panel placement and sizing

SDK 0.3.0 adds an optional `defaultWidth` hint to panel declarations.
`location` defaults to `"workspace"`; `"sidebar"` requests a companion column
on desktop and a full-width tool view on phones:

```json
{
    "id": "card-thesaurus",
    "title": "Card thesaurus",
    "entry": "src/index.tsx",
    "location": "sidebar",
    "defaultWidth": 360
}
```

This is one entry in the manifest's `panels` array, not a complete package.

`defaultWidth` is an integer in **CSS pixels**, from **160 to 1200**. It is a
starting preference, not a guaranteed width or an extension-enforced minimum.
Without a hint, EDHspace starts at 20rem (320px with its default text size).
The supporting EDHspace host clamps it to available desktop space, reserves
room for the main view, and lets the user drag the divider or use Left/Right
arrow keys. Shift changes width in larger steps; Home/End reach the limits;
Enter or double-click restores the extension's default.

User choices override the hint per tool. Reviewed tools retain that choice in
the saved workspace; uploaded tools retain it only during the current workspace
session. Older declarations without the hint continue to work.

At phone widths (currently 760px or less), **there is no companion column or
resize handle**. Choose the extension in **Active tool** to use the available
content width. The desktop hint is ignored; returning to desktop restores the
desktop sizing preference without restarting the extension.

`"workspace"` panels still use Dockview: users arrange tabs into split groups
and resize them there. `defaultWidth` does not control Dockview group sizes.
The tool's **... → Move to workbench / Move to sidebar** menu changes placement.
`api.workspace.openPanel(panelId, location)` accepts no runtime sizing options;
it focuses an existing same-deck panel rather than moving or resizing it.

`width`, `minWidth`, `maxWidth`, and percentages are not supported panel fields
and fail strict validation. Extensions receive neither the Dockview API nor
parent-layout access. Keep content responsive; iframe CSS cannot widen its host.

**Compatibility:** SDK 0.2.0 does not accept `defaultWidth`, and older hosts may
reject bundles containing it. Use SDK 0.3.0 and a host with sidebar sizing
support. The mana-curve calculator requests a workspace tab without a width hint.

For side-by-side tests of host defaults, compact and wide hints, build the
[sidebar width examples](examples/sidebar-widths/README.md).

## Validation and builds

The CLI validates manifests and strict TypeScript, rejects private/undeclared
imports, nonliteral dynamic imports, direct browser globals, escaping paths and
symlinks, and bundles reviewed code using esbuild. React/API/UI imports remain
external in the ESM artifact. It emits declarations and `dist/build.json` with
artifact byte counts, SHA-256 hashes, API version and normalized manifest.
Each ordinary emitted file must fit 256 KiB. Retain all generated assets and shared chunks.
Hashes identify build outputs; they are not signatures or automatic trust.

`edhspace check <directory>`, `edhspace build <directory>`, and
`edhspace dev <directory>` serve individual contributors. `check-all` and
`build-all` cover every contribution directory. The manually triggered validation
workflow and relevant PR checks install without lifecycle scripts, then build,
typecheck, test and check policy using read-only permissions and no publication.
PR release checks also pack packages and dry-run unpublished versions; live npm
publishing is a separate `main`-only job described in
[release instructions](RELEASING.md).
Review changes to policy,
official packages, dependencies and the static catalog separately from extension
feature code.

## Host integration

### Development sideloads

`@edhspace/api/sideload` defines the versioned development-bundle format and
iframe bridge. `edhspace sideload <directory>` emits a JSON bundle containing a
normalized manifest and self-contained JavaScript/CSS for every declared panel.
The host must size-limit uploads to `maxSideloadBytes` before parsing, validate
`sideloadBundleSchema`, and treat all uploaded code as unreviewed.

Render `createSideloadDocument(panel)` only in an iframe with
`sandbox="allow-scripts"` and no `allow-same-origin`, popups, forms, downloads, or
top-navigation permissions. The document's opaque origin separates code from
site DOM, cookies, and storage. Its CSP restricts external subresources and
network APIs; do not claim that this completely prevents browser navigation
or other data-exfiltration channels. Contributors should use disposable decks.
Never execute uploaded JavaScript in the host context.

Images may load from HTTPS URLs, including Scryfall card art and mana symbols,
as well as bundled `data:` and `blob:` URLs. Image requests omit the referrer
and do not use the SDK's API-request consent flow. Image hosts receive the
requested URL and the user's IP address, so never put deck data or secrets in
image URLs. Direct `fetch`/XHR, remote scripts, and nested frames remain blocked;
use `api.network.request` for declared, user-approved API calls.

The frame announces `sideloadReadySchema` through `window.postMessage`.
Match `event.source` to the intended iframe's `contentWindow` and check the
declared panel ID; an opaque `"null"` origin is not authentication. The host
transfers a fresh `MessageChannel` port with `sideloadInitSchema`, including a
fresh capability session, explicitly granted permissions, revision, and theme.
The frame accepts initialization only from its parent and uses
`createSideloadConnection` to adapt the port to the existing capability client.

Existing request/response envelopes travel over that private port. Route calls
through `ExtensionSession`, never directly to privileged handlers. Send
`sideloadStateSchema` updates on theme and resource revision/selection changes.
For an exact palette match, the parent can also post
`{ type: "edhspace-sideload:palette", colors, font, size }` to the frame at setup
and on changes. `colors` contains the five resolved CSS color strings for
`--set-panel`, `--set-text`, `--set-muted`, `--set-accent`, `--set-border`, in
that order; `font` is the font family and `size` the root font size (e.g. `"16px"`).
Send `sideloadRevokeSchema` and close the port on unload, replacement, revocation,
or resource/account changes; do not restore grants or uploaded code automatically.
Keep host consent dialogs and native previews outside the frame.
`sideloadErrorSchema` reports bounded panel failures without granting capabilities.
React hooks and extension components are unchanged.

Host integrations use asynchronous calls with typed request/response envelopes:

```ts
export type ExtensionInvoker = (request: ExtensionRequest) => Promise<ExtensionResponse>;

export type ExtensionArguments = {
    [K in ExtensionMethod]: Extract<ExtensionRequest, { method: K }>["params"];
};

export type ExtensionHandlers = {
    [K in ExtensionMethod]: (
        args: ExtensionArguments[K],
        signal: AbortSignal
    ) => Promise<ExtensionResults[K]>;
};
```

Requests and results are inferred from strict runtime schemas. Envelopes
carry protocol, API version, session UUID and request UUID. Each method selects
its own parameter/result schema and required permission.

The host creates `ExtensionSession(manifest, sessionId, approved, isCurrent,
handlers)`, then `createExtensionClient(request => session.execute(request), ...)`
and renders `ExtensionProvider`. Third-party components receive the client, never
the broker, handlers, workspace object, router, query cache, account token or
Dockview API.

Manifest permissions are requests, not grants. The consent shell belongs to the
host and scopes each client to one owned deck/version and account generation.
Reading a deck returns only its ID, name, format, revision and bounded card DTOs
with IDs, names, quantities, optional mana values/costs/type lines and commander
flags. Private notes, credentials and internal stores are absent. Requests cannot
choose another deck ID.

The broker checks grant/session/resource before and after asynchronous work,
validates all results, rejects replay and caps 8 KiB requests, 256 KiB responses,
four concurrent calls, 30 received calls/minute and 256 remembered IDs per session.
Revocation aborts host operations, rejects pending client calls and unmounts the
contribution. Deck/account changes and workspace restoration never restore grants.
Client timeouts stop waiting, not an already-started host operation. Do not
automatically retry an operation that may already have completed.

## Host capabilities

### Declaring and approving permissions

The table lists **all 12 permission strings** recognized by SDK 0.3.0. Use the
exact permission names in the manifest's `permissions` array, not the SDK method
names: for example, `workspace.open`, not `workspace.openPanel`.
The source of truth is [`permissionSchema` and `methodPermissions`](packages/api/src/contracts.ts).

A declaration requests access; it does not grant it. Uploading a bundle grants
nothing. The user chooses supported permissions in **Approve and open**, and
`api.permissions` contains the grants for that client. Request only what the
feature needs. `selection.read` does not require declaring `deck.read` unless
the extension also needs the full deck, and pure calculations need no grants.

| Permission | SDK methods/hooks | What access means | Current EDHspace support |
| ---------- | ----------------- | ----------------- | ------------------------ |
| `deck.read` | `api.deck.read()`, `useActiveDeck()` | Read the approved deck's ID, name, format, revision and bounded card DTOs; no private notes or credentials | Yes; one approved owned deck/version, not arbitrary decks |
| `selection.read` | `api.selection.read()`, `useSelectedCards()` | Read selected workspace card objects that belong to the approved deck | Yes; context selection, **not** the currently viewed gallery card; see below |
| `deck.propose` | `api.deck.propose()`, `addCard()`, `removeCard()`, `applyTags()` | Submit a revision-checked deck-change proposal; only an `applied` receipt means saved | **Unavailable**; declaring it does not enable editing |
| `cards.inspect` | `api.cards.inspect(cardId)`, host-integrated card previews | Open native card details/inspection for an approved-deck card ID | Yes; deck membership is checked; not a card-navigation subscription |
| `cards.search` | `api.cards.search()`, `api.cards.getByName()` | Search or look up card DTOs through the host | **Unavailable**; external lookup instead requires a declared API and `network.request` |
| `workspace.open` | `api.workspace.openPanel(panelId, location?)` | Open/focus this extension's own declared panel in the workbench or sidebar | Yes; no arbitrary routes/components, other extensions, or width control |
| `notifications.show` | `api.notifications.show(message, kind?)` | Display a native info, success or error notice | Yes |
| `storage.read` | `api.storage.get(key)` | Read extension-scoped persisted JSON | **Unavailable**; no persistent extension storage |
| `storage.write` | `api.storage.set(key, value)` | Save extension-scoped JSON | **Unavailable**; do not substitute browser storage |
| `preferences.read` | `api.preferences.get()` | Read declared preference values | Yes, **manifest defaults only**, not user-saved settings |
| `preferences.write` | `api.preferences.set(key, value)` | Save a declared preference | **Unavailable**; preferences are read-only |
| `network.request` | `api.network.request({ endpoint, ... })` | Request JSON from declared HTTPS APIs | Yes; capability grant **plus** host request consent, with browser CORS; see [external requests](#external-requests) |

The SDK surface is broader than the site's current adapter. Unsupported
permissions are disabled in native consent. A call without its grant rejects
with `denied`; a granted method without a host handler rejects with `unavailable`.
Handle those errors visibly instead of assuming that a declared permission
means the host implements the method. Grants end on revocation or scope/account
changes; do not retain a usable client afterward.

Command declarations can be built, but command execution is unavailable.
The local workbench uses synthetic deck data, mock inspection, preference defaults,
and an empty selection (`[]`); it does not reproduce the site's selection UI.
It provides the same API-request approval dialog, without accounts or persistence.

### What counts as a selected card?

`selection.read` reads the selection in the extension panel's resolved
**workspace context**. EDHspace keeps card objects from that selection, matches
their names against the approved deck, and returns the matching deck card DTOs.
Cards outside that deck and non-card objects are omitted. Returned IDs and
quantities come from the approved deck, not the selected printing or the number
of selected copies. No selection means an empty array, not a fallback card.

The workspace **Tags** tool's card checkboxes currently publish shared card
selection. A sideload following shared deck context can read that selection.
Independent/pinned deck-only bindings do not carry shared selection and can
therefore return `[]` even when another tool has checked cards.

**Hovering a card, opening its gallery, or navigating the gallery's previous/next
arrows does not currently publish that card as workspace selection.** A text
field or selected item inside the extension is also not host selection.
`useSelectedCards()` refreshes when the host supplies a revision/selection change;
it does not turn gallery navigation into a selection event. The SDK has no
current-inspected-card getter, selection setter, or gallery-navigation subscription.
`cards.inspect` opens details; it does not provide those missing events.

For a card-thesaurus tool, use an extension-owned picker populated through
`deck.read`, or react to actual shared selections through `useSelectedCards()`.
Automatically following the card currently shown in another native gallery
would require a new host integration/API, rather than an extra permission in
today's manifest.

## External requests

Declare `network.request` and a nonempty `network` array together. Each endpoint
has a unique `id`, explanatory `title`, public HTTPS base `url` ending in `/`,
and allowed `methods` (`GET` and/or `POST`). No URL credentials, query/fragment,
IP literals, local names, or nonstandard ports. Up to eight endpoints are allowed.

`api.network.request({ endpoint, path?, method?, query?, body? })` returns
`{ status, data }` for a successful JSON response. Method defaults to GET;
query values are strings and POST may carry JSON. Paths cannot escape the base.
Arbitrary URLs, headers, cookies, redirect options, and GET bodies are rejected.
Validate the returned JSON against the provider's contract.

Hosts install `createNetworkHandler(manifest, { approve })` as the
`"network.request"` handler. `approve(request, signal)` must use host-controlled
UI and return a boolean. `NetworkApprovalQueue` provides stable snapshots,
subscription, FIFO prompts, `answer(id, allowed, remember?)`, and `dispose()`.
Render `ApiRequestDialog` for the first snapshot entry. Each queue belongs to
one capability session; dispose it when revoking or changing that session.
The extension receives neither the queue nor the approval callback.

Install/open-time network grants enable the capability but do not approve data
transfer. The dialog discloses the full destination, query and JSON body.
Remembered GET consent is scoped to that API base URL and session; POST always
prompts. Concurrent queued calls still require their own decision. Revocation
and approval timeout remove pending prompts and abort outstanding requests.

The default transport is browser-only: omitted credentials, no referrer,
no redirects, and no request cache. Services must allow CORS. Limits are
8 KiB per broker request, 128 KiB raw JSON response, five actual requests per second
per API origin across handlers, 60 seconds for approval, and ten seconds for
network/response reads. The network client waits up to 90 seconds; regular SDK
calls retain their ten-second timeout. Provider HTTP, rate-limit, CORS, parse,
size, cancellation, and timeout failures reject visibly; there are no automatic retries.

For a server host, explicitly supply a trusted `fetch` transport. The default
handler refuses server networking. A server transport must independently enforce
DNS/IP and private-address restrictions, redirects, authentication and provider
limits: the manifest alone is not SSRF protection. Host-managed authentication
and secret-bearing proxies are not provided by this SDK.

## SDK use

This example requires `deck.read`, `selection.read`, and `cards.inspect` in
the extension's manifest:

```tsx
import { useState } from "react";
import { useActiveDeck, useSelectedCards, useExtension } from "@edhspace/api/react";
import { CardList, Notice } from "@edhspace/ui";

export default function SelectedCards() {
    const api = useExtension();
    const active = useActiveDeck();
    const selected = useSelectedCards();
    const [actionError, setActionError] = useState<Error>();
    if (active.error || selected.error || actionError)
        return (
            <Notice error>
                {active.error?.message ?? selected.error?.message ?? actionError?.message}
            </Notice>
        );
    if (active.loading || selected.loading) return <Notice>Loading selection...</Notice>;
    return (
        <CardList
            cards={selected.data ?? []}
            onInspect={(card) => {
                setActionError(undefined);
                void api.cards.inspect(card.id).catch((error: Error) => setActionError(error));
            }}
        />
    );
}
```

Render action errors visibly. Hooks refresh when the host's revision or selection
changes. Call `refresh()` for an explicit re-read.

`workspace.openPanel` never registers arbitrary components or opens arbitrary
routes. Registration is a reviewed manifest/catalog operation; runtime calls can
only open/focus that extension's declared contributions. `cards.inspect` is the
supported detail/gallery request, not direct drawer manipulation.

Mutation receipts use `pending`, `applied`, or `dismissed` status. Only `applied`
means saved; it includes a new revision and undo ID. Deck mutations are unavailable
in the EDHspace adapter listed above.

Pure calculations do not require permissions:

```ts
import { drawProbability, manaCurve } from "@edhspace/api/math";
const chance = drawProbability({
    population: 99,
    successes: 38,
    draws: 7,
    atLeast: 2,
});
const curve = manaCurve(deck.cards);
```

Probability uses a validated finite population without replacement, not an
independent-draw approximation. Curve counts quantities, excludes commanders
and land-front cards, includes spell-front MDFCs and retains unknown mana values.

## UI and working reference

`@edhspace/ui` supplies PanelLayout, CardList, CardPreview, ManaCost, StatBadge,
FilterBar, EmptyState, ActionPanel and DataTable, plus Button, Field, Notice and
the host-controlled ApiRequestDialog.
SDK 0.4.0 adds SearchInput, CardImageGrid, CardImageTile, LabelChip, Tabs and
ColorIdentityPicker. See [component props](packages/ui/README.md#card-discovery-040)
and the [runnable card thesaurus](examples/card-thesaurus/README.md).
Styles are opt-in, namespaced, token-driven and animation-free. Inputs and actions
have 44px targets and visible focus; fields have associated labels and action
toolbars support arrow/Home/End navigation without replacing normal Tab behavior.
Tables retain semantic headers and scroll locally when needed.

The application injects its existing hover anchor/gallery through
`CardPreviewProvider`, enforcing the inspection grant. Outside EDHspace the
default inspection action stays lightweight; it does not copy account/routing
code or ship a second gallery. ThemeProvider supports standalone usage, while
the native host uses live `--set-*` tokens so theme changes need no reopen.

The complete reference lives at
[`extensions/mana-curve/package.json`](extensions/mana-curve/package.json) and
[`extensions/mana-curve/src/index.tsx`](extensions/mana-curve/src/index.tsx).
It reads the approved deck, plots a semantic curve table, validates editable
draw-model fields, reports exact probability, and opens native card previews.
It includes explicit loading/empty/error/denied states and never edits the deck.
The [card-lookup reference](extensions/card-lookup/README.md) demonstrates
SDK-mediated Scryfall requests and shared UI without reading or exporting a deck.
See [dependency review](DEPENDENCIES.md) for bundled third-party libraries.
