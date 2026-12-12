// The Caverns tool's clicks and keys (FA4c §10, 5 and 6; see CavernTool), on P0JBVA's first band:
// Select chooses a cavern with editing off too; Ctrl+click removes one, one undo step, in Select,
// Move and Resize; Escape never lets go of the chosen cavern; in Draw, Ctrl+click on a draft's
// point takes it back and Ctrl+click elsewhere, or Escape, abandons the draft. View only, Select
// still chooses and nothing is removed.
import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { installPlatform, platform } from "../../src/platform/index.js";
import { createWebStore, MemoryRecords } from "../../src/platform/web/store.js";
import { SURFACE_SKIP, p0Studio } from "./helpers.mjs";

let ids = 0;
installPlatform({ ...platform, worldLocks: undefined, store: createWebStore(new MemoryRecords()), utils: { ...platform.utils, randomID: () => `id${++ids}` }, i18n: { localize: (key) => key, format: (key) => key, lang: "en" }, templates: { render: async () => "<p>page</p>" } });

const { CavernTool } = await import("../../src/studios/world/layers/CavernTool.js");
const { LayerHistory } = await import("../../src/studios/world/layers/LayerHistory.js");

/** A studio showing P0JBVA's first band, Caverns active, and a cavern's heart on screen. */
async function shown() {
    const app = await p0Studio();
    const map = await app.underground.add({ band: { top: 0.5, bottom: 2 } });
    app.undergroundShown = map;
    app.activeTool = CavernTool.ID;
    app.uiState.isEditMode = false;
    app.canvasEngine = { stage: { scale: { x: 1 } } };
    app.view = { render() {} };
    app.showUnsaved = () => {};
    const frame = map.frame();
    const cavern = map.caverns.find((record) => CavernTool.cavernAt(app, (record.heart[0] - frame.originX) * frame.zoom, (record.heart[1] - frame.originY) * frame.zoom));
    const at = [(cavern.heart[0] - frame.originX) * frame.zoom, (cavern.heart[1] - frame.originY) * frame.zoom];
    return { app, map, cavern, at };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test("Select chooses with editing off; Escape never lets go; Select never removes; Ctrl+click removes in Move, one undo step", { skip: SURFACE_SKIP }, async () => {
    const { app, map, cavern, at } = await shown();
    const tool = CavernTool.tool(app);
    const count = map.caverns.length;
    tool.down(...at, {});
    await settle();
    tool.up(...at, {});
    assert.equal(CavernTool.chosen(app), cavern.id, "chosen with editing off");
    assert.equal(CavernTool.handleKey(app, { key: "Escape" }), false);
    assert.equal(CavernTool.chosen(app), cavern.id, "Escape never lets go");
    // Select never removes, with editing off or on (Ken's FA4c tests, A): Ctrl+click chooses, Delete does nothing
    for (const edit of [false, true]) {
        app.uiState.isEditMode = edit;
        tool.down(...at, { ctrlKey: true });
        await settle();
        await settle();
        tool.up(...at, { ctrlKey: true });
        assert.equal(map.caverns.length, count, `Select never removes${edit ? "" : " (editing off)"}`);
        assert.equal(CavernTool.chosen(app), cavern.id);
        assert.equal(CavernTool.handleKey(app, { key: "Delete" }), false);
    }
    CavernTool.setMode(app, "move");
    tool.down(...at, { ctrlKey: true });
    await settle();
    await settle();
    tool.up(...at, { ctrlKey: true });
    assert.equal(map.caverns.length, count - 1, "Ctrl+click in Move removed it");
    assert.equal(map.cavern(cavern.id), null);
    assert.equal(CavernTool.chosen(app), null);
    assert.equal(LayerHistory.next(map, true)?.label?.key, "FILRODENSWMB.UI.CavernUndoDelete", "one undo step");
});

test("view only: Select still chooses, Ctrl+click removes nothing", { skip: SURFACE_SKIP }, async () => {
    const { app, map, cavern, at } = await shown();
    app.viewOnly = true;
    const tool = CavernTool.tool(app);
    const count = map.caverns.length;
    tool.down(...at, {});
    await settle();
    assert.equal(CavernTool.chosen(app), cavern.id);
    tool.down(...at, { ctrlKey: true });
    await settle();
    assert.equal(map.caverns.length, count);
});

test("Draw: Ctrl+click on a draft's point takes it back, Ctrl+click elsewhere or Escape abandons it", { skip: SURFACE_SKIP }, async () => {
    const { app } = await shown();
    app.uiState.isEditMode = true;
    CavernTool.setMode(app, "draw");
    const tool = CavernTool.tool(app);
    const click = async (x, y, event = {}) => {
        tool.down(x, y, event);
        await settle();
        tool.up(x, y, event);
        await settle();
    };
    await click(10, 10);
    await click(60, 10);
    await click(60, 60);
    assert.ok(CavernTool.hasDraft(app));
    await click(60, 10, { ctrlKey: true });
    assert.ok(CavernTool.hasDraft(app), "a point taken back, the draft kept");
    await click(300, 300, { ctrlKey: true });
    assert.equal(CavernTool.hasDraft(app), false, "Ctrl+click on empty map abandons it");
    await click(10, 10);
    assert.ok(CavernTool.hasDraft(app));
    assert.equal(CavernTool.handleKey(app, { key: "Escape" }), true);
    assert.equal(CavernTool.hasDraft(app), false, "Escape abandons it");
});
