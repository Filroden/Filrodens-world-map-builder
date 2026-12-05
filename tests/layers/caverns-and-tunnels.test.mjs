// An Underground map's records (Sub B2b1), promoted from the layers prototype's Y6 on the module's
// P0JBVA (a new map's first band, seed "P0JBVA-1"): caverns as keyed polygons with the network's
// area; drawn through the cavern fracture as open as B2a2's floor and quick; a crop drawing its
// parent's caverns in finer detail; overlapping caverns one floor; the tree and loops over the
// records Realm's own; tunnels as routes on the band's mesh, a chain of neighbours between the
// caverns' hearts; a remake keeping the reader's records, deleted caverns staying deleted, a hand
// cavern left to the reader and ends in rock reported; and the speed and size. The engine's own
// files are checked for purity as Y6's were.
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
const { UndergroundFile } = await import("../../src/studios/world/layers/UndergroundFile.js");
const { isKept } = await import("../../src/studios/world/app/Regeneration.js");
const { MeshBuilder } = await import("../../src/studios/world/mesh/MeshBuilder.js");
const { createMeshBlock } = await import("../../src/studios/world/mesh/Schema.js");

const here = dirname(fileURLToPath(import.meta.url));
const BAND = Object.freeze({ top: 0.5, bottom: 2 });
const STYLES = FILRODENSWMB.ROUTES.TUNNEL_STYLES;
/**
 * P0JBVA's first band with a new map's seed: Y6's figures. The mask's baseline moves only on
 * purpose (a change to it redraws every Underground map's caverns). Y6 found the floor's open
 * share within 15% of B2a2's mask, which these records replace.
 */
const BASELINE = Object.freeze({ caverns: 509, tunnels: 673, mask: "2adec423eade2f81", openShare: 0.00669 });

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
        assert.equal(record.kind, node.kind);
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
    const largest = network.nodes
        .filter((node) => node.kind === "cavern")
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
    const disc = (id, cx, cy, r) => ({ id, kind: "cavern", points: Array.from({ length: 12 }, (_, k) => [cx + r * Math.cos((k * Math.PI) / 6), cy + r * Math.sin((k * Math.PI) / 6)]).flat(), generated: null });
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
    const [moved, deleted] = records.filter((record) => record.kind === "cavern");
    let caverns = records.map((record) => (record.id === moved.id ? { ...record, points: record.points.map((v, k) => (k < 2 ? v + 1 : v)), generated: { ...record.generated, edited: true } } : record)).filter((record) => record.id !== deleted.id);
    const [hx, hy] = [moved.heart[0] + 30, moved.heart[1] + 30];
    const hand = { id: "h1", kind: "cavern", points: [hx - 3, hy - 3, hx + 3, hy - 3, hx + 3, hy + 3, hx - 3, hy + 3], generated: null };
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
