// A world's Underground maps in its records (Sub B2a2): their cards (number, name, band) read
// safely; bands checked and never overlapping; the world's maps listed with them by depth; each
// out of date by its own card, a carried one never; the world's mark counted once; and a save
// that drops the maps removed since the last, deleting them from the store, while Save as leaves
// them behind. Over the web host's store in memory, as the other records tests.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { installPlatform, platform } from "../../src/platform/index.js";
import { createWebStore, MemoryRecords } from "../../src/platform/web/store.js";

let next = 0;
const newId = () => `id${String(++next).padStart(4, "0")}`;
installPlatform({ ...platform, utils: { ...platform.utils, randomID: newId } });

const { Worlds } = await import("../../src/kernel/worlds/Worlds.js");
const { BAND_LIMITS, MAP_ORDER, MAP_TYPES, WorldRecord } = await import("../../src/kernel/worlds/WorldRecord.js");

beforeEach(() => {
    installPlatform({ store: createWebStore(new MemoryRecords(), { newId }) });
});

const HASH = (letter) => letter.repeat(32);
const SETTINGS = { setup: { seed: "abc" }, icons: { custom: [], disabled: [] } };
const surface = (extra = {}) => ({ id: null, type: "surface", data: { mapWidth: 10, mapHeight: 10, mapPins: [] }, owners: {}, modelRun: null, changed: true, card: { digest: HASH("a") }, ...extra });
const underground = (number, band, extra = {}) => ({ id: null, type: "underground", data: { version: 1, number }, changed: true, card: { number, band, madeFrom: HASH("a") }, ...extra });

test("the Underground map type comes after the Geology map; a band is read safely and two never overlap", () => {
    // The Aerial map (Layers 4) is read after the bands
    assert.deepEqual([...MAP_ORDER], ["surface", "geology", "underground", "aerial"]);
    assert.equal(MAP_TYPES.UNDERGROUND, "underground");
    assert.deepEqual(WorldRecord.band({ top: 0.5, bottom: 2 }), { top: 0.5, bottom: 2 });
    assert.deepEqual(WorldRecord.band({ top: "0.5004", bottom: 2.0006 }), { top: 0.5, bottom: 2.001 }, "kept to the metre");
    for (const band of [null, "1-2", { top: 0.1, bottom: 1 }, { top: 1, bottom: 1.1 }, { top: 9, bottom: 11 }, { top: Number.NaN, bottom: 2 }]) assert.equal(WorldRecord.band(band), null, JSON.stringify(band));
    assert.equal(WorldRecord.band({ top: BAND_LIMITS.TOP_KM, bottom: BAND_LIMITS.BOTTOM_KM })?.bottom, 10);
    assert.ok(WorldRecord.bandsOverlap({ top: 0.5, bottom: 2 }, { top: 1.5, bottom: 3 }));
    assert.ok(!WorldRecord.bandsOverlap({ top: 0.5, bottom: 2 }, { top: 2, bottom: 3.5 }), "one may start where another ends");
});

test("an Underground map's card keeps its number, name and band, read safely", () => {
    assert.deepEqual(WorldRecord.mapCard({ number: 2, name: "  the Deeps ", band: { top: 2, bottom: 3.5 }, madeFrom: HASH("b") }), { number: 2, name: "the Deeps", band: { top: 2, bottom: 3.5 }, madeFrom: HASH("b") });
    assert.deepEqual(WorldRecord.mapCard({ number: 0, name: "", band: { top: 0, bottom: 1 } }), {});
    assert.deepEqual(WorldRecord.mapCard({ number: 99, name: 7 }), {});
    assert.equal(WorldRecord.mapCard({ name: "x".repeat(300) }).name.length, 60);
});

test("a world's maps are listed by type, its Underground maps by depth, each once", () => {
    const world = {
        maps: [
            { id: "u2", type: "underground", number: 2, band: { top: 2, bottom: 3.5 } },
            { id: "g", type: "geology" },
            { id: "u1", type: "underground", number: 1, band: { top: 0.5, bottom: 2 } },
            { id: "u3", type: "underground", number: 3, band: { top: 4, bottom: 5 } },
            { id: "u1", type: "underground", number: 1, band: { top: 0.5, bottom: 2 } },
            { id: "s", type: "surface" },
            { id: "x", type: "aerial", sky: { base: 4, top: 7 } },
            { id: "x2", type: "aerial", sky: { base: 9, top: 12 } },
            { id: "z", type: "later" },
        ],
    };
    // One Aerial map a world (Layers 4), after the bands; a type not known is one a newer version made
    assert.deepEqual(WorldRecord.orderedMaps(world).map((map) => map.id), ["s", "g", "u1", "u2", "u3", "x"]);
});

test("each Underground map is out of date by its own card; one carried from a parent never is; the world's mark is counted once", () => {
    const world = {
        maps: [
            { id: "s", type: "surface", digest: HASH("b") },
            { id: "g", type: "geology", madeFrom: HASH("b") },
            { id: "u1", type: "underground", number: 1, band: { top: 0.5, bottom: 2 }, madeFrom: HASH("a") },
            { id: "u2", type: "underground", number: 2, band: { top: 2, bottom: 3 }, madeFrom: HASH("b") },
            { id: "u3", type: "underground", number: 3, band: { top: 3, bottom: 4 } },
        ],
    };
    assert.equal(WorldRecord.mapStale(world, "u1"), true);
    assert.equal(WorldRecord.mapStale(world, "u2"), false);
    assert.equal(WorldRecord.mapStale(world, "u3"), false, "carried: its card names no digest");
    assert.equal(WorldRecord.undergroundStale(world), true);
    assert.equal(WorldRecord.geologyStale(world), false);
    assert.deepEqual(WorldRecord.marks(world), ["undergroundStale"]);
    world.maps[2].madeFrom = HASH("b");
    assert.deepEqual(WorldRecord.marks(world), []);
});

test("a world saves several Underground maps, each kept by its id and found by its place in the result", async () => {
    const first = await Worlds.save({ world: null, name: "Aethoria", settings: SETTINGS, maps: [surface(), underground(2, { top: 2, bottom: 3.5 }), underground(1, { top: 0.5, bottom: 2 })] });
    const [s, u2, u1] = first.maps;
    assert.deepEqual(first.maps.map((map) => map.type), ["surface", "underground", "underground"], "in the order given");
    assert.deepEqual(first.world.maps.map((map) => map.id), [s.id, u1.id, u2.id], "listed by depth");
    assert.deepEqual(first.world.maps.find((map) => map.id === u2.id).band, { top: 2, bottom: 3.5 });
    // Saved again with only the first changed: the second keeps its card and its revision
    const second = await Worlds.save({ world: first.world, name: "Aethoria", settings: SETTINGS, maps: [surface({ id: s.id, changed: false }), underground(1, { top: 0.5, bottom: 2.5 }, { id: u1.id })] });
    assert.equal(second.world.maps.length, 3, "no map doubled");
    assert.deepEqual(second.world.maps.find((map) => map.id === u1.id).band, { top: 0.5, bottom: 2.5 });
    assert.equal(second.world.maps.find((map) => map.id === u1.id).revision, 2);
    assert.equal(second.world.maps.find((map) => map.id === u2.id).revision, 1);
});

test("removing a map: the next save drops it from the record and the store; never the Surface map; Save as leaves it behind", async () => {
    const first = await Worlds.save({ world: null, name: "Aethoria", settings: SETTINGS, maps: [surface(), underground(1, { top: 0.5, bottom: 2 }), underground(2, { top: 2, bottom: 3.5 })] });
    const [s, u1, u2] = first.maps;
    const copy = await Worlds.save({ world: first.world, name: "Aethoria copy", settings: SETTINGS, asNew: true, removed: [u1.id], maps: [surface({ id: s.id }), underground(2, { top: 2, bottom: 3.5 }, { id: u2.id })] });
    assert.deepEqual(copy.world.maps.map((map) => map.type), ["surface", "underground"], "the copy leaves the removed map behind");
    assert.ok(await platform.store.loadMapData(u1.id), "the original keeps it");
    const saved = await Worlds.save({ world: first.world, name: "Aethoria", settings: SETTINGS, removed: [u1.id, s.id, "nonsense"], maps: [surface({ id: s.id, changed: false }), underground(2, { top: 2, bottom: 3.5 }, { id: u2.id, changed: false })] });
    assert.deepEqual(saved.world.maps.map((map) => map.id), [s.id, u2.id]);
    assert.equal(await platform.store.loadMapData(u1.id), null, "deleted from the store");
    assert.ok(await platform.store.loadMapData(s.id), "the Surface map is never removed so");
    assert.deepEqual((await Worlds.get(first.world.id)).maps.map((map) => map.id), [s.id, u2.id]);
});
