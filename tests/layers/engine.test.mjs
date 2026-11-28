// The layers engine: the frame every map of a world shares, the surface digest (deterministic,
// packed, faithful, under its cap, heights from the datum), the surface above any point, and the
// Geology map made from a digest (deterministic, the rift's volcanics, deposits and their stable
// ids), on P0JBVA; and plates on a small seeded Advanced map. The baselines are fingerprints of
// P0JBVA's results: a change to any of them means the rock or the digest a saved world reads has
// changed, so a baseline is only ever moved on purpose, with the digest's version where its
// saved form changes.
import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { SURFACE_SKIP, fingerprintOf, loadP0Surface } from "./helpers.mjs";

const { Digest, FLAG, MAX_SAMPLES, MIN_BLOCK } = await import("../../src/studios/world/layers/Digest.js");
const { Frame } = await import("../../src/studios/world/layers/Frame.js");
const { CLASSES, Geology, ROCK } = await import("../../src/studios/world/layers/Geology.js");
const { Noise } = await import("../../src/studios/world/layers/Noise.js");
const { Plates } = await import("../../src/studios/world/layers/Plates.js");
const { LayerJobs } = await import("../../src/studios/world/layers/LayerJobs.js");
const { Blobs } = await import("../../src/kernel/data/Blobs.js");

const CHANNELS = ["meanM", "peakM", "lowM", "flags", "moisture", "temperature", "slope"];
const channelsOf = (digest) => Object.fromEntries(CHANNELS.map((name) => [name, digest[name]]));

/** The P0JBVA baselines (the module at Layers 1). */
const BASELINE = Object.freeze({ digest: "0d8fc8a12ca459c4", record: "b14bd5b61d0044cfe71a832728af588f", geology: "eb369cde6bb44090", deposits: 2091 });

let made = null;
/** P0JBVA's digest, its record and its Geology map, made once. */
async function p0Made() {
    if (made) return made;
    const { mapData, surface } = loadP0Surface();
    const digest = Digest.build(surface, surface.seaLevel);
    const faults = Geology.faultsOf(mapData.tectonicFaults);
    const record = Digest.record(digest, { faults, plates: null });
    const frame = Frame.of(mapData);
    const seed = Geology.seedOf(mapData.seed);
    const geology = Geology.make({ digest: Digest.unpack(record), frame, seed });
    made = { mapData, surface, digest, record, frame, seed, geology };
    return made;
}

test("the frame: every map of a world shares it, a root world is its own, root coordinates go both ways", () => {
    const root = Frame.of({ mapWidth: 2000, mapHeight: 1600, params: { latTop: 60, latBottom: -60 } });
    assert.deepEqual([root.zoom, root.originX, root.originY, root.rootW, root.rootH], [1, 0, 0, 2000, 1600]);
    const region = Frame.of({ mapWidth: 1000, mapHeight: 800, world: { zoom: 4, originX: 300, originY: 200, rootW: 2000, rootH: 1600 }, params: { latTop: 60, latBottom: -60 } });
    const at = Frame.toRoot(region, 400, 400);
    assert.deepEqual(at, { x: 400, y: 300 });
    assert.deepEqual(Frame.fromRoot(region, at.x, at.y), { x: 400, y: 400 });
    assert.equal(Frame.of({ mapWidth: 2000, mapHeight: 1600, world: { zoom: "nonsense" } }).zoom, 1, "a damaged zoom reads as 1");
});

test("the digest is deterministic and keeps the surface faithfully, P0JBVA's as its baseline", { skip: SURFACE_SKIP }, async () => {
    const { surface, digest } = await p0Made();
    assert.equal(fingerprintOf(channelsOf(digest)), BASELINE.digest);
    assert.equal(fingerprintOf(channelsOf(Digest.build(surface, surface.seaLevel))), BASELINE.digest, "the same surface, the same digest");
    assert.equal(digest.block, MIN_BLOCK);
    assert.equal(digest.columns * digest.rows, 500 * 400);
    // Each sample is its block: the first block's mean, highest and lowest and its land flag
    const metres = [];
    let land = 0;
    for (let y = 0; y < 4; y++) {
        for (let x = 0; x < 4; x++) {
            const pixel = y * surface.width + x;
            metres.push((surface.elevation[pixel] - surface.seaLevel) * surface.metresPerUnit);
            if (!(surface.waterMask[pixel] > 0) && surface.elevation[pixel] >= surface.seaLevel) land++;
        }
    }
    assert.equal(digest.meanM[0], Math.round(metres.reduce((a, b) => a + b, 0) / 16));
    assert.equal(digest.peakM[0], Math.round(Math.max(...metres)));
    assert.equal(digest.lowM[0], Math.round(Math.min(...metres)));
    assert.equal(!!(digest.flags[0] & FLAG.LAND), land * 2 > 16);
});

test("the digest is packed exactly (delta coded, byte planes) and named by its content: one digest, one hash", { skip: SURFACE_SKIP }, async () => {
    const { digest, record } = await p0Made();
    const back = Digest.unpack(structuredClone(record));
    assert.equal(fingerprintOf(channelsOf(back)), BASELINE.digest, "unpacked, every channel as it was");
    assert.equal(await Digest.hash(record), BASELINE.record);
    const { hash, bytes } = await Blobs.pack(record);
    assert.equal(hash, BASELINE.record, "the blob it is saved as is known by the same hash");
    assert.ok(bytes.length < 1_100_000, `gzipped in ${bytes.length} bytes`);
    assert.deepEqual(await Blobs.unpack(bytes, hash), record);
    // Wide values and their wrap: a 16-bit channel's extremes round-trip
    const extremes = { ...digest, meanM: Int16Array.from(digest.meanM, (_, i) => (i % 2 ? 32767 : -32768)) };
    assert.deepEqual(Digest.unpack(Digest.record(extremes)).meanM, extremes.meanM);
});

test("a damaged or newer digest record is not read", { skip: SURFACE_SKIP }, async () => {
    const { record } = await p0Made();
    assert.equal(Digest.unpack(null), null);
    assert.equal(Digest.unpack({ ...record, version: 2 }), null, "a newer version");
    assert.equal(Digest.unpack({ ...record, columns: record.columns + 1 }), null, "a size that doesn't add up");
    assert.equal(Digest.unpack({ ...record, channels: { ...record.channels, slope: "AAAA" } }), null, "a channel cut short");
    assert.equal(Digest.unpack({ ...record, width: 1e7, columns: Math.ceil(1e7 / record.block) }), null, "past the cap");
    assert.equal(Digest.unpack({ ...record, datum: "sea" }), null);
});

test("the digest stays under its cap on the largest maps", () => {
    for (const [width, height] of [[2000, 1600], [8000, 8000], [8000, 6400], [4096, 4096]]) {
        const block = Digest.blockFor(width, height);
        assert.ok(Math.ceil(width / block) * Math.ceil(height / block) <= MAX_SAMPLES, `${width} × ${height}`);
        assert.ok(block >= MIN_BLOCK);
    }
});

test("heights are from the world's datum: a later sea level moves the water, not the ground", () => {
    const width = 8;
    const height = 8;
    const surface = { width, height, kmPerPx: 2, seaLevel: 0.35, metresPerUnit: 10000, elevation: new Float32Array(width * height).fill(0.4), waterMask: new Float32Array(width * height), riverMap: new Uint8Array(width * height), moisture: new Float32Array(width * height).fill(0.5), temperature: new Float32Array(width * height).fill(0.5) };
    const first = Digest.build(surface, 0.35);
    const raised = Digest.build({ ...surface, seaLevel: 0.45 }, 0.35);
    assert.deepEqual(raised.meanM, first.meanM, "the same height from the same datum");
    assert.equal(first.meanM[0], 500);
    assert.ok(first.flags[0] & FLAG.LAND);
    assert.ok(raised.flags[0] & FLAG.SEA_MOST, "the raised sea covers it");
    assert.throws(() => Digest.build(surface, Number.NaN), /datum/);
});

test("the surface above any point: blended between samples, the flags the sample's own", { skip: SURFACE_SKIP }, async () => {
    const { digest } = await p0Made();
    const at = Digest.sample(digest, 2, 2);
    assert.equal(at.heightM, digest.meanM[0], "a sample's centre reads the sample");
    const between = Digest.sample(digest, 4, 2);
    assert.ok(between.heightM >= Math.min(digest.meanM[0], digest.meanM[1]) - 1e-9 && between.heightM <= Math.max(digest.meanM[0], digest.meanM[1]) + 1e-9);
    assert.equal(Digest.sample(digest, -50, -50).sample, 0, "clamped at the edge");
});

test("the Geology map is deterministic: P0JBVA's rock and deposits as their baseline", { skip: SURFACE_SKIP }, async () => {
    const { geology, record, frame, seed } = await p0Made();
    assert.equal(fingerprintOf({ classes: geology.samples.classes, raster: geology.raster, deposits: geology.deposits }), BASELINE.geology);
    assert.equal(geology.deposits.length, BASELINE.deposits);
    const job = LayerJobs.geology({ record, frame, seed });
    assert.deepEqual(job.raster, geology.raster, "the worker's job gives the same rock");
    const summary = Geology.summary(geology.raster, geology.deposits);
    assert.equal(Object.values(summary.shares).reduce((a, b) => a + b, 0).toFixed(0), "100");
    assert.equal(summary.shares.sedimentary, 49.5);
});

test("a rift fault makes volcanic rock along its line", { skip: SURFACE_SKIP }, async () => {
    const { geology, record, frame } = await p0Made();
    const rift = record.faults.find((fault) => fault.type === "rift");
    assert.ok(rift, "P0JBVA has a rift");
    // Land samples on the rift's middle segments are volcanic
    let land = 0;
    let volcanic = 0;
    for (let k = 1; k < rift.points.length; k++) {
        const a = rift.points[k - 1];
        const b = rift.points[k];
        const x = Math.floor((a.x + b.x) / 2);
        const y = Math.floor((a.y + b.y) / 2);
        const rock = geology.raster[y * frame.width + x];
        if (rock === ROCK.water) continue;
        land++;
        if (rock === ROCK.volcanic) volcanic++;
    }
    assert.ok(land > 0 && volcanic === land, `${volcanic} of ${land} points on the rift are volcanic`);
    const without = Geology.make({ digest: { ...Digest.unpack(record), faults: [] }, frame, seed: Geology.seedOf("P0JBVA") });
    assert.ok(Geology.summary(without.raster, without.deposits).shares.volcanic < Geology.summary(geology.raster, geology.deposits).shares.volcanic, "less volcanic rock without the rift");
});

test("deposits: in the root world's grid, ids stable, a kind and richness each; edits merged over them", { skip: SURFACE_SKIP }, async () => {
    const { geology } = await p0Made();
    const ids = new Set(geology.deposits.map((deposit) => deposit.id));
    assert.equal(ids.size, geology.deposits.length, "each id once");
    for (const deposit of geology.deposits.slice(0, 200)) {
        assert.match(deposit.id, /^d-?\d+_-?\d+$/);
        assert.ok(["ore", "stone", "gems", "salt"].includes(deposit.kind));
        assert.ok(CLASSES.includes(deposit.rock) && deposit.rock !== "water");
        assert.ok(deposit.richness >= 0.05 && deposit.richness <= 1);
    }
    const [first, second] = geology.deposits;
    const merged = Geology.mergeDeposits(geology.deposits, { removed: [first.id], hand: [{ id: "hand1", x: 10, y: 10, kind: "gems", richness: 0.5 }] });
    assert.ok(!merged.some((deposit) => deposit.id === first.id), "a removed deposit stays removed");
    assert.ok(merged.some((deposit) => deposit.id === second.id));
    assert.equal(merged.at(-1).made, "hand");
});

test("noise is keyed by the root world: a regional crop reads its parent's rock", () => {
    const seed = Noise.seedOf("P0JBVA:geology");
    assert.equal(seed, Geology.seedOf("P0JBVA"));
    const root = Frame.of({ mapWidth: 2000, mapHeight: 1600 });
    const crop = Frame.of({ mapWidth: 800, mapHeight: 800, world: { zoom: 4, originX: 1000, originY: 500, rootW: 2000, rootH: 1600 } });
    const a = Frame.toRoot(root, 1100, 600);
    const b = Frame.toRoot(crop, 400, 400);
    assert.deepEqual(a, b);
    assert.equal(Noise.fbm(a.x, a.y, 12, 3, seed), Noise.fbm(b.x, b.y, 12, 3, seed));
});

test("plates on a small seeded Advanced map: the model the terrain was drawn from, its boundaries and the rock they make", async () => {
    const { ProceduralEngine } = await import("../../src/studios/world/generation/ProceduralEngine.js");
    const { MapStateManager } = await import("../../src/studios/world/app/MapStateManager.js");
    const { setupApp } = await import("../support/pipeline-setup.mjs");
    const { readFileSync } = await import("node:fs");
    const mapData = JSON.parse(readFileSync(new URL("../mesh/fixtures/p0jbva.json", import.meta.url), "utf8"));
    Object.assign(mapData, { generationEngine: "advanced", mapWidth: 400, mapHeight: 320, history: [], landMasks: [] });
    const app = setupApp(mapData);
    const { currentSeed, params } = MapStateManager.getMapParameters(app);
    const job = new ProceduralEngine(currentSeed).prepareTectonicV2Detail(400, 320, params);
    const model = Plates.modelOf(job);
    assert.equal(model.plates.length, params.tectonicPlates ?? 10);
    assert.deepEqual(Plates.modelOf(new ProceduralEngine(currentSeed).prepareTectonicV2Detail(400, 320, params)), model, "the same seed, the same plates");
    for (const plate of model.plates) assert.ok(Number.isFinite(plate.x) && Number.isFinite(plate.buoyancy) && plate.buoyancy >= -1 && plate.buoyancy <= 1);
    // A digest over flat land, so the bands alone make the rock
    const width = 400;
    const height = 320;
    const surface = { width, height, kmPerPx: 20, seaLevel: 0.35, metresPerUnit: 10000, elevation: new Float32Array(width * height).fill(0.45), waterMask: new Float32Array(width * height), riverMap: new Uint8Array(width * height), moisture: new Float32Array(width * height).fill(0.2), temperature: new Float32Array(width * height).fill(0.5) };
    const digest = { ...Digest.build(surface, 0.35), faults: [], plates: model };
    const frame = Frame.of({ mapWidth: width, mapHeight: height, params: { latTop: 60, latBottom: -60 } });
    const bands = Plates.bands({ model, digest, frame, seed: 7 });
    assert.ok(bands.boundaries.length > 0, "boundaries found");
    for (const boundary of bands.boundaries) {
        assert.ok(["convergent", "divergent", "transform"].includes(boundary.kind));
        if (boundary.kind === "convergent") assert.ok(["collision", "subduction", "islandArc"].includes(boundary.setting));
    }
    const geology = Geology.make({ digest, frame, seed: 7 });
    const shares = Geology.summary(geology.raster, geology.deposits).shares;
    assert.ok(shares.volcanic + shares.granite + shares.metamorphic > 0, "the boundaries make hard rock on flat land");
    const flat = Geology.make({ digest: { ...digest, plates: null }, frame, seed: 7 });
    assert.equal(Geology.summary(flat.raster, flat.deposits).shares.volcanic, 0, "without the plates, flat low land has none");
});
