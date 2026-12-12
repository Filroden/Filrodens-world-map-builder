// Painting on every map in one form (FA4c 2.2, 2.7, 2.8, 2.9): the shared paint pointer (a tool's
// own press first, Alt+click to pick, a stroke begun, painted on and ended, the ring shown on every
// move, mid-stroke too, with a crosshair under a ring too large to be the pointer), Rock and
// deposits' bar keeping its rock in Erase, its Start painting, and the painting panels' order.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const read = (path) => readFileSync(join(ROOT, path), "utf8");

const { installPlatform, platform } = await import("../../src/platform/index.js");
installPlatform({ ...platform, i18n: { localize: (key) => key, format: (key) => key, lang: "en" } });
const { FILRODENSWMB } = await import("../../src/config.js");
const { PaintPointer } = await import("../../src/studios/world/tools/PaintPointer.js");
const { GeologyRockTool } = await import("../../src/studios/world/layers/GeologyRockTool.js");
const { MapTools } = await import("../../src/studios/world/app/MapTools.js");
const { WORLD_DEFINITION } = await import("../../src/studios/world/definition.js");

/** A stand-in studio whose canvas records the ring, and a pointer over a stand-in tool. */
function painter(spec = {}) {
    const did = [];
    const rings = [];
    const canvas = { style: { cursor: "" } };
    const app = {
        canvasEngine: {
            app: { canvas },
            updateBrushCursor: (x, y, size, visible) => rings.push(visible ? [x, y, size] : null),
            brushCursorCss: (fallback) => fallback,
        },
    };
    let stroking = false;
    const pointer = PaintPointer.make(app, {
        size: () => 12,
        stroking: () => stroking,
        begin: (_app, x, y) => (did.push(["begin", x, y]), (stroking = true)),
        extend: (_app, x, y) => did.push(["extend", x, y]),
        end: () => (did.push(["end"]), (stroking = false)),
        ...spec,
    });
    return { app, did, rings, canvas, pointer };
}

test("a stroke: begun and painted at the press, painted on with the ring on every move, ended once", () => {
    const { did, rings, canvas, pointer } = painter();
    pointer.hover(5, 5);
    assert.deepEqual(rings.at(-1), [5, 5, 12]);
    assert.equal(canvas.style.cursor, "crosshair", "a ring too large to be the pointer has a crosshair under it, on every map");
    pointer.down(10, 10, {});
    pointer.move(20, 10, {});
    assert.deepEqual(rings.at(-1), [20, 10, 12], "the ring follows mid-stroke");
    pointer.up(20, 10, {});
    pointer.up(20, 10, {});
    pointer.move(30, 10, {});
    assert.deepEqual(did, [["begin", 10, 10], ["extend", 10, 10], ["extend", 20, 10], ["end"]]);
    pointer.leave();
    assert.equal(rings.at(-1), null);
});

test("the tool's own press comes first; Alt+click picks where the tool picks; cancel ends a stroke left", () => {
    const picked = [];
    let picks = true;
    const { did, pointer } = painter({ press: (_app, x) => x < 0, pick: (_app, x, y) => picked.push([x, y]), picks: () => picks });
    pointer.down(-5, 0, {});
    assert.deepEqual(did, [], "taken by the tool's press");
    pointer.down(10, 10, { altKey: true });
    assert.deepEqual(picked, [[10, 10]]);
    assert.deepEqual(did, []);
    picks = false;
    pointer.down(10, 10, { altKey: true });
    assert.equal(did[0][0], "begin", "no pick in this mode: Alt+drag paints");
    pointer.cancel();
    assert.deepEqual(did.at(-1), ["end"]);
});

test("a mode that doesn't brush hides the ring and shows the tool's own pointer", () => {
    const { rings, canvas, pointer, did } = painter({ brushing: () => false, cursor: () => "pointer" });
    pointer.hover(5, 5);
    assert.equal(rings.at(-1), null);
    assert.equal(canvas.style.cursor, "pointer");
    pointer.down(5, 5, {});
    assert.deepEqual(did, [], "nothing painted");
});

test("Rock and deposits: Start painting in Select (decision 65), the brush in Paint and Erase, the rock kept on the bar in Erase", () => {
    const rock = WORLD_DEFINITION.tools.find((tool) => tool.id === GeologyRockTool.ID);
    assert.equal(rock.stateWord.select, "painting");
    const app = { activeTool: GeologyRockTool.ID, uiState: { geologyMode: "select", geologyRock: "granite" } };
    assert.equal(MapTools.brush(app), false);
    for (const mode of ["paint", "erase"]) {
        app.uiState.geologyMode = mode;
        assert.equal(MapTools.brush(app), true, mode);
        const select = GeologyRockTool.barContext(app).paint.select;
        assert.ok(select, `the rock stays on the bar in ${mode}`);
        assert.equal(select.placeholder.selected, mode === "erase");
        assert.equal(select.options.some((option) => option.selected), mode === "paint");
    }
    // A rock chosen while erasing paints it next
    GeologyRockTool.chosen(app);
    assert.equal(app.uiState.geologyMode, "paint");
    app.uiState.geologyMode = "place";
    assert.equal(GeologyRockTool.barContext(app).paint.select, null);
});

test("the painting panels in the Surface map's form: Rock and deposits' order, Underground Biomes' how-to in the canvas hints", () => {
    const rock = read("templates/world/tools-geologyRock.hbs");
    const at = ["fwmb-goto", 'id="geologyPainted"', 'id="geologyPlaced"', 'id="geologyChanged"', 'id="geologyLegend"'].map((mark) => rock.indexOf(mark));
    assert.ok(at.every((index) => index > 0));
    assert.deepEqual([...at].sort((a, b) => a - b), at, "Go, Painted rock, Placed, Changed, the legend");
    assert.doesNotMatch(rock, /GeologyKeptHint/, "no loose note: the lists' hints say what a refresh keeps");
    const underground = read("templates/world/tools-undergroundBiomes.hbs");
    assert.doesNotMatch(underground, /undergroundBiomesPainting/);
    const { CONTEXTS } = FILRODENSWMB.UI.CANVAS_HINTS;
    assert.ok(CONTEXTS.undergroundBiomesPaint.includes("BiomesWhere") && CONTEXTS.undergroundBiomesErase.includes("EraseBiomesBack"));
});
