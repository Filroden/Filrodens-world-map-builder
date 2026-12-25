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

const records = new MemoryRecords();
const notices = [];
installPlatform({ ...platform, notify: { warn: (text) => notices.push(["warn", text]), info: (text) => notices.push(["info", text]) }, store: createWebStore(records), i18n: { localize: (key) => key, format: (key) => key, lang: "en" }, templates: { render: async () => "<p>page</p>" } });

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

/** A map's saved data written as it is, as a newer version or damage would leave it. */
async function setData(mapId, mapData) {
    const record = await records.get(mapId);
    await records.put({ ...record, mapData });
}

/** A world saved with its Geology map, its file then changed in the store (`tamper`), and opened again. */
async function leftOutWorld(tamper) {
    const app = studio();
    await app.geology.open(null);
    await edit(app, () => {});
    await app.geology.applyStroke?.({ type: 1, points: [] });
    const { Worlds } = await import("../../src/kernel/worlds/Worlds.js");
    const entry = await app.geology.saveEntry({ asNew: false });
    const surfaceEntry = { id: null, type: MAP_TYPES.SURFACE, data: { mapWidth: SIZE, mapHeight: SIZE }, owners: {}, modelRun: null, changed: true, card: app.geology.surfaceCard() };
    const saved = await Worlds.save({ world: null, name: "Left out", settings: { setup: {} }, maps: [surfaceEntry, entry], datum: app.geology.worldDatum });
    const mapId = Worlds.mapOf(saved.world, MAP_TYPES.GEOLOGY);
    const file = await platform.store.loadMapData(mapId);
    await tamper(mapId, file);
    const kept = structuredClone(await platform.store.loadMapData(mapId));
    const reopened = studio();
    reopened.world = saved.world;
    await reopened.geology.open(saved.world);
    return { app, reopened, saved, mapId, kept, surfaceId: Worlds.mapOf(saved.world, MAP_TYPES.SURFACE), Worlds };
}

for (const [reason, tamper, expected] of [
    ["saved by a newer version", (mapId, file) => setData(mapId, { ...file, version: 99 }), { reason: "newer", version: 99 }],
    ["made by newer rules", (mapId, file) => setData(mapId, { ...file, rules: 99 }), { reason: "newer", version: 99 }],
    ["that can't be read", (mapId) => setData(mapId, "damaged"), { reason: "unreadable" }],
]) {
    test(`a Geology map ${reason} is left out: nothing makes a new one over it or saves over it until Make the Geology map again…`, async () => {
        const { reopened, saved, mapId, kept, surfaceId, Worlds } = await leftOutWorld(tamper);
        const geology = reopened.geology;
        assert.deepEqual(geology.leftOut, expected);
        assert.deepEqual(notices.at(-1), ["warn", "FILRODENSWMB.UI.GeologyLeftOutNotify"], "told");
        assert.equal(geology.exists, false);
        // The world's first-opening step: the surface settles and its first digest is taken, but no map is made over it
        await edit(reopened, (elevation) => elevation.fill(0.8, 0, SIZE * 8));
        assert.equal(geology.exists, false, "not made from the first digest");
        assert.deepEqual(geology.leftOut, expected, "still left out");
        // Refresh from surface, Generate's refresh first and Update all's: none act on it
        assert.equal(geology.stale, false);
        assert.equal(geology.refreshable, false);
        assert.equal(await geology.refresh(), null);
        const { UpdateAll } = await import("../../src/studios/world/app/UpdateAll.js");
        const { GenerateGuard } = await import("../../src/studios/world/app/GenerateGuard.js");
        const { Generation } = await import("../../src/studios/world/app/Generation.js");
        reopened.uiState.cultures = [];
        reopened.uiState.generatorSettings = {};
        // Update all lists it apart (FA3; FA4a: Not done here): never run
        const plan = UpdateAll.plan({ maps: UpdateAll.mapsOf(reopened) });
        assert.deepEqual(plan.apart.map((map) => [map.type, map.state]), [["geology", "leftOut"]], "Update all lists it apart");
        assert.equal([...plan.run, ...plan.older].filter((map) => map.type === "geology").length, 0, "Update all leaves it alone");
        assert.deepEqual(GenerateGuard.readsOf(reopened), [], "Generate doesn't refresh it first");
        // The Surface map's run goes ahead without it: its mines read no deposits
        assert.equal(await Generation.belowReads(reopened, { underground: { mines: true, settlements: true } }), null);
        // A save hands Worlds nothing for it, and its file stays as it was
        assert.equal(await geology.saveEntry({ asNew: false }), null);
        const surfaceEntry = { id: surfaceId, type: MAP_TYPES.SURFACE, data: { mapWidth: SIZE, mapHeight: SIZE }, owners: {}, modelRun: null, changed: true, card: {} };
        const resaved = await Worlds.save({ world: saved.world, name: "Left out", settings: { setup: {} }, maps: [surfaceEntry], datum: geology.worldDatum });
        assert.equal(Worlds.mapOf(resaved.world, MAP_TYPES.GEOLOGY), mapId, "still the world's");
        assert.deepEqual(await platform.store.loadMapData(mapId), kept, "its file untouched");
        // Make the Geology map again…: made anew, and saved over the old file with the next save
        assert.equal(await geology.remake(), true);
        assert.equal(geology.leftOut, null);
        assert.equal(geology.exists, true);
        assert.equal(geology.changed, true);
        const entry = await geology.saveEntry({ asNew: false });
        assert.equal(entry.id, mapId, "written over the old one");
    });
}

test("a Geology map whose saved surface is gone is made again from the surface without asking, its edits kept", async () => {
    const { reopened, kept } = await leftOutWorld((mapId) => platform.store.keepMapBlobs(mapId, []));
    const geology = reopened.geology;
    assert.equal(geology.leftOut, null);
    assert.equal(geology.rebuilt, true);
    await edit(reopened, () => {});
    assert.equal(geology.exists, true, "made from the first digest");
    assert.equal(geology.rebuilt, false);
    assert.deepEqual(notices.at(-1), ["info", "FILRODENSWMB.UI.GeologyRebuilt"], "told");
    assert.equal(geology.file.seed, kept.seed);
    assert.deepEqual(geology.file.strokes, kept.strokes, "its painted rock kept");
    assert.deepEqual(geology.file.deposits, kept.deposits, "its deposit edits kept");
});

/** A world with rock painted on its Geology map, saved; its reopening studio; and what puts right what `break` broke. */
async function paintedWorld() {
    const app = studio();
    await app.geology.open(null);
    await edit(app, () => {});
    for (const type of ["limestone", "granite", "basalt", "sandstone"]) {
        app.geology.beginStroke(type, 6);
        app.geology.extendStroke(30, 30);
        app.geology.extendStroke(40, 30);
        if (app.geology.endStroke()) break;
    }
    const { Worlds } = await import("../../src/kernel/worlds/Worlds.js");
    const entry = await app.geology.saveEntry({ asNew: false });
    assert.equal(entry.data.strokes.length, 1, "one stroke painted");
    const surfaceEntry = { id: null, type: MAP_TYPES.SURFACE, data: { mapWidth: SIZE, mapHeight: SIZE }, owners: {}, modelRun: null, changed: true, card: app.geology.surfaceCard() };
    const saved = await Worlds.save({ world: null, name: "Painted", settings: { setup: {} }, maps: [surfaceEntry, entry], datum: app.geology.worldDatum });
    const reopened = studio();
    reopened.world = saved.world;
    return { reopened, world: saved.world, mapId: Worlds.mapOf(saved.world, MAP_TYPES.GEOLOGY), strokes: entry.data.strokes };
}

test("a Geology map whose rock can't be made as it opens is made again with its painted rock kept, never as a new one (RFc, W2)", async () => {
    const { reopened, world, mapId, strokes } = await paintedWorld();
    const { GenerationWorkers } = await import("../../src/studios/world/tools/GenerationWorkers.js");
    const { runOne } = GenerationWorkers;
    let failed = 0;
    GenerationWorkers.runOne = function (type, ...rest) {
        if (type === "geology" && !failed++) return Promise.reject(new Error("the job stopped"));
        return runOne.call(GenerationWorkers, type, ...rest);
    };
    try {
        await reopened.geology.open(world);
        assert.equal(failed, 1, "the opening's own job was the one to fail");
        await edit(reopened, () => {});
    } finally {
        GenerationWorkers.runOne = runOne;
    }
    assert.equal(reopened.geology.exists, true);
    assert.deepEqual(notices.at(-1), ["info", "FILRODENSWMB.UI.GeologyRebuilt"], "told");
    const entry = await reopened.geology.saveEntry({ asNew: false });
    assert.equal(entry.id, mapId, "saved as the same map");
    assert.deepEqual(entry.data.strokes, strokes, "its painted rock kept");
});

test("a Geology map whose file can't be read this time is left out: no new one is made, and a save leaves its file alone (RFc, W2)", async () => {
    const { reopened, world, mapId } = await paintedWorld();
    const kept = structuredClone(await platform.store.loadMapData(mapId));
    const { store } = platform;
    installPlatform({ store: { ...store, loadMapData: async () => Promise.reject(new Error("the read failed")) } });
    try {
        await reopened.geology.open(world);
    } finally {
        installPlatform({ store });
    }
    await edit(reopened, () => {});
    assert.deepEqual(reopened.geology.leftOut, { reason: "unreadable" });
    assert.equal(reopened.geology.exists, false);
    assert.equal(await reopened.geology.saveEntry({ asNew: false }), null);
    assert.deepEqual(await platform.store.loadMapData(mapId), kept);
});

test("its own Cartography (FA4d): the Surface map's scale bar to start, its own and its decorations saved in its file, and opened again as they were", async () => {
    const app = studio();
    app.uiState.cartographyScaleEnable = true;
    app.uiState.cartographyBorderStyle = "solid";
    await app.geology.open(null);
    await edit(app, () => {});
    assert.deepEqual(app.geology.decorations, [], "no compass or cartouche to start");
    const settings = app.geology.cartography.settings;
    assert.equal(settings.cartographyScaleEnable, true, "the Surface map's to start");
    settings.cartographyBorderStyle = "ornate";
    assert.equal(app.uiState.cartographyBorderStyle, "solid", "the Surface map's untouched");
    const cartouche = { id: "cartouche0000001", type: "decoration", kind: "cartouche", name: "Cartouche", x: 30, y: 10, rotation: 0, scale: 1, opacity: 1, visibility: "all", titleSource: "map", title: "" };
    app.geology.decorations = [cartouche];
    const { Worlds } = await import("../../src/kernel/worlds/Worlds.js");
    const entry = await app.geology.saveEntry({ asNew: false });
    assert.equal(entry.data.cartography.borderStyle, "ornate");
    assert.deepEqual(entry.data.decorations.map((decoration) => decoration.id), [cartouche.id]);
    const surfaceEntry = { id: null, type: MAP_TYPES.SURFACE, data: { mapWidth: SIZE, mapHeight: SIZE }, owners: {}, modelRun: null, changed: true, card: app.geology.surfaceCard() };
    const saved = await Worlds.save({ world: null, name: "Charted", settings: { setup: {} }, maps: [surfaceEntry, entry], datum: app.geology.worldDatum });
    const reopened = studio();
    reopened.world = saved.world;
    await reopened.geology.open(saved.world);
    assert.equal(reopened.geology.cartography.settings.cartographyBorderStyle, "ornate");
    assert.deepEqual(reopened.geology.decorations.map((decoration) => decoration.id), [cartouche.id]);
});
