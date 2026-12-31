// The Foundry implementation of the platform services: each one passes calls on to the Foundry API
// in the shape the module used before the services existed, so moving a call site onto a service
// changes nothing in Foundry. Foundry's classes are replaced by recorders here. The dialogues are
// shared by every host and tested with the studio's UI (tests/ui/dialogs.test.mjs).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));

test("loading the platform touches no Foundry global", () => {
    // A fresh process with no Foundry globals at all, as on the web
    const result = spawnSync(process.execPath, ["--input-type=module", "-e", 'const { platform } = await import("./src/platform/index.js"); console.log(Object.keys(platform).join(","));'], { cwd: ROOT, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), "i18n,notify,utils,templates,fonts,dialogs,settings,store,assets,module,grid,scene,frame,worldLocks,keeping");
});

const { platform } = await import("../../src/platform/index.js");

test("dialogues are the shared overlay service and need an element to be drawn in", async () => {
    assert.equal(typeof platform.dialogs.attach, "function");
    // With nothing attached there is nowhere to draw: the call fails rather than hanging
    await assert.rejects(platform.dialogs.confirm({ title: "Delete?", content: "<p>Sure?</p>" }), /none is attached/);
});

test("the title goes to the attached window, whole ids and all, and nowhere once it detaches", () => {
    const titles = [];
    const window = { setTitle: (text) => titles.push(text) };
    assert.equal(platform.frame.idLength, undefined, "ids are shown whole");
    const detach = platform.frame.attach(window);
    platform.frame.setTitle("Map: Harbour");
    detach();
    platform.frame.setTitle("Map");
    assert.deepEqual(titles, ["Map: Harbour"]);
});

test("the studio's window is never detached: every request is refused with a notice, the rest of it kept", async () => {
    const kept = { foundry: globalThis.foundry, game: globalThis.game, ui: globalThis.ui };
    const warned = [];
    const passed = [];
    class ApplicationV2 {
        _configureRenderOptions(options) {
            passed.push(structuredClone(options));
        }
    }
    globalThis.foundry = { applications: { api: { ApplicationV2, HandlebarsApplicationMixin: (base) => base } }, utils: { mergeObject: Object.assign, escapeHTML: (text) => text } };
    globalThis.game = { i18n: { localize: (key) => key } };
    globalThis.ui = { notifications: { warn: (text, options) => warned.push([text, options.permanent]) } };
    globalThis.window = { innerWidth: 1000, innerHeight: 800 };
    try {
        const { StudioWindow } = await import("../../src/platform/foundry/StudioWindow.js");
        const frame = new StudioWindow();
        // The header's Detach Window and detachWindow(); another window taking it in; an ordinary
        // render, one that re-attaches, and one with no window options
        for (const options of [{ window: { detached: true, title: "Map" } }, { force: true, window: { windowId: "other" } }, { window: { title: "Map" } }, { window: { detached: false } }, { force: true }]) frame._configureRenderOptions(options);
        assert.deepEqual(passed, [{ window: { title: "Map" } }, { force: true, window: {} }, { window: { title: "Map" } }, { window: { detached: false } }, { force: true }]);
        assert.deepEqual(warned, [
            ["FILRODENSWMB.UI.DetachRefused", true],
            ["FILRODENSWMB.UI.DetachRefused", true],
        ]);
    } finally {
        delete globalThis.window;
        Object.assign(globalThis, kept);
    }
});

test("settings are namespaced to the module", () => {
    const calls = [];
    globalThis.game = { settings: { register: (...args) => calls.push(["register", ...args]), get: (...args) => calls.push(["get", ...args]), set: (...args) => calls.push(["set", ...args]) } };
    platform.settings.register("customPinIcons", { scope: "world" });
    platform.settings.get("customPinIcons");
    platform.settings.set("customPinIcons", []);
    assert.deepEqual(calls.map((call) => call.slice(0, 3)), [
        ["register", "filrodens-world-map-builder", "customPinIcons"],
        ["get", "filrodens-world-map-builder", "customPinIcons"],
        ["set", "filrodens-world-map-builder", "customPinIcons"],
    ]);
});

test("asset URLs route relative paths through Foundry and leave absolute ones alone", () => {
    globalThis.foundry = { ...globalThis.foundry, utils: { getRoute: (path) => `/prefix/${path}` } };
    assert.equal(platform.assets.url("icons/a.svg"), "/prefix/icons/a.svg");
    assert.equal(platform.assets.url("https://cdn.example/a.svg"), "https://cdn.example/a.svg");
    assert.equal(platform.assets.url("data:image/svg+xml;base64,AAAA"), "data:image/svg+xml;base64,AAAA");
    assert.equal(platform.assets.url(""), "");
});

test("grids are Foundry's own, odd-offset for hexes", () => {
    class SquareGrid {
        constructor(options) {
            this.options = options;
        }
    }
    class HexagonalGrid extends SquareGrid {}
    globalThis.foundry = { ...globalThis.foundry, grid: { SquareGrid, HexagonalGrid } };
    assert.deepEqual(platform.grid.create({ type: "square", size: 50 }).options, { size: 50 });
    assert.deepEqual(platform.grid.create({ type: "hexC", size: 60 }).options, { size: 60, columns: true, even: false });
    assert.deepEqual(platform.grid.create({ type: "hexR", size: 60 }).options, { size: 60, columns: false, even: false });
});

test("the language falls back to English before Foundry's localisation is ready", () => {
    globalThis.game = {};
    assert.equal(platform.i18n.lang, "en");
    globalThis.game = { i18n: { lang: "ar" } };
    assert.equal(platform.i18n.lang, "ar");
});

test("the label fonts are the vendored ones, then the world's own that are not among them", async () => {
    const { labelFontNames } = await import("../../src/kernel/data/fonts.js");
    const vendored = labelFontNames();
    globalThis.CONFIG = {};
    assert.deepEqual(platform.fonts.list(), vendored);
    globalThis.CONFIG = { fontFamilies: ["Roboto", "Noto Serif", "Signika", "Roboto"] };
    assert.deepEqual(platform.fonts.list(), [...vendored, "Roboto", "Signika"]);
});

test("installPlatform replaces the services callers read", async () => {
    const { installPlatform } = await import("../../src/platform/index.js");
    const original = platform.notify;
    const messages = [];
    installPlatform({ notify: { info: (text) => messages.push(text) } });
    platform.notify.info("hello");
    installPlatform({ notify: original });
    assert.deepEqual(messages, ["hello"]);
});

test("a save marks every key the flag no longer holds for deletion, nested ones too", async () => {
    const { withStaleKeysDeleted } = await import("../../src/platform/foundry/store.js");
    const DELETE = { deleted: true };
    const stored = { seed: "s", cultures: [1], params: { globalTemp: 0.5, noise: { scale: 1, octaves: 3 }, seaLevel: 0.3 }, generatorSettings: { ages: [{}], output: { labels: true } }, list: [{ a: 1, b: 2 }] };
    const next = { params: { noise: { octaves: 4 }, seaLevel: 0.4 }, generatorSettings: { output: { labels: false } }, list: [{ a: 1 }], added: 1 };
    assert.deepEqual(withStaleKeysDeleted(stored, next, () => DELETE), {
        seed: DELETE,
        cultures: DELETE,
        params: { globalTemp: DELETE, noise: { scale: DELETE, octaves: 4 }, seaLevel: 0.4 },
        generatorSettings: { ages: DELETE, output: { labels: false } },
        // Arrays are written as they are, never compared item by item
        list: [{ a: 1 }],
        added: 1,
    });
    assert.deepEqual(next.params, { noise: { octaves: 4 }, seaLevel: 0.4 }, "what is to be saved is not changed");
});


test("a map's blobs are base64 in a flag on its journal, kept and dropped by hash", async () => {
    const store = await import("../../src/platform/foundry/store.js");
    const { FILRODENSWMB } = await import("../../src/config.js");
    const id = FILRODENSWMB.ID;
    class ForcedDeletion {}
    const doc = { flags: { [id]: { mapData: {} } }, updates: [] };
    doc.update = async (changes) => {
        doc.updates.push(changes);
        for (const [path, value] of Object.entries(changes)) {
            const keys = path.split(".").slice(1);
            let node = doc;
            for (const key of ["flags", ...keys.slice(0, -1)]) node = node[key] ??= {};
            if (value instanceof ForcedDeletion) delete node[keys.at(-1)];
            else node[keys.at(-1)] = value;
        }
    };
    const pack = { getDocument: async (wanted) => (wanted === "m1" ? doc : null) };
    globalThis.foundry = { data: { operators: { ForcedDeletion } } };
    globalThis.game = { packs: { get: () => pack } };
    try {
        const a = "a".repeat(32);
        const b = "b".repeat(32);
        assert.equal(await store.saveMapBlob("m1", a, new Uint8Array([1, 2, 255])), true);
        await store.saveMapBlob("m1", b, new Uint8Array([7]));
        assert.deepEqual(Object.keys(doc.updates[0]), [`flags.${id}.blobs.${a}`]);
        assert.equal(typeof doc.flags[id].blobs[a], "string");
        assert.deepEqual(await store.loadMapBlob("m1", a), new Uint8Array([1, 2, 255]));
        assert.equal(await store.loadMapBlob("m1", "c".repeat(32)), null);
        assert.deepEqual((await store.listMapBlobs("m1")).sort(), [a, b]);
        await store.keepMapBlobs("m1", [a]);
        assert.deepEqual(await store.listMapBlobs("m1"), [a]);
        const count = doc.updates.length;
        await store.keepMapBlobs("m1", [a]);
        assert.equal(doc.updates.length, count, "nothing to drop writes nothing");
        assert.equal(await store.saveMapBlob("missing", a, new Uint8Array([1])), false);
    } finally {
        delete globalThis.foundry;
        delete globalThis.game;
    }
});

test("a map handed neither a page nor a summary keeps its page, and a new one gets a page named for it (FA2, 12.2)", async () => {
    const store = await import("../../src/platform/foundry/store.js");
    const doc = { flags: {}, pages: { contents: [{ id: "p1" }] }, updates: [], update: async (changes) => doc.updates.push(changes) };
    const created = [];
    const pack = { collection: "world.maps", getDocument: async (wanted) => (wanted === "m1" ? doc : null) };
    globalThis.foundry = { data: { operators: { ForcedDeletion: class {} } } };
    globalThis.game = { packs: { get: () => pack } };
    globalThis.JournalEntry = { create: async (data) => (created.push(data), data) };
    try {
        await store.saveMapData("Underground 1", { version: 1 }, "m1", { summary: null });
        assert.equal("pages" in doc.updates[0], false, "its page kept");
        await store.saveMapData("Geology map", { version: 1 }, "m1", { summary: null, page: { name: "Geology map", html: "<p>rock</p>" } });
        assert.deepEqual(doc.updates[1].pages, [{ _id: "p1", name: "Geology map", type: "text", text: { content: "<p>rock</p>", format: 1 } }], "a page handed over is written");
        await store.saveMapData("Underground 2", { version: 1 }, null, { summary: null });
        assert.deepEqual(created[0].pages, [{ name: "Underground 2", type: "text", text: { content: "", format: 1 } }], "a new map: a page named for it");
    } finally {
        delete globalThis.foundry;
        delete globalThis.game;
        delete globalThis.JournalEntry;
    }
});

test("a settlement map written again over its page is one update, its old fields dropped with ForcedDeletion; a write that fails leaves the record it had (RFc, P1)", async () => {
    const store = await import("../../src/platform/foundry/store.js");
    const { FILRODENSWMB } = await import("../../src/config.js");
    const id = FILRODENSWMB.ID;
    class ForcedDeletion {}
    const page = { flags: { [id]: { settlement: { id: "s1", old: true } } }, updates: [] };
    page.update = async (changes) => page.updates.push(changes);
    const doc = { pages: { contents: [page] }, createEmbeddedDocuments: async () => [] };
    const pack = { getDocument: async (wanted) => (wanted === "w1" ? doc : null) };
    globalThis.foundry = { data: { operators: { ForcedDeletion } }, utils: { expandObject: (o) => o }, CONST: { SORT_INTEGER_DENSITY: 100000 } };
    globalThis.game = { packs: { get: () => pack } };
    try {
        assert.deepEqual(await store.saveSettlementMap("w1", { id: "s1", name: "Castford" }, { name: "Castford", html: "<p>Castford</p>" }), { id: "s1" });
        assert.equal(page.updates.length, 1, "one write: nothing is ever deleted before the new record is in");
        const written = page.updates[0][`flags.${id}.settlement`];
        assert.ok(written.old instanceof ForcedDeletion, "a field it no longer has goes");
        assert.deepEqual({ id: written.id, name: written.name }, { id: "s1", name: "Castford" });
        assert.ok(!JSON.stringify(Object.keys(page.updates[0])).includes("-="), "no -= key");
        page.update = async () => {
            throw new Error("the server went away");
        };
        await assert.rejects(store.saveSettlementMap("w1", { id: "s1", name: "Lost" }, { name: "Lost", html: "" }), /went away/);
        assert.deepEqual(page.flags[id].settlement, { id: "s1", old: true }, "the record it had is still there");
    } finally {
        delete globalThis.foundry;
        delete globalThis.game;
    }
});

test("the Map builder button brings the open studio to the front, unsaved changes and all, and opens one only when none is", async () => {
    const kept = { foundry: globalThis.foundry, game: globalThis.game, ui: globalThis.ui };
    const did = [];
    const instances = new Map();
    class ApplicationV2 {
        minimized = false;
        async render() {
            did.push("render");
            instances.set(this.constructor.DEFAULT_OPTIONS.id, this);
            return this;
        }
        async maximize() {
            did.push("maximize");
            this.minimized = false;
        }
        bringToFront() {
            did.push("front");
        }
    }
    globalThis.foundry = { applications: { instances, api: { ApplicationV2, HandlebarsApplicationMixin: (base) => base } }, utils: { mergeObject: Object.assign, escapeHTML: (text) => text } };
    globalThis.game = { i18n: { localize: (key) => key } };
    globalThis.window = { innerWidth: 1000, innerHeight: 800 };
    try {
        const { StudioWindow } = await import("../../src/platform/foundry/StudioWindow.js?button");
        const first = await StudioWindow.show();
        assert.equal(await StudioWindow.show(), first);
        first.minimized = true;
        assert.equal(await StudioWindow.show(), first);
        assert.deepEqual(did, ["render", "front", "maximize", "front"]);
    } finally {
        delete globalThis.window;
        Object.assign(globalThis, kept);
    }
});

/** A stand-in Foundry for SceneExporter: journals with their pages, and the images uploaded. */
function exportHost(t) {
    const kept = Object.fromEntries(["File", "foundry", "game", "JournalEntry", "JournalEntryPage", "Scene", "ui"].map((name) => [name, globalThis[name]]));
    t.after(() => {
        for (const [name, value] of Object.entries(kept)) {
            if (value === undefined) delete globalThis[name];
            else globalThis[name] = value;
        }
    });
    const uploads = [];
    const journals = new Map();
    let ids = 0;
    const addPage = (journal, data) => {
        const page = { ...data, id: `page${++ids}`, getFlag: (scope, key) => page.flags?.[scope]?.[key] };
        page.update = async (changes) => Object.assign(page, changes, { flags: { ...page.flags, ...changes.flags } });
        journal.pages.push(page);
        return page;
    };
    const create = async ({ name }) => {
        const pages = [];
        pages.get = (id) => pages.find((page) => page.id === id);
        const deleteEmbeddedDocuments = async (_type, gone) => {
            for (const id of gone) pages.splice(pages.findIndex((page) => page.id === id), 1);
        };
        const journal = { id: `journal${++ids}`, name, folder: { id: "folder" }, pages, update: async () => {}, deleteEmbeddedDocuments };
        journals.set(name, journal);
        return journal;
    };
    globalThis.File = class {
        constructor(_parts, name) {
            this.name = name;
        }
    };
    globalThis.foundry = { utils: { cleanHTML: (html) => html }, applications: { apps: { FilePicker: { implementation: { upload: async (_source, path, file) => uploads.push(`${path}/${file.name}`) && { path: `${path}/${file.name}` }, browse: async () => ({}), createDirectory: async () => {} } } } } };
    globalThis.game = { world: { id: "world" }, i18n: { localize: (key) => key, format: (key) => key }, folders: { find: () => ({ id: "folder" }) }, journal: { getName: (name) => journals.get(name) ?? null }, scenes: { getName: () => null } };
    globalThis.JournalEntry = { create };
    globalThis.JournalEntryPage = { create: async (data, { parent }) => addPage(parent, data) };
    globalThis.Scene = { create: async (data) => ({ id: "scene", ...data, view() {} }) };
    globalThis.ui = { notifications: { info() {}, warn() {}, error() {} } };
    return { uploads, journals, addPage };
}

/** What a scene export hands the host, with only what a test is about given. */
const sceneOf = (name, more = {}) => ({ name, folder: "fwmb-exports", playerBlob: { type: "image/png" }, gmBlob: null, width: 10, height: 10, grid: { type: 0, size: 100 }, made: {}, notify: false, ...more });

test("a scene exported again with Overwrite: its items' pages written again under their ids, one whose item went is deleted, every other page kept", async (t) => {
    const host = exportHost(t);
    const { SceneExporter } = await import("../../src/platform/foundry/SceneExporter.js");
    const harbour = { id: "p1", name: "Harbour" };
    const mill = { id: "p2", name: "Mill" };
    const pages = (items) => ({ pins: items.map((item) => ({ item, text: `<p>${item.name}</p>` })), regions: [], routes: [] });
    const run = (items, more = {}) => SceneExporter.run(sceneOf("Coast", { generateJournals: true, overwriteJournals: true, pages: pages(items), ...more }));
    await run([harbour, mill], { imagePages: [{ key: "geology", name: "Geology", blob: { type: "image/png" } }] });
    const journal = host.journals.get("Coast");
    host.addPage(journal, { name: "Session notes", type: "text" });
    const [first] = journal.pages.filter((page) => page.name === "Harbour");
    assert.equal(harbour.journalPageId, first.id);

    harbour.name = "Old Harbour";
    await run([harbour]);
    assert.deepEqual(journal.pages.map((page) => page.name).sort(), ["Geology", "Old Harbour", "Session notes"]);
    assert.equal(harbour.journalPageId, first.id, "the same page, so links to it still work");
});

test("two scenes named in another script keep their own images; a plain name's files are named as before", async (t) => {
    const host = exportHost(t);
    const { SceneExporter, fileStem } = await import("../../src/platform/foundry/SceneExporter.js");
    for (const name of ["世界", "王国"]) await SceneExporter.run(sceneOf(name));
    assert.equal(new Set(host.uploads).size, 2, host.uploads.join(", "));
    assert.equal(fileStem("The Old Coast (2)"), "the_old_coast__2_");
    assert.notEqual(fileStem("!!!"), fileStem("???"));
    assert.equal(fileStem("Cafe\u0301"), fileStem("Caf\u00e9"), "one name, however its accents are written");
});
