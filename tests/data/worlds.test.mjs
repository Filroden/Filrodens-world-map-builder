// The world records and their maps (src/kernel/worlds), over the web host's store in memory, which
// gives the same results as Foundry's compendium store.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { installPlatform, platform } from "../../src/platform/index.js";
import { createWebStore, MemoryRecords } from "../../src/platform/web/store.js";

let next = 0;
const newId = () => `id${String(++next).padStart(4, "0")}`;
installPlatform({ ...platform, utils: { ...platform.utils, randomID: newId } });

const { Worlds } = await import("../../src/kernel/worlds/Worlds.js");
const { WorldRecord, WORLD_FORMAT } = await import("../../src/kernel/worlds/WorldRecord.js");

let clock = 0;
Worlds.now = () => `2026-11-18T00:00:${String(clock++).padStart(2, "0")}.000Z`;

beforeEach(() => {
    installPlatform({ store: createWebStore(new MemoryRecords(), { newId }) });
});

const SETTINGS = { setup: { seed: "abc" }, cultures: { list: [{ id: "c1" }] }, styles: { pin: [{ id: "p1" }] }, icons: { custom: [], disabled: [] } };
const surface = (data = { mapWidth: 10, mapHeight: 10, mapPins: [] }, extra = {}) => ({ id: null, type: "surface", data, owners: {}, modelRun: null, changed: true, ...extra });

async function newWorld(name = "Aethoria", settings = SETTINGS) {
    return Worlds.save({ world: null, name, settings, maps: [surface()] });
}

test("a new world is saved with its settings and its Surface map at revision 1", async () => {
    const { world, maps } = await newWorld();
    assert.equal(world.formatVersion, WORLD_FORMAT);
    assert.equal(world.settingsRevision, 1);
    assert.ok(world.settingsSavedAt);
    assert.deepEqual(world.maps, [{ id: maps[0].id, type: "surface", revision: 1, savedAt: world.settingsSavedAt }], "each map's revision and save time kept for Worlds");
    const meta = await platform.store.loadMapMeta(maps[0].id);
    assert.deepEqual(meta, { worldId: world.id, mapType: "surface", revision: 1, savedAt: world.settingsSavedAt });
    assert.deepEqual((await Worlds.get(world.id)).settings, SETTINGS);
    assert.equal((await Worlds.ofMap(maps[0].id)).id, world.id);
});

test("saving raises a changed map's revision and the settings' revision only when they changed", async () => {
    const first = await newWorld();
    const mapId = first.maps[0].id;
    // Unchanged map and settings: nothing raised
    const second = await Worlds.save({ world: first.world, name: "Aethoria", settings: SETTINGS, maps: [surface(undefined, { id: mapId, changed: false })] });
    assert.equal(second.world.settingsRevision, 1);
    assert.equal(second.world.settingsSavedAt, first.world.settingsSavedAt);
    const meta1 = await platform.store.loadMapMeta(mapId);
    assert.equal(meta1.revision, 1);
    assert.equal(meta1.savedAt, first.world.settingsSavedAt);
    // A changed map: its revision and time
    await Worlds.save({ world: second.world, name: "Aethoria", settings: SETTINGS, maps: [surface(undefined, { id: mapId, changed: true })] });
    const meta2 = await platform.store.loadMapMeta(mapId);
    assert.equal(meta2.revision, 2);
    assert.notEqual(meta2.savedAt, meta1.savedAt);
    // Changed settings: the settings' revision and time
    const changed = { ...SETTINGS, climate: { globalTemp: 3 } };
    const third = await Worlds.save({ world: await Worlds.get(first.world.id), name: "Aethoria", settings: changed, maps: [surface(undefined, { id: mapId, changed: false })] });
    assert.equal(third.world.settingsRevision, 2);
    assert.equal((await platform.store.loadMapMeta(mapId)).revision, 2);
});

test("a held world writes only its own World setup, and reads every other group from the top of its chain", async () => {
    const root = await newWorld("Root");
    const middle = { ...WorldRecord.create({ id: "mid", name: "Middle", parentWorldId: root.world.id, held: true, settings: { setup: { seed: "m" } } }) };
    await platform.store.saveWorld(middle);
    const saved = await Worlds.save({ world: middle, name: "Middle", settings: { ...SETTINGS, setup: { seed: "m2" }, cultures: { list: [{ id: "local" }] } }, maps: [surface()] });
    assert.deepEqual(saved.world.settings, { setup: { seed: "m2" } });
    const leaf = WorldRecord.create({ id: "leaf", name: "Leaf", parentWorldId: "mid", held: true, settings: { setup: { seed: "l" } } });
    await platform.store.saveWorld(leaf);
    const settings = await Worlds.settingsOf(leaf);
    assert.deepEqual(settings.setup, { seed: "l" });
    assert.deepEqual(settings.cultures, SETTINGS.cultures);
    assert.deepEqual(settings.styles, SETTINGS.styles);
});

test("a world that is not held reads its own settings, even when cut from another", async () => {
    await newWorld("Root");
    const free = WorldRecord.create({ id: "free", name: "Free", parentWorldId: "nope", held: false, settings: { setup: {}, cultures: { list: [] } } });
    assert.deepEqual((await Worlds.settingsOf(free)).cultures, { list: [] });
});

test("Save as copies the world and its maps; a held world's copy is held by the same parent", async () => {
    const root = await newWorld("Root");
    const held = WorldRecord.create({ id: "held", name: "Held", parentWorldId: root.world.id, held: true, settings: { setup: { seed: "h" } } });
    await platform.store.saveWorld(held);
    const copy = await Worlds.save({ world: held, name: "Held copy", settings: { setup: { seed: "h" } }, maps: [surface()], asNew: true });
    assert.notEqual(copy.world.id, "held");
    assert.equal(copy.world.held, true);
    assert.equal(copy.world.parentWorldId, root.world.id);
    assert.equal((await platform.store.loadMapMeta(copy.maps[0].id)).worldId, copy.world.id);
});

test("Duplicate copies a saved world and its maps, not its regional worlds", async () => {
    const root = await newWorld("Root");
    await platform.store.saveWorld(WorldRecord.create({ id: "kid", name: "Kid", parentWorldId: root.world.id, held: true }));
    const copy = await Worlds.copy(root.world.id, "Root (copy)");
    assert.equal(copy.name, "Root (copy)");
    assert.notEqual(copy.maps[0].id, root.maps[0].id);
    const meta = await platform.store.loadMapMeta(copy.maps[0].id);
    assert.equal(meta.worldId, copy.id);
    assert.equal(meta.revision, 1);
    const tree = await Worlds.tree();
    assert.deepEqual(tree.map((node) => [node.name, node.children.map((child) => child.name)]), [["Root", ["Kid"]], ["Root (copy)", []]]);
});

test("Clone as new copies the settings it reads and is no longer held or cut", async () => {
    const root = await newWorld("Root");
    await platform.store.saveWorld({ ...WorldRecord.create({ id: "kid", name: "Kid", parentWorldId: root.world.id, held: true, settings: { setup: { seed: "k" } } }), maps: [] });
    const clone = await Worlds.cloneAsNew("kid", "Kid (own)");
    assert.equal(clone.held, false);
    assert.equal(clone.parentWorldId, null);
    assert.deepEqual(clone.settings.cultures, SETTINGS.cultures);
    assert.deepEqual(clone.settings.setup, { seed: "k" });
});

test("rename renames the world and its maps", async () => {
    const root = await newWorld("Root");
    await Worlds.rename(root.world.id, "Renamed");
    assert.equal((await Worlds.get(root.world.id)).name, "Renamed");
    assert.equal((await platform.store.listMaps()).find((map) => map.id === root.maps[0].id).name, "Renamed");
});

test("setThumbnail gives a map's card a thumbnail without saving the map, and keeps one it has", async () => {
    const root = await newWorld("Root");
    const mapId = root.maps[0].id;
    const before = await platform.store.loadMapMeta(mapId);
    const picture = "data:image/webp;base64,AAAA";
    const written = await Worlds.setThumbnail(root.world.id, mapId, picture);
    assert.equal(written.maps[0].thumbnail, picture);
    const world = await Worlds.get(root.world.id);
    assert.deepEqual(world.maps, [{ id: mapId, type: "surface", revision: 1, savedAt: root.world.settingsSavedAt, thumbnail: picture }], "only the card's thumbnail is added");
    assert.equal(world.settingsRevision, root.world.settingsRevision);
    assert.deepEqual(await platform.store.loadMapMeta(mapId), before, "the map's revision and save time stay");
    // A card with a thumbnail keeps it; a picture mapCard refuses, or a map the world does not hold, writes nothing
    assert.equal(await Worlds.setThumbnail(root.world.id, mapId, "data:image/webp;base64,BBBB"), null);
    assert.equal((await Worlds.get(root.world.id)).maps[0].thumbnail, picture);
    const other = await newWorld("Other");
    assert.equal(await Worlds.setThumbnail(other.world.id, other.maps[0].id, "not a picture"), null);
    assert.equal(await Worlds.setThumbnail(other.world.id, "nope", picture), null);
    assert.equal(await Worlds.setThumbnail("nope", other.maps[0].id, picture), null);
    assert.equal((await Worlds.get(other.world.id)).maps[0].thumbnail, undefined);
});

test("setThumbnails gives several of a world's cards a picture in one write, each only where it has none (FA4b)", async () => {
    const made = await Worlds.save({ world: null, name: "Layers", settings: {}, maps: [{ id: null, type: "surface", data: { mapWidth: 8, mapHeight: 8 }, changed: true, card: { thumbnail: "data:image/webp;base64,SSSS" } }, { id: null, type: "geology", data: { version: 1 }, changed: true }, { id: null, type: "underground", data: { version: 1 }, changed: true, card: { number: 1, band: { top: 0.5, bottom: 2 } } }] });
    const [surface, geology, underground] = made.maps.map((map) => map.id);
    const written = await Worlds.setThumbnails(made.world.id, new Map([[surface, "data:image/webp;base64,XXXX"], [geology, "data:image/webp;base64,GGGG"], [underground, "data:image/webp;base64,UUUU"], ["nope", "data:image/webp;base64,NNNN"]]));
    assert.deepEqual(written.maps.map((map) => map.thumbnail), ["data:image/webp;base64,SSSS", "data:image/webp;base64,GGGG", "data:image/webp;base64,UUUU"], "the Surface map keeps its own");
    assert.deepEqual((await Worlds.get(made.world.id)).maps.map((map) => map.revision), [1, 1, 1], "no map saved");
    assert.equal(await Worlds.setThumbnails(made.world.id, new Map([[geology, "data:image/webp;base64,ZZZZ"]])), null, "nothing written over a picture");
});

test("each map's entry is named for its world and itself: on save, rename and copy (FA4b, §10 question 4)", async () => {
    installPlatform({ i18n: { localize: (key) => key, format: (key, { world, map }) => `${world}: ${map}`, lang: "en" } });
    const titles = { surface: "Surface map", geology: "Geology map" };
    Worlds.titleOf = (card) => titles[card.type] ?? null;
    try {
        const made = await Worlds.save({ world: null, name: "Aethoria", settings: {}, maps: [surface(undefined, { title: "Surface map" }), { id: null, type: "geology", title: "Geology map", data: { version: 1 }, changed: true }] });
        const names = async (world) => Promise.all(world.maps.map(async (map) => (await platform.store.listMaps()).find((each) => each.id === map.id).name));
        assert.deepEqual(await names(made.world), ["Aethoria: Surface map", "Aethoria: Geology map"]);
        // A map saved without a title has its world's name alone
        const plain = await newWorld("Plain");
        assert.deepEqual(await names(plain.world), ["Plain"]);
        await Worlds.rename(made.world.id, "Elsewhere");
        assert.deepEqual(await names(await Worlds.get(made.world.id)), ["Elsewhere: Surface map", "Elsewhere: Geology map"]);
        const copy = await Worlds.copy(made.world.id, "Elsewhere (copy)");
        assert.deepEqual(await names(copy), ["Elsewhere (copy): Surface map", "Elsewhere (copy): Geology map"]);
        const clone = await Worlds.cloneAsNew(made.world.id, "Standalone");
        assert.deepEqual(await names(clone), ["Standalone: Surface map", "Standalone: Geology map"]);
    } finally {
        Worlds.titleOf = null;
    }
});

test("deleting a top-level world releases its held regional worlds, each keeping its own", async () => {
    const root = await newWorld("Root");
    const kid = { ...WorldRecord.create({ id: "kid", name: "Kid", parentWorldId: root.world.id, held: true, settings: { setup: { seed: "k" } } }) };
    await platform.store.saveWorld(kid);
    await platform.store.saveWorld(WorldRecord.create({ id: "grandkid", name: "Grandkid", parentWorldId: "kid", held: true }));
    await platform.store.saveWorld(WorldRecord.create({ id: "cut", name: "Only cut", parentWorldId: root.world.id, held: false }));
    const plan = await Worlds.deletePlan(root.world.id);
    assert.deepEqual([plan.movedUp.map((w) => w.id), plan.released.map((w) => w.id), plan.unlinked.map((w) => w.id)], [[], ["kid"], ["cut"]]);
    assert.equal(await Worlds.delete(root.world.id), true);
    const released = await Worlds.get("kid");
    assert.equal(released.held, false);
    assert.equal(released.parentWorldId, null);
    assert.deepEqual(released.settings.cultures, SETTINGS.cultures);
    assert.equal((await Worlds.get("grandkid")).parentWorldId, "kid");
    assert.equal((await Worlds.settingsOf(await Worlds.get("grandkid"))).cultures.list[0].id, "c1");
    assert.equal((await Worlds.get("cut")).parentWorldId, null);
    assert.equal(await platform.store.loadMapData(root.maps[0].id), null);
});

test("deleting a middle world moves its held regional worlds up to its parent, still held", async () => {
    const root = await newWorld("Root");
    await platform.store.saveWorld(WorldRecord.create({ id: "mid", name: "Middle", parentWorldId: root.world.id, held: true }));
    await platform.store.saveWorld(WorldRecord.create({ id: "leaf", name: "Leaf", parentWorldId: "mid", held: true }));
    const plan = await Worlds.deletePlan("mid");
    assert.deepEqual(plan.movedUp.map((w) => w.id), ["leaf"]);
    await Worlds.delete("mid");
    const leaf = await Worlds.get("leaf");
    assert.equal(leaf.held, true);
    assert.equal(leaf.parentWorldId, root.world.id);
});

// ------------------------------------------------------------------ blobs kept with their maps

const { RegionalRecord } = await import("../../src/kernel/worlds/RegionalRecord.js");
const HASH_A = "a".repeat(32);
const HASH_B = "b".repeat(32);

/** A held regional world under a new world, its map holding blob A (named by its record) and blob B (not). */
async function heldWithBlobs() {
    const parent = await newWorld("Parent");
    const saved = await Worlds.save({ world: null, name: "Region", settings: { setup: { seed: "r" } }, maps: [surface()] });
    const mapId = saved.maps[0].id;
    const world = { ...saved.world, parentWorldId: parent.world.id, held: true, regional: RegionalRecord.create({ maps: [{ mapId, cutBase: HASH_A, inheritedStrokes: 3 }] }) };
    await platform.store.saveWorld(world);
    await platform.store.saveMapBlob(mapId, HASH_A, new Uint8Array([1, 2, 3]));
    await platform.store.saveMapBlob(mapId, HASH_B, new Uint8Array([4]));
    return { parent, world, mapId };
}

test("a save keeps the blobs its record names and drops the rest", async () => {
    const { world, mapId } = await heldWithBlobs();
    await Worlds.save({ world, name: "Region", settings: { setup: { seed: "r" } }, maps: [surface(undefined, { id: mapId, changed: false })] });
    assert.deepEqual(await platform.store.listMapBlobs(mapId), [HASH_A]);
    assert.deepEqual(await platform.store.loadMapBlob(mapId, HASH_A), new Uint8Array([1, 2, 3]));
    // A map's data saved again keeps its blobs
    await platform.store.saveMapData("Region", { mapWidth: 10 }, mapId, {});
    assert.deepEqual(await platform.store.listMapBlobs(mapId), [HASH_A]);
});

test("a save can change the record (the inherited strokes), and Save as takes the record and blobs to the copy", async () => {
    const { world, mapId } = await heldWithBlobs();
    const regional = RegionalRecord.withMap(world.regional, mapId, { inheritedStrokes: 1 });
    const saved = await Worlds.save({ world, name: "Region", settings: { setup: { seed: "r" } }, maps: [surface(undefined, { id: mapId })], regional });
    assert.equal(RegionalRecord.forMap((await Worlds.get(world.id)).regional, mapId).inheritedStrokes, 1);
    const copy = await Worlds.save({ world: saved.world, name: "Region 2", settings: { setup: { seed: "r" } }, maps: [surface(undefined, { id: mapId })], asNew: true });
    const copyMap = copy.maps[0].id;
    assert.notEqual(copyMap, mapId);
    assert.equal(RegionalRecord.forMap(copy.world.regional, copyMap).cutBase, HASH_A);
    assert.equal(RegionalRecord.forMap(copy.world.regional, mapId), null);
    assert.deepEqual(await platform.store.listMapBlobs(copyMap), [HASH_A]);
    assert.deepEqual(await platform.store.listMapBlobs(mapId), [HASH_A], "the original keeps its own");
});

test("Duplicate takes the record and blob to the copy; Clone as new drops both", async () => {
    const { world, mapId } = await heldWithBlobs();
    const duplicate = await Worlds.copy(world.id, "Region (copy)");
    const dupMap = duplicate.maps[0].id;
    assert.equal(duplicate.held, true);
    assert.equal(RegionalRecord.forMap(duplicate.regional, dupMap).inheritedStrokes, 3);
    assert.ok((await platform.store.listMapBlobs(dupMap)).includes(HASH_A));
    const clone = await Worlds.cloneAsNew(world.id, "Region (standalone)");
    assert.equal(clone.regional, null);
    assert.deepEqual(await platform.store.listMapBlobs(clone.maps[0].id), []);
    assert.ok((await platform.store.listMapBlobs(mapId)).includes(HASH_A), "the original keeps its own");
});

test("a held world released by its parent's deletion drops its record and blobs", async () => {
    const { parent, world, mapId } = await heldWithBlobs();
    await Worlds.delete(parent.world.id);
    const released = await Worlds.get(world.id);
    assert.equal(released.held, false);
    assert.equal(released.regional, null);
    assert.deepEqual(await platform.store.listMapBlobs(mapId), []);
});

// Worlds' cards and marks (S0 step 3b)
const THUMB = "data:image/webp;base64,UklGRg==";

test("a map's card keeps a small image thumbnail, its run flags, its revision and save time, and nothing else", () => {
    assert.deepEqual(WorldRecord.mapCard({ thumbnail: THUMB, run: true, older: false, junk: 1 }), { thumbnail: THUMB, run: true, older: false });
    assert.deepEqual(WorldRecord.mapCard({ thumbnail: "javascript:alert(1)", run: "yes" }), {});
    assert.deepEqual(WorldRecord.mapCard({ thumbnail: `data:image/webp;base64,${"A".repeat(300 * 1024)}` }), {}, "too large a thumbnail is dropped");
    assert.deepEqual(WorldRecord.mapCard(null), {});
    assert.deepEqual(WorldRecord.mapCard({ revision: 3, savedAt: "2026-11-18T10:00:00.000Z" }), { revision: 3, savedAt: "2026-11-18T10:00:00.000Z" });
    assert.deepEqual(WorldRecord.mapCard({ revision: 0, savedAt: "not a date" }), {}, "a damaged revision or time is dropped");
});

test("a world's marks are what needs doing (Regional world when held, Older generator, Geology map out of date); no run is a fact, not a mark (Layers 1)", () => {
    const world = (map, held = false, geology = null) => ({ held, maps: [{ id: "m", type: "surface", ...map }, ...(geology ? [{ id: "g", type: "geology", ...geology }] : [])] });
    const A = "a".repeat(32);
    const B = "b".repeat(32);
    assert.deepEqual(WorldRecord.marks(world({ run: true, older: false })), []);
    assert.deepEqual(WorldRecord.marks(world({ run: true, older: true })), ["older"]);
    assert.deepEqual(WorldRecord.marks(world({ run: false, older: true })), [], "a world with no run has no mark for it");
    // Several at once (FA3): every one, needs doing first, and the terrain offer kept for its card's quiet line
    assert.deepEqual(WorldRecord.marks({ ...world({ run: true, older: true, edited: true }), held: true }), ["runEdited", "older", "held"]);
    assert.deepEqual(WorldRecord.mapCard({ run: true, older: true, edited: true, terrain: true }), { run: true, older: true, edited: true, terrain: true });
    assert.equal(WorldRecord.noRun(world({ run: false })), true, "it says so as a fact");
    assert.equal(WorldRecord.noRun(world({ run: false }, true)), false, "a held world reads its parent's run");
    assert.deepEqual(WorldRecord.marks(world({ run: false }, true)), ["held"]);
    assert.deepEqual(WorldRecord.marks(world({})), [], "a world not yet migrated says nothing");
    assert.deepEqual(WorldRecord.marks(world({ run: true, digest: A }, false, { madeFrom: B })), ["geologyStale"], "the surface has moved on since the Geology map was made");
    assert.deepEqual(WorldRecord.marks(world({ run: true, digest: A }, false, { madeFrom: A })), [], "made from the digest the surface gives");
    assert.deepEqual(WorldRecord.marks(world({ run: true }, false, { madeFrom: A })), [], "not known: no mark");
});

test("a save keeps each map's card, a save without one keeps the world's, and the tree shows it", async () => {
    const { world, maps } = await Worlds.save({ world: null, name: "Carded", settings: SETTINGS, maps: [surface(undefined, { card: { thumbnail: THUMB, run: true, older: true } })] });
    assert.deepEqual(world.maps, [{ id: maps[0].id, type: "surface", thumbnail: THUMB, run: true, older: true, revision: 1, savedAt: world.settingsSavedAt }]);
    const again = await Worlds.save({ world, name: "Carded", settings: SETTINGS, maps: [surface(undefined, { id: maps[0].id })] });
    assert.equal(again.world.maps[0].thumbnail, THUMB);
    assert.equal(again.world.maps[0].revision, 2, "the changed map's new revision");
    const [setupNode] = await Worlds.tree();
    assert.deepEqual(Object.keys(setupNode.setup), ["engine", "seed", "frame"]);
    const [node] = await Worlds.tree();
    assert.equal(node.thumbnail, THUMB);
    assert.deepEqual(node.marks, ["older"]);
    assert.deepEqual(node.maps, again.world.maps);
});

test("Duplicate takes each map's card to the copy", async () => {
    const { world } = await Worlds.save({ world: null, name: "Carded", settings: SETTINGS, maps: [surface(undefined, { card: { thumbnail: THUMB, run: true } })] });
    const copy = await Worlds.copy(world.id, "Carded (copy)");
    assert.equal(copy.maps[0].thumbnail, THUMB);
    assert.equal(copy.maps[0].run, true);
    assert.notEqual(copy.maps[0].id, world.maps[0].id);
});

test("Out of date (S0 step 5): the mark given every world, and the tree's reasons and zoom", async () => {
    const parent = await Worlds.save({ world: null, name: "Aethoria", settings: SETTINGS, maps: [surface()] });
    const mapId = parent.maps[0].id;
    const child = await Worlds.save({ world: { parentWorldId: parent.world.id, held: true, regional: null }, asNew: true, name: "Westmarch", settings: { setup: {} }, maps: [surface()] });
    const childMap = child.maps[0].id;
    const record = RegionalRecord.create({ parentSettingsRevision: parent.world.settingsRevision, maps: [{ mapId: childMap, sourceMapId: mapId, crop: { parent: { x: 0, y: 0, width: 5, height: 5 }, root: null }, zoom: 4, size: { width: 20, height: 20 }, cropFingerprint: "aaaaaaaa" }] });
    assert.equal(child.world.parentWorldId, parent.world.id, "a cut world saved as new under its parent");
    assert.equal(child.world.held, true);
    await platform.store.saveWorld({ ...child.world, regional: record });
    await platform.store.saveWorld({ ...(await Worlds.get(parent.world.id)), childFingerprints: { [child.world.id]: { [childMap]: "aaaaaaaa" } } });
    const node = async () => (await Worlds.tree())[0].children[0];
    let westmarch = await node();
    assert.deepEqual([westmarch.marks, westmarch.stale, westmarch.zoom, westmarch.cropKnown, westmarch.migrated], [["held"], [], 4, true, false]);

    // The parent saved changed inside the crop: its fingerprint for the child moves
    await platform.store.saveWorld({ ...(await Worlds.get(parent.world.id)), childFingerprints: { [child.world.id]: { [childMap]: "bbbbbbbb" } } });
    westmarch = await node();
    assert.deepEqual(westmarch.marks, ["stale", "held"], "needs doing first, then the fact (FA3)");
    assert.deepEqual(westmarch.stale.map((reason) => [reason.rule, reason.parentName]), [["crop", "Aethoria"]]);
    assert.deepEqual(WorldRecord.marks(await Worlds.get(child.world.id)), ["held"], "no stale mark without every world to read");
});

test("Sub B2a1: a save names each map by the id it was given, and the world's list keeps each by id", async () => {
    const A = "a".repeat(32);
    const geology = (extra = {}) => ({ id: null, type: "geology", data: { version: 1 }, changed: true, card: { madeFrom: A }, ...extra });
    const first = await Worlds.save({ world: null, name: "Aethoria", settings: SETTINGS, maps: [surface(undefined, { card: { digest: A, run: false } }), geology()] });
    assert.deepEqual(first.maps.map(({ type, from }) => [type, from]), [["surface", null], ["geology", null]], "in the order given, each with the id it had");
    const [surfaceId, geologyId] = first.maps.map((map) => map.id);
    assert.deepEqual(first.world.maps.map(({ id, type }) => [id, type]), [[surfaceId, "surface"], [geologyId, "geology"]]);
    // Saved again under their ids, the Geology map unchanged and with no card: it keeps the one held
    const again = await Worlds.save({ world: first.world, name: "Aethoria", settings: SETTINGS, maps: [surface(undefined, { id: surfaceId, changed: false }), geology({ id: geologyId, changed: false, card: undefined })] });
    assert.deepEqual(again.maps.map(({ id, from }) => [id, from]), [[surfaceId, surfaceId], [geologyId, geologyId]]);
    assert.deepEqual(again.world.maps.map(({ id, type, madeFrom }) => [id, type, madeFrom ?? null]), [[surfaceId, "surface", null], [geologyId, "geology", A]], "the Geology map's card kept by its id");
    // A world saved before with its Geology map unknown to the studio (no id given): the one map of its type is replaced, never doubled
    const third = await Worlds.save({ world: again.world, name: "Aethoria", settings: SETTINGS, maps: [surface(undefined, { id: surfaceId, changed: false }), geology()] });
    assert.equal(third.world.maps.filter((map) => map.type === "geology").length, 1);
});

/** Root, Middle cut from it (250 px of its 1000, so x4) and Leaf cut from Middle (250 of its 1000), all held. */
async function chainOfCuts({ middle = {}, leaf = {} } = {}) {
    const map = () => surface({ mapWidth: 1000, mapHeight: 1000, mapPins: [] });
    const save = (name) => Worlds.save({ world: null, name, settings: SETTINGS, maps: [map()] });
    const worlds = { root: await save("Root"), middle: await save("Middle"), leaf: await save("Leaf") };
    const cut = async (own, from, crop, fingerprint, more) => {
        const regional = RegionalRecord.create({
            parentSettingsRevision: 1,
            maps: [{ mapId: own.maps[0].id, sourceMapId: from.maps[0].id, size: { width: 1000, height: 1000 }, zoom: 4, crop: { parent: crop, root: null }, cropFingerprint: fingerprint, parentRevision: 1, parentSavedAt: "2026-11-18T00:00:00.000Z", ...more }],
        });
        await platform.store.saveWorld({ ...(await Worlds.get(own.world.id)), parentWorldId: from.world.id, held: true, regional });
        await platform.store.saveWorld({ ...(await Worlds.get(from.world.id)), childFingerprints: { [own.world.id]: { [own.maps[0].id]: fingerprint } } });
    };
    await cut(worlds.middle, worlds.root, { x: 500, y: 400, width: 250, height: 250 }, "aaaaaaaa", middle);
    await cut(worlds.leaf, worlds.middle, { x: 100, y: 200, width: 250, height: 250 }, "bbbbbbbb", leaf);
    return worlds;
}
const staleOf = async (id) => {
    const worlds = await Worlds.all();
    return RegionalRecord.staleness(worlds.get(id), (each) => worlds.get(each) ?? null).map((reason) => reason.rule);
};

test("a regional world moved up keeps the ground it was cut from, in its new parent's pixels", async () => {
    const { root, middle, leaf } = await chainOfCuts();
    await Worlds.delete(middle.world.id);
    const moved = await Worlds.get(leaf.world.id);
    const [entry] = moved.regional.maps;
    assert.equal(moved.parentWorldId, root.world.id);
    assert.equal(entry.sourceMapId, root.maps[0].id);
    // Middle's 100, 200 lies at a quarter of that from its own corner on Root
    assert.deepEqual(entry.crop.parent, { x: 525, y: 450, width: 62.5, height: 62.5 });
    assert.equal(entry.zoom, 16);
    assert.equal(entry.gridAligned, false, "kept where it lies, not fitted again to another grid");
    assert.deepEqual(RegionalRecord.check(JSON.parse(JSON.stringify(moved.regional))), moved.regional, "read back as it was saved");
});

test("a regional world moved up is Out of date only once its new parent changes in the ground the deleted world showed", async () => {
    const { root, middle, leaf } = await chainOfCuts();
    await Worlds.delete(middle.world.id);
    assert.deepEqual(await staleOf(leaf.world.id), []);
    const [entry] = (await Worlds.get(leaf.world.id)).regional.maps;
    assert.deepEqual(RegionalRecord.printedCrop(entry), { crop: { x: 500, y: 400, width: 250, height: 250 }, width: 1000, align: true }, "the fingerprint its new parent takes is of the deleted world's crop");
    // The new parent saved changed there: it now holds the moved world's own fingerprint
    await platform.store.saveWorld({ ...(await Worlds.get(root.world.id)), childFingerprints: { [leaf.world.id]: { [entry.mapId]: "cccccccc" } } });
    assert.deepEqual(await staleOf(leaf.world.id), ["crop"]);
});

test("a change the deleted world had not yet taken in still shows on the regional world moved up", async () => {
    const { root, middle, leaf } = await chainOfCuts();
    await platform.store.saveWorld({ ...(await Worlds.get(root.world.id)), childFingerprints: { [middle.world.id]: { [middle.maps[0].id]: "cccccccc" } } });
    await Worlds.delete(middle.world.id);
    assert.deepEqual(await staleOf(leaf.world.id), ["crop"]);
});

test("a regional world moved up twice, and one whose deleted parent's record says no crop, are never given a wrong one", async () => {
    const twice = RegionalRecord.create({ maps: [{ mapId: "m", sourceMapId: "a", size: { width: 100, height: 100 }, zoom: 2, crop: { parent: { x: 10, y: 10, width: 50, height: 50 }, root: null }, cropFingerprint: "11111111" }] });
    const through = (mapId, sourceMapId, print) => RegionalRecord.create({ maps: [{ mapId, sourceMapId, size: { width: 200, height: 200 }, zoom: 2, crop: { parent: { x: 20, y: 20, width: 100, height: 100 }, root: null }, cropFingerprint: print }] });
    const once = RegionalRecord.movedUp(twice, through("a", "b", "22222222"), "worldA");
    const again = RegionalRecord.movedUp(once, through("b", "c", "33333333"), "worldB").maps[0];
    assert.deepEqual([again.crop.parent, again.zoom, again.cropFingerprint, again.printed.worldId], [{ x: 32.5, y: 32.5, width: 12.5, height: 12.5 }, 8, "33333333", "worldB"]);
    const [none] = RegionalRecord.movedUp(twice, null, "worldA").maps;
    assert.deepEqual([none.crop, none.sourceMapId, none.cropFingerprint, none.printed], [null, null, null, undefined]);
});
