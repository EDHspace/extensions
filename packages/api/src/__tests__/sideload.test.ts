import { afterEach, expect, it, vi } from "vitest";
import { runInNewContext } from "node:vm";
import {
    createSideloadConnection,
    createSideloadDocument,
    connectSideload,
    sideloadBundleSchema,
    sideloadProtocol,
    sideloadVersion,
    type SideloadConnection,
} from "../sideload";
import { ExtensionSession } from "../host";
import { extensionManifestSchema, type ExtensionRequest } from "../contracts";

const sessionId = "11111111-1111-4111-8111-111111111111";
const manifest = extensionManifestSchema.parse({
    id: "test.summary", apiVersion: 1, version: "0.1.0", title: "Summary",
    description: "Read one deck.", author: "Test", permissions: ["deck.read"],
    panels: [{ id: "summary", title: "Summary" }],
});
const init = {
    protocol: sideloadProtocol, version: sideloadVersion, type: "init",
    sessionId, permissions: ["deck.read"], revision: "1", theme: "light",
};
const deck = {
    id: "22222222-2222-4222-8222-222222222222", name: "Test deck",
    format: "commander", revision: "1", cards: [],
};
const cleanups: Array<() => void> = [];
afterEach(() => {
    cleanups.splice(0).forEach((cleanup) => cleanup());
    vi.unstubAllGlobals();
    vi.useRealTimers();
});
function connection() {
    const channel = new MessageChannel();
    const client = createSideloadConnection(channel.port1, init);
    cleanups.push(() => { client.dispose(); channel.port2.close(); });
    return { client, host: channel.port2 };
}
const bundle = () => ({
    protocol: sideloadProtocol, version: sideloadVersion, manifest,
    panels: [{ id: "summary", javascript: "console.log('Panel');", css: "" }],
});

it("requires exactly one self-contained artifact for every declared panel", () => {
    expect(sideloadBundleSchema.parse(bundle()).manifest.id).toBe(manifest.id);
    expect(() => sideloadBundleSchema.parse({
        ...bundle(), panels: [{ ...bundle().panels[0], id: "other" }],
    })).toThrow("exactly one");
    expect(() => sideloadBundleSchema.parse({
        ...bundle(), panels: [bundle().panels[0], bundle().panels[0]],
    })).toThrow("exactly one");
    expect(() => sideloadBundleSchema.parse({ ...bundle(), version: 2 })).toThrow();
    expect(() => sideloadBundleSchema.parse({
        ...bundle(), panels: [{ ...bundle().panels[0], javascript: "é".repeat(1_100_000) }],
    })).toThrow("2 MiB");
});

it("encodes uploaded code and CSS without allowing them to break out of the document", () => {
    const javascript = 'console.log("</script><img src=https://example.com>");';
    const css = "/* </style><script>alert(1)</script> */";
    const html = createSideloadDocument({ id: "summary", javascript, css });
    expect(html).not.toContain(javascript);
    expect(html).not.toContain(css);
    expect(html).toContain("connect-src 'none'");
    expect(html).toContain("form-action 'none'");
    expect(html).toContain("frame-src 'none'");
    const encoded = [...html.matchAll(/data:text\/javascript;base64,([^"]+)/g)].at(-1)?.[1];
    expect(Buffer.from(encoded ?? "", "base64").toString("utf8")).toBe(javascript);
});

it("allows HTTPS images without enabling direct API requests or remote code", () => {
    const html = createSideloadDocument(bundle().panels[0]);
    expect(html).toContain("img-src https: data: blob:;");
    expect(html).toContain('<meta name="referrer" content="no-referrer">');
    expect(html).toContain("connect-src 'none';");
    expect(html).toContain("script-src data:;");
    expect(html).toContain("frame-src 'none';");
    expect(html).toContain("object-src 'none';");
});

it("applies site colors and typography from the parent without accepting sibling updates", () => {
    const html = createSideloadDocument(bundle().panels[0]);
    const encoded = html.match(/data:text\/javascript;base64,([^"]+)/)![1];
    const register = vi.fn();
    const root = { setProperty: vi.fn(), fontSize: "" };
    const body = { style: { fontFamily: "" } };
    const parent = {};
    runInNewContext(Buffer.from(encoded, "base64").toString("utf8"), {
        window: { addEventListener: register }, document: { documentElement: { style: root }, body }, parent,
    });
    const listener = register.mock.calls[0][1];
    const colors = ["#123", "#456", "#789", "#abc", "#def"];
    const data = { type: "edhspace-sideload:palette", colors, font: "serif", size: "20px" };
    listener({ source: {}, data });
    expect(root.setProperty).not.toHaveBeenCalled();
    listener({ source: parent, data });
    expect(root.setProperty.mock.calls).toEqual(["panel", "text", "muted", "accent", "border"]
        .map((key, index) => [`--set-${key}`, colors[index]]));
    expect(root.fontSize).toBe("20px");
    expect(body.style.fontFamily).toBe("serif");
});

it("round-trips the unchanged capability API through a dedicated message port", async () => {
    const { client, host } = connection();
    const session = new ExtensionSession(manifest, sessionId, ["deck.read"], () => true, {
        "deck.read": async () => deck,
    });
    cleanups.push(() => session.revoke());
    host.addEventListener("message", async (event: MessageEvent<ExtensionRequest>) => {
        host.postMessage(await session.execute(event.data));
    });
    host.start();
    expect(await client.api.deck.read()).toEqual(deck);
    await expect(client.api.cards.inspect("ring")).rejects.toMatchObject({ code: "denied" });
});

it("propagates revision/theme updates and revocation to subscribers and pending calls", async () => {
    const { client, host } = connection();
    const listener = vi.fn();
    client.subscribe(listener);
    host.postMessage({
        protocol: sideloadProtocol, version: sideloadVersion,
        type: "state", revision: "2", theme: "dark",
    });
    await vi.waitFor(() => expect(client.getSnapshot()).toEqual({ revision: "2", theme: "dark" }));
    const read = client.api.deck.read();
    const rejected = expect(read).rejects.toMatchObject({ code: "revoked" });
    host.postMessage({ protocol: sideloadProtocol, version: sideloadVersion, type: "revoke" });
    await rejected;
    expect(client.getSnapshot().error).toMatchObject({ code: "revoked" });
    expect(listener).toHaveBeenCalledTimes(2);
});

it("fails closed on malformed or cross-session responses", async () => {
    const { client, host } = connection();
    const read = client.api.deck.read();
    const rejected = expect(read).rejects.toMatchObject({ code: "revoked" });
    host.postMessage({
        protocol: "edhspace.extension", apiVersion: 1, type: "response",
        sessionId: crypto.randomUUID(), id: crypto.randomUUID(), ok: true, result: deck,
    });
    await rejected;
    expect(client.getSnapshot().error).toMatchObject({ code: "invalid" });
    await expect(client.api.deck.read()).rejects.toMatchObject({ code: "revoked" });
});

it("expires unanswered operations without leaving the port call pending", async () => {
    vi.useFakeTimers();
    const { client } = connection();
    const read = client.api.deck.read();
    const rejected = expect(read).rejects.toMatchObject({ code: "timeout" });
    await vi.advanceTimersByTimeAsync(10_001);
    await rejected;
    expect(vi.getTimerCount()).toBe(0);
});

it("accepts the initialization port only from its parent and only once", async () => {
    let initialize: ((event: MessageEvent<unknown>) => void) | undefined;
    const channel = new MessageChannel();
    const parent = channel.port2;
    const postMessage = vi.spyOn(parent, "postMessage").mockImplementation(() => {});
    const removeEventListener = vi.fn();
    vi.stubGlobal("window", {
        parent,
        addEventListener: (_: string, listener: typeof initialize) => { initialize = listener; },
        removeEventListener,
    });
    cleanups.push(() => channel.port2.close());
    let resolved: SideloadConnection | undefined;
    const connected = connectSideload("summary").then((client) => { resolved = client; return client; });
    initialize?.(new MessageEvent("message", { data: init, ports: [channel.port1] }));
    await Promise.resolve();
    expect(resolved).toBeUndefined();
    initialize?.(new MessageEvent("message", { source: parent, data: init }));
    await Promise.resolve();
    expect(resolved).toBeUndefined();
    initialize?.(new MessageEvent("message", { source: parent, data: init, ports: [channel.port1] }));
    const client = await connected;
    cleanups.push(() => client.dispose());
    expect(removeEventListener).toHaveBeenCalledWith("message", initialize);
    expect(postMessage).toHaveBeenCalledWith({
        protocol: sideloadProtocol, version: sideloadVersion, type: "ready", panelId: "summary",
    }, "*");
});
