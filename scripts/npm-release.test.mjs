import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
    collectPackages,
    orderPackages,
    packPlan,
    publishPlan,
    registryHasVersion,
    selectPackages,
} from "./npm-release.mjs";

const api = { name: "@edhspace/api", version: "0.2.0", directory: "packages/api" };
const ui = { name: "@edhspace/ui", version: "0.2.0", directory: "packages/ui" };

function fixture(t) {
    const root = mkdtempSync(join(tmpdir(), "edhspace-release-test-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    mkdirSync(join(root, "packages"));
    mkdirSync(join(root, "extensions"));
    writeFileSync(join(root, "package.json"), JSON.stringify({
        name: "release-test",
        private: true,
        version: "0.2.0",
        workspaces: ["packages/*", "extensions/*"],
    }));
    return root;
}

function workspace(root, pkg) {
    mkdirSync(join(root, pkg.directory), { recursive: true });
    writeFileSync(join(root, pkg.directory, "package.json"), JSON.stringify(pkg));
}

function tarballs(root, packages) {
    mkdirSync(join(root, "release-artifacts"));
    return packages.map((pkg, index) => {
        const filename = `package-${index}.tgz`;
        const contents = `test tarball ${pkg.name}@${pkg.version}`;
        writeFileSync(join(root, "release-artifacts", filename), contents);
        return { ...pkg, filename, sha256: createHash("sha256").update(contents).digest("hex") };
    });
}

test("collection excludes the root and private workspaces", (t) => {
    const root = fixture(t);
    workspace(root, api);
    workspace(root, { ...ui, private: true });
    assert.deepEqual(collectPackages(root).map((pkg) => pkg.name), [api.name]);
});

test("push selection ignores metadata and root changes, but includes bumped and new packages", () => {
    const previous = new Map([[api.directory, { ...api, description: "old" }]]);
    assert.deepEqual(selectPackages([{ ...api, description: "new" }], "push", previous), []);
    assert.deepEqual(
        selectPackages([{ ...api, version: "0.3.0" }, ui], "push", previous).map((pkg) => pkg.name),
        [api.name, ui.name],
    );
    assert.deepEqual(
        selectPackages([{ ...api, name: "@edhspace/renamed" }], "push", previous).map((pkg) => pkg.name),
        ["@edhspace/renamed"],
    );
});

test("manual and PR previews select all packages, even unchanged versions", () => {
    const previous = new Map([[api.directory, api]]);
    for (const event of ["pull_request", "workflow_dispatch"]) {
        assert.deepEqual(selectPackages([api], event, previous), [api]);
    }
    assert.throws(() => selectPackages([api], "pull_request_target"), /Unsupported release event/);
});

test("push selection includes newly public workspaces without a name or version change", (t) => {
    const root = fixture(t);
    const previous = new Map([
        [api.directory, { ...api, private: true }],
        [ui.directory, ui],
    ]);
    workspace(root, ui);
    for (const visibility of [{}, { private: false }]) {
        workspace(root, { ...api, ...visibility });
        assert.deepEqual(
            selectPackages(collectPackages(root), "push", previous).map((pkg) => pkg.name),
            [api.name],
        );
    }
    workspace(root, { ...api, private: true });
    assert.deepEqual(selectPackages(collectPackages(root), "push", previous), []);
});

test("runtime, optional, and peer dependencies precede consumers; dev-only cycles are ignored", () => {
    const devkit = {
        name: "@edhspace/devkit",
        version: "0.2.0",
        dependencies: { [api.name]: "^0.2.0" },
        optionalDependencies: { [ui.name]: "^0.2.0" },
    };
    const example = {
        name: "@edhspace-extension/example",
        version: "0.2.0",
        peerDependencies: { [devkit.name]: "^0.2.0" },
    };
    const developmentCycle = { ...api, devDependencies: { [devkit.name]: "^0.2.0" } };
    assert.deepEqual(
        orderPackages([example, devkit, developmentCycle, ui]).map((pkg) => pkg.name),
        [api.name, ui.name, devkit.name, example.name],
    );
    assert.throws(() => orderPackages([api, api]), /Duplicate release package/);
    assert.throws(() => orderPackages([
        { ...api, dependencies: { [ui.name]: "*" } },
        { ...ui, peerDependencies: { [api.name]: "*" } },
    ]), /Cyclic release dependencies/);
});

test("real push planning spans multiple commits and packing never runs lifecycle scripts", (t) => {
    const root = fixture(t);
    const original = {
        ...api,
        version: "0.1.0",
        scripts: { prepack: "node -e 'process.exit(42)'" },
    };
    workspace(root, original);
    const git = (...args) => execFileSync("git", [
        "-c", "user.name=Release tests", "-c", "user.email=release-tests@example.invalid",
        "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args,
    ], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
    git("init", "--quiet");
    git("add", ".");
    git("commit", "--quiet", "-m", "initial version");
    const before = git("rev-parse", "HEAD");
    workspace(root, { ...original, version: "0.2.0" });
    git("add", ".");
    git("commit", "--quiet", "-m", "bump version");
    workspace(root, { ...original, version: "0.2.0", description: "metadata-only last commit" });
    git("add", ".");
    git("commit", "--quiet", "-m", "metadata");
    const script = fileURLToPath(new URL("./npm-release.mjs", import.meta.url));
    execFileSync(process.execPath, [script, "plan"], {
        cwd: root,
        env: { ...process.env, RELEASE_EVENT: "push", RELEASE_BEFORE: before, GITHUB_OUTPUT: "" },
        stdio: "pipe",
    });
    const plan = JSON.parse(readFileSync(join(root, "release-artifacts", "plan.json"), "utf8"));
    assert.equal(plan.length, 1);
    assert.equal(plan[0].version, "0.2.0");
    assert.equal(
        plan[0].sha256,
        createHash("sha256").update(readFileSync(join(root, "release-artifacts", plan[0].filename))).digest("hex"),
    );
    assert.deepEqual(packPlan(root, []), []);
    assert.throws(() => execFileSync(process.execPath, [script, "plan"], {
        cwd: root,
        env: { ...process.env, RELEASE_EVENT: "push", RELEASE_BEFORE: "not-a-sha" },
        stdio: "pipe",
    }), /Push release requires a valid before commit SHA/);
});

test("registry absence is distinct from outages and unexpected metadata", async () => {
    assert.equal(await registryHasVersion(api, async () => new Response(null, { status: 404 })), false);
    assert.equal(await registryHasVersion(api, async () => Response.json(api)), true);
    await assert.rejects(
        registryHasVersion(api, async () => new Response(null, { status: 503 })),
        /HTTP 503/,
    );
    await assert.rejects(
        registryHasVersion(api, async () => Response.json({ ...api, version: "0.1.0" })),
        /Unexpected registry metadata/,
    );
});

test("dry-runs use verified tarballs and cannot perform registry writes", async (t) => {
    const root = fixture(t);
    const plan = tarballs(root, [api, { ...ui, version: "0.3.0-beta.1" }]);
    const calls = [];
    await publishPlan(root, plan, {
        dryRun: true,
        isPublished: () => false,
        run: (args) => calls.push(args),
    });
    assert.equal(calls.length, 2);
    assert.ok(calls.every((args) => args.includes("--dry-run") && args.includes("--ignore-scripts")));
    assert.equal(calls[0][calls[0].indexOf("--tag") + 1], "latest");
    assert.equal(calls[1][calls[1].indexOf("--tag") + 1], "next");
});

test("a failed partial release can be retried without republishing completed versions", async (t) => {
    const root = fixture(t);
    const plan = tarballs(root, [api, ui]);
    const published = new Set();
    const calls = [];
    const options = {
        isPublished: (pkg) => published.has(pkg.name),
        run: (args) => {
            const pkg = plan.find((entry) => entry.filename === basename(args[1]));
            calls.push(pkg.name);
            if (pkg.name === ui.name && calls.length === 2) throw new Error("Registry write failed");
            published.add(pkg.name);
        },
    };
    await assert.rejects(publishPlan(root, plan, options), /Registry write failed/);
    await publishPlan(root, plan, options);
    assert.deepEqual(calls, [api.name, ui.name, ui.name]);
});

test("dry-runs skip published versions and surface registry-check failures", async (t) => {
    const root = fixture(t);
    const plan = tarballs(root, [api, ui]);
    const calls = [];
    await publishPlan(root, plan, {
        dryRun: true,
        isPublished: (pkg) => pkg.name === api.name,
        run: (args) => calls.push(args),
    });
    assert.deepEqual(calls.map((args) => basename(args[1])), [plan[1].filename]);
    assert.ok(calls[0].includes("--dry-run"));
    await assert.rejects(publishPlan(root, plan, {
        dryRun: true,
        isPublished: () => { throw new Error("Registry check failed: HTTP 503"); },
        run: () => assert.fail("A failed registry check must not attempt a preview"),
    }), /Registry check failed: HTTP 503/);
});

test("corrupt or escaped tarballs fail before any registry write", async (t) => {
    const root = fixture(t);
    const plan = tarballs(root, [api]);
    const options = { run: () => assert.fail("Must not publish invalid artifacts") };
    writeFileSync(join(root, "release-artifacts", plan[0].filename), "corrupted");
    await assert.rejects(publishPlan(root, plan, options), /checksum mismatch/);
    await assert.rejects(
        publishPlan(root, [{ ...plan[0], filename: "../escaped.tgz" }], options),
        /Invalid release tarball filename/,
    );
});

test("live CLI publishing is refused outside the repository's main Actions runs", (t) => {
    const root = fixture(t);
    const script = fileURLToPath(new URL("./npm-release.mjs", import.meta.url));
    for (const extra of [
        { GITHUB_ACTIONS: "" },
        { GITHUB_ACTIONS: "true", GITHUB_REF: "refs/heads/feature" },
        { GITHUB_ACTIONS: "true", GITHUB_REF: "refs/heads/main", GITHUB_EVENT_NAME: "pull_request" },
    ]) {
        assert.throws(() => execFileSync(process.execPath, [script, "publish"], {
            cwd: root,
            env: { ...process.env, GITHUB_REPOSITORY: "EDHspace/extensions", ...extra },
            stdio: "pipe",
        }), /Live publishing is allowed only/);
    }
});
