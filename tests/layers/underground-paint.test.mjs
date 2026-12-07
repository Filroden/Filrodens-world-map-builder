// Painted biomes on an Underground map (Sub B2b4; see UndergroundPaint, UndergroundMap and the
// Biomes tool): strokes of the shared brush (PaintStrokes, as the Geology map's rock is), saved in
// the map's file in its own pixels and absent while none; painted live as they replay; laid over
// the rules' floor on open floor only, by where a biome lies; each stroke one snapshot for Undo;
// kept through Remake caverns; carried into a cut in the regional world's pixels (the crop
// fingerprint's part, only where some reach the crop, is checked in the browser). The Surface map's biome paint stays BrushEngine's.
import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { installPlatform, platform } from "../../src/platform/index.js";
import { createWebStore, MemoryRecords } from "../../src/platform/web/store.js";
import { SURFACE_SKIP, loadP0Surface, p0Studio } from "./helpers.mjs";

installPlatform({ ...platform, worldLocks: undefined, store: createWebStore(new MemoryRecords()), i18n: { localize: (key) => key, format: (key) => key, lang: "en" }, templates: { render: async () => "<p>page</p>" } });

const { PaintStrokes, PAINT_BRUSH } = await import("../../src/studios/world/tools/PaintStrokes.js");
const { RockStrokes, ROCK_BRUSH } = await import("../../src/studios/world/layers/RockStrokes.js");
const { UndergroundFile } = await import("../../src/studios/world/layers/UndergroundFile.js");
const { UndergroundPaint } = await import("../../src/studios/world/layers/UndergroundPaint.js");
const { UndergroundBiomeTool } = await import("../../src/studios/world/layers/UndergroundBiomeTool.js");

/** The first band's map, and a dry cavern's heart in map pixels with the dry floor around it. */
async function made() {
    const app = await p0Studio();
    const map = await app.underground.add({ band: { top: 0.5, bottom: 2 } });
    const floor = map.floor();
    // The cavern with the most dry floor
    const counts = new Map();
    for (let pixel = 0; pixel < floor.classes.length; pixel++) if (floor.kinds[floor.classes[pixel]].where === "floor") counts.set(map.mask[pixel], (counts.get(map.mask[pixel]) ?? 0) + 1);
    const [index] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    const pixels = [];
    for (let pixel = 0; pixel < floor.classes.length; pixel++) if (map.mask[pixel] === index) pixels.push(pixel);
    const dry = pixels.find((pixel) => floor.kinds[floor.classes[pixel]].where === "floor");
    return { app, map, index, pixels, at: { x: dry % floor.width, y: Math.floor(dry / floor.width) } };
}

test("the shared brush: the Geology map's rock painted through it as before (its limits, its saved strokes), a stroke painted live as replayed", () => {
    assert.equal(ROCK_BRUSH, PAINT_BRUSH, "one brush");
    const stroke = { rock: "granite", size: 4, points: [] };
    const live = new Uint8Array(40 * 30);
    let cursor = null;
    for (const point of [{ x: 5, y: 5 }, { x: 9, y: 7 }, { x: 20, y: 12 }, { x: 30, y: 25 }]) {
        stroke.points.push(point);
        cursor = RockStrokes.stampTo(stroke, cursor, point.x, point.y, live, 40, 30).cursor;
    }
    assert.deepEqual(RockStrokes.paint([stroke], 40, 30), live);
    assert.deepEqual(PaintStrokes.paint([stroke], 40, 30, () => live.find((value) => value)), live, "the shared piece paints the same");
    // Read safely: one field, values the map takes, sizes in range, points finite
    const read = PaintStrokes.read([{ biome: "fungusForest", size: 10, points: [{ x: 1.234, y: 2 }] }, { biome: "<b>", size: 10, points: [{ x: 1, y: 1 }] }, { biome: null, size: 1, points: [{ x: 1, y: 1 }] }, { biome: null, size: 5, points: [{ x: Infinity, y: 1 }] }, "no"], "biome", (key) => /^[a-z]+$/i.test(key));
    assert.deepEqual(read, [{ biome: "fungusForest", size: 10, points: [{ x: 1.23, y: 2 }] }]);
});

test("the file: strokes kept (by key, in order), absent while none, every one read safely", () => {
    const base = UndergroundFile.create({ number: 1, seed: "s", band: { top: 0.5, bottom: 2 } });
    assert.ok(!("strokes" in UndergroundFile.write(base)), "a map never painted saves as before");
    const strokes = [{ biome: "crystalCavern", size: 12, points: [{ x: 10, y: 10 }, { x: 20, y: 14 }] }, { biome: null, size: 6, points: [{ x: 12, y: 11 }] }];
    const written = UndergroundFile.write({ ...base, strokes });
    assert.deepEqual(written.strokes, strokes);
    assert.deepEqual(UndergroundFile.read(JSON.parse(JSON.stringify(written))).strokes, strokes);
    const hostile = UndergroundFile.read({ ...base, strokes: [{ biome: "<script>alert(1)</script>", size: 12, points: [{ x: 1, y: 1 }] }, { biome: "u3", size: 99999, points: [{ x: 1, y: 1 }] }, { biome: "u3", size: 12, points: "no" }, { biome: "u3", size: 12, points: [{ x: 1, y: 1 }] }] });
    assert.deepEqual(hostile.strokes, [{ biome: "u3", size: 12, points: [{ x: 1, y: 1 }] }], "a key with markup, a size out of range and points that aren't are dropped; a world's own key kept");
    // A cavern's whole-floor choice (B2b2's) is left behind
    assert.equal(UndergroundFile.caverns([{ id: "h1", points: [0, 0, 10, 0, 10, 10], rockM: 500, floor: "fungusForest" }], { rootW: 100, rootH: 100, band: { top: 0.5, bottom: 2 }, seed: 1 })[0].floor, undefined);
});

test("painted: live as replayed, on dry floor only, one snapshot for Undo, kept through Remake caverns; Erase back to the rules", { skip: SURFACE_SKIP }, async () => {
    const { app, map, pixels, at } = await made();
    const ruled = map.floor().classes.slice();
    const crystal = map.floor().kinds.findIndex((kind) => kind.key === "crystalCavern");
    assert.ok(map.beginStroke("crystalCavern", 30));
    const bounds = map.extendStroke(at.x, at.y);
    assert.ok(bounds, "the stroke's pixels");
    map.extendStroke(at.x + 10, at.y + 4);
    const live = map.floor().classes.slice();
    const done = map.endStroke();
    assert.ok(done && map.changed);
    assert.equal(map.strokeCount, 1);
    const floor = map.floor();
    assert.deepEqual(floor.classes, live, "the floor at the stroke's end is the live one");
    // Replayed from the file: the same floor
    const placeOf = (key) => map.biomeTable().find((row) => row.key === key)?.where ?? null;
    const replayed = UndergroundPaint.paint(map.file.strokes, floor.width, floor.height, UndergroundPaint.codes(map.file.strokes), placeOf);
    assert.ok(replayed.floor.some((value) => value) && replayed.shore.every((value) => !value), "the stroke paints the dry floor's paint alone");
    let painted = 0;
    for (const pixel of pixels) {
        const was = floor.kinds[ruled[pixel]];
        if (floor.classes[pixel] === crystal && ruled[pixel] !== crystal) painted++;
        if (was.group !== "floor" || was.where !== "floor") assert.equal(floor.classes[pixel], ruled[pixel], "shore and water untouched by a dry-floor biome");
    }
    assert.ok(painted > 0, "dry floor painted");
    for (let pixel = 0; pixel < ruled.length; pixel++) if (map.mask[pixel] < 0) assert.equal(floor.classes[pixel], 0, "rock never painted");
    assert.equal(map.paintedAt(at.x, at.y), "crystalCavern", "Inspect reads it painted");
    // Undo: the map as it was
    map.restore(done.before);
    assert.equal(map.strokeCount, 0);
    assert.deepEqual(map.floor().classes, ruled);
    map.restore({ ...done.before, file: { ...map.file, strokes: [done.stroke] } });
    // Erase: back to the rules
    assert.ok(map.beginStroke(null, 60));
    map.extendStroke(at.x + 5, at.y + 2);
    map.endStroke();
    assert.deepEqual(map.floor().classes, ruled, "the rules' floor again");
    assert.equal(map.paintedAt(at.x, at.y), null);
    // Painted again, then Remake caverns with a new seed: the strokes kept
    map.beginStroke("crystalCavern", 30);
    map.extendStroke(at.x, at.y);
    map.endStroke();
    const strokes = map.file.strokes;
    await map.remake({ seed: "another" });
    assert.deepEqual(map.file.strokes, strokes, "kept through Remake caverns");
    // View only paints nothing
    app.viewOnly = true;
    assert.equal(map.beginStroke("crystalCavern", 30), false);
});

test("the Biomes tool's bar: Paint and Erase, the biomes by place with Erase standing in while erasing; a biome chosen is painted", { skip: SURFACE_SKIP }, async () => {
    const { app, map } = await made();
    Object.defineProperty(app, "undergroundShown", { value: map, configurable: true });
    assert.deepEqual(UndergroundBiomeTool.toolbarModes(app).map((mode) => [mode.value, mode.active]), [["paint", true], ["erase", false]]);
    let bar = UndergroundBiomeTool.barContext(app);
    assert.equal(bar.brush, true);
    assert.deepEqual(bar.select.groups.map((group) => group.label), ["FILRODENSWMB.UI.UndergroundRulesFloorHeading", "FILRODENSWMB.UI.UndergroundRulesShoreHeading"]);
    assert.equal(bar.select.groups.flatMap((group) => group.options).filter((option) => option.selected).length, 1, "one biome chosen");
    UndergroundBiomeTool.setMode(app, "erase");
    bar = UndergroundBiomeTool.barContext(app);
    assert.ok(bar.select.placeholder.selected && bar.select.groups.flatMap((group) => group.options).every((option) => !option.selected), "Erase stands in");
    app.uiState.undergroundBrushBiome = "shore";
    UndergroundBiomeTool.chosen(app);
    assert.equal(UndergroundBiomeTool.mode(app), "paint");
    assert.equal(UndergroundBiomeTool.biome(app), "shore");
    app.uiState.undergroundBrushBiome = "u99";
    assert.notEqual(UndergroundBiomeTool.biome(app), "u99", "a biome the world lacks is not painted");
});

// The crop fingerprint's part (a stroke inside the crop only) is the browser check's, which has a whole studio
test("through a cut: the strokes reaching the crop moved into the regional world's pixels", { skip: SURFACE_SKIP }, async () => {
    const { app, map, at } = await made();
    const world = { zoom: 4, originX: 600, originY: 400, rootW: 2000, rootH: 1600 };
    const { mapData } = loadP0Surface();
    const frame = map.frame();
    // A stroke inside the crop, at its corner in this map's pixels
    const inside = { x: (world.originX - frame.originX) * frame.zoom + 20, y: (world.originY - frame.originY) * frame.zoom + 20 };
    map.file = { ...map.file, strokes: [{ biome: "crystalCavern", size: 10, points: [inside] }, { biome: "crystalCavern", size: 10, points: [{ x: 1, y: 1 }] }] };
    const [file] = app.underground.filesForCut({ mapWidth: 800, mapHeight: 600, world, params: mapData.params });
    const zoomScale = world.zoom / frame.zoom;
    assert.equal(file.strokes.length, 1, "only the stroke reaching the crop");
    assert.equal(file.strokes[0].size, 10 * zoomScale, "its radius scaled with the crop");
    assert.ok(Math.abs(file.strokes[0].points[0].x - 20 * zoomScale) < 0.01 && Math.abs(file.strokes[0].points[0].y - 20 * zoomScale) < 0.01, "its point in the regional world's pixels");
    void at;
});

test("Painted biomes (Sub B2b4b): what the floor shows painted, by biome, with its share of the floor and its box; Erase takes it off", { skip: SURFACE_SKIP }, async () => {
    const { map, at } = await made();
    assert.deepEqual(map.paintedBiomes, [], "none before painting");
    const ruled = map.floor().classes.slice();
    map.beginStroke("crystalCavern", 30);
    map.extendStroke(at.x, at.y);
    map.endStroke();
    const floor = map.floor();
    const crystal = floor.kinds.findIndex((kind) => kind.key === "crystalCavern");
    let pixels = 0;
    let open = 0;
    for (let pixel = 0; pixel < ruled.length; pixel++) {
        if (floor.kinds[ruled[pixel]].group === "floor") open++;
        if (floor.classes[pixel] === crystal && ruled[pixel] !== crystal) pixels++;
    }
    const list = map.paintedBiomes;
    assert.equal(list.length, 1);
    assert.equal(list[0].key, "crystalCavern");
    assert.equal(list[0].pixels, pixels, "the pixels the paint changed");
    assert.equal(list[0].share, pixels / open, "a share of the open floor");
    const { bounds } = list[0];
    assert.ok(bounds.minX <= at.x && at.x <= bounds.maxX && bounds.minY <= at.y && at.y <= bounds.maxY, "its box holds the stroke");
    assert.equal(map.paintedBiomes, list, "worked out once for the floor and the strokes");
    // The panel's rows: name, colour, share as text
    const rows = UndergroundBiomeTool.panel({ undergroundShown: map }).biomes;
    assert.equal(rows.length, 1);
    assert.equal(rows[0].key, "crystalCavern");
    assert.ok(rows[0].colour && rows[0].name);
    // Erase over it: gone from the list, though the strokes are kept
    map.beginStroke(null, 60);
    map.extendStroke(at.x, at.y);
    map.endStroke();
    assert.equal(map.strokeCount, 2);
    assert.deepEqual(map.paintedBiomes, []);
});
