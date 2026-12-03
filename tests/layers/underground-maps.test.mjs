// The open world's Underground maps (UndergroundMaps and UndergroundMap, Sub B2a2) on a stand-in
// studio over P0JBVA's digest: added with the lowest free number, the next band below the deepest,
// a band that overlaps refused; listed by depth with ids from their numbers before their first save
// (never Math.random); out of date once the surface's digest moves on; Refresh from surface and
// Remake caverns each one undo step (GeologyHistory), Undo putting the caverns back; a name kept
// without remaking anything; removing one, the saved ones named for the next save; what a save
// hands Worlds; opening a saved world again; a regional world's carried maps. No worker here, so
// the jobs run on the main thread, as GenerationWorkers falls back to.
import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { installPlatform, platform } from "../../src/platform/index.js";
import { createWebStore, MemoryRecords } from "../../src/platform/web/store.js";
import { SURFACE_SKIP, loadP0Surface } from "./helpers.mjs";

installPlatform({ ...platform, worldLocks: undefined, store: createWebStore(new MemoryRecords()), i18n: { localize: (key) => key, format: (key, values) => `${key}:${JSON.stringify(values ?? {})}`, lang: "en" }, templates: { render: async () => "<p>page</p>" } });

const { Digest } = await import("../../src/studios/world/layers/Digest.js");
const { Geology } = await import("../../src/studios/world/layers/Geology.js");
const { Realm } = await import("../../src/studios/world/layers/Realm.js");
const { GeologyHistory } = await import("../../src/studios/world/layers/GeologyHistory.js");
const { UndergroundMaps } = await import("../../src/studios/world/layers/UndergroundMaps.js");
const { UndergroundFile } = await import("../../src/studios/world/layers/UndergroundFile.js");
const { Worlds } = await import("../../src/kernel/worlds/Worlds.js");

let surfaceRecord = null;
/** P0JBVA's digest as the Geology map takes it ({record, hash}), made once. */
async function surface() {
    if (surfaceRecord) return surfaceRecord;
    const { mapData, surface: rasters } = loadP0Surface();
    const record = Digest.record(Digest.build(rasters, rasters.seaLevel), { faults: Geology.faultsOf(mapData.tectonicFaults), plates: null });
    surfaceRecord = { record, hash: await Digest.hash(record) };
    return surfaceRecord;
}

/** A stand-in studio over P0JBVA's frame, its Geology map holding the digest the Surface map gives now. */
async function studio({ world = null } = {}) {
    const { mapData } = loadP0Surface();
    const now = await surface();
    const app = { mapWidth: mapData.mapWidth, mapHeight: mapData.mapHeight, uiState: { latTop: mapData.params?.latTop, latBottom: mapData.params?.latBottom, mapSeed: mapData.seed, world }, geology: { surface: now, ready: async () => {} }, told: 0, undergroundChanged() { this.told++; } };
    app.underground = new UndergroundMaps(app);
    return app;
}

test("added with the lowest free number and the next band, refused where a band overlaps, listed by depth", { skip: SURFACE_SKIP }, async () => {
    const app = await studio();
    const maps = app.underground;
    assert.deepEqual(maps.nextBand(), { top: 0.5, bottom: 2 }, "the first: the prototype's band");
    const first = await maps.add({ band: maps.nextBand() });
    assert.equal(first.number, 1);
    assert.equal(first.id, "underground-1", "an id from its number before its first save");
    assert.equal(first.file.seed, "P0JBVA-1");
    assert.equal(first.network.nodes.length, 509); // seed "P0JBVA-1" (the probe's "P0JBVA:underground:1" gave 477)
    assert.ok(first.exists && !first.stale && first.changed);
    assert.deepEqual(maps.nextBand(), { top: 2, bottom: 3.5 }, "below the deepest, as thick as it");
    assert.equal(await maps.add({ band: { top: 1.5, bottom: 3 } }), null, "a band that overlaps");
    assert.equal(maps.bandRefusal({ top: 1.5, bottom: 3 }).reason, "overlap");
    assert.equal(maps.bandRefusal({ top: 1.5, bottom: 3 }).map, first);
    assert.equal(maps.bandRefusal({ top: 0.1, bottom: 3 }).reason, "limits");
    assert.equal(maps.bandRefusal({ top: 1.5, bottom: 3 }, first.id), null, "a map's own band doesn't refuse it");
    const deep = await maps.add({ name: "the Deeps", band: { top: 4, bottom: 5 } });
    const second = await maps.add({ band: { top: 2, bottom: 3 } });
    assert.deepEqual(maps.ordered.map((map) => map.number), [1, 3, 2], "by depth, not by number");
    assert.equal(deep.number, 2);
    assert.equal(second.number, 3);
    assert.equal(deep.names.short, "the Deeps");
    assert.equal(maps.find("underground-2"), deep);
});

test("out of date once the surface moves on; Refresh and Remake caverns each one undo step; a name remakes nothing", { skip: SURFACE_SKIP }, async () => {
    const app = await studio();
    const map = await app.underground.add({ band: { top: 0.5, bottom: 2 } });
    const made = Realm.fingerprint(map.network);
    assert.equal(map.stale, false);
    assert.equal(await map.refresh(), null, "nothing to refresh");
    // The surface moves on: another digest (the band's caverns read it afresh)
    app.geology.surface = { ...app.geology.surface, hash: "f".repeat(32) };
    assert.equal(map.stale, true);
    const refreshed = await map.refresh();
    assert.ok(refreshed);
    GeologyHistory.push(map, { type: "refresh", snapshot: refreshed.before, label: { key: "k" } });
    assert.equal(map.stale, false);
    assert.equal(map.file.madeFrom, "f".repeat(32));
    GeologyHistory.step(map, true);
    assert.equal(map.stale, true, "Undo puts it back as it was made");
    GeologyHistory.step(map, false);
    assert.equal(map.stale, false, "and Redo");
    // A new band remakes the caverns; Undo brings them back
    const remade = await map.remake({ band: { top: 1, bottom: 2.5 } });
    GeologyHistory.push(map, { type: "refresh", snapshot: remade.before, label: { key: "k" } });
    assert.notEqual(Realm.fingerprint(map.network), made);
    assert.deepEqual(map.band, { top: 1, bottom: 2.5 });
    GeologyHistory.step(map, true);
    assert.equal(Realm.fingerprint(map.network), made);
    assert.deepEqual(map.band, { top: 0.5, bottom: 2 });
    // A setting, then a seed
    await map.remake({ settings: { loops: 0.6 } });
    assert.ok(map.network.tunnels.filter((tunnel) => tunnel.class === "side").length > 171, "more loops, more side tunnels");
    await map.remake({ seed: "another" });
    assert.notEqual(Realm.fingerprint(map.network), made);
    // A name alone: the same caverns
    const network = map.network;
    assert.ok(await map.remake({ name: "the Deeps" }));
    assert.equal(map.network, network);
    assert.equal(map.file.name, "the Deeps");
    assert.equal(await map.remake({ name: "the Deeps" }), null, "nothing changed");
});

test("Map setup's changes wait in the draft until Remake caverns… makes them all at once", { skip: SURFACE_SKIP }, async () => {
    const app = await studio();
    const map = await app.underground.add({ band: { top: 0.5, bottom: 2 } });
    const made = Realm.fingerprint(map.network);
    assert.equal(map.drafting, false);
    map.redraft({ settings: { loops: 0.6 } });
    map.redraft({ seed: "another" });
    map.redraft({ band: { top: 1, bottom: 2.5 } });
    assert.equal(map.drafting, true);
    assert.equal(Realm.fingerprint(map.network), made, "nothing remade yet");
    assert.deepEqual(map.drafted, { band: { top: 1, bottom: 2.5 }, settings: { ...map.file.settings, loops: 0.6 }, seed: "another" });
    // A value set back to the map's own is dropped from the draft
    map.redraft({ band: { top: 0.5, bottom: 2 } });
    assert.equal(map.draft.band, undefined);
    // Made at once: one remake, the draft emptied
    await map.remake(map.drafted);
    assert.notEqual(Realm.fingerprint(map.network), made);
    assert.equal(map.file.seed, "another");
    assert.equal(map.file.settings.loops, 0.6);
    assert.deepEqual(map.draft, {});
    assert.equal(map.drafting, false);
});

test("saved with the world, opened again the same; removing one names it for the next save", { skip: SURFACE_SKIP }, async () => {
    const app = await studio();
    const first = await app.underground.add({ band: { top: 0.5, bottom: 2 } });
    const second = await app.underground.add({ name: "the Deeps", band: { top: 2, bottom: 3.5 } });
    const entries = await app.underground.saveEntries({ asNew: false, thumbnail: () => null });
    assert.deepEqual(entries.map(({ entry }) => [entry.type, entry.id, entry.changed, entry.card.number, entry.card.band, entry.card.name]), [
        ["underground", null, true, 1, { top: 0.5, bottom: 2 }, undefined],
        ["underground", null, true, 2, { top: 2, bottom: 3.5 }, "the Deeps"],
    ]);
    assert.equal(entries[0].entry.card.madeFrom, (await surface()).hash);
    assert.ok(entries[0].entry.page.html, "its journal page");
    const saved = await Worlds.save({ world: null, name: "Aethoria", settings: {}, maps: [{ id: null, type: "surface", data: { mapWidth: 10, mapHeight: 10 }, changed: true }, ...entries.map(({ entry }) => entry)] });
    entries.forEach(({ map }, index) => map.saved(saved.maps[index + 1].id));
    assert.ok(!first.changed && !second.changed);
    assert.equal(first.id, saved.maps[1].id, "its saved id once saved");
    // Opened again: the same caverns, made at the frame
    const reopened = await studio();
    await reopened.underground.open(saved.world);
    assert.equal(reopened.underground.ordered.length, 2);
    assert.equal(Realm.fingerprint(reopened.underground.ordered[0].network), Realm.fingerprint(first.network));
    assert.deepEqual(reopened.underground.ordered[0].mask, first.mask);
    assert.equal(reopened.underground.ordered[1].names.short, "the Deeps");
    assert.ok(reopened.underground.ordered.every((map) => !map.changed && map.exists));
    assert.ok(reopened.told > 0, "the studio told once they are open");
    // Removed: gone now, named for the next save
    const removed = reopened.underground.remove(first.id);
    assert.equal(removed.number, 1);
    assert.deepEqual(reopened.underground.removed, [first.id]);
    assert.equal(reopened.underground.nextNumber(), 1, "its number free again");
    assert.ok(reopened.underground.changed);
    reopened.underground.saved();
    assert.deepEqual(reopened.underground.removed, []);
});

test("a regional world's Underground maps are carried: never out of date, never refreshed or remade, and none added", { skip: SURFACE_SKIP }, async () => {
    const parent = await studio();
    await parent.underground.add({ band: { top: 0.5, bottom: 2 } });
    const [file] = parent.underground.filesForCut();
    assert.equal(file.madeFrom, null);
    assert.equal(file.network.nodes.length, 509, "its parent's network whole");
    const world = { zoom: 4, originX: 600, originY: 400, rootW: 2000, rootH: 1600 };
    const app = await studio({ world });
    app.mapWidth = 800;
    app.mapHeight = 600;
    const saved = await Worlds.save({ world: null, name: "Region", settings: {}, maps: [{ id: null, type: "surface", data: {}, changed: true }, { id: null, type: "underground", data: UndergroundFile.write(file), changed: true, card: { number: 1, band: file.band } }] });
    await app.underground.open(saved.world);
    const [map] = app.underground.ordered;
    assert.ok(map.exists && map.carried && !map.makeable);
    assert.equal(map.mask.length, 800 * 600, "its mask at the regional world's frame");
    app.geology.surface = { ...app.geology.surface, hash: "e".repeat(32) };
    assert.equal(map.stale, false, "never out of date by its own surface");
    assert.equal(await map.refresh(), null);
    assert.equal(await map.remake({ band: { top: 1, bottom: 2.5 } }), null);
    assert.equal(await app.underground.add({ band: { top: 3, bottom: 4 } }), null, "a network is built over a root world only");
});
