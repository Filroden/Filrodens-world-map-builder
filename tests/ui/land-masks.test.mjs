// A Guided map's land masks on the Caverns tool's modes (FA4c 3.4, Ken's §10, 7; see MaskTool):
// Draw by clicks, finished by Enter (right-click and a double-click too), Backspace or Ctrl+click
// on a point taking one back, Escape or Ctrl+click on empty map abandoning it; Select choosing with
// editing off and, while drawing, moving, adding and removing points; Move and Resize; Ctrl+click
// removing a mask; Escape never letting go. Each change one undo step (the snapshot pushed once).
import assert from "node:assert/strict";
import { test } from "node:test";

const { installPlatform, platform } = await import("../../src/platform/index.js");
installPlatform({ ...platform, i18n: { localize: (key) => key, format: (key) => key, lang: "en" } });
const { FILRODENSWMB } = await import("../../src/config.js");
const { MaskTool } = await import("../../src/studios/world/app/MaskTool.js");
const { MapStateManager } = await import("../../src/studios/world/app/MapStateManager.js");
const { LandMaskEditor } = await import("../../src/studios/world/app/FeatureEditors.js");
const { CanvasHints } = await import("../../src/studios/world/canvas/CanvasHints.js");
const { MapTools } = await import("../../src/studios/world/app/MapTools.js");

let steps = 0;
MapStateManager.pushVectorState = () => steps++;
const opened = [];
LandMaskEditor.open = async (_app, id) => opened.push(id);

/** A stand-in Guided map with one square mask, "isle", from (100, 100) to (200, 200). */
function studio({ edit = true, mode = "select", viewOnly = false } = {}) {
    steps = 0;
    opened.length = 0;
    const drawn = [];
    let next = 0;
    const app = {
        activeTool: "scene",
        viewOnly,
        mapWidth: 400,
        mapHeight: 400,
        uiState: { generationEngine: "guided", isEditMode: edit, maskMode: mode, sceneMode: "addMask" },
        landMasks: [{ id: "isle", name: "Landmass 1", operation: "add", points: [{ x: 100, y: 100 }, { x: 200, y: 100 }, { x: 200, y: 200 }, { x: 100, y: 200 }] }],
        activeLandMaskId: null,
        canvasEngine: { stage: { scale: { x: 1 } }, drawMaskEdit: (overlay) => drawn.push(overlay) },
        view: { render() {} },
        changed: 0,
        landMasksChanged() {
            this.changed++;
        },
        newLandMask: (operation, points) => ({ id: `m${++next}`, name: `Mask ${next}`, operation, points }),
        maskOperation: () => ({ subtractMask: "subtract" })[MaskTool.kind(app)] ?? "add",
        _repaintVectors() {},
    };
    return { app, drawn, tool: MaskTool.tool(app) };
}

const click = (tool, x, y, event = {}) => {
    tool.down(x, y, event);
    tool.up(x, y, event);
};
const drag = (tool, from, to, event = {}) => {
    tool.down(...from, event);
    tool.move(...to, event);
    tool.up(...to, event);
};
const isle = (app) => app.landMasks.find((mask) => mask.id === "isle");

test("Draw: clicks add points, Backspace and Ctrl+click on a point take one back, Enter makes the mask of Draw's kind as one step", () => {
    const { app, tool, drawn } = studio({ mode: "draw" });
    app.uiState.sceneMode = "subtractMask";
    for (const [x, y] of [[10, 10], [60, 10], [60, 60], [10, 60]]) click(tool, x, y);
    assert.equal(drawn.at(-1).draft.length, 8, "the draft drawn on the overlay");
    assert.equal(MaskTool.handleKey(app, { key: "Backspace" }), true);
    click(tool, 60, 60);
    assert.equal(MaskTool.handleKey(app, { key: "z", ctrlKey: true }), true, "Ctrl+Z takes a point back while drawing");
    click(tool, 60, 10, { ctrlKey: true });
    assert.equal(drawn.at(-1).draft.length, 4);
    click(tool, 30, 60);
    assert.equal(app.landMasks.length, 1, "a draft is no mask");
    assert.equal(MaskTool.handleKey(app, { key: "Enter" }), true);
    assert.equal(app.landMasks.length, 2);
    const made = app.landMasks[1];
    assert.equal(made.operation, "subtract");
    assert.deepEqual(made.points, [{ x: 10, y: 10 }, { x: 60, y: 60 }, { x: 30, y: 60 }]);
    assert.equal(app.activeLandMaskId, made.id, "chosen once made");
    assert.deepEqual([steps, app.changed], [1, 1], "one undo step, and the land shaped again");
    assert.equal(MaskTool.hasDraft(app), false);
});

test("Draw: Escape or Ctrl+click on empty map abandons a draft; too few points make nothing; a click past the buffer adds none", () => {
    const { app, tool } = studio({ mode: "draw" });
    click(tool, 10, 10);
    click(tool, 300, 300, { ctrlKey: true });
    assert.equal(MaskTool.hasDraft(app), false);
    click(tool, 10, 10);
    assert.equal(MaskTool.handleKey(app, { key: "Escape" }), true);
    assert.equal(MaskTool.hasDraft(app), false);
    assert.equal(MaskTool.handleKey(app, { key: "Escape" }), false, "nothing left for Escape");
    click(tool, 10, 10);
    click(tool, 20, 10);
    MaskTool.finishDraft(app);
    assert.deepEqual([app.landMasks.length, steps], [1, 0]);
    click(tool, -FILRODENSWMB.UI.CANVAS_BUFFER - 5, 10);
    assert.equal(MaskTool.hasDraft(app), false);
});

test("a mask finished as its map is left is made on it, but not opened in the inspector over the next map", () => {
    const { app, tool } = studio({ mode: "draw" });
    for (const [x, y] of [[10, 10], [300, 10], [300, 300]]) click(tool, x, y);
    const before = app.landMasks.length;
    opened.length = 0;
    assert.equal(MaskTool.finishDraft(app, { open: false }), true);
    assert.deepEqual([app.landMasks.length, opened.length, MaskTool.hasDraft(app)], [before + 1, 0, false]);
});

test("Select with editing off chooses and lets go, Ctrl+click too, never removing (Ken's FA4c tests, A); Escape never lets go", () => {
    const { app, tool } = studio({ edit: false });
    assert.equal(MapTools.pointer(app), tool, "Select takes the map's clicks with editing off");
    assert.equal(MapTools.picksWhenOff(app), true);
    click(tool, 150, 150);
    assert.equal(app.activeLandMaskId, "isle");
    assert.deepEqual(opened, ["isle"], "opened in the inspector");
    assert.equal(MaskTool.handleKey(app, { key: "Escape" }), false);
    assert.equal(app.activeLandMaskId, "isle");
    click(tool, 350, 350);
    assert.equal(app.activeLandMaskId, null, "a click on empty map lets go");
    click(tool, 150, 150, { ctrlKey: true });
    assert.deepEqual([app.landMasks.length, steps, app.activeLandMaskId], [1, 0, "isle"], "Ctrl+click chooses, as a click does");
    assert.equal(MaskTool.handleKey(app, { key: "Delete" }), false, "and Delete does nothing");
    // With editing on, Select still never removes a mask
    app.uiState.isEditMode = true;
    click(tool, 150, 150, { ctrlKey: true });
    assert.equal(MaskTool.handleKey(app, { key: "Delete" }), false);
    assert.equal(app.landMasks.length, 1);
});

test("Select while drawing: drag a point, Shift+click the outline to add one, Ctrl+click a point to remove it; each one step at the release", () => {
    const { app, tool } = studio();
    MaskTool.choose(app, "isle", { open: false });
    tool.down(200, 200, {});
    tool.move(250, 230, {});
    assert.deepEqual(isle(app).points[2], { x: 200, y: 200 }, "unchanged until the release");
    tool.up(250, 230, {});
    assert.deepEqual(isle(app).points[2], { x: 250, y: 230 });
    click(tool, 150, 100, { shiftKey: true });
    assert.equal(isle(app).points.length, 5);
    assert.deepEqual(isle(app).points[1], { x: 150, y: 100 });
    click(tool, 150, 100, { ctrlKey: true });
    assert.equal(isle(app).points.length, 4);
    assert.equal(steps, 3);
    // Never fewer than three points
    isle(app).points.pop();
    click(tool, 100, 100, { ctrlKey: true });
    assert.equal(isle(app).points.length, 3);
});

test("Move drags a mask whole, kept within the buffer; Resize scales the chosen one by a corner of its box; Ctrl+click removes in both", () => {
    const { app, tool } = studio({ mode: "move" });
    drag(tool, [150, 150], [170, 160]);
    assert.deepEqual(isle(app).points[0], { x: 120, y: 110 });
    assert.equal(steps, 1);
    const buffer = FILRODENSWMB.UI.CANVAS_BUFFER;
    drag(tool, [150, 150], [150 - 10000, 150]);
    assert.equal(Math.min(...isle(app).points.map((point) => point.x)), -buffer, "stopped at the buffer, its outline kept");
    MaskTool.setMode(app, "resize");
    app.landMasks[0].points = [{ x: 100, y: 100 }, { x: 200, y: 100 }, { x: 200, y: 200 }, { x: 100, y: 200 }];
    drag(tool, [200, 200], [250, 250]);
    assert.deepEqual(isle(app).points[0], { x: 50, y: 50 }, "scaled about its middle");
    const before = steps;
    click(tool, 150, 150, { ctrlKey: true });
    assert.deepEqual([app.landMasks.length, steps - before], [0, 1], "Ctrl+click removes, one step");
});

test("Delete removes the chosen mask in Move and Resize, never in Select; the hint and the sheet follow the mode", () => {
    const { app } = studio({ mode: "move" });
    MaskTool.choose(app, "isle", { open: false });
    assert.equal(MaskTool.handleKey(app, { key: "Delete" }), true);
    assert.equal(app.landMasks.length, 0);
    for (const mode of ["select", "draw", "move", "resize"]) {
        const context = CanvasHints.resolveContext({ isEditMode: true, activeTool: "scene", maskMode: mode });
        assert.equal(context, `mask${mode.charAt(0).toUpperCase()}${mode.slice(1)}`);
        assert.ok(FILRODENSWMB.UI.CANVAS_HINTS.CONTEXTS[context].length > 0);
    }
    assert.equal(CanvasHints.resolveContext({ isEditMode: true, activeTool: "scene", maskMode: null }), "view", "not a Guided map");
    // Select with editing off only chooses: no point actions in its hint (Ken, FA4c's tests)
    assert.equal(CanvasHints.resolveContext({ isEditMode: true, editing: false, activeTool: "scene", maskMode: "select" }), "maskSelectOff");
    assert.deepEqual(FILRODENSWMB.UI.CANVAS_HINTS.CONTEXTS.maskSelectOff, ["SelectMask"]);
    assert.equal(CanvasHints.resolveContext({ isEditMode: true, editing: false, activeTool: "undergroundCaverns", cavernMode: "select" }), "cavernsSelectOff");
    // Not a Guided map: no masks to edit
    app.uiState.generationEngine = "standard";
    assert.equal(MapTools.pointer(app), null);
    assert.deepEqual(MapTools.modeGroups?.(app) ?? [], []);
});
