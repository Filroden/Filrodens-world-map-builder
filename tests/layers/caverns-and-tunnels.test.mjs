// An Underground map's records (Sub B2b1), promoted from the layers prototype's Y6 on the module's
// P0JBVA (a new map's first band, seed "P0JBVA-1"): caverns as keyed polygons with the network's
// area; drawn through the cavern fracture as open as B2a2's floor and quick; a crop drawing its
// parent's caverns in finer detail; overlapping caverns one floor; the tree and loops over the
// records Realm's own; tunnels as routes on the band's mesh, a chain of neighbours between the
// caverns' hearts; a remake keeping the reader's records, deleted caverns staying deleted, a hand
// cavern left to the reader and ends in rock reported; and the speed and size. The engine's own
// files are checked for purity as Y6's were. Then the water by height (Sub B2b1b), promoted from
// the prototype's Y7 on the same band and a deep one (6 to 8 km): heights in the band and in order;
// basins; one band water, pools below their mouths; tunnels flooded exactly where both ends lie in
// the band's water, and given the Flooded tunnel style there; raising the water only adding water;
// Lakes adding pools and filling them; pools off their cavern's middle; the water's speed and size.
import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { SURFACE_SKIP, fingerprintOf, loadP0Surface } from "./helpers.mjs";

const { Digest } = await import("../../src/studios/world/layers/Digest.js");
const { Frame } = await import("../../src/studios/world/layers/Frame.js");
const { Geology } = await import("../../src/studios/world/layers/Geology.js");
const { Noise } = await import("../../src/studios/world/layers/Noise.js");
const { Realm } = await import("../../src/studios/world/layers/Realm.js");
const { FILRODENSWMB } = await import("../../src/config.js");
const { Caverns, SHAPE } = await import("../../src/studios/world/layers/Caverns.js");
const { Tunnels } = await import("../../src/studios/world/layers/Tunnels.js");
const { CavernRemake } = await import("../../src/studios/world/layers/CavernRemake.js");
const { HOLDS, WATER, WATER_DEFAULTS, Water } = await import("../../src/studios/world/layers/Water.js");
const { UndergroundFile } = await import("../../src/studios/world/layers/UndergroundFile.js");
const { isKept } = await import("../../src/studios/world/app/Regeneration.js");
const { MeshBuilder } = await import("../../src/studios/world/mesh/MeshBuilder.js");
const { createMeshBlock } = await import("../../src/studios/world/mesh/Schema.js");

const here = dirname(fileURLToPath(import.meta.url));
const BAND = Object.freeze({ top: 0.5, bottom: 2 });
const STYLES = FILRODENSWMB.ROUTES.TUNNEL_STYLES;
/**
 * P0JBVA's first band with a new map's seed: Y6's figures, moved by Sub B2b1b (Ken, 2026-12-05).
 * The mask's baseline moves only on purpose (a change to it redraws every Underground map's
 * caverns). Y6 found the floor's open share within 15% of B2a2's mask, which these records
 * replace; since B2b1b no cavern is grown by the surface's water (Realm grew a sea six times, a
 * lake twice), so the floor is less open (it was 0.669%, its mask 2adec423eade2f81), and the tree's
 * cost counts breaches only (673 tunnels before).
 */
const BASELINE = Object.freeze({ caverns: 509, tunnels: 671, mask: "7ec679f7586bf545", openShare: 0.00413 });

let p0 = null;
/** P0JBVA's digest, frame, network and records for a new map's first band, made once. */
function p0Records() {
    if (p0) return p0;
    const { mapData, surface } = loadP0Surface();
    const record = Digest.record(Digest.build(surface, surface.seaLevel), { faults: Geology.faultsOf(mapData.tectonicFaults), plates: null });
    const digest = Digest.unpack(record);
    const frame = Frame.of(mapData);
    const seedText = UndergroundFile.seedFor(mapData.seed, 1);
    const seed = Noise.seedOf(seedText);
    const network = Realm.build({ digest, frame, band: BAND, seed });
    const records = Caverns.fromNetwork(network);
    const digestAt = (x, y) => Digest.sample(digest, x * frame.zoom, y * frame.zoom);
    p0 = { mapData, digest, digestAt, frame, seedText, seed, network, records, topM: BAND.top * 1000 };
    return p0;
}

let made = null;
/** The band's mesh, its cost cells, the tree and loops over the records and their routes, made once. */
function band() {
    if (made) return made;
    const { mapData, frame, seedText, seed, network, records, digestAt, topM } = p0Records();
    const bandData = { ...mapData, seed: seedText, mesh: undefined };
    const mesh = MeshBuilder.fromMapData({ ...bandData, mesh: createMeshBlock(bandData) });
    const cells = Tunnels.cellsOf(mesh, frame, digestAt, topM, seed);
    const pairs = Tunnels.pairs(records, { digestAt, topM, spacingPx: network.spacingPx, seed, loops: network.settings.loops });
    const routes = Tunnels.routes(records, pairs, mesh, frame, cells, { seed, styles: STYLES });
    made = { mesh, cells, pairs, routes };
    return made;
}

/** A crop of the root frame: `size` pixels square at `zoom`, its top-left at a root-world point. */
const cropFrame = (frame, zoom, originX, originY, size) => ({ width: size, height: size, zoom, originX, originY, rootW: frame.rootW, rootH: frame.rootH, kmPerPx: frame.kmPerPx / zoom });

const openShare = (mask) => mask.reduce((open, value) => open + (value >= 0 ? 1 : 0), 0) / mask.length;

/** Intersection over union of two masks' floors (any cavern against any). */
function iou(a, b) {
    let both = 0;
    let either = 0;
    for (let k = 0; k < a.length; k++) {
        if (a[k] >= 0 && b[k] >= 0) both++;
        if (a[k] >= 0 || b[k] >= 0) either++;
    }
    return either ? both / either : 1;
}

test("caverns as records: one polygon per cavern, keyed, a few nodes, the network's area", { skip: SURFACE_SKIP }, () => {
    const { network, records } = p0Records();
    assert.equal(records.length, BASELINE.caverns);
    assert.deepEqual(Caverns.fromNetwork(network), records, "the same records every time");
    let crossing = 0;
    records.forEach((record, k) => {
        const node = network.nodes[k];
        assert.equal(record.id, node.id);
        assert.equal(record.generated.edited, false);
        const n = record.points.length / 2;
        const r = node.radiusKm / network.kmPerPx;
        assert.equal(n, Caverns.nodeCount(r));
        assert.ok(n >= 8 && n <= 18);
        // Within 2%, or a share of the points' quantum for a cavern under a pixel across
        assert.ok(Math.abs(Caverns.radiusOf(record) - r) < Math.max(0.02 * r, SHAPE.QUANTUM / 2), `${record.id}'s area is its cavern's`);
        if (Caverns.crossesItself(Caverns.outlineOf(record))) crossing++;
        assert.ok(Caverns.signedDistance(record.points, ...Caverns.heartOf(record)) > 0, "its heart inside");
    });
    assert.ok(crossing / records.length < 0.03, `${crossing} outlines cross themselves`);
});

test("the fracture: the floor as open as B2a2's, quick, every cavern a pixel or more across drawn; rougher or smoother", { skip: SURFACE_SKIP }, () => {
    const { frame, seed, records } = p0Records();
    const started = performance.now();
    const mask = Caverns.rasterise(records, frame, { seed });
    const ms = performance.now() - started;
    assert.equal(fingerprintOf(mask), BASELINE.mask);
    assert.ok(Math.abs(openShare(mask) - BASELINE.openShare) / BASELINE.openShare < 0.02, `${(openShare(mask) * 100).toFixed(2)}% open`);
    assert.ok(ms / ((frame.width * frame.height) / 1e6) < 1000, `${ms.toFixed(0)} ms: within 1 s per million pixels`);
    const drawn = new Set(mask);
    records.forEach((record, k) => {
        if (Caverns.radiusOf(record) >= 1) assert.ok(drawn.has(k), `${record.id} drawn`);
    });
    // Fracture 0 draws the outlines as they are; 1 the roughest; each about as open
    const smooth = Caverns.rasterise(records, frame, { seed, fracture: 0 });
    const rough = Caverns.rasterise(records, frame, { seed, fracture: 1 });
    assert.notDeepEqual(smooth, mask);
    assert.notDeepEqual(rough, mask);
    for (const other of [smooth, rough]) assert.ok(Math.abs(openShare(other) - openShare(mask)) / openShare(mask) < 0.25);
});

test("crops: a ×8 crop draws its parent's caverns in finer detail (IoU 0.9 against the parent enlarged)", { skip: SURFACE_SKIP }, () => {
    const { frame, seed, network, records } = p0Records();
    const world = Caverns.rasterise(records, frame, { seed });
    const largest = [...network.nodes]
        .sort((a, b) => b.radiusKm - a.radiusKm)
        .slice(0, 4);
    for (const node of largest) {
        const x0 = Math.round(node.x - 40);
        const y0 = Math.round(node.y - 40);
        const crop = Caverns.rasterise(records, cropFrame(frame, 8, x0, y0, 640), { seed });
        const enlarged = new Int32Array(640 * 640);
        for (let y = 0; y < 640; y++) for (let x = 0; x < 640; x++) enlarged[y * 640 + x] = world[(y0 + (y >> 3)) * frame.width + x0 + (x >> 3)];
        assert.ok(iou(crop, enlarged) > 0.9, `${node.id}: ${iou(crop, enlarged).toFixed(3)}`);
    }
});

test("overlapping caverns are one floor: each pixel the cavern it lies deepest in, nothing lost", { skip: SURFACE_SKIP }, () => {
    const { frame, seed } = p0Records();
    const disc = (id, cx, cy, r) => ({ id, points: Array.from({ length: 12 }, (_, k) => [cx + r * Math.cos((k * Math.PI) / 6), cy + r * Math.sin((k * Math.PI) / 6)]).flat(), generated: null });
    const a = disc("h1", 100, 100, 10);
    const b = disc("h2", 112, 100, 8);
    const crop = cropFrame(frame, 4, 80, 80, 200);
    const both = Caverns.rasterise([a, b], crop, { seed });
    const onlyA = Caverns.rasterise([a], crop, { seed });
    const onlyB = Caverns.rasterise([b], crop, { seed });
    for (let k = 0; k < both.length; k++) assert.equal(both[k] >= 0, onlyA[k] >= 0 || onlyB[k] >= 0);
    assert.ok(both.includes(0) && both.includes(1));
});

test("the tree and loops over the records are Realm's: the same tunnels, classes and keys", { skip: SURFACE_SKIP }, () => {
    const { network } = p0Records();
    const { pairs } = band();
    assert.equal(pairs.length, BASELINE.tunnels);
    assert.deepEqual(
        pairs.map((pair) => [pair.id, pair.class, pair.key]),
        network.tunnels.map((tunnel) => [tunnel.id, tunnel.class, tunnel.key]),
    );
});

test("tunnels as routes on the band's mesh: a chain of neighbours between the caverns' hearts, the module's route shape", { skip: SURFACE_SKIP }, () => {
    const { records } = p0Records();
    const { mesh, routes, pairs } = band();
    assert.equal(routes.length, pairs.length);
    const parent = new Map();
    const find = (id) => (parent.get(id) === undefined || parent.get(id) === id ? id : find(parent.get(id)));
    for (const route of routes) {
        assert.equal(route.transport, "tunnel");
        assert.equal(route.mode, "terrain");
        assert.ok(["main", "side"].includes(route.class));
        assert.equal(route.legs.length, route.waypoints.length - 1);
        route.legs.forEach((leg, k) => {
            assert.equal(leg[0], route.waypoints[k]);
            assert.equal(leg.at(-1), route.waypoints[k + 1]);
            for (let i = 1; i < leg.length; i++) assert.ok(mesh.neighbours(leg[i - 1]).includes(leg[i]));
        });
        const from = records.find((record) => record.id === route.generated.from);
        assert.equal(route.waypoints[0], mesh.cellAt(...Caverns.heartOf(from)));
        parent.set(find(route.generated.from), find(route.generated.to));
    }
    assert.equal(new Set(records.map((record) => find(record.id))).size, 1, "one network");
    // Its drawn line: the route's, meandering more finely as the camera zooms in, its ends kept
    const route = routes[0];
    const coarse = Tunnels.drawnLine(route, mesh, { scale: 1, seed: 7 });
    const fine = Tunnels.drawnLine(route, mesh, { scale: 8, seed: 7 });
    assert.ok(fine.length > coarse.length);
    assert.deepEqual(fine[0], coarse[0]);
    assert.deepEqual(fine.at(-1), coarse.at(-1));
});

test("remake: the reader's caverns and tunnels kept, deleted ones stay deleted, a hand cavern left to the reader, ends in rock reported", { skip: SURFACE_SKIP }, () => {
    const { digest, digestAt, frame, seed, network, records, topM } = p0Records();
    const { mesh, cells, routes } = band();
    const leg = (a, b) => Tunnels.leg(mesh, Tunnels.cost(mesh, cells), a, b);
    const makeRoutes = (caverns, pairs) => Tunnels.routes(caverns, pairs, mesh, frame, cells, { seed, styles: STYLES });
    // Edits: a cavern's point moved, another deleted, a hand cavern, a restyled tunnel
    const [moved, deleted] = records;
    let caverns = records.map((record) => (record.id === moved.id ? { ...record, points: record.points.map((v, k) => (k < 2 ? v + 1 : v)), generated: { ...record.generated, edited: true } } : record)).filter((record) => record.id !== deleted.id);
    const [hx, hy] = [moved.heart[0] + 30, moved.heart[1] + 30];
    const hand = { id: "h1", points: [hx - 3, hy - 3, hx + 3, hy - 3, hx + 3, hy + 3, hx - 3, hy + 3], generated: null };
    caverns = [...caverns, hand];
    const untouched = (route) => route.generated.from !== deleted.id && route.generated.to !== deleted.id;
    const restyled = routes.find(untouched);
    const edited = routes.filter(untouched).map((route) => (route.id === restyled.id ? { ...route, quickStyle: "route-style-flooded-tunnel", generated: { ...route.generated, edited: true } } : route));
    for (const [settings, sameSites] of [
        [{ sizeKm: 3.4 }, true],
        [{ spacingKm: 100 }, false],
    ]) {
        const net = Realm.build({ digest, frame, band: network.band, seed, settings: { ...network.settings, ...settings } });
        const remade = CavernRemake.caverns(caverns, Caverns.fromNetwork(net), [deleted.id]);
        const ids = new Set(remade.caverns.map((record) => record.id));
        assert.ok(ids.has(moved.id) && ids.has("h1"));
        assert.deepEqual(remade.caverns.find((record) => record.id === moved.id).points, caverns.find((record) => record.id === moved.id).points, "kept as edited");
        if (sameSites) assert.ok(!ids.has(deleted.id), "a deleted cavern stays deleted");
        assert.equal(remade.caverns.filter((record) => !isKept(record)).length, remade.report.made);
        const makePairs = (generated, kept) => Tunnels.pairs(generated, { digestAt, topM, spacingPx: net.spacingPx, seed, loops: net.settings.loops, kept });
        const tunnels = CavernRemake.tunnels(edited, remade.caverns, { mesh, frame, makePairs, makeRoutes, leg });
        const kept = tunnels.routes.find((route) => route.id === restyled.id);
        assert.equal(kept.quickStyle, "route-style-flooded-tunnel", "a restyled tunnel kept");
        assert.ok(!tunnels.routes.some((route) => route.generated && (route.generated.from === "h1" || route.generated.to === "h1")), "a hand cavern is never joined by the generator");
        assert.equal(tunnels.routes.filter((route) => route.id === restyled.id).length, 1, "never made twice");
        // Every kept tunnel's ends are caverns of the remade map, or it is reported as ending in rock
        for (const route of tunnels.routes.filter(isKept)) {
            for (const id of [route.generated?.from, route.generated?.to]) assert.ok(ids.has(id) || tunnels.report.endsInRock.includes(route.id), `${route.id} ends at ${id}`);
        }
    }
});

test("speed and size: made as quickly as the Surface map; the records a few hundred kB", { skip: SURFACE_SKIP }, () => {
    const { mapData, frame, seedText, seed, network, digestAt, topM } = p0Records();
    const bandData = { ...mapData, seed: seedText, mesh: undefined };
    const started = performance.now();
    const records = Caverns.fromNetwork(network);
    const mesh = MeshBuilder.fromMapData({ ...bandData, mesh: createMeshBlock(bandData) });
    const cells = Tunnels.cellsOf(mesh, frame, digestAt, topM, seed);
    const routes = Tunnels.routes(records, Tunnels.pairs(records, { digestAt, topM, spacingPx: network.spacingPx, seed, loops: network.settings.loops }), mesh, frame, cells, { seed, styles: STYLES });
    Caverns.rasterise(records, frame, { seed });
    const ms = performance.now() - started;
    assert.ok(ms < 4000, `made in ${ms.toFixed(0)} ms`);
    const kb = (Buffer.byteLength(JSON.stringify(records)) + Buffer.byteLength(JSON.stringify(routes))) / 1024;
    assert.ok(kb < 800, `${kb.toFixed(0)} kB`);
});

test("the records' engine is pure: Caverns, Tunnels and CavernRemake touch no host", () => {
    for (const name of ["Caverns.js", "Tunnels.js", "CavernRemake.js"]) {
        const text = readFileSync(join(here, "..", "..", "src", "studios", "world", "layers", name), "utf8");
        assert.ok(!/node:|globalThis|document\.|window\.|game\.|Math\.random/.test(text), `${name} touches no host`);
        for (const [, spec] of text.matchAll(/from\s+"([^"]+)"/g)) assert.ok(!/platform|canvas|\/app\/(?!Regeneration)/.test(spec), `${name} imports ${spec}`);
    }
});

// ------------------------------------------------------------------ water by height (Y7)

const DEEP = Object.freeze({ top: 6, bottom: 8 });
const LEVELS = [0, 0.25, 0.5, 0.75, 1];
const waterBands = new Map();

/** A band of P0JBVA with its records' heights and its pairs: the top band (Y6's) or the deep one. */
function waterBand(which) {
    if (waterBands.has(which)) return waterBands.get(which);
    const { digest, digestAt, frame, seed, network: top } = p0Records();
    const bandRange = which === "top" ? BAND : DEEP;
    const network = which === "top" ? top : Realm.build({ digest, frame, band: DEEP, seed });
    const records = Water.fit(Caverns.fromNetwork(network), network);
    const pairs = Tunnels.pairs(records, { digestAt, topM: bandRange.top * 1000, spacingPx: network.spacingPx, seed, loops: network.settings.loops });
    const mask = Caverns.rasterise(records, frame, { seed });
    const made = { band: bandRange, network, records, pairs, mask, frame, seed };
    waterBands.set(which, made);
    return made;
}

/** The band's water at a Water level and Lakes: each cavern's, and the water mask over the world's frame. */
function waterOf(made, waterLevel, lakes) {
    const waters = Water.waters(made.records, { band: made.band, waterLevel, lakes });
    return { waters, holds: Water.mask(made.mask, made.records, waters, made.frame, made.seed) };
}

test("water: every cavern's floor, lowest mouth and ceiling in its band and in order, from 100 m to 0.4 of the band tall; the same every time", { skip: SURFACE_SKIP }, () => {
    for (const which of ["top", "deep"]) {
        const { band: range, network, records } = waterBand(which);
        const [topM, bottomM] = [range.top * 1000, range.bottom * 1000];
        for (const r of records) {
            assert.ok(topM <= r.ceilingM && r.ceilingM < r.mouthM && r.mouthM < r.floorM && r.floorM <= bottomM, `${which} ${r.id}: ${r.ceilingM} ${r.mouthM} ${r.floorM}`);
            assert.ok(r.floorM - r.ceilingM >= Math.min(WATER.MIN_HEIGHT_M, WATER.MAX_HEIGHT_SHARE * (bottomM - topM)) - 1);
            assert.ok(r.floorM - r.ceilingM <= WATER.MAX_HEIGHT_SHARE * (bottomM - topM) + 1);
        }
        assert.deepEqual(Water.fit(Caverns.fromNetwork(network), network), records, "the same heights every time");
    }
});

test("water: caverns joined by a tunnel lie at more alike depths than caverns at random, and each band has its own basins", { skip: SURFACE_SKIP }, () => {
    const top = waterBand("top");
    const floors = top.records.map((r) => r.floorM);
    const joined = top.pairs.reduce((sum, pair) => sum + Math.abs(floors[pair.a] - floors[pair.b]), 0) / top.pairs.length;
    let random = 0;
    for (let k = 0; k < top.pairs.length; k++) random += Math.abs(floors[(k * 7919) % floors.length] - floors[(k * 104729 + 13) % floors.length]);
    random /= top.pairs.length;
    assert.ok(joined < 0.6 * random, `joined ${joined.toFixed(0)} m apart, random ${random.toFixed(0)} m`);
    const deep = waterBand("deep");
    const open = (m) => Water.waters(m.records, { band: m.band, waterLevel: 0.5, lakes: 0 }).map((w) => w.source === "band");
    const [topOpen, deepOpen] = [open(top), open(deep)];
    assert.ok(topOpen.filter(Boolean).length > 0.1 * top.records.length && deepOpen.filter(Boolean).length > 0.1 * deep.records.length);
    const deepIndex = new Map(deep.records.map((r, k) => [r.id, k]));
    const common = top.records.map((r, k) => [deepIndex.get(r.id), k]).filter(([d]) => d !== undefined);
    const differ = common.filter(([d, k]) => topOpen[k] !== deepOpen[d]).length;
    assert.ok(differ / common.length > 0.2, `${differ} of ${common.length} caverns at the same place flood differently`);
});

test("water: open to the band's water exactly when the lowest mouth is under it, drowned exactly when it is over the ceiling; pools stay below their mouth", { skip: SURFACE_SKIP }, () => {
    for (const which of ["top", "deep"]) {
        const made = waterBand(which);
        for (const waterLevel of LEVELS) {
            for (const lakes of [0, 0.5, 1]) {
                const levelM = Water.levelM(made.band, waterLevel);
                Water.waters(made.records, { band: made.band, waterLevel, lakes }).forEach((w, k) => {
                    const r = made.records[k];
                    assert.equal(w.source === "band", r.mouthM > levelM, `${r.id} open at ${waterLevel}`);
                    assert.equal(w.kind === "drowned", levelM <= r.ceilingM, `${r.id} drowned at ${waterLevel}`);
                    if (w.source === "pool") assert.ok(r.floorM - w.share * (r.floorM - r.ceilingM) > r.mouthM, `${r.id}'s pool below its mouth`);
                    if (lakes === 0) assert.notEqual(w.kind, "lake");
                });
            }
        }
    }
});

test("water: tunnels flood exactly where both ends lie in the band's water, never by a pool; the generated ones take the Flooded tunnel style there, the reader's keep theirs", { skip: SURFACE_SKIP }, () => {
    for (const which of ["top", "deep"]) {
        const made = waterBand(which);
        for (const waterLevel of LEVELS) {
            const waters = Water.waters(made.records, { band: made.band, waterLevel, lakes: 1 });
            Water.floodedTunnels(made.pairs, made.records, { band: made.band, waterLevel }).forEach((flooded, k) => {
                const pair = made.pairs[k];
                assert.equal(flooded, waters[pair.a].source === "band" && waters[pair.b].source === "band");
            });
        }
        assert.equal(Water.floodedTunnels(made.pairs, made.records, { band: made.band, waterLevel: 0 }).filter(Boolean).length, 0, "pools everywhere, no band water: none flooded");
    }
    // Routes read as pairs, by their caverns' ids; styled by the water, the reader's restyled one kept
    const top = waterBand("top");
    const { routes } = band();
    const styles = { ...STYLES, flooded: FILRODENSWMB.ROUTES.FLOODED_TUNNEL_STYLE };
    const byPair = new Map(top.pairs.map((pair, k) => [pair.id, Water.floodedTunnels(top.pairs, top.records, { band: BAND, waterLevel: 0.5 })[k]]));
    const yours = { ...routes[0], quickStyle: "route-style-mine", generated: { ...routes[0].generated, edited: true } };
    const styled = Tunnels.styleByWater([yours, ...routes.slice(1)], top.records, { band: BAND, waterLevel: 0.5 }, styles);
    assert.equal(styled[0], yours, "the reader's own kept as it is");
    let flooded = 0;
    styled.slice(1).forEach((route) => {
        const expected = byPair.get(route.id) ? styles.flooded : STYLES[route.class];
        assert.equal(route.quickStyle, expected, route.id);
        assert.equal(route.generated.edited, false, "the generator's, not an edit");
        if (byPair.get(route.id)) flooded++;
    });
    assert.ok(flooded > 0, "some flooded at 0.5");
    const dried = Tunnels.styleByWater(styled, top.records, { band: BAND, waterLevel: 0 }, styles);
    assert.ok(dried.slice(1).every((route) => route.quickStyle === STYLES[route.class]), "dried again with the water");
});

test("water: raising the band's water only adds water, each cavern's no lower and the water on the map a superset", { skip: SURFACE_SKIP }, () => {
    const made = waterBand("top");
    let before = null;
    for (const waterLevel of LEVELS) {
        const water = waterOf(made, waterLevel, WATER_DEFAULTS.lakes);
        if (before) {
            water.waters.forEach((w, k) => assert.ok(w.share >= before.waters[k].share - 1e-9, `${made.records[k].id} at ${waterLevel}`));
            for (let p = 0; p < water.holds.length; p++) if (Water.isWater(before.holds[p])) assert.ok(Water.isWater(water.holds[p]), `pixel ${p} dried at ${waterLevel}`);
        }
        before = water;
    }
});

test("water: Lakes about its share of the caverns above the band's water pool, more Lakes adding pools and filling those there", { skip: SURFACE_SKIP }, () => {
    const made = waterBand("top");
    let before = null;
    let filled = 0;
    for (const lakes of [0, 0.25, 0.5, 0.75, 1]) {
        const waters = Water.waters(made.records, { band: made.band, waterLevel: 0, lakes });
        const pooled = waters.filter((w) => w.kind === "lake").length / waters.length;
        assert.ok(Math.abs(pooled - lakes) < 0.15, `Lakes ${lakes}: ${(pooled * 100).toFixed(0)}% pool`);
        if (before) {
            waters.forEach((w, k) => {
                assert.ok(w.share >= before[k].share - 1e-9, `${made.records[k].id}'s pool no smaller at Lakes ${lakes}`);
                if (before[k].kind === "lake" && w.share > before[k].share + 1e-9) filled++;
            });
        }
        before = waters;
    }
    assert.ok(filled > made.records.length / 4, `${filled} pools grew as Lakes rose`);
    const half = waterOf(made, 0, 0.5).holds;
    const full = waterOf(made, 0, 1).holds;
    let [a, b] = [0, 0];
    for (let p = 0; p < half.length; p++) {
        if (Water.isWater(half[p])) {
            a++;
            assert.ok(Water.isWater(full[p]));
        }
        if (Water.isWater(full[p])) b++;
    }
    assert.ok(a < 0.75 * b, `${a} water pixels at Lakes 0.5 against ${b} at 1`);
});

test("water: pools sit off their cavern's middle in most large caverns", { skip: SURFACE_SKIP }, () => {
    const made = waterBand("top");
    const { holds } = waterOf(made, 0, 1);
    const sums = new Map();
    for (let p = 0; p < holds.length; p++) {
        if (holds[p] !== HOLDS.POOL) continue;
        const s = sums.get(made.mask[p]) ?? { x: 0, y: 0, n: 0 };
        s.x += (p % made.frame.width) + 0.5;
        s.y += Math.floor(p / made.frame.width) + 0.5;
        s.n++;
        sums.set(made.mask[p], s);
    }
    let [large, off] = [0, 0];
    for (const [index, s] of sums) {
        const record = made.records[index];
        const radius = Caverns.radiusOf(record);
        if (radius < 6 || s.n < 20) continue;
        large++;
        const [hx, hy] = Caverns.heartOf(record);
        if (Math.hypot(s.x / s.n - hx, s.y / s.n - hy) > 0.1 * radius) off++;
    }
    assert.ok(large >= 5 && off / large > 0.6, `${off} of ${large} pools off their middle`);
});

test("water: over the world map within twice the floor's time, under 80 bytes a cavern", { skip: SURFACE_SKIP }, () => {
    const made = waterBand("top");
    waterOf(made, 0.25, 0.5);
    const started = performance.now();
    for (let k = 0; k < 3; k++) waterOf(made, 0.25, 0.5);
    const ms = (performance.now() - started) / 3;
    // Twice B2a2's floor time on P0JBVA (170 ms), as Y7's harness
    assert.ok(ms < 2 * 170, `${ms.toFixed(0)} ms on ${((made.frame.width * made.frame.height) / 1e6).toFixed(1)} million pixels`);
    const bytes = Buffer.byteLength(JSON.stringify(made.records.map((record) => Water.fieldsOf(record))));
    assert.ok(bytes / made.records.length < 80, `${(bytes / made.records.length).toFixed(0)} bytes a cavern`);
});
