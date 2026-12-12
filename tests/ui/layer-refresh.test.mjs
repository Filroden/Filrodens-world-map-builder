// Refresh from surface… on every layer map (FA4c, 5.2; LayerRefresh): asked first in one dialogue
// saying what is kept, then one undo step on that map (in its document's ledger where its kind keeps
// one), its own change marked unsaved and never the Surface map's (Ken, FA4c §10, 3); nothing for a
// map that can't be refreshed now (view only, busy, up to date, left out).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import Handlebars from "handlebars";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const { installPlatform, platform } = await import("../../src/platform/index.js");
const { createWebTemplates, registerHelpers } = await import("../../src/platform/web/templates.js");
const i18n = { localize: (key) => key.replace("FILRODENSWMB.UI.", ""), format: (key, data) => `${key.replace("FILRODENSWMB.UI.", "")} ${Object.values(data).join(",")}`, lang: "en" };
const handlebars = Handlebars.create();
registerHelpers(handlebars, i18n);
const templates = createWebTemplates({ handlebars, prefix: "modules/filrodens-world-map-builder/templates/", fetchText: async (path) => readFileSync(join(ROOT, "templates", path), "utf8") });
const asked = [];
const answers = { confirm: true };
installPlatform({
    i18n,
    templates,
    notify: { info: () => {}, warn: () => {}, error: () => {} },
    utils: { ...platform.utils },
    dialogs: { confirm: async (options) => (asked.push(options), answers.confirm) },
});

await import("../../src/config.js");
const { LayerRefresh } = await import("../../src/studios/world/layers/LayerRefresh.js");
const { MAP_KINDS } = await import("../../src/studios/world/app/MapKinds.js");

/** A layer map's stand-in: out of date until refreshed, its history and its document's ledger. */
function layerMap({ stale = true, busy = false } = {}) {
    return { id: "m1", stale, busy, history: [], redo: [{ type: "old" }], document: { globalHistoryLedger: [], globalRedoLedger: ["x"] }, refreshed: 0 };
}

/** A kind as MapKinds gives one, its refresh the members LayerRefresh reads. */
function kindOf(map, { ledger = null, keeps = [] } = {}) {
    return {
        type: "test",
        title: () => "Test map",
        history: { ledger },
        refresh: {
            find: (_app, id) => (id === map.id || id === null ? map : null),
            can: (each) => !!each.stale,
            line: "FILRODENSWMB.UI.TestRefreshLine",
            working: "FILRODENSWMB.UI.TestRefreshing",
            undo: "FILRODENSWMB.UI.TestUndoRefresh",
            keeps: () => keeps,
            run: async (_app, each) => {
                each.refreshed++;
                each.stale = false;
                return { before: { snapshot: true }, ...(ledger ? { links: { placed: 1 } } : {}) };
            },
            after: (app) => app.calls.push("after"),
        },
    };
}

/** The studio's stand-in: what LayerRefresh calls on it, counted. */
function studio({ viewOnly = false } = {}) {
    const calls = [];
    return { viewOnly, calls, startWork: (line) => calls.push(`start ${line}`), endWork: () => calls.push("end"), showUnsaved: () => calls.push("unsaved"), markDirty: () => calls.push("surface dirty") };
}

test("asked first, in one dialogue: its line, what is kept and one undo step; answered no, nothing changes", async () => {
    const map = layerMap();
    const kind = kindOf(map, { keeps: ["Painted rock", "Placed deposits"] });
    const app = studio();
    asked.length = 0;
    answers.confirm = false;
    assert.equal(await LayerRefresh.ask(app, kind, "m1"), false);
    assert.equal(asked.length, 1);
    assert.equal(asked[0].title, "RefreshLayerTitle Test map");
    assert.equal(asked[0].confirmLabel, "RefreshLayer");
    assert.match(asked[0].content, /<p>TestRefreshLine<\/p>/);
    assert.match(asked[0].content, /RefreshLayerKept[\s\S]*<li>Painted rock<\/li><li>Placed deposits<\/li>/);
    assert.match(asked[0].content, /RefreshLayerUndo/);
    assert.equal(map.refreshed, 0, "answered no: not refreshed");
    assert.deepEqual(app.calls, []);
    // Nothing kept of the reader's: no list
    const bare = kindOf(layerMap());
    await LayerRefresh.ask(studio(), bare, "m1");
    assert.doesNotMatch(asked[1].content, /RefreshLayerKept/);
});

test("refreshed: one undo step on the map, its own change unsaved, never the Surface map's; the overlay ends however it goes", async () => {
    const map = layerMap();
    const app = studio();
    answers.confirm = true;
    assert.equal(await LayerRefresh.ask(app, kindOf(map), "m1"), true);
    assert.equal(map.refreshed, 1);
    assert.deepEqual(map.history, [{ type: "refresh", snapshot: { snapshot: true }, label: { key: "FILRODENSWMB.UI.TestUndoRefresh", values: {} } }]);
    assert.deepEqual(map.redo, [], "a new step clears Redo");
    assert.deepEqual(map.document.globalHistoryLedger, [], "no ledger: its own order");
    assert.deepEqual(app.calls, ["start TestRefreshing", "unsaved", "after", "end"], "never markDirty: a Geology-only save leaves the Surface map's revision alone");
    // Run giving nothing (nothing changed): no step, the overlay still ends
    const still = layerMap();
    const kind = kindOf(still);
    kind.refresh.run = async () => null;
    const quiet = studio();
    assert.equal(await LayerRefresh.now(quiet, kind, "m1"), false);
    assert.deepEqual(still.history, []);
    assert.deepEqual(quiet.calls, ["start TestRefreshing", "end"]);
});

test("a kind that orders its steps by its document's ledger: the step there too, with the links it placed again", async () => {
    const map = layerMap();
    await LayerRefresh.now(studio(), kindOf(map, { ledger: "underground" }), "m1");
    assert.deepEqual(map.document.globalHistoryLedger, ["underground"]);
    assert.deepEqual(map.document.globalRedoLedger, []);
    assert.deepEqual(map.history[0].links, { placed: 1 });
});

test("nothing for a map that can't be refreshed now: view only, busy, up to date, not found (left out)", async () => {
    asked.length = 0;
    for (const [app, map, id] of [
        [studio({ viewOnly: true }), layerMap(), "m1"],
        [studio(), layerMap({ busy: true }), "m1"],
        [studio(), layerMap({ stale: false }), "m1"],
        [studio(), layerMap(), "left-out"],
    ]) {
        assert.equal(await LayerRefresh.ask(app, kindOf(map), id), false);
        assert.equal(await LayerRefresh.now(app, kindOf(map), id), false);
        assert.equal(map.refreshed, 0);
        assert.deepEqual(app.calls, []);
    }
    assert.equal(asked.length, 0, "never asked");
    assert.equal(await LayerRefresh.ask(studio(), { ...kindOf(layerMap()), refresh: null }, "m1"), false, "a kind with no refresh");
});

test("the World studio's layer maps: a Geology map left out is never found; each one's own change is its own unsaved", () => {
    const geology = MAP_KINDS.geology;
    assert.equal(geology.refresh.find({ geology: { exists: false, leftOut: { reason: "newer" } } }), null, "left out: nothing to refresh");
    assert.equal(geology.refresh.can({ refreshable: true }), true);
    assert.equal(geology.refresh.can({ refreshable: false }), false);
    assert.equal(MAP_KINDS.underground.refresh.find({ underground: { find: () => null } }, "held"), null, "an Underground map left out is not among its made maps");
    assert.equal(geology.unsaved({ geology: { changed: true, mapId: "g1" } }), true);
    // A first Geology map, made as the world opens, is saved with the world without marking it (as before FA4c)
    assert.equal(geology.unsaved({ geology: { changed: true, mapId: null } }), false);
    assert.equal(geology.unsaved({ geology: { changed: false } }), false);
    assert.equal(MAP_KINDS.underground.unsaved({ underground: { changed: true } }), true);
    assert.deepEqual(geology.refresh.keeps({}, {}), ["GeologyRefreshKeptPaint", "GeologyRefreshKeptPlaced", "GeologyRefreshKeptRemoved"]);
});
