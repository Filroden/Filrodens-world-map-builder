// A regional world's Geology map at the cut (GeologyCut): the parent's painted rock, deposits placed
// and generated deposits changed or removed inside the crop, moved into the regional world's pixels;
// those outside the crop left behind; the file the cut writes (no digest yet) taken by the regional
// world's first Geology map; and the crop fingerprint moving for an edit inside the crop only. On a
// stand-in studio, the jobs on the main thread.
import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { installPlatform, platform } from "../../src/platform/index.js";
import { createWebStore, MemoryRecords } from "../../src/platform/web/store.js";

installPlatform({
    ...platform,
    store: createWebStore(new MemoryRecords()),
    utils: { ...platform.utils, randomID: () => `r${Math.random().toString(36).slice(2, 10)}` },
    i18n: { localize: (key) => key, format: (key) => key, lang: "en" },
    templates: { render: async () => "<p>page</p>" },
});

const { GeologyMap } = await import("../../src/studios/world/layers/GeologyMap.js");
const { GeologyCut } = await import("../../src/studios/world/layers/GeologyCut.js");
const { GeologyTypes } = await import("../../src/studios/world/layers/GeologyTypes.js");
const { DepositEdits } = await import("../../src/studios/world/layers/DepositEdits.js");
const { MAP_TYPES } = await import("../../src/kernel/worlds/WorldRecord.js");

const SIZE = 96;

function studio(size = SIZE) {
    const count = size * size;
    const elevation = Float32Array.from({ length: count }, (_, i) => 0.2 + ((i % size) / size) * 0.75);
    const app = {
        surfaceMade: true,
        processingTasks: 0,
        world: null,
        mapWidth: size,
        mapHeight: size,
        uiState: { seaLevel: 0.35, latTop: 60, latBottom: -60, mapSeed: "TEST", world: null },
        currentElevationData: elevation,
        bufferWaterMask: Float32Array.from(elevation, (value) => (value < 0.35 ? 1 : 0)),
        bufferRiverMap: new Uint8Array(count),
        currentMoistureData: new Float32Array(count).fill(0.5),
        currentTemperatureData: new Float32Array(count).fill(0.5),
        tectonicFaults: [],
        plateModel: null,
        geologyChanged() {},
    };
    app.geology = new GeologyMap(app);
    GeologyTypes.from(null);
    return app;
}

async function made(world = null, size = SIZE) {
    const app = studio(size);
    app.world = world;
    await app.geology.open(world);
    app.geology.surfaceChanged();
    app.geology.settle();
    await app.geology.ready();
    assert.ok(app.geology.exists);
    return app;
}

/** A crop of the stand-in's eastern half (its land), doubled. */
const PLAN = Object.freeze({ cropBox: { x: 48, y: 0, width: 48, height: 48 }, zoomScale: 2, targetWidth: 96, targetHeight: 96 });

test("the parent's edits inside the crop are carried into the regional world's pixels, those outside left behind", async () => {
    const app = await made();
    const geology = app.geology;
    assert.equal(GeologyCut.of(geology, PLAN), null, "nothing to carry before any edit");
    // An edit outside the crop carries nothing (so the crop's fingerprint, which hashes this, stays)
    geology.setStrokes([{ rock: "volcanic", size: 5, points: [{ x: 10, y: 80 }] }]);
    assert.equal(GeologyCut.of(geology, PLAN), null, "an edit outside the crop is not the crop's");

    geology.setStrokes([
        { rock: "granite", size: 5, points: [{ x: 60, y: 20 }, { x: 70, y: 20 }] },
        { rock: "volcanic", size: 5, points: [{ x: 10, y: 80 }] },
    ]);
    let edits = DepositEdits.place(geology.depositEdits, { id: "hin", x: 60, y: 10, kind: "gems" }).edits;
    edits = DepositEdits.place(edits, { id: "hout", x: 20, y: 70, kind: "ore" }).edits;
    const generated = geology.made.generatedDeposits;
    const inside = generated.find((deposit) => deposit.x >= 48 && deposit.y < 48);
    const outside = generated.find((deposit) => deposit.x < 48 || deposit.y >= 48);
    assert.ok(inside && outside, "the stand-in has generated deposits on both sides of the crop");
    edits = DepositEdits.remove(edits, inside);
    edits = DepositEdits.remove(edits, outside);
    geology.setDepositEdits(edits);

    const carried = GeologyCut.of(geology, PLAN);
    assert.deepEqual(carried.strokes.map((stroke) => [stroke.rock, stroke.size, stroke.points[0].x, stroke.points[0].y]), [["granite", 10, 24, 40]]);
    assert.deepEqual(carried.deposits.hand.map((deposit) => [deposit.id, deposit.x, deposit.y]), [["hin", 24, 20]]);
    assert.deepEqual(carried.deposits.removed, [inside.id]);

    const file = GeologyCut.file(carried, "TEST");
    assert.equal(file.madeFrom, null, "not made yet");
    assert.equal(file.strokes.length, 1);
});

test("a regional world's first Geology map takes the file its cut wrote, its edits over the rock made from its own surface", async () => {
    const carried = { strokes: [{ rock: "granite", size: 6, points: [{ x: 70, y: 30 }] }], deposits: { hand: [{ id: "hcarried", x: 80, y: 40, kind: "gems", richness: 0.5 }], removed: [], edits: {} } };
    const saved = await platform.store.saveMapData("Regional", GeologyCut.file(carried, "TEST"), null, {});
    const world = { id: "w-regional", maps: [{ id: saved.id, type: MAP_TYPES.GEOLOGY }] };
    const app = await made(world);
    assert.equal(app.geology.mapId, saved.id, "the same map, written again at the next save");
    assert.deepEqual(app.geology.file.strokes.map((stroke) => stroke.rock), ["granite"]);
    assert.ok(app.geology.file.madeFrom, "made now, from its own digest");
    assert.equal(app.geology.deposit("hcarried")?.kind, "gems");
    assert.ok(app.geology.paintedAt(70, 30));
    assert.ok(app.geology.changed);
});

test("an Underground map's cut (FA2, 13.2): a tunnel crossing the crop with both ends outside is taken; a deleted cavern or link counts only near the crop", async () => {
    const { UndergroundCut } = await import("../../src/studios/world/layers/UndergroundCut.js");
    const box = { x0: 100, y0: 100, x1: 200, y1: 200 };
    assert.equal(UndergroundCut.crosses([[50, 150], [250, 150]], box), true, "straight through, both ends outside");
    assert.equal(UndergroundCut.crosses([[50, 50], [250, 250]], box), true, "corner to corner");
    assert.equal(UndergroundCut.crosses([[150, 150]], box), true, "a point inside");
    assert.equal(UndergroundCut.crosses([[50, 50], [250, 60]], box), false, "passing by above");
    assert.equal(UndergroundCut.crosses([[50, 50], [90, 300]], box), false, "passing by to the left");
    // A map whose grid cells are 10 pixels, drawn one to one
    const map = { exists: true, file: { number: 1, network: { spacingPx: 10 } }, toMap: (points) => points };
    const crop = { x: 100, y: 100, width: 100, height: 100 };
    assert.equal(UndergroundCut.near(map, "c15_15", crop), true, "inside");
    assert.equal(UndergroundCut.near(map, "c10_15", crop), true, "a cell's margin from its edge");
    assert.equal(UndergroundCut.near(map, "c2_2", crop), false, "far away");
    assert.equal(UndergroundCut.near(map, "h-drawn", crop), true, "an id it can't place counts as near");
    const lower = { exists: true, file: { number: 2, network: { spacingPx: 10 } }, toMap: (points) => points };
    assert.equal(UndergroundCut.linkNear([map, lower], "mc15_15", crop), true, "a cave mouth by its cavern, on the top band");
    assert.equal(UndergroundCut.linkNear([map, lower], "mc2_2", crop), false);
    assert.equal(UndergroundCut.linkNear([map, lower], "s1-c15_15-c3_3", crop), true, "a shaft by its upper cavern");
    assert.equal(UndergroundCut.linkNear([map, lower], "s1-c2_2-c15_15", crop), false);
    assert.equal(UndergroundCut.linkNear([map, lower], "hand-made", crop), true);
    assert.deepEqual([UndergroundCut.linkNear([map, lower], "gc15_15", crop), UndergroundCut.linkNear([map, lower], "gc2_2", crop)], [true, false], "a run's gate by its cavern (Layers 2.5c)");
});

test("a deleted sky anchor counts only near the crop, by its island's cell, at any zoom (Layers 2.5c)", async () => {
    const { AerialCut } = await import("../../src/studios/world/layers/AerialCut.js");
    const crop = { x: 100, y: 100, width: 100, height: 100 };
    const sky = { file: { settings: { spacingKm: 20 } } };
    // 2 km a pixel: cells of 10 pixels
    const frame = { kmPerPx: 2, zoom: 1, originX: 0, originY: 0 };
    const near = (id, map = sky, at = frame) => AerialCut.linkNear(map, id, crop, at);
    assert.deepEqual([near("ai15_15"), near("ai10_15"), near("ai2_2")], [true, true, false]);
    assert.deepEqual([near("mc2_2"), near("hand-made"), near("ai2_2", null)], [true, true, true], "one it can't place counts as near");
    // A regional world four times as fine, its corner at root (100, 100): the crop is root 125 to 150
    const fine = { kmPerPx: 0.5, zoom: 4, originX: 100, originY: 100 };
    assert.deepEqual([near("ai13_13", sky, fine), near("ai18_13", sky, fine)], [true, false]);
});
