// The open world's Geology map (GeologyMap, Layers 1) on a stand-in studio: made in the background
// from the first digest taken, with nothing marked unsaved; out of date once the surface's digest
// moves on, and up to date again when an undo brings the surface back; Refresh from surface made
// again from the surface as it is now, one undo step; and what a save hands Worlds. No worker here,
// so the jobs run on the main thread, as GenerationWorkers falls back to.
import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { installPlatform, platform } from "../../src/platform/index.js";
import { createWebStore, MemoryRecords } from "../../src/platform/web/store.js";

installPlatform({ ...platform, store: createWebStore(new MemoryRecords()), i18n: { localize: (key) => key, format: (key) => key, lang: "en" }, templates: { render: async () => "<p>page</p>" } });

const { GeologyMap } = await import("../../src/studios/world/layers/GeologyMap.js");
const { MAP_TYPES } = await import("../../src/kernel/worlds/WorldRecord.js");
const { Blobs } = await import("../../src/kernel/data/Blobs.js");

const SIZE = 64;

/** A stand-in studio with a small surface, rising from west to east. */
function studio() {
    const count = SIZE * SIZE;
    const elevation = Float32Array.from({ length: count }, (_, i) => 0.3 + ((i % SIZE) / SIZE) * 0.4);
    const app = {
        surfaceMade: true,
        processingTasks: 0,
        world: null,
        mapWidth: SIZE,
        mapHeight: SIZE,
        uiState: { seaLevel: 0.35, latTop: 60, latBottom: -60, mapSeed: "TEST", world: null },
        currentElevationData: elevation,
        bufferWaterMask: new Float32Array(count),
        bufferRiverMap: new Uint8Array(count),
        currentMoistureData: new Float32Array(count).fill(0.5),
        currentTemperatureData: new Float32Array(count).fill(0.5),
        tectonicFaults: [],
        plateModel: null,
        told: 0,
        geologyChanged() {
            this.told++;
        },
    };
    app.geology = new GeologyMap(app);
    return app;
}

/** An edit to the surface, and the refresh settling after it. */
async function edit(app, change) {
    change(app.currentElevationData);
    app.geology.surfaceChanged();
    app.geology.settle();
    await app.geology.ready();
}

test("a world's first Geology map is made in the background from the first digest, kept with the next save", async () => {
    const app = studio();
    await app.geology.open(null);
    assert.equal(app.geology.exists, false);
    await edit(app, () => {});
    assert.equal(app.geology.exists, true, "made once the surface settled");
    assert.equal(app.geology.stale, false);
    assert.equal(app.geology.changed, true, "kept with the next save");
    assert.equal(app.geology.datum, 0.35, "the world's datum fixed at its first digest");
    assert.equal(app.geology.madeFrom, app.geology.surface.hash);
    assert.ok(app.told > 0, "the studio is told");
    const entry = await app.geology.saveEntry({ asNew: false });
    assert.equal(entry.type, MAP_TYPES.GEOLOGY);
    assert.equal(entry.card.madeFrom, app.geology.madeFrom);
    assert.equal(entry.blobs[0].hash, app.geology.madeFrom);
    assert.deepEqual(await Blobs.unpack(entry.blobs[0].bytes, entry.blobs[0].hash), app.geology.record);
    assert.equal(entry.data.madeFrom, app.geology.madeFrom);
    assert.deepEqual(app.geology.surfaceCard(), { digest: app.geology.surface.hash });
});

test("out of date when the surface's digest moves on; Undo back to the same surface clears it; a change the digest doesn't hold never sets it", async () => {
    const app = studio();
    await app.geology.open(null);
    await edit(app, () => {});
    const made = app.geology.madeFrom;
    const before = Float32Array.from(app.currentElevationData);
    await edit(app, (elevation) => elevation.fill(0.6, 0, SIZE * 8));
    assert.equal(app.geology.stale, true, "a terrain edit");
    assert.equal(app.geology.madeFrom, made, "the Geology map itself unchanged");
    await edit(app, (elevation) => elevation.set(before));
    assert.equal(app.geology.stale, false, "undone: up to date again");
    app.uiState.seaLevel = 0.5;
    await edit(app, () => {});
    assert.equal(app.geology.stale, true, "a sea-level change moves the digest too");
    app.uiState.seaLevel = 0.35;
    await edit(app, () => {});
    assert.equal(app.geology.stale, false);
});

test("Refresh from surface makes it again from the surface as it is now; Undo puts it back", async () => {
    const app = studio();
    await app.geology.open(null);
    await edit(app, () => {});
    const original = app.geology.snapshot();
    await edit(app, (elevation) => elevation.fill(0.9, 0, SIZE * 32));
    assert.equal(app.geology.stale, true);
    const done = await app.geology.refresh();
    assert.ok(done, "refreshed");
    assert.equal(app.geology.stale, false);
    assert.notEqual(app.geology.madeFrom, original.madeFrom);
    assert.notDeepEqual(app.geology.made.raster, original.made.raster, "the higher land is harder rock now");
    assert.equal(done.before.madeFrom, original.madeFrom, "what it was, for Undo");
    app.geology.restore(done.before);
    assert.equal(app.geology.madeFrom, original.madeFrom);
    assert.equal(app.geology.stale, true, "undone: out of date again");
    assert.ok(await app.geology.refresh(), "refreshed again");
    assert.equal(await app.geology.refresh(), null, "nothing more to do once up to date");
});

test("a saved world opens with its Geology map as it was made, read from its digest blob", async () => {
    const app = studio();
    await app.geology.open(null);
    await edit(app, () => {});
    const { Worlds } = await import("../../src/kernel/worlds/Worlds.js");
    const entry = await app.geology.saveEntry({ asNew: false });
    const surfaceEntry = { id: null, type: MAP_TYPES.SURFACE, data: { mapWidth: SIZE, mapHeight: SIZE }, owners: {}, modelRun: null, changed: true, card: app.geology.surfaceCard() };
    const saved = await Worlds.save({ world: null, name: "Opened", settings: { setup: {} }, maps: [surfaceEntry, entry], datum: app.geology.worldDatum });
    const reopened = studio();
    reopened.world = saved.world;
    // The surface has moved on since: it opens out of date, its rock as it was made
    reopened.currentElevationData.fill(0.8);
    await reopened.geology.open(saved.world);
    assert.equal(reopened.geology.exists, true);
    assert.equal(reopened.geology.madeFrom, app.geology.madeFrom);
    assert.deepEqual(reopened.geology.made.raster, app.geology.made.raster);
    await edit(reopened, () => {});
    assert.equal(reopened.geology.stale, true);
    assert.equal(reopened.geology.changed, false, "nothing to save until the user acts");
});
