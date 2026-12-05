# Card thesaurus

A private example, not a published npm package. Browse six curated printings by
name, role or synonym. Pick **Glossary → refill** to see draw effects, then select
Blue to narrow the results to Divination and the colorless Mind Stone. Shortlist
either card and switch to **Shortlist** to compare picks. The shortlist lasts
only while the panel is mounted.

**Native workbench:** From the repository root, install with `npm ci --ignore-scripts`
and run `npm run dev -- examples/card-thesaurus`. Open `http://127.0.0.1:5186`;
try the theme switch and arrow keys in the tab list. No login, deck, API key or
permissions are required. Scryfall supplies only the card and symbol images;
search and filtering run locally, even when images are unavailable.

**Reviewed native integration:** `npm run build` emits the default React panel in
`examples/card-thesaurus/dist/card-thesaurus.js` and its manifest and hashes in
`dist/build.json`. A host can register the reviewed module, share its React and
SDK instances, import `@edhspace/ui/styles.css`, and render the panel inside an
`edhspace-ui` wrapper so controls inherit its `--set-*` palette. This build
doesn't register the example on the site.

**Development upload:** Run `npm run build:sideload -- examples/card-thesaurus`
and choose `examples/card-thesaurus/dist/sideload.edhspace-extension.json` in
**Workspace → Extensions → Test an extension** on a disposable owned deck. The
site uses the workspace for placement; the demo never requests the deck.
The host runs the JSON in its sandbox, not as a native module.
