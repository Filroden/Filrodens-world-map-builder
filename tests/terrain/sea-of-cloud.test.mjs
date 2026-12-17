// The terrain pipeline's pieces for a map over another (Layers 4a, the Aerial map): a map with no
// sea of cloud and no climate beneath (every Surface map, and every world with no Aerial map) is
// made exactly as before, byte for byte (its derived settings, its packed image and its climate);
// a sea of cloud only marks the sea in the packed image's alpha, the rest the same; and a climate
// beneath stands in for latitude, noise and season, cooled by the map's own ground alone.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { installPlatform, platform } from "../../src/platform/index.js";

installPlatform({ ...platform, i18n: { localize: (key) => key, format: (key) => key, lang: "en" } });
const { MapStateManager } = await import("../../src/studios/world/app/MapStateManager.js");
const { ProceduralEngine } = await import("../../src/studios/world/generation/ProceduralEngine.js");

const W = 240;
const H = 160;
const ISLAND = [
    { x: 40, y: 40 },
    { x: 180, y: 30 },
    { x: 200, y: 120 },
    { x: 60, y: 130 },
];

/** The map's derived settings, with its own settings over the defaults. */
function paramsFor(over = {}) {
    const state = { ...MapStateManager.buildDefaultUiState(W, H), seaLevel: 0.4, generationEngine: "guided", ...over };
    return MapStateManager.getDerivedMapParameters(state, {}).params;
}

/** A Guided map from one mask, its packed image and its climate. */
function made(params) {
    const engine = new ProceduralEngine("CLOUD");
    const job = engine.prepareGuidedDetail(W, H, params, [{ id: "m1", name: "Isle", operation: "add", points: ISLAND }]);
    const elevation = new Float32Array(W * H);
    engine.generateDetailRows(W, H, params, job, 0, H, elevation);
    const water = new Float32Array(W * H);
    const aux = new Uint8ClampedArray(W * H * 4);
    engine.paintTerrainAux(elevation, W, H, params.seaLevel, water, params, aux);
    const moisture = new Float32Array(W * H);
    const temperature = new Float32Array(W * H);
    engine.generateClimateData(elevation, W, H, params, moisture, temperature);
    return { elevation, aux, moisture, temperature };
}

const hash = (array) => createHash("sha256").update(Buffer.from(array.buffer, array.byteOffset, array.byteLength)).digest("hex").slice(0, 16);

test("a map with no sea of cloud and no climate beneath is made as before: no new settings, every packed pixel opaque", () => {
    const params = paramsFor();
    assert.ok(!("cloudSea" in params), "no sea of cloud");
    assert.equal(params.climate.base, undefined, "no climate beneath");
    const plain = made(params);
    for (let p = 3; p < plain.aux.length; p += 4) assert.equal(plain.aux[p], 255);
    // A setting of false or a base of null is no different
    const off = made(paramsFor({ cloudSea: false, climateBase: null }));
    assert.deepEqual([hash(off.aux), hash(off.temperature), hash(off.moisture)], [hash(plain.aux), hash(plain.temperature), hash(plain.moisture)]);
});

test("a sea of cloud marks the sea in the packed image's alpha and changes nothing else", () => {
    const plain = made(paramsFor());
    const cloud = made(paramsFor({ cloudSea: true }));
    assert.equal(hash(cloud.elevation), hash(plain.elevation), "the same ground");
    let sea = 0;
    for (let i = 0; i < W * H; i++) {
        const isSea = cloud.elevation[i] < 0.4;
        if (isSea) sea++;
        assert.equal(cloud.aux[i * 4 + 3], isSea ? 0 : 255);
        for (let c = 0; c < 3; c++) assert.equal(cloud.aux[i * 4 + c], plain.aux[i * 4 + c]);
    }
    assert.ok(sea > 0 && sea < W * H);
});

test("a climate beneath stands in for latitude, noise and season; the map's own ground still cools it", () => {
    // A base of two columns, cold in the west and warm in the east, a block of half the map
    const values = new Uint8Array([51, 204, 51, 204]);
    const base = { columns: 2, rows: 2, block: W / 2, values, warmth: 0.1 };
    const over = made(paramsFor({ climateBase: base }));
    const at = (x, y) => over.temperature[y * W + x];
    const ground = (x, y) => over.elevation[y * W + x];
    // Low ground on the island's west and east: the base plus Warmth, cooled only by its own height
    const cooled = (x, y) => ProceduralEngine.baseTemperatureAt(base, x, y) + 0.1 - (Math.max(0, ground(x, y) - 0.4) / 0.6) * paramsFor().climate.altCooling;
    for (const [x, y] of [[70, 80], [170, 80], [120, 90]]) assert.ok(Math.abs(at(x, y) - Math.max(0, Math.min(1, cooled(x, y)))) < 1e-5, `(${x}, ${y})`);
    assert.ok(at(170, 80) > at(70, 80), "warm beneath, warm above");
    // Read safely: a base of the wrong shape is none
    const broken = made(paramsFor({ climateBase: { ...base, values: [1, 2] } }));
    assert.equal(hash(broken.temperature), hash(made(paramsFor()).temperature));
});
