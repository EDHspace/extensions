# External card lookup

An API-connected extension using the SDK and shared UI. Enter a card name and
choose **Look up card**. The host shows the destination and query before sending
anything to Scryfall. Cancel leaves the request unsent; an optional GET grant lasts
only for the current session.

```sh
npm run dev -- extensions/card-lookup
```

The workbench uses synthetic data. This extension sends only the card name you
enter, never your deck or EDHspace account credentials. Scryfall must allow CORS;
provider failures appear in the panel. Network requests are not made on mount.

To test inside the hosted site using an ordinary account:

```sh
npm run build:sideload -- extensions/card-lookup
```

Open an owned test deck, go to Workspace > Extensions > Test an extension, and choose or drop
`extensions/card-lookup/dist/sideload.edhspace-extension.json` in the dialog.
Approve its permissions; individual API requests still use the site's consent
dialog. Rebuild and reopen Manage test extension to upload your changes.
No private repository or local server is needed.
