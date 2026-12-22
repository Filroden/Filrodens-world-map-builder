// The world file (src/studios/world/data/WorldFile.js): a world and its map written standing alone,
// and read back as a map file the import checks as it checks any.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { WorldFile, WORLD_FILE_FORMAT } from "../../src/studios/world/data/WorldFile.js";
import { WorldSettings } from "../../src/studios/world/data/WorldSettings.js";
import { MapImport } from "../../src/studios/world/data/MapImport.js";
import { ImportRefusal } from "../../src/kernel/data/Sanitize.js";
import { RegionalRecord } from "../../src/kernel/worlds/RegionalRecord.js";

const map = JSON.parse(readFileSync(new URL("./fixtures/fwmb_eldoria.json", import.meta.url), "utf8"));
const ICON = { id: "icon1", name: "Tower", path: "data:image/svg+xml;base64,PHN2Zy8+" };
const file = { name: "Eldoria", ...structuredClone(map), owners: { level1: "abc" }, pinIcons: [ICON] };
const HASH = "f".repeat(32);
const CUT_FROM = { name: "Aethoria", worldId: "worldParent00001", mapId: "mapParent0000001" };
const REGIONAL = RegionalRecord.create({ migrated: true, maps: [{ mapId: "m1", sourceMapId: "mapParent0000001", inheritedStrokes: 14, cutBase: HASH }] });
const write = (options = {}) => WorldFile.write({ name: "Eldoria", mapId: "m1", file, disabledIcons: ["anchor"], cutFrom: CUT_FROM, held: true, regional: REGIONAL, blobs: new Map([[HASH, new Uint8Array([1, 2, 3])]]), version: "5.0.0", exportedAt: new Date("2026-11-18T12:00:00Z"), ...options });

test("a world file holds the world's settings once and its map without them", () => {
    const written = write();
    assert.equal(written.format, WORLD_FILE_FORMAT);
    assert.equal(written.formatVersion, 5);
    assert.deepEqual(written.module, { version: "5.0.0" });
    assert.equal(written.world.name, "Eldoria");
    assert.deepEqual(written.world.cutFrom, CUT_FROM);
    assert.equal(written.world.held, true);
    assert.deepEqual(written.world.regional, REGIONAL);
    assert.deepEqual(Object.keys(written.world.blobs), [HASH]);
    assert.deepEqual(written.world.settings.icons, { custom: [ICON], disabled: ["anchor"] });
    assert.deepEqual(written.world.settings, { ...WorldSettings.split(map).settings, icons: written.world.settings.icons });
    const [entry] = written.maps;
    assert.deepEqual([entry.id, entry.type], ["m1", "surface"]);
    assert.ok(!("cultures" in entry.file) && !("seed" in entry.file), "the world's settings are not in the map");
    assert.ok(!("parentId" in entry.file), "the link to the parent is the world's");
    assert.ok(!("pinIcons" in entry.file) && !("name" in entry.file));
    assert.deepEqual(entry.file.owners, { level1: "abc" });
});

test("reading it gives back the map file, the world's settings merged in, and its link to the parent", () => {
    const read = WorldFile.read(JSON.parse(JSON.stringify(write())));
    assert.equal(read.name, "Eldoria");
    assert.deepEqual(read.disabledIcons, ["anchor"]);
    const [{ type, file: back }] = read.maps;
    assert.equal(type, "surface");
    const { parentId: _parentId, ...expected } = map;
    const { name: _name, owners, pinIcons, parentId, ...data } = back;
    assert.equal(parentId, CUT_FROM.mapId, "the map it was cut from, for the import to look for");
    assert.deepEqual(read.world, { id: "file", held: true, parentWorldId: CUT_FROM.worldId, maps: [{ id: "m1", type: "surface" }], regional: REGIONAL });
    assert.deepEqual(read.blobBytes(HASH), new Uint8Array([1, 2, 3]));
    assert.equal(read.blobBytes("e".repeat(32)), null);
    assert.deepEqual(data, WorldSettings.merge(WorldSettings.split(expected).settings, WorldSettings.split(expected).mapData));
    assert.deepEqual(owners, { level1: "abc" });
    assert.deepEqual(pinIcons, [ICON]);
    // And the import checks it as any map file
    const imported = MapImport.read(back, { newId: () => "x" });
    assert.equal(imported.name, "Eldoria");
    assert.equal(imported.mapData.seed, map.seed);
    assert.equal(imported.mapData.parentId, CUT_FROM.mapId);
});

test("a world not cut from anything has no link, and is never held", () => {
    const written = write({ cutFrom: null, held: true });
    assert.equal(written.world.held, false);
    assert.ok(!("cutFrom" in written.world) && !("regional" in written.world) && !("blobs" in written.world));
    const read = WorldFile.read(written);
    assert.equal(read.maps[0].file.parentId, undefined);
    assert.deepEqual([read.world.held, read.world.parentWorldId, read.world.regional], [false, null, null]);
});

test("a damaged link or record reads safely", () => {
    const written = write();
    written.world.cutFrom = { worldId: "../evil", mapId: "x" };
    let read = WorldFile.read(written);
    assert.deepEqual([read.world.held, read.world.parentWorldId, read.maps[0].file.parentId], [false, null, undefined]);
    const other = write();
    other.world.regional = { version: 1, maps: [{ mapId: "m1", cutBase: "nope", inheritedStrokes: -1 }] };
    other.world.blobs = { [HASH]: "not base64!" };
    read = WorldFile.read(other);
    assert.deepEqual([read.world.regional.maps[0].cutBase, read.world.regional.maps[0].inheritedStrokes], [null, 0]);
    assert.equal(read.blobBytes(HASH), null);
});

test("a world file this version cannot read is refused", () => {
    const refusal = (value, reason) => assert.throws(() => WorldFile.read(value), (error) => error instanceof ImportRefusal && error.reason === reason);
    refusal({ ...write(), formatVersion: 6 }, "newer");
    refusal({ ...write(), formatVersion: "5" }, "damaged");
    refusal({ ...write(), world: null }, "damaged");
    refusal({ ...write(), maps: [] }, "damaged");
    refusal({ ...write(), maps: [{ type: "geology", file: {} }] }, "damaged");
    refusal({ ...write(), maps: new Array(33).fill(write().maps[0]) }, "damaged");
    refusal({ format: "other" }, "notMap");
});

test("map types this version does not know are passed over, and a damaged icon list reads as none", () => {
    const written = write();
    written.maps.unshift({ type: "geology", file: { anything: true } });
    written.world.settings.icons = "broken";
    const read = WorldFile.read(written);
    assert.equal(read.maps.length, 1);
    assert.deepEqual(read.maps[0].file.pinIcons, []);
    assert.deepEqual(read.disabledIcons, []);
});

test("a world file carries its Underground maps' files, and reading it hands them back to be checked (Sub B2a2)", () => {
    const deeps = { version: 1, number: 1, name: "the Deeps", band: { top: 0.5, bottom: 2 }, network: null };
    const files = [deeps, { ...deeps, number: 2, name: "", band: { top: 2, bottom: 3 } }];
    const written = write({ layers: files.map((each) => ({ type: "underground", part: `underground-${each.number}`, file: each })) });
    assert.deepEqual(written.maps.map((each) => [each.id, each.type]), [["m1", "surface"], ["m1-underground-1", "underground"], ["m1-underground-2", "underground"]]);
    const read = WorldFile.read(JSON.parse(JSON.stringify(written)));
    assert.equal(read.maps.length, 1, "the Surface map alone is a map file");
    assert.deepEqual(read.layers.get("underground").map((each) => each.file.number), [1, 2]);
    assert.equal(WorldFile.read(JSON.parse(JSON.stringify(write()))).layers.size, 0, "none when it has none");
    // A left-out map carried (FA4b): its stored file as it is, its card beside it
    const carried = write({ layers: [{ type: "underground", part: "underground-3", file: { version: 7, anything: true }, card: { number: 3, band: { top: 4, bottom: 5 } }, carried: true }] });
    assert.deepEqual(carried.maps[1], { id: "m1-underground-3", type: "underground", file: { version: 7, anything: true }, carried: true, card: { number: 3, band: { top: 4, bottom: 5 } } });
    assert.deepEqual(WorldFile.read(JSON.parse(JSON.stringify(carried))).layers.get("underground"), [{ file: { version: 7, anything: true }, card: { number: 3, band: { top: 4, bottom: 5 } }, carried: true }]);
});

test("what a run's fingerprint reads arrives as it was written, its fields in their own order (Ken's Layers 2.5c tests: every imported map read Out of date)", () => {
    // Each as the studio makes it, its fields in another order than the import's rules list them
    const drawn = {
        manualRivers: [{ id: "river1", name: "Long", points: [{ x: 1, y: 2 }, { x: 3, y: 4 }], width: 4, visibility: "all", nameSource: "random", nameRoll: 0 }],
        tectonicFaults: [{ id: "fault1", name: "Spine", description: "", points: [{ x: 0, y: 0 }, { x: 9, y: 9 }], type: "range", thickness: 40, strength: 0.5, color: "#aa5500", visibility: "all", style: "fold", revision: 2 }],
        cultures: [{ id: "sky1", name: "Skyfolk", color: "#7aa6c9", nameBase: "Elven", openness: 0.5, density: 1, lives: ["aerial"], habitat: { river: 0, coast: 0 }, homelands: [{ x: 5, y: 6 }] }],
        generatorSettings: { nameBase: "Elven", seed: "s", ages: [{ strife: "troubled", events: [{ culture: "sky1", kind: "migration" }], era: "darkAge", id: "age1" }] },
    };
    const source = { ...structuredClone(map), ...structuredClone(drawn) };
    const written = write({ file: { name: "Eldoria", ...source }, cutFrom: null, held: false, regional: null });
    const read = WorldFile.read(JSON.parse(JSON.stringify(written)));
    const arrived = MapImport.read(read.maps[0].file, { newId: () => "x" }).mapData;
    for (const field of ["manualRivers", "tectonicFaults"]) assert.equal(JSON.stringify(arrived[field]), JSON.stringify(drawn[field]), field);
    const culture = ({ homelands: _homelands, ...rest }) => rest;
    assert.equal(JSON.stringify(arrived.cultures.map(culture)), JSON.stringify(drawn.cultures.map(culture)));
    assert.equal(JSON.stringify(arrived.generatorSettings.ages), JSON.stringify(drawn.generatorSettings.ages));
});

test("a layer map's own Cartography (FA4d) travels in its file through a world file and back, read by its own file's check", async () => {
    const { UndergroundFile } = await import("../../src/studios/world/layers/UndergroundFile.js");
    const cartography = { scaleEnable: true, scaleMatchWorld: true, scaleInterval: 90, scaleValue: 1, scaleMajorTicks: 4, scaleMinorTicks: 4, scaleX: 50, scaleY: 600, borderEnable: true, borderStyle: "ornate", borderColor: "#224466" };
    const cartouche = { id: "cartouche0000001", type: "decoration", kind: "cartouche", name: "Cartouche", x: 300, y: 80, rotation: 0, scale: 1, opacity: 1, visibility: "all", titleSource: "map", title: "" };
    const deeps = UndergroundFile.write({ ...UndergroundFile.create({ number: 1, name: "the Deeps", seed: "s-1", band: { top: 0.5, bottom: 2 } }), cartography, decorations: [cartouche] });
    const written = write({ layers: [{ type: "underground", part: "underground-1", file: deeps }] });
    const arrived = WorldFile.read(JSON.parse(JSON.stringify(written))).layers.get("underground")[0].file;
    const checked = UndergroundFile.read(arrived);
    assert.deepEqual(checked.cartography, cartography);
    assert.deepEqual(checked.decorations.map((decoration) => [decoration.id, decoration.kind, decoration.titleSource]), [[cartouche.id, "cartouche", "map"]]);
});
