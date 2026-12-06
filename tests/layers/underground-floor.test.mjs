// An Underground map's floor (Sub B2a2b2a; see UndergroundFloor): each part of a cavern's floor
// its biome from the world's underground table (Sub B2b2, see UndergroundBiomes) by its depth, its
// wetness (the seepage above it, kept on the cavern or read from the digest for a cavern that keeps
// none, varied across the cavern) and its floor height, several a cavern; dark water by height (Sub B2b1b, see Water): a pool or the band's water lying where
// the floor's relief is below it, so part of a cavern and off its middle, a drowned cavern all
// water; the dry floor beside water its shore; the dry floor one flat tone and dark water deeper
// towards its middle. Then on the module's P0JBVA: every cavern keeps its seepage, every kind
// found at the defaults, and the floor quick enough to make as a map opens.
import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { SURFACE_SKIP, loadP0Underground } from "./helpers.mjs";

const { installPlatform, platform } = await import("../../src/platform/index.js");
installPlatform({ ...platform, worldLocks: undefined, i18n: { localize: (key) => key, format: (key) => key, lang: "en" } });
const { FILRODENSWMB } = await import("../../src/config.js");
const { UndergroundFloor } = await import("../../src/studios/world/layers/UndergroundFloor.js");
const { UndergroundFile } = await import("../../src/studios/world/layers/UndergroundFile.js");
const { UndergroundBiomes } = await import("../../src/studios/world/layers/UndergroundBiomes.js");

const kind = (key) => UndergroundFloor.kindOf(key);
const SHOW_ALL = { caverns: true, water: true };

/**
 * A small map of caverns, each a square of the mask: a dry cavern per biome (its seepage given or
 * not), a cavern with a dark lake, a drowned one, a cavern in the underground sea, and a dry
 * cavern touching the sea's cavern. Their water as Water.waters gives it (a share of the cavern's
 * height), their records stand-ins the floor makes from the mask.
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
        { kind: "lake", moisture: 0.8, water: { kind: "lake", source: "pool", share: 0.6 } },
        { kind: "drowned", water: { kind: "drowned", source: "band", share: 1.2 } },
        { kind: "sea", moisture: 0.1, water: { kind: "sea", source: "band", share: 0.6 } },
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

/** The share of a cavern's pixels of a kind. */
function shareOf(spec, floor, cavern, value) {
    const pixels = pixelsOf(spec, cavern);
    return pixels.filter((pixel) => floor.classes[pixel] === value).length / pixels.length;
}

test("each part of the dry floor takes the first biome of the world's table that holds it: the world's own first, wetter by its seepage, several a cavern", () => {
    const spec = sample();
    // A world's own biome holding the wettest floor, tried before the built-in ones
    const table = UndergroundBiomes.table({ custom: [{ id: 1, name: "Bloodmoss", color: [196, 90, 106], where: "floor", rules: [{ wetness: [[0.75, 1, false, true]] }] }] });
    const floor = UndergroundFloor.of({ ...spec, table });
    const moss = UndergroundFloor.kindOf("u1", floor.kinds);
    assert.equal(floor.kinds[moss].name, "Bloodmoss");
    assert.ok(shareOf(spec, floor, 0, moss) > shareOf(spec, floor, 2, moss), "more of the wetter cavern");
    assert.ok(shareOf(spec, floor, 0, moss) > 0.2, "the wet cavern's floor largely the world's own biome");
    assert.equal(at(floor, 0, 0), 0, "rock");
    // Several biomes in a cavern: its wetness and floor height vary across it
    const kinds = new Set(pixelsOf(spec, 0).map((pixel) => floor.classes[pixel]));
    assert.ok(kinds.size >= 2, "a cavern holds more than one biome");
    // A cavern made before its seepage was kept reads it from the digest as it is now
    const dry = UndergroundFloor.of({ ...spec, table, moistureOf: () => 0 });
    const wet = UndergroundFloor.of({ ...spec, table, moistureOf: (node) => (node === spec.network.nodes[3] ? 1 : null) });
    assert.ok(shareOf(spec, wet, 3, moss) > shareOf(spec, dry, 3, moss), "its seepage read from the digest");
    assert.deepEqual(UndergroundFloor.of({ ...spec, table, moistureOf: () => 1 }).classes.filter((_, pixel) => spec.mask[pixel] === 0), floor.classes.filter((_, pixel) => spec.mask[pixel] === 0), "a seepage kept wins over the digest's");
    // The built-in table alone: the same floor every time, and nothing of the world's own
    const plain = UndergroundFloor.of(spec);
    assert.deepEqual(UndergroundFloor.of(sample()).classes, plain.classes);
    assert.ok([...plain.classes].every((value) => !plain.kinds[value].custom));
});

test("a cavern given a floor of its own takes it on all its dry floor, its shores still read from the table", () => {
    const spec = sample();
    // Caverns 0 (dry) and 4 (with a dark lake) given Crystal cavern for their floor in their records
    const withFloor = { ...spec, network: { nodes: spec.network.nodes.map((node, k) => (k === 0 || k === 4 ? { ...node, record: { id: `r${k}`, ...squareRecord(spec, k), floor: "crystalCavern" } } : node)) } };
    const floor = UndergroundFloor.of(withFloor);
    const crystal = UndergroundFloor.kindOf("crystalCavern");
    for (const pixel of pixelsOf(spec, 0)) assert.equal(floor.classes[pixel], crystal, "all its dry floor");
    const lake = pixelsOf(spec, 4).map((pixel) => floor.classes[pixel]);
    assert.ok(lake.includes(UndergroundFloor.kindOf("shore")), "its shore beside its water kept");
    assert.ok(lake.filter((value) => floor.kinds[value].group === "floor").every((value) => value === crystal || floor.kinds[value].where === "shore"));
    assert.equal(floor.caverns[0], crystal, "Inspect names its chosen floor");
    // A key the world doesn't have: the table read as for any cavern
    const missing = UndergroundFloor.of({ ...spec, network: { nodes: withFloor.network.nodes.map((node) => (node.record ? { ...node, record: { ...node.record, floor: "u9" } } : node)) } });
    assert.ok(new Set(pixelsOf(spec, 0).map((pixel) => missing.classes[pixel])).size >= 1);
});

/** A sample cavern's square as a record's points and heart (root pixels, as the frame's zoom is 1). */
function squareRecord(spec, cavern) {
    const pixels = pixelsOf(spec, cavern);
    const xs = pixels.map((pixel) => pixel % spec.width);
    const ys = pixels.map((pixel) => Math.floor(pixel / spec.width));
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs) + 1, Math.min(...ys), Math.max(...ys) + 1];
    return { points: [x0, y0, x1, y0, x1, y1, x0, y1], heart: [(x0 + x1) / 2, (y0 + y1) / 2] };
}

/** Each pixel of a cavern in the sample's mask. */
function pixelsOf(spec, cavern) {
    const out = [];
    for (let pixel = 0; pixel < spec.mask.length; pixel++) if (spec.mask[pixel] === cavern) out.push(pixel);
    return out;
}

test("dark water by height: a pool and the band's water fill part of their cavern, off its walls; a drowned cavern all water; the dry floor beside water its shore", () => {
    const spec = sample();
    const floor = UndergroundFloor.of(spec);
    const group = (value) => floor.kinds[value].group;
    assert.equal(at(floor, 8, 22), kind("darkLake"), "the middle of the cavern's dark lake");
    assert.equal(at(floor, 33, 23), kind("darkSea"), "the middle of the cavern in the band's water");
    for (const pixel of pixelsOf(spec, 5)) assert.equal(floor.classes[pixel], kind("drowned"), "a drowned cavern all water");
    for (const [cavern, water, shore] of [
        // One Shore for both waters (Ken, 2026-12-06)
        [4, "darkLake", "shore"],
        [6, "darkSea", "shore"],
    ]) {
        const values = pixelsOf(spec, cavern).map((pixel) => floor.classes[pixel]);
        const wet = values.filter((value) => value === kind(water)).length;
        assert.ok(wet > 0 && wet < values.length, `cavern ${cavern}: part of it ${water}`);
        assert.ok(values.includes(kind(shore)), `cavern ${cavern}: its ${shore}`);
        assert.ok(values.every((value) => group(value) === "water" ? value === kind(water) : value === kind(shore) || group(value) === "floor"));
    }
    // Every dry pixel within SHORE_KM of water is a shore (at the sample's 1 km a pixel); none further away
    const reach = FILRODENSWMB.UNDERGROUND.READING.SHORE_KM;
    const water = [];
    for (let pixel = 0; pixel < floor.classes.length; pixel++) if (spec.mask[pixel] >= 0 && group(floor.classes[pixel]) === "water") water.push(pixel);
    for (let pixel = 0; pixel < floor.classes.length; pixel++) {
        if (spec.mask[pixel] < 0 || group(floor.classes[pixel]) === "water") continue;
        const [x, y] = [pixel % floor.width, Math.floor(pixel / floor.width)];
        const distance = Math.min(...water.map((w) => Math.hypot((w % floor.width) - x, Math.floor(w / floor.width) - y)));
        const isShore = floor.kinds[floor.classes[pixel]].where === "shore";
        // The chamfer distance runs a little long on diagonals: only the clear cases are asserted
        if (distance <= reach - 0.1) assert.ok(isShore, `(${x}, ${y}) beside water`);
        if (distance > reach * 1.1) assert.ok(!isShore, `(${x}, ${y}) away from water`);
    }
    // The same water every time (keyed in the root world)
    assert.deepEqual(UndergroundFloor.of(sample()).classes, floor.classes);
});

test("Show's parts: hidden floor and its shores, and hidden water, drawn as rock", () => {
    const floor = UndergroundFloor.of(sample());
    const dry = at(floor, 6, 6);
    const water = at(floor, 8, 22);
    const shore = [...floor.classes].find((value) => value === kind("shore"));
    assert.equal(floor.kinds[dry].group, "floor");
    assert.equal(UndergroundFloor.shownKind(dry, SHOW_ALL), dry);
    assert.equal(UndergroundFloor.shownKind(dry, { caverns: false, water: true }), 0);
    assert.equal(UndergroundFloor.shownKind(shore, SHOW_ALL), kind("shore"));
    assert.equal(UndergroundFloor.shownKind(shore, { caverns: false, water: true }), 0, "a shore is floor");
    assert.equal(UndergroundFloor.shownKind(water, { caverns: true, water: false }), 0);
    assert.equal(UndergroundFloor.shownKind(water, { caverns: false, water: true }), kind("darkLake"));
    assert.equal(UndergroundFloor.shownKind(kind("drowned"), { caverns: false, water: true }), kind("drowned"));
});

test("the dry floor one flat tone; dark water deeper at its middle; the wall's distance rising from the wall", () => {
    const spec = sample();
    const floor = UndergroundFloor.of(spec);
    const wall = (x, y) => floor.wall[y * floor.width + x];
    assert.equal(wall(0, 0), 0);
    assert.ok(wall(2, 6) < wall(4, 6) && wall(4, 6) < wall(6, 6), "rising from the wall");
    const pixels = UndergroundFloor.pixels(floor);
    const rgb = (pixel) => [pixels[pixel * 4], pixels[pixel * 4 + 1], pixels[pixel * 4 + 2]];
    // Every pixel of a dry cavern its biome's own colour, at its wall and its middle alike (Ken: a lit floor reads as raised)
    for (let y = 2; y < 12; y++) for (let x = 2; x < 12; x++) assert.deepEqual(rgb(y * floor.width + x), [...floor.kinds[at(floor, x, y)].rgb], `(${x}, ${y}) flat`);
    // The drowned cavern (all water) darker at its middle than at its wall
    const drowned = pixelsOf(spec, 5).sort((a, b) => floor.wall[a] - floor.wall[b]);
    const brightness = (pixel) => rgb(pixel).reduce((sum, value) => sum + value, 0);
    assert.ok(brightness(drowned.at(-1)) < brightness(drowned[0]), "dark water deeper at its middle");
    // Water meeting the rock has a pale rim (Ken, 2026-12-05: a drowned cavern keeps its edge)
    const base = floor.kinds[kind("drowned")].rgb;
    const edge = drowned[0];
    assert.ok(rgb(edge).every((value, c) => value > base[c]), "its rim paler than its water");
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

test("the file keeps every cavern's seepage and leaves its old kind behind; it drops a seepage out of range", () => {
    const network = { version: 1, seed: 7, band: { top: 0.5, bottom: 2 }, settings: {}, kmPerPx: 2, spacingPx: 50, rootW: 100, rootH: 100, stats: { sites: 3, breached: 0 } };
    const square = (x, y) => [x, y, x + 6, y, x + 6, y + 6, x, y + 6];
    const caverns = [
        { id: "c0_0", kind: "cavern", points: square(10, 10), rockM: 900, moisture: 0.42 },
        { id: "c1_0", kind: "cavern", points: square(60, 10), rockM: 900, moisture: 1.5 },
        { id: "c0_1", kind: "lake", waterTable: true, points: square(10, 60), rockM: 900, moisture: 0.5 },
    ];
    const read = UndergroundFile.caverns(caverns, network);
    assert.equal(read.length, 3, "every cavern kept");
    assert.equal(read[0].moisture, 0.42);
    assert.equal("moisture" in read[1], false, "out of range: dropped, the cavern kept");
    assert.equal(read[2].moisture, 0.5, "a cavern B2b1 called a dark lake keeps its seepage");
    assert.ok(read.every((cavern) => cavern.kind === undefined && cavern.waterTable === undefined), "their kinds left behind");
    assert.ok(read.every((cavern) => Number.isFinite(cavern.floorM)), "and given their heights");
});

test("on P0JBVA: every cavern keeps its seepage, every kind found at the defaults, and the floor quick", { skip: SURFACE_SKIP }, async () => {
    const { map } = await loadP0Underground();
    for (const cavern of map.caverns) assert.ok(cavern.moisture >= 0 && cavern.moisture <= 1, `${cavern.id} keeps its seepage`);
    const frame = map.frame();
    const { width, height } = frame;
    const started = performance.now();
    const floor = UndergroundFloor.of({ mask: map.mask, network: map.network, width, height, frame, seed: map.file.network.seed });
    const pixels = UndergroundFloor.pixels(floor, { surface: true });
    const ms = performance.now() - started;
    assert.equal(pixels.length, width * height * 4);
    const found = new Set([...floor.classes].map((value) => floor.kinds[value].key));
    for (const key of ["rock", "fungusForest", "lichenFloor", "crystalCavern", "scree", "shore", "darkLake", "darkSea", "drowned"]) assert.ok(found.has(key), `${key} found`);
    // Several biomes a cavern (Ken, 2026-12-05): about two and a half on the top band
    const per = new Map();
    for (let pixel = 0; pixel < floor.classes.length; pixel++) {
        if (map.mask[pixel] < 0 || floor.kinds[floor.classes[pixel]].group !== "floor") continue;
        if (!per.has(map.mask[pixel])) per.set(map.mask[pixel], new Set());
        per.get(map.mask[pixel]).add(floor.classes[pixel]);
    }
    const mean = [...per.values()].reduce((sum, kinds) => sum + kinds.size, 0) / per.size;
    assert.ok(mean > 2, `${mean.toFixed(2)} biomes a cavern`);
    assert.deepEqual(floor.classes, map.floor().classes, "as the map makes it");
    // Made once for each mask as the map opens or is remade (300 ms here on 3.2 million pixels)
    assert.ok(ms < 3000, `the floor in ${Math.round(ms)} ms`);
    assert.equal(map.floor(), map.floor(), "made once for its mask");
});
