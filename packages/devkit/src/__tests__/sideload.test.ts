import { expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { sideloadBundleSchema } from "@edhspace/api/sideload";
import { buildSideloadExtension } from "../sideload";

it("bundles private width examples with distinct hints and no requested capabilities", async () => {
    const root = path.resolve(import.meta.dirname, "../../../../examples/sidebar-widths");
    const result = await buildSideloadExtension(root);
    const bundle = sideloadBundleSchema.parse(JSON.parse(await readFile(result.output, "utf8")));
    expect(bundle.manifest.permissions).toEqual([]);
    expect(bundle.manifest.panels.map(({ id, defaultWidth }) => [id, defaultWidth])).toEqual([
        ["host-default", undefined],
        ["compact", 240],
        ["wide", 520]
    ]);
    expect(bundle.panels.map(({ id }) => id)).toEqual(["host-default", "compact", "wide"]);
}, 30_000);

it.each(["extensions/mana-curve", "extensions/card-lookup", "examples/card-thesaurus"])(
    "builds %s into an uploadable panel with its own runtime and unchanged source",
    async (name) => {
        const root = path.resolve(import.meta.dirname, "../../../..", name);
        const source = await readFile(path.join(root, "src/index.tsx"), "utf8");
        const result = await buildSideloadExtension(root);
        const bundle = sideloadBundleSchema.parse(JSON.parse(await readFile(result.output, "utf8")));
        expect(bundle.manifest.id).toBe(result.manifest.id);
        expect(bundle.panels.map((panel) => panel.id)).toEqual(
            result.manifest.panels.map((panel) => panel.id)
        );
        expect(bundle.panels[0].javascript).toContain("edhspace-sideload");
        expect(bundle.panels[0].javascript).not.toMatch(/\bimport\s*[\{*]/);
        expect(bundle.panels[0].css).toContain(".edhspace-ui");
        expect(bundle.panels[0].javascript).toContain("@license React");
        expect(await readFile(path.join(root, "src/index.tsx"), "utf8")).toBe(source);
    },
    30_000
);
