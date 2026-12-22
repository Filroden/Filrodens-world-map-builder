// Version 4's maps on the web (src/studios/world/data/EarlierMaps.js; WS): those it saved after v5
// copied them, brought in as new worlds that write over nothing; and all of them as a backup file
// that Restore from backup reads.
import assert from "node:assert/strict";
import { test } from "node:test";
import { installPlatform, platform } from "../../src/platform/index.js";
import { createWebStore, MemoryRecords } from "../../src/platform/web/store.js";

const settings = { customPinIcons: [], disabledPinIcons: [] };
const i18n = { localize: (key) => key, format: (key, data) => (key.endsWith("NumberedMapName") ? `${data.name} (${data.number})` : key), lang: "en" };
installPlatform({ ...platform, i18n, settings: { get: (key) => settings[key] }, worldLocks: null, module: { version: "5.0.0", host: "web", hostVersion: null } });

const { EarlierMaps } = await import("../../src/studios/world/data/EarlierMaps.js");
const { WorldMigration } = await import("../../src/studios/world/data/WorldMigration.js");
const { Backup } = await import("../../src/studios/world/data/Backup.js");

const data = (extra = {}) => ({ seed: "s", generationEngine: "tectonic", mapWidth: 100, mapHeight: 80, params: {}, mapPins: [], ...extra });
const record = (id, name, mapData = data()) => ({ id, name, mapData, owners: null, modelRun: null });

/** The web store with worlds already made of these maps, and v4's later maps offered. */
async function setUp(here, later) {
    const records = new MemoryRecords();
    for (const entry of here) await records.put(entry);
    const each = async (bring) => {
        for (const entry of later) await bring(entry);
        return { done: later.length, failed: 0 };
    };
    installPlatform({ store: createWebStore(records), keeping: { available: true, later: { ids: async () => later.map((entry) => entry.id), each } } });
    await WorldMigration.run();
}

test("a map changed in v4 becomes a new world under a numbered name, and v5's keeps everything", async () => {
    await setUp([record("a", "Harbour")], [record("a", "Harbour", data({ seed: "changed" }))]);
    const before = await platform.store.loadWorld("a");
    assert.equal(await EarlierMaps.count(), 1);
    assert.deepEqual(await EarlierMaps.bringIn(), { done: 1, failed: 0 });
    const worlds = await platform.store.listWorlds();
    assert.deepEqual(worlds.map((world) => world.name).sort(), ["Harbour", "Harbour (2)"]);
    assert.deepEqual(await platform.store.loadWorld("a"), before);
    const added = worlds.find((world) => world.id !== "a");
    assert.equal((await platform.store.loadMapData(added.maps[0].id)).seed, "changed");
});

test("a regional map goes under its parent's new copy, or under its parent's world here", async () => {
    await setUp([record("old", "Old")], [record("p", "Parent"), record("c", "Child", data({ parentId: "p" })), record("d", "Coast", data({ parentId: "old" }))]);
    await EarlierMaps.bringIn();
    const maps = await platform.store.listMaps();
    const worlds = await platform.store.listWorlds();
    const idOf = (name) => worlds.find((world) => world.name === name).maps[0].id;
    const parentOf = async (name) => (await platform.store.loadMapData(idOf(name))).parentId;
    assert.equal(maps.length, 4);
    assert.equal(await parentOf("Child"), idOf("Parent"));
    assert.notEqual(idOf("Parent"), "p");
    assert.equal(await parentOf("Coast"), "old");
});

test("a host without v4's maps has none to offer", async () => {
    installPlatform({ keeping: Object.freeze({ available: false }) });
    assert.equal(await EarlierMaps.count(), 0);
});

test("all of v4's maps as one file that Restore from backup reads", async () => {
    const v4 = new MemoryRecords();
    await v4.put(record("a", "Harbour"));
    await v4.put(record("b", "Coast", data({ parentId: "a" })));
    const { name, bytes } = await EarlierMaps.backup(v4);
    assert.match(name, /^fwmb-maps-\d{4}-\d\d-\d\d\.json$/);
    const read = await Backup.read(bytes);
    assert.deepEqual(read.maps.map((map) => [map.name, map.parentId]), [["Harbour", null], ["Coast", "a"]]);
});
