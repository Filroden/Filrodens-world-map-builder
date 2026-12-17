// Sub B2a1: what belongs to one map gathered into a MapDocument, the studio's old names kept as
// accessors onto the one in view, and the open world's maps listed, saved, marked and switched by id.
import assert from "node:assert/strict";
import { test } from "node:test";

const { installPlatform, platform } = await import("../../src/platform/index.js");
installPlatform({
    i18n: { localize: (key) => key, format: (key) => key, lang: "en" },
    utils: {
        ...platform.utils,
        randomID: () => Math.random().toString(36).slice(2, 18),
        deepClone: (value) => structuredClone(value),
        debounce: (fn) => fn,
        mergeObject: (target, source) => Object.assign(target, source),
    },
});

const { MapStudio } = await import("../../src/studios/world/app/MapStudio.js");
const { MapDocument } = await import("../../src/studios/world/app/MapDocument.js");
const { TerrainBuffers } = await import("../../src/studios/world/app/TerrainBuffers.js");
const { WorldRecord, SINGLE_TYPES } = await import("../../src/kernel/worlds/WorldRecord.js");
const { MapMarks } = await import("../../src/studios/world/app/MapMarks.js");
const { UpdateAll } = await import("../../src/studios/world/app/UpdateAll.js");
const { WorldMapCard, WorldOverview } = await import("../../src/studios/world/app/WorldOverview.js");

test("a map document starts empty, as the studio always did, with its own buffers", () => {
    const document = new MapDocument();
    assert.equal(document.type, "surface");
    assert.ok(document.terrain instanceof TerrainBuffers);
    for (const field of MapDocument.CONTENT) assert.deepEqual(document[field], [], field);
    assert.equal(document.modelRun, null);
    assert.equal(document.meshSession, null);
    assert.deepEqual([document.pinHistory, document.globalHistoryLedger], [[], []]);
    assert.equal(new Set(MapDocument.FIELDS).size, MapDocument.FIELDS.length, "each field once");
    assert.deepEqual(MapDocument.FIELDS.filter((field) => TerrainBuffers.FIELDS.includes(field)), [], "the buffers are reached through terrain, never twice");
});

test("the studio's old names read and write the document in view; the buffers through its terrain", () => {
    const studio = new MapStudio();
    assert.ok(studio.document instanceof MapDocument);
    for (const field of MapDocument.FIELDS) assert.ok(!Object.hasOwn(studio, field), `${field} is the document's, not the studio's`);
    const pins = [{ id: "p1" }];
    studio.mapPins = pins;
    assert.equal(studio.document.mapPins, pins);
    assert.equal(studio.terrain, studio.document.terrain);
    assert.equal(studio.currentElevationData, studio.document.terrain.currentElevationData);
    assert.ok(studio.currentElevationData instanceof Float32Array, "allocated for the map's size");
    // Another document in view: every name follows it
    const other = new MapDocument({ type: "surface" });
    const kept = studio.document;
    studio.document = other;
    assert.deepEqual(studio.mapPins, []);
    assert.equal(studio.currentElevationData, null);
    studio.document = kept;
    assert.equal(studio.mapPins, pins);
});

test("a map's id in the open world: its saved id, or its type until its first save (the Surface map's from the save)", () => {
    assert.equal(WorldRecord.openId("surface"), "surface");
    assert.equal(WorldRecord.openId("geology", "g123"), "g123");
    assert.ok(WorldRecord.names("g123", { id: "g123", type: "geology" }));
    assert.ok(WorldRecord.names("geology", { id: "g123", type: "geology" }), "chosen before its first save, still found after it");
    assert.ok(!WorldRecord.names("surface", { id: "g123", type: "geology" }));
    assert.deepEqual([...SINGLE_TYPES], ["surface", "geology", "aerial"]);

    const studio = new MapStudio();
    assert.equal(studio.mapId, "surface");
    assert.deepEqual(studio.worldMaps(), [], "no world open");
    studio.currentSaveId = "s42";
    assert.equal(studio.document.savedId, "s42", "the Surface map's saved id is its document's");
    assert.equal(studio.mapId, "s42");
    studio.worldOpen = true;
    studio.surfaceMade = true;
    assert.deepEqual(studio.worldMaps().map(({ id, type }) => [id, type]), [["s42", "surface"]], "no Geology map yet");
    Object.defineProperty(studio.geology, "exists", { value: true, configurable: true });
    studio.geology.mapId = "g7";
    assert.deepEqual(studio.worldMaps().map(({ id, type }) => [id, type]), [["s42", "surface"], ["g7", "geology"]]);
    assert.equal(studio.worldMap("g7").type, "geology");
    assert.equal(studio.worldMap("geology").id, "g7");
    assert.equal(studio.worldMap("nothing"), null);
    studio.mapType = "geology";
    assert.equal(studio.mapId, "g7");
});

test("each map's marks by its id: the Geology map's Out of date its own, none for an id the world doesn't hold", () => {
    const geologyApp = (stale) => ({ geology: { stale }, worldMap: (id) => (id === "g7" ? { id, type: "geology" } : null) });
    assert.deepEqual(MapMarks.forMap(geologyApp(true), "g7").map((mark) => mark.label), ["FILRODENSWMB.UI.MarkOutOfDate"]);
    assert.deepEqual(MapMarks.forMap(geologyApp(false), "g7"), []);
    assert.deepEqual(MapMarks.forMap(geologyApp(true), "s1"), []);
});

test("Update all and the overview's cards name each map by its id", () => {
    const app = { modelRun: null, currentSaveId: "s1", geology: { exists: true, stale: true, mapId: "g1" } };
    assert.deepEqual(UpdateAll.mapsOf(app).map(({ id, type }) => [id, type]), [["g1", "geology"], ["s1", "surface"]]);
    assert.deepEqual(UpdateAll.mapsOf({ modelRun: null }).map(({ id }) => id), ["surface"], "unsaved: by its type");
    const world = { name: "Aethoria", maps: [{ id: "s1", type: "surface", revision: 2 }] };
    const studio = { inWorld: true, currentSaveId: "s1", world, uiState: {}, geology: { exists: false } };
    assert.equal(WorldMapCard.find(studio, { id: "s1" })?.id, "s1");
    assert.equal(WorldMapCard.find(studio, { id: "surface" })?.id, "s1", "a card chosen before the first save");
    assert.equal(WorldMapCard.find(studio, { id: "elsewhere" }), null);
});

test("a world's maps listed by type and then as kept, each once by id; a type it holds once listed once", () => {
    const maps = [{ id: "g", type: "geology" }, { id: "s", type: "surface" }, { id: "s2", type: "surface" }, { id: "g", type: "geology" }, { type: "unknown", id: "x" }];
    assert.deepEqual(WorldRecord.orderedMaps({ maps }).map((map) => map.id), ["s", "g"]);
    const A = "a".repeat(32);
    const B = "b".repeat(32);
    const world = { maps: [{ id: "s", type: "surface", digest: A }, { id: "g", type: "geology", madeFrom: B }] };
    assert.equal(WorldRecord.mapStale(world, "g"), true);
    assert.equal(WorldRecord.mapStale(world, "s"), false, "the Surface map is made from nothing");
    assert.equal(WorldRecord.mapStale(world, "none"), false);
    assert.equal(WorldRecord.geologyStale(world), true);
});

test("every map's card in one shape from its kind (FA4c, 9.3): its own lines, the rest shared; a map left out with no Go to the map", async () => {
    const world = { name: "Aethoria", maps: [{ id: "s1", type: "surface", revision: 2 }, { id: "g1", type: "geology", thumbnail: "data:kept", revision: 1 }] };
    const geology = { exists: true, stale: false, mapId: "g1", file: { seed: "p0jbva", madeAt: null }, record: { faults: [] }, summary: { shares: { granite: 60, limestone: 40 }, kinds: {}, deposits: 12 }, made: { raster: null } };
    // Its picture as drawn last (UndergroundStudio.geologyThumbnail keeps it while its rock is unchanged)
    geology.drawnThumbnail = { raster: null, types: (await import("../../src/studios/world/layers/GeologyTypes.js")).GeologyTypes.current, url: "data:drawn" };
    const app = { inWorld: true, currentSaveId: "s1", world, uiState: {}, geology };
    const cards = WorldOverview.cards(app);
    const shape = ["id", "mapId", "savedId", "type", "icon", "name", "short", "go", "thumbnail", "meta", "detail", "holds", "saved", "marks", "band", "sky", "remove", "leftOut"];
    for (const card of cards) assert.deepEqual(Object.keys(card), shape, `${card.type}: one shape`);
    assert.deepEqual(cards.map((card) => [card.type, card.id, card.go, card.leftOut]), [["surface", "s1", "showMap", false], ["geology", "g1", "showGeology", false]]);
    assert.equal(cards[1].thumbnail, "data:drawn", "its rock as drawn now, not the one its card kept");
    assert.equal(cards[1].holds, "FILRODENSWMB.UI.MapHoldsItem · FILRODENSWMB.UI.MapHoldsItem", "its Holds line from the rows its card names");
    // Left out (FA2): why, its kept picture, and no Go to the map or Holds
    const left = WorldOverview.cards({ ...app, geology: { exists: false, mapId: "g1", leftOut: { reason: "newer" } } })[1];
    assert.deepEqual([left.type, left.go, left.leftOut, left.meta, left.thumbnail, left.holds], ["geology", null, true, "FILRODENSWMB.UI.OverviewLeftOut", "data:kept", null]);
    assert.equal(WorldMapCard.find(app, { id: "g1" })?.type, "geology", "the inspector finds it by its id");
    assert.equal(WorldMapCard.find(app, { id: "geology" })?.id, "g1", "or by its type, chosen before its first save");
});
