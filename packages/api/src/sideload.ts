import { z } from "zod";
import {
    extensionManifestSchema,
    permissionSchema,
    responseSchema,
    messageBytes,
    maxResponseBytes,
    ExtensionError,
} from "./contracts";
import { createExtensionClient } from "./client";

export const sideloadProtocol = "edhspace-sideload" as const;
export const sideloadVersion = 1 as const;
export const maxSideloadBytes = 8 * 1024 * 1024;
const bytes = (value: string) => new TextEncoder().encode(value).byteLength;
const panelId = z.string().regex(/^[a-z0-9][a-z0-9.-]{0,99}$/);
export const sideloadPanelSchema = z.strictObject({
    id: panelId,
    javascript: z.string().min(1).max(2 * 1024 * 1024).refine(
        (value) => bytes(value) <= 2 * 1024 * 1024,
        "Sideload JavaScript exceeds 2 MiB."
    ),
    css: z.string().max(262144).refine(
        (value) => bytes(value) <= 262144,
        "Sideload CSS exceeds 256 KiB."
    ),
});
export const sideloadBundleSchema = z.strictObject({
    protocol: z.literal(sideloadProtocol),
    version: z.literal(sideloadVersion),
    manifest: extensionManifestSchema,
    panels: z.array(sideloadPanelSchema).min(1).max(16),
}).superRefine((bundle, context) => {
    const ids = new Set(bundle.panels.map((panel) => panel.id));
    if (
        ids.size !== bundle.panels.length ||
        ids.size !== bundle.manifest.panels.length ||
        bundle.manifest.panels.some((panel) => !ids.has(panel.id))
    )
        context.addIssue({
            code: "custom",
            message: "The bundle must contain exactly one entry for each declared panel.",
        });
    if (bytes(JSON.stringify(bundle)) > maxSideloadBytes)
        context.addIssue({ code: "custom", message: "Sideload bundle exceeds 8 MiB." });
});
export type SideloadBundle = z.infer<typeof sideloadBundleSchema>;
export type SideloadPanel = z.infer<typeof sideloadPanelSchema>;
const envelope = {
    protocol: z.literal(sideloadProtocol),
    version: z.literal(sideloadVersion),
};
export const sideloadReadySchema = z.strictObject({
    ...envelope,
    type: z.literal("ready"),
    panelId,
});
export const sideloadInitSchema = z.strictObject({
    ...envelope,
    type: z.literal("init"),
    sessionId: z.uuid(),
    permissions: z.array(permissionSchema).max(12).refine(
        (values) => new Set(values).size === values.length
    ),
    revision: z.string().max(300),
    theme: z.enum(["light", "dark"]),
});
export const sideloadStateSchema = z.strictObject({
    ...envelope,
    type: z.literal("state"),
    revision: z.string().max(300),
    theme: z.enum(["light", "dark"]),
});
export const sideloadRevokeSchema = z.strictObject({
    ...envelope,
    type: z.literal("revoke"),
});
export const sideloadErrorSchema = z.strictObject({
    ...envelope,
    type: z.literal("error"),
    message: z.string().min(1).max(300),
});
export type SideloadInit = z.infer<typeof sideloadInitSchema>;
export type SideloadState = Pick<SideloadInit, "revision" | "theme"> & { error?: Error };

export function createSideloadConnection(port: MessagePort, raw: unknown) {
    const init = sideloadInitSchema.parse(raw);
    let state: SideloadState = { revision: init.revision, theme: init.theme };
    let closed = false;
    const listeners = new Set<() => void>();
    const pending = new Map<string, {
        resolve: (value: z.infer<typeof responseSchema>) => void;
        reject: (error: ExtensionError) => void;
        timer: ReturnType<typeof setTimeout>;
    }>();
    const publish = (next: SideloadState) => {
        state = next;
        for (const listener of listeners) listener();
    };
    const close = (error: ExtensionError) => {
        if (closed) return;
        closed = true;
        for (const call of pending.values()) {
            clearTimeout(call.timer);
            call.reject(error);
        }
        pending.clear();
        api.dispose();
        port.removeEventListener("message", receive);
        port.removeEventListener("messageerror", invalid);
        port.close();
        publish({ ...state, error });
        listeners.clear();
    };
    const invalid = () => close(new ExtensionError("The host sent an invalid message.", "invalid"));
    const receive = (event: MessageEvent<unknown>) => {
        if (closed) return;
        if (sideloadRevokeSchema.safeParse(event.data).success) {
            close(new ExtensionError("Extension access has been revoked.", "revoked"));
            return;
        }
        const update = sideloadStateSchema.safeParse(event.data);
        if (update.success) {
            publish({ revision: update.data.revision, theme: update.data.theme });
            return;
        }
        try {
            if (messageBytes(event.data) > maxResponseBytes) return invalid();
        } catch {
            return invalid();
        }
        const response = responseSchema.safeParse(event.data);
        if (!response.success || response.data.sessionId !== init.sessionId) return invalid();
        const call = pending.get(response.data.id);
        if (!call) return;
        pending.delete(response.data.id);
        clearTimeout(call.timer);
        call.resolve(response.data);
    };
    const api = createExtensionClient((request) => new Promise((resolve, reject) => {
        if (closed) {
            reject(new ExtensionError("Extension access has been revoked.", "revoked"));
            return;
        }
        const timer = setTimeout(() => {
            pending.delete(request.id);
            reject(new ExtensionError("The extension operation timed out.", "timeout"));
        }, request.method === "network.request" ? 90_000 : 10_000);
        pending.set(request.id, { resolve, reject, timer });
        try {
            port.postMessage(request);
        } catch {
            close(new ExtensionError("The extension transport failed.", "unavailable"));
        }
    }), init.sessionId, init.permissions);
    port.addEventListener("message", receive);
    port.addEventListener("messageerror", invalid);
    port.start();
    return {
        api,
        getSnapshot: () => state,
        subscribe: (listener: () => void) => {
            listeners.add(listener);
            return () => { listeners.delete(listener); };
        },
        dispose: () => close(new ExtensionError("Extension access has been revoked.", "revoked")),
    };
}
export type SideloadConnection = ReturnType<typeof createSideloadConnection>;

export function connectSideload(panel: string, timeoutMs = 10_000): Promise<SideloadConnection> {
    panelId.parse(panel);
    if (window.parent === window)
        return Promise.reject(new ExtensionError("Open this bundle through EDHspace.", "unavailable"));
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            window.removeEventListener("message", initialize);
            reject(new ExtensionError("EDHspace did not connect to the extension.", "timeout"));
        }, timeoutMs);
        function initialize(event: MessageEvent<unknown>) {
            if (event.source !== window.parent) return;
            const init = sideloadInitSchema.safeParse(event.data);
            if (!init.success || event.ports.length !== 1) return;
            clearTimeout(timer);
            window.removeEventListener("message", initialize);
            resolve(createSideloadConnection(event.ports[0], init.data));
        }
        window.addEventListener("message", initialize);
        window.parent.postMessage({
            protocol: sideloadProtocol,
            version: sideloadVersion,
            type: "ready",
            panelId: panel,
        }, "*");
    });
}

const base64 = (value: string) => {
    const encoded = new TextEncoder().encode(value);
    let binary = "";
    for (let offset = 0; offset < encoded.length; offset += 8192)
        binary += String.fromCharCode(...encoded.subarray(offset, offset + 8192));
    return btoa(binary);
};

// The parent can update inherited site tokens without granting access to its DOM.
const paletteScript = `
window.addEventListener("message", (event) => {
    if (event.source !== parent || event.data?.type !== "edhspace-sideload:palette") return;
    const {colors, font, size} = event.data;
    const root = document.documentElement.style;
    ["--set-panel","--set-text","--set-muted","--set-accent","--set-border"].forEach((key, index) => root.setProperty(key, colors[index]));
    root.fontSize = size;
    document.body.style.fontFamily = font;
});`;

// This document requires an iframe sandbox with only allow-scripts, never allow-same-origin.
export function createSideloadDocument(raw: SideloadPanel) {
    const panel = sideloadPanelSchema.parse(raw);
    const csp = "default-src 'none'; script-src data:; style-src 'unsafe-inline' data:; " +
        "img-src https: data: blob:; font-src data:; connect-src 'none'; frame-src 'none'; " +
        "worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="data:text/css;base64,${base64(panel.css)}"><style>body{margin:0;font:1rem system-ui;background:var(--set-panel);color:var(--set-text)}html[data-theme=dark]{color-scheme:dark;--set-panel:#202620;--set-text:#f3f6f3;--set-muted:#bfcbbf;--set-accent:#8fca9b;--set-border:#81968b}</style></head><body><div id="root"></div><script src="data:text/javascript;base64,${base64(paletteScript)}"></script><script src="data:text/javascript;base64,${base64(panel.javascript)}"></script></body></html>`;
}
