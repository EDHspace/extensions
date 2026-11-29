import { build } from "esbuild";
import { mkdir, readFile, writeFile, lstat } from "node:fs/promises";
import path from "node:path";
import { sideloadBundleSchema, sideloadProtocol, sideloadVersion } from "@edhspace/api/sideload";
import { validateExtension, importBoundary } from "./build";

export async function buildSideloadExtension(directory: string) {
    const context = await validateExtension(directory);
    const panels = [];
    const notices = [];
    for (const dependency of context.dependencies)
        for (const file of dependency.review.licenseFiles)
            notices.push(
                `${dependency.review.name}@${dependency.review.version}\n` +
                await readFile(path.join(dependency.root, file), "utf8")
            );
    for (const panel of context.pkg.panels) {
        const source = `
import React from "react";
import { createRoot } from "react-dom/client";
import { connectSideload, sideloadProtocol, sideloadVersion } from "@edhspace/api/sideload";
import { ExtensionProvider } from "@edhspace/api/react";
import { Notice, SymbolRenderingProvider } from "@edhspace/ui";
import "@edhspace/ui/styles.css";
import Panel from ${JSON.stringify(path.join(context.root, panel.entry))};
const root = createRoot(document.getElementById("root"));
function fail(error) {
    const message = error instanceof Error ? error.message : "The extension failed to start.";
    root.render(<div className="edhspace-ui"><Notice error>{message}</Notice></div>);
    window.parent.postMessage({protocol:sideloadProtocol,version:sideloadVersion,type:"error",message:message.slice(0,300)}, "*");
}
class Boundary extends React.Component {
    state = {error:undefined};
    static getDerivedStateFromError(error) { return {error}; }
    componentDidCatch(error) {
        console.error("Sideloaded panel failed.", error);
        window.parent.postMessage({protocol:sideloadProtocol,version:sideloadVersion,type:"error",message:"The extension panel failed to render."}, "*");
    }
    render() {
        return this.state.error ? <Notice error>The extension panel failed to render.</Notice> : this.props.children;
    }
}
connectSideload(${JSON.stringify(panel.id)}).then(connection => {
    function SideloadPanel() {
        const state = React.useSyncExternalStore(connection.subscribe, connection.getSnapshot);
        React.useEffect(() => { document.documentElement.dataset.theme = state.theme; }, [state.theme]);
        return <div className="edhspace-ui">{state.error ? <Notice error>{state.error.message}</Notice> :
            <Boundary><SymbolRenderingProvider mode="text"><ExtensionProvider api={connection.api} revision={state.revision}><Panel/></ExtensionProvider></SymbolRenderingProvider></Boundary>}</div>;
    }
    window.addEventListener("pagehide", () => connection.dispose(), {once:true});
    root.render(<SideloadPanel/>);
}).catch(fail);
`;
        const result = await build({
            stdin: { contents: source, loader: "tsx", resolveDir: context.root },
            outfile: "panel.js",
            write: false,
            bundle: true,
            format: "iife",
            platform: "browser",
            target: "es2022",
            jsx: "automatic",
            minify: true,
            legalComments: "inline",
            define: { "process.env.NODE_ENV": '"production"' },
            loader: { ".svg": "dataurl", ".png": "dataurl", ".jpg": "dataurl", ".woff2": "dataurl" },
            plugins: [importBoundary(context.root, context.dependencies, context.directDependencies)],
            banner: notices.length
                ? { js: notices.join("\n\n").split("\n").map((line) => `// ${line}`).join("\n") }
                : undefined,
        });
        const javascript = result.outputFiles.find((file) => file.path.endsWith(".js"));
        if (!javascript) throw new Error(`No JavaScript was emitted for panel ${panel.id}.`);
        const unsupported = result.outputFiles.filter(
            (file) => !file.path.endsWith(".js") && !file.path.endsWith(".css")
        );
        if (unsupported.length)
            throw new Error(`Sideload panels must inline all assets: ${unsupported[0].path}.`);
        panels.push({
            id: panel.id,
            javascript: javascript.text,
            css: result.outputFiles.find((file) => file.path.endsWith(".css"))?.text ?? "",
        });
    }
    const bundle = sideloadBundleSchema.parse({
        protocol: sideloadProtocol,
        version: sideloadVersion,
        manifest: context.manifest,
        panels,
    });
    const outputDirectory = path.join(context.root, "dist");
    try {
        const output = await lstat(outputDirectory);
        if (!output.isDirectory() || output.isSymbolicLink())
            throw new Error("Extension dist output must be a regular directory.");
    } catch (error) {
        if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
    }
    await mkdir(outputDirectory, { recursive: true });
    const output = path.join(outputDirectory, "sideload.edhspace-extension.json");
    try {
        const existing = await lstat(output);
        if (existing.isSymbolicLink() || !existing.isFile())
            throw new Error("Sideload output must be a regular file.");
    } catch (error) {
        if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
    }
    await writeFile(output, JSON.stringify(bundle));
    return { ...context, bundle, output };
}
