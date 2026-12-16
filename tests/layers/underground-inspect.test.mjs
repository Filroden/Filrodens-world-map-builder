// What Inspect and the information bar read on an Underground map (Sub B2a2b2b1; board Sb5), on
// the module's P0JBVA: a dry cavern (its floor's biome, how wide it is, the rock over it, its
// tunnels), dark water (what it lies under), a tunnel (its class, length and what it joins), and
// the ground (the floor or the rock, with the Geology map's rock above, the surface and the band),
// each through Show as the map draws it; the information bar writing the ground's reading; the
// registration; and a pointer's reading quick enough for every move.
import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { SURFACE_SKIP, loadP0Underground } from "./helpers.mjs";

const { installPlatform, platform } = await import("../../src/platform/index.js");
installPlatform({
    i18n: { localize: (key) => key, format: (key, data) => `${key} ${JSON.stringify(data)}`, lang: "en" },
    notify: { info() {}, warn() {}, error() {} },
    settings: { register() {}, get: () => "ask", set: async () => {} },
    utils: { ...platform.utils, randomID: () => "g000000000000001", deepClone: (value) => structuredClone(value) },
});

const { WORLD_DEFINITION } = await import("../../src/studios/world/definition.js");
const { UNDERGROUND_INSPECT } = await import("../../src/studios/world/inspect/UndergroundKinds.js");
const { UndergroundReading } = await import("../../src/studios/world/app/UndergroundReading.js");
const { UndergroundFloor } = await import("../../src/studios/world/layers/UndergroundFloor.js");

const kindOf = (id) => UNDERGROUND_INSPECT.kinds.find((kind) => kind.id === id);
const [CAVERNS, DARK_WATER, TUNNELS] = ["caverns", "darkWater", "tunnels"].map(kindOf);
const GROUND = UNDERGROUND_INSPECT.ground;
/** The rock code the stub Geology map gives everywhere, and its name (see rockOfCode). */
const GRANITE = 1;

/** P0JBVA's first Underground map as the studio holds one in view: its network, mask and floor, every part shown. */
let built = null;
async function p0() {
    if (built) return built;
    const { map: made } = await loadP0Underground();
    const frame = made.frame();
    const { network, mask } = made;
    const floor = made.floor();
    const map = made;
    map.view = { ...map.view, caverns: true, water: true, tunnels: true };
    const app = {
        undergroundShown: map,
        uiState: { mapUnit: "km" },
        canvasEngine: null,
        geology: { exists: true, rockAt: () => GRANITE, surfaceAt: () => ({ metres: 1240, slopeDeg: 3 }) },
    };
    built = { app, map, network, mask, floor, frame };
    return built;
}

/** The first pixel of a cavern, by its index, in the mask. */
function pixelOf({ mask, frame }, index) {
    const pixel = mask.indexOf(index);
    return { x: (pixel % frame.width) + 0.5, y: Math.floor(pixel / frame.width) + 0.5 };
}

const label = (rows, key) => rows.find((row) => row.label === key)?.value ?? null;

test("Inspect is registered for the Underground map: links (Sub B2b3, first: drawn over everything), its pins (B3c), caverns, dark water and tunnels, the run's roads and its regions (B3c, the Surface map's own kinds), then the ground", async () => {
    const inspect = WORLD_DEFINITION.inspectFor("underground");
    assert.deepEqual(
        inspect.kinds.map((kind) => kind.id),
        ["links", "pins", "caverns", "darkWater", "tunnels", "routes", "regions"],
    );
    const { SHARED_KINDS } = await import("../../src/studios/world/inspect/SurfaceKinds.js");
    assert.deepEqual([kindOf("pins"), kindOf("routes"), kindOf("regions")], [SHARED_KINDS.pins, SHARED_KINDS.routes, SHARED_KINDS.regions], "the Surface map's own, not copies");
    assert.equal(inspect.ground.id, "ground");
    assert.ok(WORLD_DEFINITION.tools.find((tool) => tool.id === "inspect").mapTypes.includes("underground"));
});

test("on P0JBVA: a dry cavern reads its floor's biome, how wide it is, the rock over it and its tunnels", { skip: SURFACE_SKIP }, async () => {
    const built = await p0();
    const index = built.network.nodes.findIndex((node, k) => node.kind === "cavern" && built.mask.includes(k));
    const node = built.network.nodes[index];
    const { x, y } = pixelOf(built, index);
    const found = CAVERNS.at(built.app, x, y);
    assert.equal(found[0].node, node, "the cavern under the point, first");
    assert.equal(found[0].distance, 0);
    assert.deepEqual(DARK_WATER.at(built.app, x, y).filter((item) => item.node === node), [], "a dry cavern is no dark water");
    const row = CAVERNS.row(built.app, found[0]);
    assert.equal(row.name, "FILRODENSWMB.UI.CavernUnnamed", "named as the Caverns tool names it (FA4d)");
    const biome = UndergroundFloor.kinds[built.floor.caverns[index]];
    assert.equal(biome.group, "floor");
    assert.match(row.kind, new RegExp(`^${biome.label} · FILRODENSWMB.UI.UndergroundAcrossShort`));
    const { rows } = CAVERNS.fold(built.app, found[0]);
    assert.equal(label(rows, "FILRODENSWMB.UI.UndergroundKind"), "FILRODENSWMB.UI.UndergroundDryCavern");
    assert.equal(label(rows, "FILRODENSWMB.UI.UndergroundFloor"), biome.label);
    // Its lowest point above the band's bottom in the world's unit (Sub B2b2; Ken, 2026-12-05), and no water (Sub B2b1b)
    assert.match(label(rows, "FILRODENSWMB.UI.UndergroundFloorDepth"), /^FILRODENSWMB.UI.UndergroundAboveBottom/);
    const heightKm = Number(label(rows, "FILRODENSWMB.UI.UndergroundFloorDepth").match(/MeasureDistance \{\\"value\\":\\"([\d.]+)\\",\\"unit\\":\\"km\\"\}/)?.[1]);
    const aboveKm = (built.map.file.band.bottom * 1000 - node.record.floorM) / 1000;
    assert.ok(Math.abs(heightKm - aboveKm) < 0.06, `${heightKm} km for ${aboveKm} km`);
    // How it was made (Sub B2b2)
    assert.equal(label(rows, "FILRODENSWMB.UI.UndergroundMade"), "FILRODENSWMB.UI.UndergroundMadeGenerated");
    assert.equal(label(rows, "FILRODENSWMB.UI.UndergroundWater"), "FILRODENSWMB.UI.UndergroundWaterNone");
    // The rock over it in the world's unit too, never metres on a world map (Ken, 2026-12-10)
    const rockKm = Number(label(rows, "FILRODENSWMB.UI.UndergroundRockOver").match(/"value":"([\d.,]+)","unit":"km"/)?.[1].replaceAll(",", ""));
    assert.ok(Math.abs(rockKm - node.rockM / 1000) <= 0.05 + node.rockM / 1000 / 100, `${rockKm} km for ${node.rockM} m`);
    const main = built.network.tunnels.filter((tunnel) => tunnel.class === "main" && (tunnel.a === index || tunnel.b === index)).length;
    const side = built.network.tunnels.filter((tunnel) => tunnel.class === "side" && (tunnel.a === index || tunnel.b === index)).length;
    assert.match(label(rows, "FILRODENSWMB.UI.UndergroundTunnels"), main || side ? new RegExp(`"main":"${main}","side":"${side}"`) : /UndergroundTunnelsNone/);
    // Its ring on the map, round its middle
    const { ring } = CAVERNS.outline(built.app, found[0]);
    assert.ok(Math.hypot(ring.x - x, ring.y - y) <= ring.radius * 3 + 2, "the ring round the cavern");
});

test("on P0JBVA: dark water reads its kind and its water (Sub B2b1b): a cavern's dark lake, the underground sea, a drowned cavern", { skip: SURFACE_SKIP }, async () => {
    const built = await p0();
    const seen = new Set();
    const expected = {
        lake: { name: "FILRODENSWMB.UI.UndergroundDarkLake", kind: "FILRODENSWMB.UI.UndergroundCavernLake", water: /^FILRODENSWMB.UI.UndergroundWaterPool/ },
        sea: { name: "FILRODENSWMB.UI.UndergroundDarkSea", kind: "FILRODENSWMB.UI.UndergroundCavernSea", water: /^FILRODENSWMB.UI.UndergroundWaterBand/ },
        drowned: { name: "FILRODENSWMB.UI.UndergroundDrowned", kind: "FILRODENSWMB.UI.UndergroundDrowned", water: /^FILRODENSWMB.UI.UndergroundWaterDrowned/ },
    };
    const { classes } = built.floor;
    for (let pixel = 0; pixel < classes.length && seen.size < 3; pixel++) {
        const index = built.mask[pixel];
        if (index < 0 || UndergroundFloor.kinds[classes[pixel]].group !== "water") continue;
        const node = built.network.nodes[index];
        if (seen.has(node.kind)) continue;
        seen.add(node.kind);
        const [x, y] = [(pixel % built.frame.width) + 0.5, Math.floor(pixel / built.frame.width) + 0.5];
        const item = DARK_WATER.at(built.app, x, y).find((each) => each.node === node);
        assert.ok(item, `the ${node.kind} found at its water`);
        assert.equal(DARK_WATER.row(built.app, item).name, expected[node.kind].name);
        const { rows } = DARK_WATER.fold(built.app, item);
        assert.equal(label(rows, "FILRODENSWMB.UI.UndergroundKind"), expected[node.kind].kind);
        assert.match(label(rows, "FILRODENSWMB.UI.UndergroundWater"), expected[node.kind].water);
        assert.match(label(rows, "FILRODENSWMB.UI.UndergroundFloorDepth"), /UndergroundAboveBottom/);
        // A cavern with dry floor too is found as a cavern; a drowned one is not
        assert.equal(CAVERNS.at(built.app, x, y).some((each) => each.node === node), node.kind !== "drowned");
    }
    assert.deepEqual([...seen].sort(), ["drowned", "lake", "sea"], "P0JBVA has every kind of dark water at the defaults");
});

test("on P0JBVA: a tunnel reads its class, its length and the caverns it joins; its course is the canvas's", { skip: SURFACE_SKIP }, async () => {
    const built = await p0();
    const course = UndergroundReading.courses(built.map).find((each) => each.tunnel.class === "main" && each.points.length > 4);
    const middle = course.points[Math.floor(course.points.length / 2)];
    const item = TUNNELS.at(built.app, middle.x, middle.y).find((each) => each.tunnel === course.tunnel);
    assert.ok(item, "the tunnel found on its course");
    assert.equal(TUNNELS.row(built.app, item).name, "FILRODENSWMB.UI.UndergroundMainTunnel");
    const { Measure } = await import("../../src/kernel/data/Measure.js");
    assert.equal(TUNNELS.row(built.app, item).kind, `FILRODENSWMB.UI.MeasureDistance {"value":"${Measure.number(course.tunnel.lengthKm)}","unit":"km"}`);
    const { rows } = TUNNELS.fold(built.app, item);
    assert.equal(label(rows, "FILRODENSWMB.UI.UndergroundTunnelClass"), "FILRODENSWMB.UI.UndergroundClassMain");
    const kinds = [course.tunnel.a, course.tunnel.b].map((end) => built.network.nodes[end].kind);
    assert.match(label(rows, "FILRODENSWMB.UI.UndergroundJoins"), kinds[0] === kinds[1] ? /^FILRODENSWMB.UI.UndergroundJoinsTwo/ : /^FILRODENSWMB.UI.UndergroundJoinsValue /);
    assert.equal(label(rows, "FILRODENSWMB.UI.UndergroundMade"), "FILRODENSWMB.UI.UndergroundMadeGenerated");
    assert.equal(TUNNELS.outline(built.app, item).lines[0].length, course.points.length * 2);
    // Far from every tunnel: none
    assert.deepEqual(TUNNELS.at(built.app, -500, -500), []);
    // The courses are made once for the network and the frame
    assert.equal(UndergroundReading.courses(built.map), UndergroundReading.courses(built.map));
});

test("on P0JBVA: the ground reads the floor or the rock, the rock over a cavern, the rock above, the surface and the band", { skip: SURFACE_SKIP }, async () => {
    const built = await p0();
    const index = built.network.nodes.findIndex((node, k) => node.kind === "cavern" && built.mask.includes(k));
    const { x, y } = pixelOf(built, index);
    const inCavern = GROUND.at(built.app, x, y);
    assert.equal(inCavern.cavern, built.network.nodes[index]);
    assert.equal(inCavern.kind.group, "floor");
    assert.match(inCavern.rockOver, /MeasureDistance .*"unit":"km"/);
    assert.equal(GROUND.row(built.app, inCavern).ground, true);
    assert.match(GROUND.row(built.app, inCavern).kind, /GeologyUnder/);
    const rockPixel = built.mask.indexOf(-1);
    const rock = GROUND.at(built.app, (rockPixel % built.frame.width) + 0.5, Math.floor(rockPixel / built.frame.width) + 0.5);
    assert.equal(rock.here, "FILRODENSWMB.UI.UndergroundRockHere");
    assert.equal(rock.cavern, null);
    assert.equal(rock.rockOver, null);
    const { rows } = GROUND.fold(built.app, rock);
    assert.deepEqual(
        rows.map((row) => row.label),
        ["FILRODENSWMB.UI.UndergroundGround", "FILRODENSWMB.UI.UndergroundRockAbove", "FILRODENSWMB.UI.GeologySurfaceAboveLabel", "FILRODENSWMB.UI.UndergroundBand"],
        "no rock over it outside a cavern",
    );
    assert.match(label(rows, "FILRODENSWMB.UI.UndergroundBand"), /UndergroundBandDown .*"top":"0.5","bottom":"2","unit":"km"/);
    assert.equal(GROUND.at(built.app, -1, 4), null, "off the map");
    // The surface's height is from the datum, so it reads beside the depths below it
    assert.equal(label(rows, "FILRODENSWMB.UI.GeologySurfaceAboveLabel"), 'FILRODENSWMB.UI.MeasureAbove {"height":"FILRODENSWMB.UI.MeasureDistance {\\"value\\":\\"1.2\\",\\"unit\\":\\"km\\"}"}');
});

test("a height from the datum reads above it, below it or at it", async () => {
    const { GeologyReading } = await import("../../src/studios/world/layers/GeologyReading.js");
    // In the world's unit, never metres (Ken, 2026-12-10): km here, miles once renamed
    const km = { uiState: { mapUnit: "km" } };
    assert.equal(GeologyReading.heightText(km, 6284.4), 'FILRODENSWMB.UI.MeasureAbove {"height":"FILRODENSWMB.UI.MeasureDistance {\\"value\\":\\"6.3\\",\\"unit\\":\\"km\\"}"}');
    assert.equal(GeologyReading.heightText(km, -300), 'FILRODENSWMB.UI.MeasureBelow {"height":"FILRODENSWMB.UI.MeasureDistance {\\"value\\":\\"0.3\\",\\"unit\\":\\"km\\"}"}');
    assert.equal(GeologyReading.heightText(km, 0.3), "FILRODENSWMB.UI.MeasureAtDatum");
    const miles = { uiState: { mapUnit: "miles", mapUnitKm: 1.609 } };
    assert.match(GeologyReading.heightText(miles, 6284.4), /MeasureAbove .*\\"value\\":\\"3.9\\",\\"unit\\":\\"miles\\"/);
});

test("on P0JBVA: Show's parts hidden, Inspect reads only what the map draws", { skip: SURFACE_SKIP }, async () => {
    const built = await p0();
    const index = built.network.nodes.findIndex((node, k) => node.kind === "cavern" && built.mask.includes(k));
    const { x, y } = pixelOf(built, index);
    const course = UndergroundReading.courses(built.map)[0];
    const middle = course.points[Math.floor(course.points.length / 2)];
    try {
        built.map.view = { caverns: false, water: true, tunnels: false };
        assert.deepEqual(CAVERNS.at(built.app, x, y), []);
        assert.deepEqual(TUNNELS.at(built.app, middle.x, middle.y), []);
        assert.equal(GROUND.at(built.app, x, y).here, "FILRODENSWMB.UI.UndergroundRockHere", "a hidden cavern reads as the rock");
        assert.equal(GROUND.at(built.app, x, y).rockOver, null);
        built.map.view = { caverns: true, water: false, tunnels: true };
        assert.ok(CAVERNS.at(built.app, x, y).length > 0);
        const sea = built.network.nodes.findIndex((node, k) => node.kind === "sea" && built.mask.includes(k));
        const at = pixelOf(built, sea);
        assert.deepEqual(DARK_WATER.at(built.app, at.x, at.y), []);
    } finally {
        built.map.view = { caverns: true, water: true, tunnels: true };
    }
});

test("on P0JBVA: the information bar writes the ground's reading, dashes off the map", { skip: SURFACE_SKIP }, async () => {
    const built = await p0();
    const { MapReadout } = await import("../../src/studios/world/app/MapReadout.js");
    const values = {};
    const readout = { querySelector: (selector) => ({ set textContent(text) { values[selector] = text; } }) };
    // The bar reads the map in view by its kind's readout (FA4d, 10.1)
    const app = { ...built.app, mapType: "underground", mapWidth: built.frame.width, mapHeight: built.frame.height, root: { querySelector: (selector) => (selector === ".fwmb-canvas-readout" ? readout : null) } };
    const index = built.network.nodes.findIndex((node, k) => node.kind === "cavern" && built.mask.includes(k));
    const { x, y } = pixelOf(built, index);
    MapReadout.write(app, x, y);
    const reading = UndergroundReading.at(built.app, x, y);
    // No realm here: the map has no run (B3c: the realm holding the point)
    assert.deepEqual(values, { "#fwmb-readout-ug-here": reading.here, "#fwmb-readout-ug-over": reading.rockOver, "#fwmb-readout-ug-rock": reading.rockAbove, "#fwmb-readout-ug-surface": reading.surface, "#fwmb-readout-ug-realm": "–" });
    MapReadout.write(app, null, null);
    assert.deepEqual(Object.values(values), ["–", "–", "–", "–", "–"]);
    // On another map the bar's Underground values read nothing
    assert.equal(UndergroundReading.at({ ...built.app, undergroundShown: null }, x, y), null);
});

test("on P0JBVA: a cavern's fold names the places the run made in it and the realm holding it, and the bar reads the realm (B3c)", { skip: SURFACE_SKIP }, async () => {
    const built = await p0();
    const index = built.network.nodes.findIndex((node, k) => node.kind === "cavern" && node.record && built.mask.includes(k));
    const node = built.network.nodes[index];
    const { x, y } = pixelOf(built, index);
    const realm = { id: "r1", key: 0, name: "Deepholm", visibility: "all" };
    const level = { id: "realms", name: "Realms", visibility: "all", regions: [realm] };
    const pins = [
        { id: "p1", name: "Stonehall", generated: { cavern: node.record.id, kind: "town" } },
        { id: "p2", name: "Mine", generated: { cavern: node.record.id, kind: "mine" } },
        { id: "p3", name: "Elsewhere", generated: { cavern: "another", kind: "town" } },
    ];
    const app = { ...built.app, uiState: { ...built.app.uiState, detailLevel: 4 }, document: { mapPins: pins }, meshSession: { layerSets: [{ id: "political", kind: "political", visibility: "all", levels: [level] }], regionAt: (levelId) => (levelId === "realms" ? realm : null) } };
    const fold = CAVERNS.fold(app, { node, index });
    assert.equal(label(fold.rows, "FILRODENSWMB.UI.UndergroundPlaces"), "Stonehall", "its places, not its mines nor another cavern's");
    assert.equal(label(fold.rows, "FILRODENSWMB.UI.UndergroundRealm"), "Deepholm");
    assert.equal(UndergroundReading.realmAt(app, x, y), "Deepholm");
    // With no run, neither row
    const bare = CAVERNS.fold(built.app, { node, index });
    assert.deepEqual([label(bare.rows, "FILRODENSWMB.UI.UndergroundPlaces"), label(bare.rows, "FILRODENSWMB.UI.UndergroundRealm")], [null, null]);
});

test("on P0JBVA: every kind read at a point quickly enough for each pointer move", { skip: SURFACE_SKIP }, async () => {
    const built = await p0();
    // The courses made once first, as the first move makes them
    UndergroundReading.courses(built.map);
    const points = 500;
    const started = performance.now();
    for (let k = 0; k < points; k++) {
        const x = ((k * 7919) % built.frame.width) + 0.5;
        const y = ((k * 104729) % built.frame.height) + 0.5;
        for (const kind of UNDERGROUND_INSPECT.kinds) kind.at(built.app, x, y);
        GROUND.at(built.app, x, y);
    }
    const each = (performance.now() - started) / points;
    // Under a millisecond a point here
    assert.ok(each < 5, `a point read in ${each.toFixed(2)} ms`);
});
