// The Geology map's records (Layers 1): its saved file (read safely, round trip), its card and the
// Surface map's (the digests by hash, out of date without loading either), the world's datum, the
// blobs a map names (its digest kept with it through saves, copies and Clone as new), and the world
// file and backup carrying it, its digest checked against its hash on arrival. Over the web host's
// store in memory, which gives the same results as Foundry's compendium store.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { installPlatform, platform } from "../../src/platform/index.js";
import { createWebStore, MemoryRecords } from "../../src/platform/web/store.js";
import { GEOLOGY_VERSION } from "../../src/studios/world/layers/Geology.js";

let next = 0;
const newId = () => `id${String(++next).padStart(4, "0")}`;
installPlatform({ ...platform, utils: { ...platform.utils, randomID: newId }, i18n: { localize: (key) => key, format: (key) => key, lang: "en" } });

const { Worlds } = await import("../../src/kernel/worlds/Worlds.js");
const { MAP_TYPES, WorldRecord } = await import("../../src/kernel/worlds/WorldRecord.js");
const { Blobs } = await import("../../src/kernel/data/Blobs.js");
const { Digest } = await import("../../src/studios/world/layers/Digest.js");
const { GeologyFile, MAX_HAND_DEPOSITS } = await import("../../src/studios/world/layers/GeologyFile.js");
const { GeologyTransfer } = await import("../../src/studios/world/layers/GeologyTransfer.js");
const { WorldFile } = await import("../../src/studios/world/data/WorldFile.js");
const { Backup } = await import("../../src/studios/world/data/Backup.js");

let clock = 0;
Worlds.now = () => `2026-11-28T00:00:${String(clock++).padStart(2, "0")}.000Z`;

beforeEach(() => {
    installPlatform({ store: createWebStore(new MemoryRecords(), { newId }) });
});

const SETTINGS = { setup: { seed: "abc" }, icons: { custom: [], disabled: [] } };
const surface = (extra = {}) => ({ id: null, type: MAP_TYPES.SURFACE, data: { mapWidth: 8, mapHeight: 8, mapPins: [] }, owners: {}, modelRun: null, changed: true, ...extra });

/** A small digest's record and its blob, at a sea level (so two of them differ). */
async function digestBlob(seaLevel = 0.35) {
    const size = 8;
    const surfaceData = { width: size, height: size, kmPerPx: 2, seaLevel, metresPerUnit: 10000, elevation: Float32Array.from({ length: size * size }, (_, i) => 0.3 + (i % 7) / 50), waterMask: new Float32Array(size * size), riverMap: new Uint8Array(size * size), moisture: new Float32Array(size * size).fill(0.4), temperature: new Float32Array(size * size).fill(0.6) };
    const record = Digest.record(Digest.build(surfaceData, 0.35), { faults: [], plates: null });
    const { hash, bytes } = await Blobs.pack(record);
    return { record, hash, bytes };
}

/** A Geology map's entry as the studio hands it to Worlds.save (see GeologyMap.saveEntry). */
const geology = (blob, extra = {}) => ({ id: null, type: MAP_TYPES.GEOLOGY, data: GeologyFile.create({ madeFrom: blob.hash, seed: "abc", madeAt: "2026-11-28T10:00:00.000Z" }), changed: true, card: { madeFrom: blob.hash }, blobs: [{ hash: blob.hash, bytes: blob.bytes }], page: { name: "Geology map", html: "" }, ...extra });

test("the Geology map's file: made, read safely and written; a newer one or a damaged one is not trusted", () => {
    const hash = "a".repeat(32);
    const file = GeologyFile.create({ madeFrom: hash, seed: "P0JBVA", madeAt: "2026-11-28T10:00:00.000Z" });
    assert.deepEqual(file, { version: 1, rules: GEOLOGY_VERSION, madeFrom: hash, madeAt: "2026-11-28T10:00:00.000Z", seed: "P0JBVA", strokes: [], deposits: { hand: [], removed: [], edits: {} } });
    assert.deepEqual(GeologyFile.read(structuredClone(file)), file, "it reads back as written");
    assert.deepEqual(GeologyFile.write(file), file);
    assert.equal(GeologyFile.read({ ...file, version: 2 }), null, "a newer file");
    // FA2: why it is refused, with the version that saved it; newer rules count as newer
    assert.deepEqual(GeologyFile.check({ ...file, version: 2 }), { refused: "newer", version: 2 });
    assert.deepEqual(GeologyFile.check({ ...file, rules: GEOLOGY_VERSION + 1 }), { refused: "newer", version: GEOLOGY_VERSION + 1 });
    assert.deepEqual(GeologyFile.check("geology"), { refused: "unreadable" });
    assert.equal(GeologyFile.read({ ...file, rules: undefined }).rules, 1, "one saved before the stamp: rules 1");
    assert.throws(() => GeologyFile.write("geology"), /Geology map/, "never written as a blank map (13.6)");
    assert.equal(GeologyFile.read([]), null);
    assert.equal(GeologyFile.read("geology"), null);
    // Input safety: every field checked
    const raw = {
        version: 1,
        madeFrom: "<script>",
        madeAt: "yesterday",
        seed: { evil: true },
        paint: "AAAA",
        deposits: {
            hand: [
                { id: "h1", x: 10.123, y: 20, kind: "gems", richness: 7, rock: "granite", name: "  The Glitter  " },
                { id: "h1", x: 1, y: 1, kind: "gems" },
                { id: "../h2", x: 1, y: 1, kind: "ore" },
                { id: "h3", x: -5, y: 1, kind: "ore" },
                { id: "h4", x: 1, y: 1, kind: "gold" },
                { id: "h5", x: 1, y: 1, kind: "salt", rock: "water", __proto__: { polluted: true } },
            ],
            removed: ["d1_2", "d-3_-4", "d1_2", "nonsense", 7, "d1_2; drop"],
        },
    };
    const read = GeologyFile.read(raw);
    assert.equal(read.madeFrom, null);
    assert.equal(read.madeAt, null);
    assert.equal(read.seed, "");
    assert.deepEqual(read.strokes, [], "an older file's paint (none was ever saved) reads as no strokes");
    assert.equal("paint" in read, false);
    assert.deepEqual(read.deposits.hand, [
        { id: "h1", x: 10.12, y: 20, kind: "gems", richness: 1, rock: "granite", name: "The Glitter" },
        { id: "h5", x: 1, y: 1, kind: "salt", richness: 0.5 },
    ]);
    assert.deepEqual(read.deposits.removed, ["d1_2", "d-3_-4"]);
    const many = GeologyFile.read({ version: 1, deposits: { hand: Array.from({ length: MAX_HAND_DEPOSITS + 5 }, (_, i) => ({ id: `h${i}`, x: 1, y: 1, kind: "ore" })) } });
    assert.equal(many.deposits.hand.length, MAX_HAND_DEPOSITS);
});

test("cards keep the digests by hash, so a world's Geology map is out of date without loading either map", () => {
    const A = "a".repeat(32);
    const B = "b".repeat(32);
    assert.deepEqual(WorldRecord.mapCard({ digest: A, madeFrom: B }), { digest: A, madeFrom: B });
    assert.deepEqual(WorldRecord.mapCard({ digest: "short", madeFrom: 7 }), {}, "a hash that isn't one is left out");
    const world = (digest, madeFrom) => ({ maps: [{ id: "s", type: "surface", digest }, { id: "g", type: "geology", madeFrom }] });
    assert.equal(WorldRecord.geologyStale(world(A, B)), true);
    assert.equal(WorldRecord.geologyStale(world(A, A)), false);
    assert.equal(WorldRecord.geologyStale(world(undefined, A)), false, "not known, not marked");
    assert.deepEqual(WorldRecord.orderedMaps({ maps: [{ type: "geology", id: "g" }, { type: "underworld", id: "x" }, { type: "surface", id: "s" }] }).map((map) => map.id), ["s", "g"], "the Surface map first; a type this version doesn't know left out");
    assert.equal(WorldRecord.datumOf({ datum: 0.35 }), 0.35);
    assert.equal(WorldRecord.datumOf({ datum: "0.35" }), null);
    assert.equal(WorldRecord.datumOf({}), null);
    assert.equal(WorldRecord.create({ id: "w", name: "W" }).datum, null);
});

test("a world saves its Geology map with its digest, kept by hash, the datum fixed the first time", async () => {
    const blob = await digestBlob();
    const { world, maps } = await Worlds.save({ world: null, name: "Aethoria", settings: SETTINGS, maps: [surface({ card: { run: false, digest: blob.hash } }), geology(blob)], datum: 0.35 });
    const geologyId = maps.find((map) => map.type === MAP_TYPES.GEOLOGY).id;
    assert.deepEqual(world.maps.map((map) => map.type), ["surface", "geology"]);
    assert.equal(world.datum, 0.35);
    assert.equal(WorldRecord.geologyStale(world), false);
    assert.deepEqual(await platform.store.listMapBlobs(geologyId), [blob.hash], "the digest kept with the Geology map");
    assert.deepEqual(Worlds.blobsOf(world, geologyId), [blob.hash]);
    assert.deepEqual(await platform.store.loadMapMeta(geologyId), { worldId: world.id, mapType: "geology", revision: 1, savedAt: world.settingsSavedAt });
    assert.deepEqual(GeologyFile.read(await platform.store.loadMapData(geologyId)).madeFrom, blob.hash);
    // A later save: the datum stays; the surface moves on, so the card marks the Geology map out of date
    const moved = await digestBlob(0.4);
    const later = await Worlds.save({ world, name: "Aethoria", settings: SETTINGS, maps: [surface({ id: maps[0].id, card: { run: false, digest: moved.hash } })], datum: 0.5 });
    assert.equal(later.world.datum, 0.35, "once set, the datum never moves");
    assert.equal(WorldRecord.geologyStale(later.world), true);
    assert.deepEqual(WorldRecord.marks(later.world), ["geologyStale"]);
    // Refreshed: its new digest kept, the old one dropped
    const refreshed = await Worlds.save({ world: later.world, name: "Aethoria", settings: SETTINGS, maps: [geology(moved, { id: geologyId })] });
    assert.deepEqual(await platform.store.listMapBlobs(geologyId), [moved.hash]);
    assert.equal(WorldRecord.geologyStale(refreshed.world), false);
    // The tree: two maps in order, the Surface map's no run a fact
    const [node] = await Worlds.tree();
    assert.deepEqual(node.maps.map((map) => map.type), ["surface", "geology"]);
    assert.equal(node.noRun, true);
});

test("Save as, Duplicate and Clone as new take the Geology map and its digest along; Delete takes them away", async () => {
    const blob = await digestBlob();
    const first = await Worlds.save({ world: null, name: "Aethoria", settings: SETTINGS, maps: [surface(), geology(blob)], datum: 0.35 });
    const copied = await Worlds.copy(first.world.id, "Aethoria copy");
    const copyGeology = Worlds.mapOf(copied, MAP_TYPES.GEOLOGY);
    assert.ok(copyGeology && copyGeology !== Worlds.mapOf(first.world, MAP_TYPES.GEOLOGY));
    assert.deepEqual(await platform.store.listMapBlobs(copyGeology), [blob.hash]);
    const clone = await Worlds.cloneAsNew(first.world.id, "Aethoria clone");
    assert.deepEqual(await platform.store.listMapBlobs(Worlds.mapOf(clone, MAP_TYPES.GEOLOGY)), [blob.hash], "Clone as new keeps the digest it names");
    const saveAs = await Worlds.save({ world: first.world, name: "Aethoria too", settings: SETTINGS, maps: [surface({ id: first.maps[0].id }), geology(blob, { id: first.maps[1].id })], asNew: true });
    const asGeology = saveAs.maps.find((map) => map.type === MAP_TYPES.GEOLOGY).id;
    assert.notEqual(asGeology, first.maps[1].id);
    assert.deepEqual(await platform.store.listMapBlobs(asGeology), [blob.hash]);
    await Worlds.delete(first.world.id);
    assert.equal(await platform.store.loadMapData(first.maps[1].id), null, "its Geology map deleted with it");
});

test("the map lists hold Surface maps only: a Geology map belongs to its world", async () => {
    const blob = await digestBlob();
    const { maps } = await Worlds.save({ world: null, name: "Aethoria", settings: SETTINGS, maps: [surface(), geology(blob)] });
    const listed = await platform.store.getSavedMaps();
    assert.deepEqual(listed.map((entry) => entry.id), [maps[0].id]);
});

test("a world file carries the Geology map and its digest; on import the digest is checked against its hash", async () => {
    const blob = await digestBlob();
    const file = GeologyFile.create({ madeFrom: blob.hash, seed: "abc" });
    const written = WorldFile.write({ name: "Aethoria", mapId: "m1", file: { mapWidth: 8, mapHeight: 8, mapPins: [] }, geology: { file, hash: blob.hash, bytes: blob.bytes }, version: "5.0.0" });
    assert.deepEqual(written.maps.map((map) => map.type), ["surface", "geology"]);
    assert.ok(written.world.blobs[blob.hash], "its digest among the world's blobs");
    const read = WorldFile.read(JSON.parse(JSON.stringify(written)));
    assert.deepEqual(read.maps.map((map) => map.type), ["surface"], "the Surface map as a map file; the Geology map apart");
    assert.deepEqual(read.geology.file, file);
    assert.deepEqual(read.geology.bytes, blob.bytes);

    // Arriving: a world made from the Surface map, then its Geology map attached when its digest is whole
    const made = await Worlds.save({ world: null, name: "Imported", settings: SETTINGS, maps: [surface()] });
    assert.equal(await GeologyTransfer.attach(made.world.id, { file, bytes: Uint8Array.from(blob.bytes).fill(7, 20, 40) }), false, "a damaged digest is not kept");
    assert.equal(await GeologyTransfer.attach(made.world.id, { file: { ...file, madeFrom: "c".repeat(32) }, bytes: blob.bytes }), false, "bytes that aren't the content the hash names");
    assert.equal(await GeologyTransfer.attach(made.world.id, { file: { version: 9 }, bytes: blob.bytes }), false);
    assert.equal(Worlds.mapOf(await Worlds.get(made.world.id), MAP_TYPES.GEOLOGY), null);
    assert.equal(await GeologyTransfer.attach(made.world.id, { file, bytes: blob.bytes }), true);
    const arrived = await Worlds.get(made.world.id);
    const geologyId = Worlds.mapOf(arrived, MAP_TYPES.GEOLOGY);
    assert.deepEqual(await platform.store.listMapBlobs(geologyId), [blob.hash]);
    assert.equal(arrived.datum, 0.35, "the world takes the datum its digest measures from");
    assert.deepEqual(await GeologyTransfer.gather(arrived), { file: GeologyFile.read(file), hash: blob.hash, bytes: blob.bytes }, "and it leaves again as it came");
    assert.equal(await GeologyTransfer.attach(made.world.id, { file, bytes: blob.bytes }), false, "a world keeps the one it has");
});

test("a backup carries each world's Geology map file, its digest among the blobs", async () => {
    const blob = await digestBlob();
    const file = GeologyFile.create({ madeFrom: blob.hash, seed: "abc" });
    const world = { ...WorldRecord.create({ id: "w1", name: "Aethoria", maps: [{ id: "m1", type: "surface" }, { id: "g1", type: "geology", madeFrom: blob.hash }] }) };
    const bytes = Backup.pack({ maps: [{ id: "m1", name: "Aethoria", parentId: null, file: { mapWidth: 8, mapHeight: 8 } }], assets: new Map(), worlds: [world], blobs: new Map([[blob.hash, blob.bytes]]), geology: new Map([["w1", file]]), app: "web", version: "5.0.0" });
    const read = Backup.read(bytes);
    assert.deepEqual(read.worlds[0].maps.map((map) => map.type), ["surface"], "the world's maps restored as map files: its Surface map");
    assert.deepEqual(read.geologyOf("w1"), { file, bytes: blob.bytes });
    assert.equal(read.geologyOf("w2"), null);
    assert.equal(read.geologyOf("../w1"), null);
});
