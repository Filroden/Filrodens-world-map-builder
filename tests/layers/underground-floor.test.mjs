// An Underground map's floor (Sub B2a2b2a; see UndergroundFloor): each dry cavern's biome from the
// draft table by the seepage above it (kept on the cavern since this step, read from the digest
// for a cavern made before), dark water by its kind, shores beside it and inside it, the dry floor
// one flat tone and dark water deeper towards its middle. Then on the module's P0JBVA: every dry cavern keeps its
// seepage (on its record since Sub B2b1), every kind the table offers found, and the floor quick
// enough to make as a map opens.
import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { SURFACE_SKIP, loadP0Underground } from "./helpers.mjs";

const { installPlatform, platform } = await import("../../src/platform/index.js");
installPlatform({ ...platform, worldLocks: undefined, i18n: { localize: (key) => key, format: (key) => key, lang: "en" } });
const { FILRODENSWMB } = await import("../../src/config.js");
const { UNDER_WATER, UndergroundFloor } = await import("../../src/studios/world/layers/UndergroundFloor.js");
const { UndergroundFile } = await import("../../src/studios/world/layers/UndergroundFile.js");

const kind = (key) => UndergroundFloor.kindOf(key);
const SHOW_ALL = { caverns: true, water: true };

/**
 * A small map of caverns, each a square of the mask: a dry cavern per biome (its seepage given or
 * not), a dark lake deep enough to keep a shore, a small one that isn't, an underground sea, and a
 * dry cavern touching the sea.
 */
function sample() {
    const width = 60;
    const height = 40;
    const mask = new Int32Array(width * height).fill(-1);
    const square = (cavern, x0, y0, side) => {
        for (let y = y0; y < y0 + side; y++) for (let x = x0; x < x0 + side; x++) mask[y * width + x] = cavern;
    };
    const nodes = [
        { kind: "cavern", moisture: 0.8 },
        { kind: "cavern", moisture: 0.5 },
        { kind: "cavern", moisture: 0.1 },
        { kind: "cavern" },
        { kind: "lake" },
        { kind: "lake" },
        { kind: "sea" },
        { kind: "cavern", moisture: 0.8 },
    ];
    square(0, 2, 2, 10);
    square(1, 14, 2, 10);
    square(2, 26, 2, 10);
    square(3, 38, 2, 10);
    square(4, 2, 16, 12);
    square(5, 18, 18, 3);
    square(6, 26, 16, 14);
    // A dry cavern touching the sea's right side
    square(7, 40, 20, 6);
    return { width, height, mask, network: { nodes } };
}

const at = (floor, x, y) => floor.classes[y * floor.width + x];

test("each dry cavern's biome by the seepage above it; one with none read from the digest, or Lichen floor", () => {
    const spec = sample();
    const floor = UndergroundFloor.of(spec);
    assert.equal(at(floor, 6, 6), kind("fungusForest"));
    assert.equal(at(floor, 18, 6), kind("lichenFloor"));
    assert.equal(at(floor, 30, 6), kind("crystalCavern"));
    assert.equal(at(floor, 42, 6), kind(FILRODENSWMB.UNDERGROUND.FALLBACK_BIOME), "no seepage kept and none to read");
    assert.equal(at(floor, 0, 0), 0, "rock");
    // A cavern made before its seepage was kept reads it from the digest as it is now
    const read = UndergroundFloor.of({ ...spec, moistureOf: (node) => (node === spec.network.nodes[3] ? 0.9 : null) });
    assert.equal(at(read, 42, 6), kind("fungusForest"));
    assert.equal(at(read, 6, 6), kind("fungusForest"), "a seepage kept wins over the digest's");
});

test("dark water by its kind; a shore ring inside water deep enough, and dry floor beside water its shore", () => {
    const floor = UndergroundFloor.of(sample());
    assert.equal(at(floor, 8, 22), kind("darkLake"), "the middle of the dark lake");
    assert.equal(at(floor, 2, 22), kind("lakeShore") | UNDER_WATER, "its edge: a shore inside the water");
    assert.equal(at(floor, 19, 19), kind("darkLake"), "a small lake keeps no ring");
    assert.equal(at(floor, 18, 18), kind("darkLake"));
    assert.equal(at(floor, 33, 23), kind("darkSea"));
    assert.equal(at(floor, 26, 23), kind("seaShore") | UNDER_WATER);
    assert.equal(at(floor, 40, 23), kind("seaShore"), "dry floor touching the sea: its shore");
    assert.equal(at(floor, 45, 23), kind("fungusForest"), "and further from it, its biome");
});

test("Show's parts: hidden floor and water drawn as rock; a shore inside water drawn as that water while Caverns is hidden", () => {
    const floor = UndergroundFloor.of(sample());
    const ring = at(floor, 2, 22);
    const dry = at(floor, 6, 6);
    const water = at(floor, 8, 22);
    assert.equal(UndergroundFloor.shownKind(dry, SHOW_ALL), kind("fungusForest"));
    assert.equal(UndergroundFloor.shownKind(dry, { caverns: false, water: true }), 0);
    assert.equal(UndergroundFloor.shownKind(ring, SHOW_ALL), kind("lakeShore"));
    assert.equal(UndergroundFloor.shownKind(ring, { caverns: false, water: true }), kind("darkLake"));
    assert.equal(UndergroundFloor.shownKind(ring, { caverns: false, water: false }), 0);
    assert.equal(UndergroundFloor.shownKind(water, { caverns: true, water: false }), 0);
    assert.equal(UndergroundFloor.shownKind(at(floor, 40, 23), { caverns: false, water: true }), 0, "a dry shore is floor");
});

test("the dry floor one flat tone; dark water deeper at its middle; the wall's distance rising from the wall", () => {
    const floor = UndergroundFloor.of(sample());
    const wall = (x, y) => floor.wall[y * floor.width + x];
    assert.equal(wall(0, 0), 0);
    assert.ok(wall(2, 6) < wall(4, 6) && wall(4, 6) < wall(6, 6), "rising from the wall");
    const pixels = UndergroundFloor.pixels(floor);
    const rgb = (x, y) => {
        const p = (y * floor.width + x) * 4;
        return [pixels[p], pixels[p + 1], pixels[p + 2]];
    };
    // Every pixel of a dry cavern its biome's own colour, at its wall and its middle alike (Ken: a lit floor reads as raised)
    const fungus = UndergroundFloor.kinds[kind("fungusForest")].rgb;
    for (let y = 2; y < 12; y++) for (let x = 2; x < 12; x++) assert.deepEqual(rgb(x, y), [...fungus], `(${x}, ${y}) flat`);
    const brightness = (x, y) => rgb(x, y).reduce((sum, value) => sum + value, 0);
    assert.ok(brightness(8, 22) < brightness(4, 22), "dark water deeper at its middle");
});

test("the rock is see-through over the surface shown beneath and solid without; the caverns always solid", () => {
    const floor = UndergroundFloor.of(sample());
    const alpha = (pixels, x, y) => pixels[(y * floor.width + x) * 4 + 3];
    const over = UndergroundFloor.pixels(floor, { surface: true });
    const solid = UndergroundFloor.pixels(floor, { surface: false });
    assert.ok(alpha(over, 0, 0) < 255);
    assert.equal(alpha(solid, 0, 0), 255);
    assert.equal(alpha(over, 6, 6), 255);
    const hidden = UndergroundFloor.pixels(floor, { surface: true, caverns: false });
    assert.equal(alpha(hidden, 6, 6), alpha(over, 0, 0), "a hidden cavern is drawn as the rock");
});

test("the file keeps a dry cavern's seepage, and drops one out of range or on dark water", () => {
    const network = { version: 1, seed: 7, band: { top: 0.5, bottom: 2 }, settings: {}, kmPerPx: 2, spacingPx: 50, rootW: 100, rootH: 100, stats: { sites: 3, breached: 0 } };
    const square = (x, y) => [x, y, x + 6, y, x + 6, y + 6, x, y + 6];
    const caverns = [
        { id: "c0_0", kind: "cavern", points: square(10, 10), rockM: 900, moisture: 0.42 },
        { id: "c1_0", kind: "cavern", points: square(60, 10), rockM: 900, moisture: 1.5 },
        { id: "c0_1", kind: "lake", points: square(10, 60), rockM: 900, moisture: 0.5 },
    ];
    const read = UndergroundFile.caverns(caverns, network);
    assert.equal(read.length, 3, "every cavern kept");
    assert.equal(read[0].moisture, 0.42);
    assert.equal("moisture" in read[1], false, "out of range: dropped, the cavern kept");
    assert.equal("moisture" in read[2], false, "dark water keeps none");
});

test("on P0JBVA: every dry cavern keeps its seepage, every kind found, and the floor quick", { skip: SURFACE_SKIP }, async () => {
    const { map } = await loadP0Underground();
    for (const cavern of map.caverns) {
        if (cavern.kind === "cavern") assert.ok(cavern.moisture >= 0 && cavern.moisture <= 1, `${cavern.id} keeps its seepage`);
        else assert.equal("moisture" in cavern, false, `${cavern.id} is dark water`);
    }
    const { width, height } = map.frame();
    const started = performance.now();
    const floor = UndergroundFloor.of({ mask: map.mask, network: map.network, width, height });
    const pixels = UndergroundFloor.pixels(floor, { surface: true });
    const ms = performance.now() - started;
    assert.equal(pixels.length, width * height * 4);
    const found = new Set([...floor.classes].map((value) => UndergroundFloor.kinds[value & 0x7f].key));
    for (const key of ["rock", "fungusForest", "lichenFloor", "crystalCavern", "lakeShore", "seaShore", "darkLake", "darkSea"]) assert.ok(found.has(key), `${key} found`);
    // Made once for each mask as the map opens or is remade (300 ms here on 3.2 million pixels)
    assert.ok(ms < 3000, `the floor in ${Math.round(ms)} ms`);
    assert.equal(map.floor(), map.floor(), "made once for its mask");
});
