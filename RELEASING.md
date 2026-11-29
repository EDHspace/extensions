# Publishing npm packages

Packages are released from this public repository, not the private EDHspace site.
The private root package is never published. Keep its version and lockfile aligned
with the workspace release version so the repository presents a consistent version.

## One-time maintainer setup

1. In this repository's **Settings > Environments**, create **npm** and restrict
   deployment branches to **main**. Add required reviewers if you want a human
   approval before publication; otherwise version-change releases are automatic.
2. On npmjs.com, configure a **GitHub Actions trusted publisher** for each package:
   `@edhspace/api`, `@edhspace/ui`, `@edhspace/devkit`,
   `@edhspace-extension/card-lookup`, and `@edhspace-extension/mana-curve`.
   Set organization **EDHspace**, repository **extensions**, workflow filename
   **publish.yml** (not its full path), and environment **npm**.
   Enable the allowed action **npm publish**; stage-only permission is not enough.
3. Complete the first release promptly: npm's new trusted-publisher configurations
   expire if unused for two days. After proving OIDC works, consider npm's
   **Require two-factor authentication and disallow tokens** publishing setting.

No `NPM_TOKEN` or other npm publishing secret is required. The workflow uses
GitHub-hosted runners, Node 24, npm 11.5.1 or newer, short-lived OIDC credentials,
and npm's automatic provenance. Existing packages must already exist on npm
before their trusted publishers can be configured. A new package needs a first
manual `npm publish --workspace <path> --access public` by an authorized maintainer,
then its own trusted-publisher setup.

See [npm's trusted-publisher documentation](https://docs.npmjs.com/trusted-publishers/).

## Automatic releases

Update the affected workspace `package.json` versions and internal dependency
ranges, align the root release version, and regenerate `package-lock.json`.
Submit and merge a reviewed PR to **main**.

**Publish npm packages** starts when a push to `main` touches the root or a
workspace manifest. It compares workspace names and versions against the commit
before the entire push, not just the last commit. Metadata-only edits or a
root-only version bump do not publish anything. New public workspaces are included,
as are previously private workspaces made public without a version bump.
Workspaces that remain private are excluded.

The workflow installs without install scripts, builds, typechecks, tests, rebuilds
clean distribution artifacts, checks extension policy, packs the selected packages,
and dry-runs unpublished versions. Rebuilding removes test-generated sideload bundles
from the published example packages.
Only then can the separate **npm** environment job obtain publishing credentials.
It publishes the same checksum-verified tarballs, in runtime/peer-dependency order,
without installing dependencies or running package lifecycle scripts in that job.
Stable versions use **latest**; prereleases use **next**.

Already-published versions are skipped in both publication previews and live
publishing, never overwritten or retagged. npm rejects an existing version even
with `publish --dry-run`; its artifact still passes build, test, packing, and
checksum validation. Registry,
authentication, validation, and publication errors fail the run visibly.
Releases are serialized and are not cancelled mid-publication. If `main` advances
while a run is validating or awaiting approval, the publish job refuses the stale
snapshot; use a manual run on current `main`.

## Manual runs and recovery

Go to **Actions > Publish npm packages > Run workflow**. Choose **main**.
Leave **dry_run** checked to preview, or uncheck it to publish.
Manual runs select all current public workspace versions; both modes skip
publication for versions already on npm. This also lets you catch up on current
unpublished versions without manufacturing another version bump.

npm publication is not atomic across packages. If a release fails partway through,
fix the reported problem and run it manually again on current `main`. Previously
published versions are skipped, and the remaining packages are attempted in order.
Never change the contents of an already-published version; bump it instead.

## Test before merging

Pull requests touching the workflow, release script, package source, or manifests
automatically build, test and pack **all** public packages, then dry-run publication
of versions not already on npm. No placeholder version is invented to bypass
npm's immutable-version checks. The live publishing job is skipped: PR jobs have
read-only GitHub permissions, no npm
environment, no publishing secrets, and no OIDC permission. First-time fork
contributors may need a maintainer to approve Actions execution.

For the same checks locally, with the repository's supported Node/npm versions:

```sh
npm ci --ignore-scripts
npm run build
npm run typecheck
npm test
npm run build
npm run check
npm run release:plan
npm run release:dry-run
```

These commands create ignored `release-artifacts/` tarballs and `plan.json`, and
do not publish. The automatic version-diff logic, dependency ordering, registry
errors, retry behavior, and artifact integrity have focused tests in
`npm run test:release`.

GitHub's manual workflow menu becomes available once the workflow exists on
`main`; PR checks provide the pre-merge preview. A real OIDC/npm publication cannot
be proven by a dry-run and must be verified after merge and npm-side setup.
