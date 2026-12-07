// The painting tools' Painted lists (Sub B2b4b; see PaintedAreas and parts/painted-list.hbs): one
// row per thing painted with its share as text, a box for Zoom to; the Surface map's counted where
// its paint shows as the map draws it (a land biome on land, a water biome under or over water,
// one the world no longer has nowhere), worked out again only when the strokes or the sea change.
import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { installPlatform, platform } from "../../src/platform/index.js";

installPlatform({ ...platform, i18n: { localize: (key) => key, format: (key, values) => `${key}:${values.share}`, lang: "en" } });

const { PaintedAreas } = await import("../../src/studios/world/app/PaintedAreas.js");
const { MapStateManager } = await import("../../src/studios/world/app/MapStateManager.js");
const { BIOME_SIDE } = await import("../../src/studios/world/generation/BiomePlacement.js");

test("rows and boxes: each area its share to one place, or the tiny line below 0.1%", () => {
    const areas = new Map();
    PaintedAreas.grow(areas, "a", 5, 2);
    PaintedAreas.grow(areas, "a", 1, 7);
    PaintedAreas.grow(areas, "a", 3, 4);
    assert.deepEqual(areas.get("a"), { pixels: 3, bounds: { minX: 1, minY: 2, maxX: 5, maxY: 7 } });
    const rows = PaintedAreas.rows([{ key: "a", share: 0.1234 }, { key: "b", share: 0.0004 }], { nameOf: (key) => key.toUpperCase(), colourOf: () => "#123456", shareKey: "S", tinyKey: "T" });
    assert.deepEqual(rows, [{ key: "a", name: "A", colour: "#123456", area: "S:12.3" }, { key: "b", name: "B", colour: "#123456", area: "T" }]);
    const framed = [];
    PaintedAreas.zoomTo({ canvasEngine: { zoomToFeature: (points) => framed.push(points) } }, { minX: 1, minY: 2, maxX: 5, maxY: 7 });
    PaintedAreas.zoomTo({ canvasEngine: { zoomToFeature: (points) => framed.push(points) } }, undefined);
    assert.deepEqual(framed, [[{ x: 1, y: 2 }, { x: 6, y: 8 }]], "the area's pixels framed; nothing for none");
});

test("the Surface map: paint counted where it shows, kept until the strokes or the sea change", () => {
    // Biome 3 a land biome, 4 a water biome, 9 one the world no longer has
    const sides = { 3: BIOME_SIDE.LAND, 4: BIOME_SIDE.UNDERWATER };
    const palette = { 3: [1, 2, 3], 4: [4, 5, 6] };
    const derived = MapStateManager.getDerivedMapParameters;
    let worked = 0;
    MapStateManager.getDerivedMapParameters = () => {
        worked++;
        return { params: { seaLevel: 0.5, biomePalette: palette, biomeSides: sides } };
    };
    try {
        // A 4 by 2 map: the top row land, the bottom row sea
        const elevation = new Float32Array([0.8, 0.8, 0.8, 0.8, 0.1, 0.1, 0.1, 0.1]);
        const overrides = new Uint8Array([3, 3, 4, 9, 3, 4, 4, 0]);
        const history = [{}];
        const app = { mapWidth: 4, mapHeight: 2, currentBiomeOverrides: overrides, currentElevationData: elevation, bufferWaterMask: null, brushEngine: { history }, uiState: { seaLevel: 0.5 }, customBiomeColors: {} };
        const areas = PaintedAreas.surface(app);
        assert.deepEqual(areas, [
            { key: 3, pixels: 2, share: 2 / 8, bounds: { minX: 0, minY: 0, maxX: 1, maxY: 0 } },
            { key: 4, pixels: 2, share: 2 / 8, bounds: { minX: 1, minY: 1, maxX: 2, maxY: 1 } },
        ], "a land biome on land, a water biome in the sea; neither where it can't show, nor a biome the world lacks");
        assert.equal(PaintedAreas.surface(app), areas, "kept");
        assert.equal(worked, 1);
        history.push({});
        overrides[7] = 4;
        assert.equal(PaintedAreas.surface(app)[1].pixels, 3, "worked out again after a stroke");
        app.uiState = { seaLevel: 0.9 };
        assert.equal(worked, 2);
        PaintedAreas.surface(app);
        assert.equal(worked, 3, "and when the sea changes");
        assert.deepEqual(PaintedAreas.surface({ mapWidth: 0 }), [], "nothing without a map");
    } finally {
        MapStateManager.getDerivedMapParameters = derived;
    }
});
