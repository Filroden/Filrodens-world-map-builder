// A tectonic feature whose line, with the whole of its reach, lies off the map (dragged away from
// it, or left outside by a smaller map) changes nothing on it, and never stops the terrain.
import assert from "node:assert/strict";
import { test } from "node:test";
import { installPlatform, platform } from "../../src/platform/index.js";

installPlatform({ ...platform, i18n: { localize: (key) => key, format: (key) => key, lang: "en" } });
const { FILRODENSWMB } = await import("../../src/config.js");
const { MapStateManager } = await import("../../src/studios/world/app/MapStateManager.js");
const { ProceduralEngine } = await import("../../src/studios/world/generation/ProceduralEngine.js");
const { TectonicFeatureEngine } = await import("../../src/studios/world/generation/TectonicFeatureEngine.js");

const SIZE = 400;
const SEA_LEVEL = 0.35;
const { simplex } = new ProceduralEngine("FEATURES");
const state = { ...MapStateManager.buildDefaultUiState(SIZE, SIZE), terrainVersion: FILRODENSWMB.TERRAIN_VERSION.REVISION_3, world: null, seaLevel: SEA_LEVEL, generationEngine: "advanced" };
const { params } = MapStateManager.getDerivedMapParameters(state, {});

/** The land after one feature along a line, over a flat map. */
function applied(type, points) {
    const fault = { id: "f", type, revision: FILRODENSWMB.TECTONICS.FEATURES.REVISION, thickness: 30, strength: 0.5, points };
    const elevation = new Float32Array(SIZE * SIZE).fill(0.5);
    TectonicFeatureEngine.apply(elevation, elevation, [fault], { width: SIZE, height: SIZE, simplex, seaLevel: SEA_LEVEL, frame: { zoom: 1, originX: 0, originY: 0, rootSize: SIZE }, params });
    return elevation;
}

for (const type of ["range", "subduction", "rift", "hotspot"]) {
    test(`a ${type} wholly beside the map leaves it as it was; one across it does not`, () => {
        for (const [x, y] of [[-900, 80], [1300, 80], [80, -900], [80, 1300]]) {
            const elevation = applied(type, [{ x, y }, { x: x + 10, y: y + 40 }]);
            assert.ok(elevation.every((height) => height === 0.5), `at ${x}, ${y}`);
        }
        assert.ok(applied(type, [{ x: 100, y: 100 }, { x: 300, y: 260 }]).some((height) => height !== 0.5));
    });
}
