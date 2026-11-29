import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
    appendFileSync,
    mkdirSync,
    readFileSync,
    readdirSync,
    writeFileSync,
} from "node:fs";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const registry = "https://registry.npmjs.org";
const artifacts = "release-artifacts";
const versionPattern =
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

function validatePackage(pkg) {
    const match = typeof pkg.version === "string" && pkg.version.match(versionPattern);
    if (
        !/^@(edhspace|edhspace-extension)\/[a-z0-9][a-z0-9._-]*$/.test(pkg.name) ||
        !match ||
        match[4]?.split(".").some((part) => /^0\d+$/.test(part))
    ) {
        throw new Error(`Invalid release package: ${pkg.name}@${pkg.version}`);
    }
}

export function collectPackages(root) {
    const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    const packages = [];
    for (const pattern of manifest.workspaces) {
        if (!/^[a-z0-9-]+\/\*$/.test(pattern)) {
            throw new Error(`Unsupported release workspace pattern: ${pattern}`);
        }
        const parent = pattern.slice(0, -2);
        const entries = readdirSync(join(root, parent), { withFileTypes: true });
        for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
            if (!entry.isDirectory()) continue;
            const directory = `${parent}/${entry.name}`;
            const pkg = JSON.parse(
                readFileSync(join(root, directory, "package.json"), "utf8"),
            );
            if (pkg.private === true) continue;
            validatePackage(pkg);
            packages.push({ ...pkg, directory });
        }
    }
    return packages;
}

export function orderPackages(packages) {
    const byName = new Map(packages.map((pkg) => [pkg.name, pkg]));
    if (byName.size !== packages.length) throw new Error("Duplicate release package names");
    const visiting = new Set();
    const visited = new Set();
    const ordered = [];
    function visit(pkg) {
        if (visited.has(pkg.name)) return;
        if (visiting.has(pkg.name)) {
            throw new Error(`Cyclic release dependencies at ${pkg.name}`);
        }
        visiting.add(pkg.name);
        const dependencies = {
            ...pkg.dependencies,
            ...pkg.optionalDependencies,
            ...pkg.peerDependencies,
        };
        for (const name of Object.keys(dependencies)) {
            if (byName.has(name)) visit(byName.get(name));
        }
        visiting.delete(pkg.name);
        visited.add(pkg.name);
        ordered.push(pkg);
    }
    for (const pkg of packages) visit(pkg);
    return ordered;
}

export function selectPackages(packages, event, previous = new Map()) {
    if (!["push", "pull_request", "workflow_dispatch"].includes(event)) {
        throw new Error(`Unsupported release event: ${event}`);
    }
    return orderPackages(
        packages.filter((pkg) => {
            if (event !== "push") return true;
            const old = previous.get(pkg.directory);
            return old?.private === true || old?.name !== pkg.name || old?.version !== pkg.version;
        }),
    );
}

function previousPackages(root, before, packages) {
    if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(before ?? "")) {
        throw new Error("Push release requires a valid before commit SHA");
    }
    if (/^0+$/.test(before)) return new Map();
    const paths = new Set(
        execFileSync("git", ["ls-tree", "-r", "--name-only", before], {
            cwd: root,
            encoding: "utf8",
        }).trim().split("\n"),
    );
    const previous = new Map();
    for (const pkg of packages) {
        const path = `${pkg.directory}/package.json`;
        if (paths.has(path)) {
            previous.set(
                pkg.directory,
                JSON.parse(execFileSync("git", ["show", `${before}:${path}`], {
                    cwd: root,
                    encoding: "utf8",
                })),
            );
        }
    }
    return previous;
}

function digest(path) {
    return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function tarballPath(root, filename) {
    if (basename(filename) !== filename || !filename.endsWith(".tgz")) {
        throw new Error(`Invalid release tarball filename: ${filename}`);
    }
    return join(root, artifacts, filename);
}

export function packPlan(root, packages) {
    mkdirSync(join(root, artifacts), { recursive: true });
    const plan = packages.map((pkg) => {
        const [packed] = JSON.parse(execFileSync("npm", [
            "pack", "--workspace", pkg.directory, "--ignore-scripts", "--json",
            "--pack-destination", artifacts,
        ], { cwd: root, encoding: "utf8" }));
        if (packed.name !== pkg.name || packed.version !== pkg.version) {
            throw new Error(`Packed metadata does not match ${pkg.name}@${pkg.version}`);
        }
        return {
            name: pkg.name,
            version: pkg.version,
            filename: packed.filename,
            sha256: digest(tarballPath(root, packed.filename)),
        };
    });
    writeFileSync(join(root, artifacts, "plan.json"), `${JSON.stringify(plan, null, 4)}\n`);
    return plan;
}

export async function registryHasVersion(pkg, request = fetch) {
    const url = `${registry}/${encodeURIComponent(pkg.name)}/${encodeURIComponent(pkg.version)}`;
    const response = await request(url, { signal: AbortSignal.timeout(30_000) });
    if (response.status === 404) return false;
    if (!response.ok) {
        throw new Error(`Registry check failed for ${pkg.name}@${pkg.version}: HTTP ${response.status}`);
    }
    const published = await response.json();
    if (published.name !== pkg.name || published.version !== pkg.version) {
        throw new Error(`Unexpected registry metadata for ${pkg.name}@${pkg.version}`);
    }
    return true;
}

export async function publishPlan(root, plan, {
    dryRun = false,
    isPublished = registryHasVersion,
    run = (args) => execFileSync("npm", args, { cwd: root, stdio: "inherit" }),
} = {}) {
    for (const pkg of plan) {
        validatePackage(pkg);
        const tarball = tarballPath(root, pkg.filename);
        if (digest(tarball) !== pkg.sha256) {
            throw new Error(`Release tarball checksum mismatch for ${pkg.name}@${pkg.version}`);
        }
        if (!dryRun && await isPublished(pkg)) {
            console.log(`Already published; skipping ${pkg.name}@${pkg.version}`);
            continue;
        }
        const tag = pkg.version.split("+")[0].includes("-") ? "next" : "latest";
        await run([
            "publish", tarball, "--access", "public", "--ignore-scripts",
            "--registry", registry, "--tag", tag, ...(dryRun ? ["--dry-run"] : []),
        ]);
    }
}

async function main() {
    const root = process.cwd();
    const command = process.argv[2];
    if (command === "plan") {
        const event = process.env.RELEASE_EVENT ?? "workflow_dispatch";
        const packages = collectPackages(root);
        const previous = event === "push"
            ? previousPackages(root, process.env.RELEASE_BEFORE, packages)
            : new Map();
        const plan = packPlan(root, selectPackages(packages, event, previous));
        console.log(JSON.stringify(plan, null, 4));
        if (process.env.GITHUB_OUTPUT) {
            appendFileSync(process.env.GITHUB_OUTPUT, `has_packages=${plan.length > 0}\n`);
        }
        return;
    }
    if (command !== "dry-run" && command !== "publish") {
        throw new Error("Usage: node scripts/npm-release.mjs plan|dry-run|publish");
    }
    if (command === "publish" && (
        process.env.GITHUB_ACTIONS !== "true" ||
        process.env.GITHUB_REF !== "refs/heads/main" ||
        process.env.GITHUB_REPOSITORY !== "EDHspace/extensions" ||
        !["push", "workflow_dispatch"].includes(process.env.GITHUB_EVENT_NAME)
    )) {
        throw new Error("Live publishing is allowed only from this repository's main branch in Actions");
    }
    const plan = JSON.parse(readFileSync(join(root, artifacts, "plan.json"), "utf8"));
    await publishPlan(root, plan, { dryRun: command === "dry-run" });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    await main();
}
