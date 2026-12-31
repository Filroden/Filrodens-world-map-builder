// The open world's Underground maps (UndergroundMaps and UndergroundMap, Sub B2a2) on a stand-in
// studio over P0JBVA's digest: added with the lowest free number, the next band below the deepest,
// a band that overlaps refused; listed by depth with ids from their numbers before their first save
// (never Math.random); out of date once the surface's digest moves on; Refresh from surface and
// Remake caverns each one undo step (LayerHistory), Undo putting the caverns back; a name kept
// without remaking anything; removing one, the saved ones named for the next save; what a save
// hands Worlds; opening a saved world again; a regional world's carried maps. Since Sub B2b1, its
// records: caverns as polygons and tunnels as routes on the band's mesh (made once, never changed
// by Randomize), the reader's records kept by Remake and Refresh, Cavern fracture drawing them again,
// and a file in B2a2's shape made again from the surface. Since Sub B2b1b, its water by height:
// Water level and Lakes applied at once, one undo step each, the generated tunnels flooded and dried
// with the band's water and the reader's restyled one kept; and a map B2b1 saved (caverns with kinds
// and no heights) opened with its caverns kept, given their heights. No worker here, so the jobs run on the
// main thread, as GenerationWorkers falls back to.
import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { installPlatform, platform } from "../../src/platform/index.js";
import { createWebStore, MemoryRecords } from "../../src/platform/web/store.js";
import { BASELINE_CAVERNS, SURFACE_SKIP, loadP0Digest, loadP0Surface, p0Studio } from "./helpers.mjs";

const records = new MemoryRecords();
const notices = [];
installPlatform({ ...platform, worldLocks: undefined, notify: { warn: (text) => notices.push(text), info: () => {} }, store: createWebStore(records), i18n: { localize: (key) => key, format: (key, values) => `${key}:${JSON.stringify(values ?? {})}`, lang: "en" }, templates: { render: async () => "<p>page</p>" } });

const { Realm } = await import("../../src/studios/world/layers/Realm.js");
const { LayerHistory } = await import("../../src/studios/world/layers/LayerHistory.js");
const { UndergroundFile } = await import("../../src/studios/world/layers/UndergroundFile.js");
const { Worlds } = await import("../../src/kernel/worlds/Worlds.js");
const { MapKinds } = await import("../../src/studios/world/app/MapKinds.js");
const { MapSettings } = await import("../../src/studios/world/app/MapSettings.js");

/** P0JBVA's digest as the Geology map takes it ({record, hash}). */
const surface = loadP0Digest;
/** A stand-in studio over P0JBVA's frame. */
const studio = p0Studio;

test("added with the lowest free number and the next band, refused where a band overlaps, listed by depth", { skip: SURFACE_SKIP }, async () => {
    const app = await studio();
    const maps = app.underground;
    assert.deepEqual(maps.nextBand(), { top: 0.5, bottom: 2 }, "the first: the prototype's band");
    const first = await maps.add({ band: maps.nextBand(), settings: BASELINE_CAVERNS });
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

test("a new map's caverns are sized to its world, also one made again; a given setting is kept (Ken, 2026-12-30)", { skip: SURFACE_SKIP }, async () => {
    const app = await studio();
    const map = await app.underground.add({ band: { top: 0.5, bottom: 2 } });
    assert.deepEqual([map.file.settings.spacingKm, map.file.settings.sizeKm], [150, 8.2]);
    app.underground.maps = [];
    app.underground.leftOut = [{ mapId: "u1", number: 1, name: "", band: { top: 0.5, bottom: 2 } }];
    const again = await app.underground.remake("u1");
    assert.deepEqual([again.file.settings.spacingKm, again.file.settings.sizeKm], [150, 8.2]);
    const given = await app.underground.add({ band: { top: 2, bottom: 3 }, settings: { sizeKm: 12 } });
    assert.deepEqual([given.file.settings.spacingKm, given.file.settings.sizeKm], [150, 12]);
});

test("a map added or made again with the Aerial map in view takes the world's seed", { skip: SURFACE_SKIP }, async () => {
    const app = await studio();
    app.worldState = app.uiState;
    app.uiState = MapSettings.view({ mapSeed: "P0JBVA-sky" }, () => app.worldState);
    const seed = UndergroundFile.seedFor(app.worldState.mapSeed, 1);
    const map = await app.underground.add({ band: { top: 0.5, bottom: 2 } });
    assert.equal(map.file.seed, seed);
    // Left out, as a file that can't be read is, then made again
    app.underground.maps = [];
    app.underground.leftOut = [{ mapId: "u1", number: 1, name: "", band: { top: 0.5, bottom: 2 } }];
    assert.equal((await app.underground.remake("u1")).file.seed, seed);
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
    LayerHistory.push(map, { type: "refresh", snapshot: refreshed.before, label: { key: "k" } });
    assert.equal(map.stale, false);
    assert.equal(map.file.madeFrom, "f".repeat(32));
    LayerHistory.step(map, true);
    assert.equal(map.stale, true, "Undo puts it back as it was made");
    LayerHistory.step(map, false);
    assert.equal(map.stale, false, "and Redo");
    // A new band remakes the caverns; Undo brings them back
    const remade = await map.remake({ band: { top: 1, bottom: 2.5 } });
    LayerHistory.push(map, { type: "refresh", snapshot: remade.before, label: { key: "k" } });
    assert.notEqual(Realm.fingerprint(map.network), made);
    assert.deepEqual(map.band, { top: 1, bottom: 2.5 });
    LayerHistory.step(map, true);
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
    // Its journal page as its kind builds it (FA4b; see MapPages): made, its band, what it holds
    const page = MapKinds.of("underground").page(app, first);
    assert.match(page.title, /LayerUndergroundFullNumbered.*"number":1/);
    assert.deepEqual(page.sections.map((section) => section.title), ["FILRODENSWMB.JOURNAL.SectionMade", "FILRODENSWMB.JOURNAL.SectionHolds"]);
    assert.match(page.sections[0].rows.find(([label]) => label.text === "FILRODENSWMB.UI.UndergroundBand")?.[1].text, /UndergroundBandValue/);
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

for (const [reason, damage, expected] of [
    ["saved by a newer version", (data) => ({ ...data, version: 99 }), { reason: "newer", version: 99 }],
    ["that can't be read", () => "damaged", { reason: "unreadable", version: null }],
]) {
    test(`an Underground map ${reason} is left out (FA2): its band and number kept, never saved over, until it is made again`, { skip: SURFACE_SKIP }, async () => {
        const app = await studio();
        await app.underground.add({ band: { top: 0.5, bottom: 2 } });
        await app.underground.add({ name: "the Deeps", band: { top: 2, bottom: 3.5 } });
        const entries = await app.underground.saveEntries({ asNew: false, thumbnail: () => null });
        const saved = await Worlds.save({ world: null, name: "Aethoria", settings: {}, maps: [{ id: null, type: "surface", data: { mapWidth: 10, mapHeight: 10 }, changed: true }, ...entries.map(({ entry }) => entry)] });
        const mapId = saved.maps[1].id;
        const record = await records.get(mapId);
        await records.put({ ...record, mapData: damage(record.mapData) });
        const kept = structuredClone((await records.get(mapId)).mapData);
        const reopened = await studio();
        const maps = reopened.underground;
        await maps.open(saved.world);
        assert.deepEqual(maps.leftOut.map((held) => [held.mapId, held.number, held.band, held.reason, held.version]), [[mapId, 1, { top: 0.5, bottom: 2 }, expected.reason, expected.version]]);
        assert.match(notices.at(-1), /UndergroundLeftOutNotify/, "told");
        assert.deepEqual(maps.ordered.map((map) => map.number), [2], "the other opened");
        assert.deepEqual(maps.bands.map((band) => band.number), [1, 2], "its band still taken");
        assert.equal(maps.nextNumber(), 3, "and its number");
        assert.equal(maps.bandRefusal({ top: 1, bottom: 1.5 })?.reason, "overlap", "no map added over its band");
        // A save hands Worlds nothing for it: the world keeps it, its file untouched
        const again = await maps.saveEntries({ asNew: false, thumbnail: () => null });
        assert.deepEqual(again.map(({ entry }) => entry.card.number), [2]);
        const resaved = await Worlds.save({ world: saved.world, name: "Aethoria", settings: {}, maps: [{ id: saved.maps[0].id, type: "surface", data: { mapWidth: 10, mapHeight: 10 }, changed: true }, ...again.map(({ entry }) => entry)] });
        assert.ok(resaved.world.maps.some((card) => card.id === mapId), "still the world's");
        assert.deepEqual((await records.get(mapId)).mapData, kept, "its file untouched");
        // Save as carries it to the copy as the store holds it, never read (FA4b, §8 question 5)
        const copy = await Worlds.save({ world: resaved.world, name: "Aethoria copy", settings: {}, asNew: true, maps: [{ id: saved.maps[0].id, type: "surface", data: { mapWidth: 10, mapHeight: 10 }, changed: true }, ...again.map(({ entry }) => ({ ...entry, id: null })), { id: mapId, type: "underground", carry: true }] });
        const copied = copy.world.maps.find((card) => card.type === "underground" && card.number === 1);
        assert.ok(copied && copied.id !== mapId, "under a new id");
        assert.deepEqual([copied.band, copied.revision], [{ top: 0.5, bottom: 2 }, 1], "its card as its world held it");
        assert.deepEqual((await records.get(copied.id)).mapData, kept, "its file as it was");
        assert.deepEqual((await records.get(mapId)).mapData, kept, "and the original untouched");
        // Remove map… takes a left-out map by its saved id, gone from the store at the next save (§8 question 6)
        const removing = await studio();
        await removing.underground.open(copy.world);
        assert.equal(removing.underground.remove(copied.id)?.mapId, copied.id);
        assert.deepEqual([removing.underground.leftOut, removing.underground.removed], [[], [copied.id]]);
        assert.equal(removing.underground.nextNumber(), 1, "its number free again");
        // Make the Underground map again…: made in its band, with its number, saved over the old file
        const remade = await maps.remake(mapId);
        assert.ok(remade?.exists);
        assert.deepEqual([remade.number, remade.band], [1, { top: 0.5, bottom: 2 }]);
        assert.deepEqual(maps.leftOut, []);
        const last = await maps.saveEntries({ asNew: false, thumbnail: () => null });
        assert.equal(last.find(({ entry }) => entry.card.number === 1)?.entry.id, mapId, "written over the old one");
    });
}

test("a regional world's Underground maps are carried: never out of date, never refreshed or remade, and none added", { skip: SURFACE_SKIP }, async () => {
    const parent = await studio();
    await parent.underground.add({ band: { top: 0.5, bottom: 2 } });
    const world = { zoom: 4, originX: 600, originY: 400, rootW: 2000, rootH: 1600 };
    const { mapData } = loadP0Surface();
    const [file] = parent.underground.filesForCut({ mapWidth: 800, mapHeight: 600, world, params: mapData.params });
    assert.equal(file.madeFrom, null);
    const [source] = parent.underground.ordered;
    assert.ok(file.caverns.length > 0 && file.caverns.length < source.caverns.length, "the caverns meeting the crop");
    assert.ok(file.caverns.every((cavern) => source.caverns.some((own) => own.id === cavern.id)), "each its parent's, whole");
    assert.ok(file.routes.length > 0, "its tunnels traced again on the crop's mesh");
    assert.notDeepEqual(file.mesh, source.file.mesh, "the crop's own mesh block");
    const app = await studio({ world });
    app.world = { held: true };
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
    assert.equal(await app.underground.add({ band: { top: 3, bottom: 4 } }), null, "a held regional world takes its parent's at the cut");
});

test("records (Sub B2b1): the caverns polygons, the tunnels routes on the band's mesh, as the network made them", { skip: SURFACE_SKIP }, async () => {
    const app = await studio();
    const map = await app.underground.add({ band: { top: 0.5, bottom: 2 }, settings: BASELINE_CAVERNS });
    assert.equal(map.caverns.length, 509);
    assert.ok(map.caverns.every((cavern) => cavern.points.length >= 6 && cavern.generated?.kind === "cavern"));
    assert.equal(map.routes.length, 671);
    assert.ok(map.routes.every((route) => route.transport === "tunnel" && route.generated?.kind === "tunnel" && route.waypoints.length >= 2));
    // The network the floor, Inspect and the bar read: nodes from the caverns, tunnels from the routes
    assert.equal(map.network.nodes.length, 509);
    assert.equal(map.network.tunnels.length, 671);
    assert.ok(map.network.tunnels.every((tunnel) => tunnel.a >= 0 && tunnel.b >= 0 && tunnel.lengthKm > 0), "each joins two caverns");
    assert.equal(map.network, map.network, "made once for its records");
    // The band's mesh: the Surface map's kind, its block made once from the seed then
    assert.ok(map.meshSession.mesh.cellCount > 0);
    assert.equal(typeof map.meshSession.tunnelCost, "function", "the tunnel transport's cost");
    const block = map.file.mesh;
    await map.remake({ seed: "another" });
    assert.deepEqual(map.file.mesh, block, "Randomize remakes the caverns, never the mesh");
    assert.equal(map.summary.caverns, map.caverns.length);
    assert.deepEqual(map.summary.own, { caverns: 0, tunnels: 0 });
});

test("Remake and Refresh keep the reader's records: an edited tunnel, a named cavern; a deleted cavern stays deleted", { skip: SURFACE_SKIP }, async () => {
    const app = await studio();
    const map = await app.underground.add({ band: { top: 0.5, bottom: 2 } });
    const edited = map.routes[0];
    edited.generated.edited = true;
    const named = map.caverns.find((cavern) => cavern.id !== edited.generated.from && cavern.id !== edited.generated.to);
    map.caverns = map.caverns.map((cavern) => (cavern === named ? { ...cavern, name: "the Hall", generated: { ...cavern.generated, edited: true } } : cavern));
    const gone = map.caverns.find((cavern) => cavern !== named && !cavern.generated.edited && cavern.id !== edited.generated.from && cavern.id !== edited.generated.to);
    map.caverns = map.caverns.filter((cavern) => cavern !== gone);
    map.removed = [gone.id];
    const done = await map.remake({ settings: { sizeKm: 3.4 } });
    assert.ok(done);
    assert.ok(map.routes.some((route) => route.id === edited.id && route.generated.edited), "the edited tunnel kept");
    assert.ok(map.caverns.some((cavern) => cavern.id === named.id && cavern.name === "the Hall"), "the named cavern kept");
    assert.ok(!map.caverns.some((cavern) => cavern.id === gone.id), "the deleted cavern not made again");
    assert.equal(map.report.caverns.kept, 1);
    assert.equal(map.report.tunnels.kept, 1);
    assert.deepEqual(map.summary.own, { caverns: 1, tunnels: 1 });
    // Undo puts the records back as they were
    LayerHistory.push(map, { type: "refresh", snapshot: done.before, label: { key: "k" } });
    LayerHistory.step(map, true);
    assert.equal(map.file.settings.sizeKm, done.before.file.settings.sizeKm);
    assert.equal(map.caverns, done.before.caverns);
    assert.equal(map.routes, done.before.routes);
});

test("Cavern fracture draws the walls again, remakes nothing and is never drafted; Undo puts it back", { skip: SURFACE_SKIP }, async () => {
    const app = await studio();
    const map = await app.underground.add({ band: { top: 0.5, bottom: 2 } });
    assert.equal(map.file.settings.fracture, 0.5, "Medium");
    const { caverns, routes, mask } = map;
    const open = map.summary.openShare;
    const done = await map.setFracture(1);
    assert.ok(done);
    assert.equal(map.file.settings.fracture, 1);
    assert.equal(map.caverns, caverns, "the same records");
    assert.equal(map.routes, routes);
    assert.notDeepEqual(map.mask, mask, "drawn again");
    assert.ok(Math.abs(map.summary.openShare - open) < open * 0.25, "much the same open floor");
    assert.equal(await map.setFracture(1), null, "nothing changed");
    map.redraft({ settings: { fracture: 0 } });
    assert.equal(map.drafting, false, "fracture is applied at once, never drafted");
    LayerHistory.push(map, { type: "refresh", snapshot: done.before, label: { key: "k" } });
    LayerHistory.step(map, true);
    assert.equal(map.file.settings.fracture, 0.5);
    assert.equal(map.mask, mask);
});

test("Water level and Lakes (Sub B2b1b): applied at once, nothing remade, never drafted, one undo step each; the generated tunnels flooded and dried with the band's water, the reader's kept", { skip: SURFACE_SKIP }, async () => {
    const { FILRODENSWMB } = await import("../../src/config.js");
    const FLOODED = FILRODENSWMB.ROUTES.FLOODED_TUNNEL_STYLE;
    const app = await studio();
    const map = await app.underground.add({ band: { top: 0.5, bottom: 2 }, settings: BASELINE_CAVERNS });
    assert.deepEqual([map.file.settings.waterLevel, map.file.settings.lakes], [0.2, 0.5], "Ken's defaults");
    const { caverns, mask } = map;
    const kinds = { ...map.summary.kinds };
    assert.ok(kinds.cavern && kinds.lake && kinds.sea && kinds.drowned, `every kind at the defaults: ${JSON.stringify(kinds)}`);
    const floodedNow = () => map.routes.filter((route) => route.quickStyle === FLOODED).length;
    const flooded = floodedNow();
    assert.ok(flooded > 0, "some tunnels flooded at 0.2");
    assert.equal(map.summary.tunnels.flooded, flooded);
    // The reader restyles one dry tunnel: theirs whatever the water does
    const mine = map.routes.find((route) => route.quickStyle !== FLOODED);
    map.document.mapRoutes = map.routes.map((route) => (route === mine ? { ...route, quickStyle: "route-style-mine", generated: { ...route.generated, edited: true } } : route));
    const floor = map.floor();
    const raised = await map.setWaterLevel(0.6);
    assert.ok(raised);
    assert.equal(map.caverns, caverns, "nothing remade");
    assert.equal(map.mask, mask, "nor drawn again");
    assert.notEqual(map.floor(), floor, "the floor drawn again");
    assert.ok(map.summary.kinds.sea + map.summary.kinds.drowned > kinds.sea + kinds.drowned, "more caverns in the band's water");
    assert.ok(floodedNow() > flooded, "more tunnels flooded");
    assert.equal(map.routes.find((route) => route.id === mine.id).quickStyle, "route-style-mine", "the reader's restyled tunnel kept");
    assert.ok(map.routes.filter((route) => route.quickStyle === FLOODED).every((route) => !route.generated.edited), "flooding is the generator's, not an edit");
    map.redraft({ settings: { waterLevel: 0, lakes: 1 } });
    assert.equal(map.drafting, false, "never drafted");
    assert.equal(await map.setWaterLevel(0.6), null, "nothing changed");
    const styles = map.routes.map((route) => route.quickStyle);
    const lakes = await map.setLakes(1);
    assert.ok(lakes);
    assert.ok(map.summary.kinds.lake > kinds.lake, "more caverns pool");
    assert.deepEqual(map.routes.map((route) => route.quickStyle), styles, "a pool floods no tunnel");
    // Undo, one step each, back to the map as it was
    for (const done of [lakes, raised]) {
        LayerHistory.push(map, { type: "refresh", snapshot: done.before, label: { key: "k" } });
        LayerHistory.step(map, true);
    }
    assert.deepEqual([map.file.settings.waterLevel, map.file.settings.lakes], [0.2, 0.5]);
    assert.deepEqual(map.summary.kinds, kinds);
    assert.equal(floodedNow(), flooded);
    // The band's water dried up: no generated tunnel flooded, the Main and Side tunnel styles back
    await map.setWaterLevel(0);
    assert.equal(floodedNow(), 0);
    assert.equal(map.summary.kinds.sea + map.summary.kinds.drowned, 0);
});

test("a map B2b1 saved (caverns with kinds and no heights) keeps its caverns, given their heights, its generated tunnels flooded by its water; unsaved", { skip: SURFACE_SKIP }, async () => {
    const { FILRODENSWMB } = await import("../../src/config.js");
    const app = await studio();
    const map = await app.underground.add({ band: { top: 0.5, bottom: 2 } });
    const file = JSON.parse(JSON.stringify(map.fileNow()));
    // As B2b1 wrote it: a kind on each cavern, no heights, no water settings, every tunnel in its class's style
    const b2b1 = {
        ...file,
        settings: { spacingKm: file.settings.spacingKm, sizeKm: file.settings.sizeKm, loops: file.settings.loops, fracture: file.settings.fracture },
        caverns: file.caverns.map(({ floorM: _f, ceilingM: _c, mouthM: _m, pool: _p, fill: _l, ...rest }, k) => ({ ...rest, kind: k % 7 ? "cavern" : "sea" })),
        routes: file.routes.map(({ quickStyle: _q, ...route }) => route),
    };
    const read = UndergroundFile.read(b2b1);
    assert.equal(read.caverns.length, map.caverns.length, "every cavern kept");
    assert.deepEqual(read.caverns.map((cavern) => cavern.points), map.caverns.map((cavern) => cavern.points));
    assert.deepEqual(read.caverns.map((cavern) => [cavern.floorM, cavern.mouthM, cavern.ceilingM]), map.caverns.map((cavern) => [cavern.floorM, cavern.mouthM, cavern.ceilingM]), "given the same heights");
    assert.ok(read.caverns.every((cavern) => cavern.kind === undefined));
    assert.deepEqual([read.settings.waterLevel, read.settings.lakes], [0.2, 0.5]);
    const saved = await Worlds.save({ world: null, name: "B2b1", settings: {}, maps: [{ id: null, type: "surface", data: { mapWidth: 10, mapHeight: 10 }, changed: true }, { id: null, type: "underground", data: b2b1, changed: true, card: { number: 1, band: b2b1.band } }] });
    const reopened = await studio();
    await reopened.underground.open(saved.world);
    const [again] = reopened.underground.made;
    assert.ok(again?.exists, "opened, not made again");
    assert.equal(again.caverns.length, map.caverns.length);
    assert.ok(again.changed, "unsaved: its next save writes its heights and its tunnels' water");
    const floodedOf = (m) => m.routes.filter((route) => route.quickStyle === FILRODENSWMB.ROUTES.FLOODED_TUNNEL_STYLE).map((route) => route.id);
    assert.deepEqual(floodedOf(again), floodedOf(map), "its tunnels flooded as a new map's are");
});

test("a saved file is read back with its records; one in B2a2's shape is made again from the surface, unsaved", { skip: SURFACE_SKIP }, async () => {
    const app = await studio();
    const map = await app.underground.add({ band: { top: 0.5, bottom: 2 } });
    const file = JSON.parse(JSON.stringify(map.fileNow()));
    const read = UndergroundFile.read(file);
    assert.equal(read.caverns.length, map.caverns.length);
    assert.equal(read.routes.length, map.routes.length);
    assert.deepEqual(read.mesh, map.file.mesh);
    assert.ok(JSON.stringify(file).length < 600 * 1024, "a few hundred kB");
    // B2a2's shape: a network with nodes and tunnels, no mesh and no caverns
    const old = { version: 1, number: 1, name: "", seed: "P0JBVA-1", band: { top: 0.5, bottom: 2 }, settings: {}, madeFrom: "a".repeat(32), madeAt: null, network: { ...file.network, nodes: [], tunnels: [] } };
    const unmade = UndergroundFile.read(old);
    assert.equal(unmade.network, null);
    assert.deepEqual(unmade.caverns, []);
    const saved = await Worlds.save({ world: null, name: "Old", settings: {}, maps: [{ id: null, type: "surface", data: { mapWidth: 10, mapHeight: 10 }, changed: true }, { id: null, type: "underground", data: old, changed: true, card: { number: 1, band: old.band } }] });
    const reopened = await studio();
    const warn = console.warn;
    console.warn = () => {};
    try {
        await reopened.underground.open(saved.world);
    } finally {
        console.warn = warn;
    }
    const [again] = reopened.underground.ordered;
    assert.ok(again.exists && again.changed, "made again, its next save writing its records");
    assert.equal(again.caverns.length, 509);
});

test("an old file opened before the Surface map's digest is taken waits for it, then is made again (Ken's world, 2026-12-05)", { skip: SURFACE_SKIP }, async () => {
    const app = await studio();
    const digest = app.geology.surface;
    // As B2b1 first wrote a B2a2 file it couldn't make: no network, no mesh, no records
    const old = { version: 1, number: 1, name: "The Deeps", seed: "P0JBVA-1", band: { top: 0.5, bottom: 2 }, settings: {}, madeFrom: "a".repeat(32), madeAt: null, mesh: null, network: null, caverns: [], removed: [], routes: [] };
    const saved = await Worlds.save({ world: null, name: "Old", settings: {}, maps: [{ id: null, type: "surface", data: { mapWidth: 10, mapHeight: 10 }, changed: true }, { id: null, type: "underground", data: old, changed: true, card: { number: 1, band: old.band } }] });
    const reopened = await studio();
    // The digest comes a moment after the opening starts, as the Geology map takes it from the Surface map
    reopened.geology.surface = null;
    setTimeout(() => (reopened.geology.surface = digest), 600);
    const warn = console.warn;
    console.warn = () => {};
    try {
        await reopened.underground.open(saved.world);
    } finally {
        console.warn = warn;
    }
    const [map] = reopened.underground.made;
    assert.ok(map?.exists && map.changed, "made again once the digest came, and shown");
    assert.equal(map.file.name, "The Deeps", "its name kept");
    assert.equal(map.caverns.length, 509);
});

test("each Underground map's own Cartography (FA4d): the Surface map's scale bar and border to start, its own once changed, its decorations its document's, all in its file", async () => {
    const { UndergroundMap } = await import("../../src/studios/world/layers/UndergroundMap.js");
    const uiState = { mapUnit: "mile", cartographyScaleEnable: true, cartographyScaleMatchWorld: true, cartographyScaleInterval: 100, cartographyScaleValue: 1, cartographyScaleMajorTicks: 4, cartographyScaleMinorTicks: 4, cartographyScaleX: 50, cartographyScaleY: 950, cartographyBorderEnable: false, cartographyBorderStyle: "solid", cartographyBorderColor: "#000000" };
    const app = { uiState };
    const file = UndergroundFile.create({ number: 1, seed: "P0JBVA-1", band: { top: 0.5, bottom: 2 } });
    const map = new UndergroundMap(app, { file });
    assert.deepEqual(map.document.mapDecorations, [], "no compass or cartouche to start");
    assert.equal("cartography" in map.fileNow(), false, "none written until it is shown");
    const settings = map.cartography.settings;
    assert.equal(settings.cartographyScaleEnable, true, "the Surface map's to start");
    assert.equal(settings.mapUnit, "mile", "in the world's unit");
    settings.cartographyBorderEnable = true;
    settings.cartographyBorderStyle = "double";
    assert.equal(uiState.cartographyBorderEnable, false, "the Surface map's untouched");
    const compass = { id: "compass000000001", type: "decoration", kind: "compass", name: "Compass", x: 100, y: 100, rotation: 0, scale: 1, opacity: 1, visibility: "all" };
    map.document.mapDecorations.push(compass);
    const saved = map.fileNow();
    assert.equal(saved.cartography.borderEnable, true);
    assert.equal(saved.cartography.borderStyle, "double");
    assert.deepEqual(saved.decorations.map((decoration) => decoration.id), [compass.id]);
    // Opened again: its own, whatever the Surface map's are now
    uiState.cartographyBorderStyle = "ornate";
    const opened = new UndergroundMap(app, { file: UndergroundFile.read(JSON.parse(JSON.stringify(saved))), mapId: "mapUnder00000001" });
    assert.equal(opened.cartography.settings.cartographyBorderStyle, "double");
    assert.deepEqual(opened.document.mapDecorations.map((decoration) => decoration.id), [compass.id]);
    assert.equal(opened.changed, false);
});
