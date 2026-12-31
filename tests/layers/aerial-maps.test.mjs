// The Aerial map (Layers 4a), promoted from the layers prototype's Y4 on the module's P0JBVA: the
// islands (Islands: the same each time, another seed differing, Island spacing and Island size doing
// what they say, placed over land and sea alike); the open world's Aerial map
// (AerialMaps and AerialMap on a stand-in studio over P0JBVA's digest): added with its band above the
// surface's highest ground, its islands as land masks with an anchor under each island, one a world,
// out of date once the surface moves on; Remake islands… keeping the reader's islands (edited, drawn)
// and a deleted one deleted; saved and read back, left out when its file can't be read, removed;
// the climate beneath (warmer than below by Warmth on low ground, cooled by the island's own
// height, never by its band); a height shown as two figures through one Measure call; and the
// settings split (MapSettings: a map's own settings beside the world's, a view reading and writing
// both).
import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { installPlatform, platform } from "../../src/platform/index.js";
import { createWebStore, MemoryRecords } from "../../src/platform/web/store.js";
import { SURFACE_SKIP, loadP0Digest, loadP0Surface } from "./helpers.mjs";

const records = new MemoryRecords();
const notices = [];
installPlatform({ ...platform, worldLocks: undefined, notify: { warn: (text) => notices.push(text), info: () => {} }, store: createWebStore(records), i18n: { localize: (key) => key, format: (key, values) => `${key}:${JSON.stringify(values ?? {})}`, lang: "en" }, templates: { render: async () => "<p>page</p>" } });

const { Islands, ISLAND_DEFAULTS } = await import("../../src/studios/world/layers/Islands.js");
const { AerialMaps } = await import("../../src/studios/world/layers/AerialMaps.js");
const { AerialMap } = await import("../../src/studios/world/layers/AerialMap.js");
const { AerialFile } = await import("../../src/studios/world/layers/AerialFile.js");
const { Digest } = await import("../../src/studios/world/layers/Digest.js");
const { Frame } = await import("../../src/studios/world/layers/Frame.js");
const { MapSettings } = await import("../../src/studios/world/app/MapSettings.js");
const { MapSerializer } = await import("../../src/studios/world/app/MapSerializer.js");
const { ProceduralEngine } = await import("../../src/studios/world/generation/ProceduralEngine.js");
const { Measure } = await import("../../src/kernel/data/Measure.js");
const { Worlds } = await import("../../src/kernel/worlds/Worlds.js");
const { MAP_TYPES, SKY_LIMITS, WorldRecord } = await import("../../src/kernel/worlds/WorldRecord.js");

/** P0JBVA's frame as the islands read it. */
function p0Frame() {
    const { mapData } = loadP0Surface();
    const frame = Frame.of({ mapWidth: mapData.mapWidth, mapHeight: mapData.mapHeight, world: null });
    return { width: frame.width, height: frame.height, kmPerPx: frame.kmPerPx };
}

/** A stand-in studio over P0JBVA's frame and digest, with its Aerial map's holder. */
async function studio() {
    const { mapData } = loadP0Surface();
    const surface = await loadP0Digest();
    const uiState = { latTop: mapData.params?.latTop, latBottom: mapData.params?.latBottom, mapSeed: mapData.seed, seaLevel: 0.4, coastlineFracture: 0.5, world: null, cultures: [] };
    const app = { mapWidth: mapData.mapWidth, mapHeight: mapData.mapHeight, uiState, worldState: uiState, surfaceMade: true, geology: { surface, ready: async () => {} }, told: 0, aerialChanged() { this.told++; } };
    app.aerial = new AerialMaps(app);
    return app;
}

test("the same islands each time, another seed differs; Island spacing and Island size do what they say; the settings are three", () => {
    const frame = p0Frame();
    const a = Islands.build({ frame, seed: "P0JBVA-sky" });
    assert.deepEqual(Islands.build({ frame, seed: "P0JBVA-sky" }), a);
    assert.notDeepEqual(Islands.build({ frame, seed: "other" }), a);
    assert.equal(new Set(a.map((island) => island.id)).size, a.length, "each id once");
    assert.deepEqual(Object.keys(ISLAND_DEFAULTS), ["spacingKm", "sizeKm", "warmth"]);
    const islands = (settings) => Islands.build({ frame, seed: "P0JBVA-sky", settings }).filter((island) => island.kind === "island");
    assert.ok(islands({ spacingKm: 200 }).length > islands({ spacingKm: 300 }).length * 1.8, "closer spacing, more islands");
    const area = (settings) => islands(settings).reduce((sum, island) => sum + island.radiusKm ** 2, 0);
    assert.ok(area({ sizeKm: 35 }) > area({ sizeKm: 20 }) * 2, "larger islands");
    // Two to five satellites an island, each smaller than it, out beyond its shore
    for (const island of a.filter((each) => each.kind === "island")) {
        const satellites = a.filter((each) => each.kind === "satellite" && each.island === island.id);
        assert.ok(satellites.length <= 5);
        for (const satellite of satellites) assert.ok(satellite.radiusKm < island.radiusKm && satellite.radiusKm <= 12);
    }
});

test("a regional world's own sky (one with no parent left): the root world's sites that lie on its crop, finer", () => {
    const root = p0Frame();
    const zoom = 4;
    const [originX, originY] = [600, 400];
    const crop = { width: 1600, height: 1200, kmPerPx: root.kmPerPx / zoom, zoom, originX, originY };
    const settings = { spacingKm: 120, sizeKm: 20 };
    const hearts = (frame) => Islands.build({ frame, seed: "P0JBVA-sky", settings }).filter((island) => island.kind === "island");
    const there = hearts(root).filter((island) => island.x >= originX && island.x < originX + 400 && island.y >= originY && island.y < originY + 300);
    const own = hearts(crop);
    assert.ok(there.length > 0);
    assert.deepEqual(own.map((island) => island.id), there.map((island) => island.id));
    for (const [k, island] of own.entries()) assert.ok(Math.abs(island.x - (there[k].x - originX) * zoom) < 1e-6 && Math.abs(island.y - (there[k].y - originY) * zoom) < 1e-6);
});

test("an Aerial map is refused on a held regional world, and offered on one with no parent left", async () => {
    const app = await studio();
    app.uiState.world = { zoom: 2, originX: 100, originY: 550, rootW: 5000, rootH: 5000 };
    app.world = { held: true, parentWorldId: "parent" };
    assert.equal(app.aerial.addRefusal(), "regional");
    app.world = { held: false, parentWorldId: null };
    assert.equal(app.aerial.addRefusal(), null);
});

test("a new Aerial map's Island spacing and Island size follow the world's size: 450 km and 60 km on P0JBVA's (Ken, 4a's checkpoint)", () => {
    const frame = p0Frame();
    const p0 = Islands.defaultsFor(frame);
    assert.deepEqual(p0, { ...ISLAND_DEFAULTS, spacingKm: 450, sizeKm: 60 });
    // Twice the km across: twice the size and spacing, so they look the same against the map
    const twice = Islands.defaultsFor({ ...frame, kmPerPx: frame.kmPerPx * 2 });
    assert.equal(twice.sizeKm, 120);
    assert.equal(twice.spacingKm, 900);
    // Within the settings' limits, and the plain defaults with no frame
    assert.equal(Islands.defaultsFor({ ...frame, kmPerPx: 0.001 }).sizeKm, 2);
    assert.deepEqual(Islands.defaultsFor(null), { ...ISLAND_DEFAULTS });
});

test("a world's own latitudes give its scale to its islands, their settings and its links", { skip: SURFACE_SKIP }, async () => {
    const app = await studio();
    Object.assign(app.uiState, { latTop: 50, latBottom: 35 });
    const { WorldLinks } = await import("../../src/studios/world/app/WorldLinks.js");
    // An eighth of P0JBVA's 120° from top to bottom
    const kmPerPx = p0Frame().kmPerPx / 8;
    assert.ok(Math.abs(Frame.ofStudio(app).kmPerPx - kmPerPx) < 1e-9);
    assert.ok(Math.abs(WorldLinks.frame(app).kmPerPx - kmPerPx) < 1e-9);
    const map = await app.aerial.add();
    const { spacingKm, sizeKm } = Islands.defaultsFor({ ...p0Frame(), kmPerPx });
    assert.deepEqual([map.file.settings.spacingKm, map.file.settings.sizeKm], [spacingKm, sizeKm]);
    const made = map.document.landMasks.filter((mask) => !/satellite/.test(mask.id)).length;
    const wanted = Islands.build({ frame: Frame.ofStudio(app), seed: map.file.seed, settings: map.file.settings });
    assert.equal(map.document.landMasks.length, wanted.length, `${made} islands at the world's own scale`);
});

test("Map setup's sliders return to the world's own defaults in km, as they are stored, whatever the world's unit", { skip: SURFACE_SKIP }, async () => {
    const { AerialStudio } = await import("../../src/studios/world/app/AerialStudio.js");
    for (const unit of [{}, { mapUnit: "leagues", mapUnitKm: 4.8 }]) {
        const app = await studio();
        Object.assign(app.uiState, unit);
        app.aerialShown = await app.aerial.add();
        const resets = Object.fromEntries(AerialStudio.context(app).settings.map((row) => [row.key, row.resetTo]));
        assert.deepEqual(resets, { spacingKm: "450", sizeKm: "60" }, unit.mapUnit ?? "km");
    }
});

test("islands are placed over land and sea alike", { skip: SURFACE_SKIP }, async () => {
    const frame = p0Frame();
    const digest = Digest.unpack((await loadP0Digest()).record);
    let land = 0;
    for (let s = 0; s < digest.flags.length; s++) if (digest.flags[s] & 1) land++;
    const sky = Islands.build({ frame, seed: "P0JBVA-sky", settings: { spacingKm: 120 } }).filter((island) => island.kind === "island");
    const overLand = sky.filter((island) => Digest.sample(digest, island.x, island.y)?.land).length;
    const share = land / digest.flags.length;
    assert.ok(Math.abs(overLand / sky.length - share) < 0.1, `over land ${((overLand / sky.length) * 100).toFixed(0)}% against ${(share * 100).toFixed(0)}% land`);
});

test("Random map and Random mask's islands (Layers 4c): added, never on land already; one island in open sky about Island size; a bite over an island", () => {
    const frame = p0Frame();
    const toMask = (record) => ({ id: record.id, operation: "add", points: record.points });
    const there = Islands.build({ frame, seed: "P0JBVA-sky" });
    const masks = there.map(toMask);
    const landOf = (x, y) => masks.some((mask) => Islands.inside(mask.points, x, y));
    // Random map: build's scatter less every island whose heart is on land, with its islets
    const scatter = Islands.scatter({ frame, seed: "more", masks });
    assert.deepEqual(Islands.scatter({ frame, seed: "more", masks }), scatter, "the same for the same draw");
    assert.ok(scatter.length > 0, "room for more");
    for (const record of scatter) {
        if (record.kind === "island") assert.ok(!landOf(record.x, record.y), `${record.id}'s heart in open sky`);
        else assert.ok(scatter.some((island) => island.id === record.island), "an islet only with its island");
    }
    assert.ok(scatter.length < Islands.build({ frame, seed: "more" }).length, "those on land left out");
    assert.equal(Islands.scatter({ frame, seed: "more", masks: [] }).length, Islands.build({ frame, seed: "more" }).length, "with no land, all of them");
    // Random mask with Land: one island, wholly on the map, heart and rim off land, about Island size
    const sizes = [];
    for (let n = 0; n < 12; n++) {
        const one = Islands.one({ frame, seed: `one${n}`, settings: { sizeKm: 60 }, masks });
        assert.ok(one && one.kind === "island" && one.points.length >= 6);
        assert.ok(!landOf(one.x, one.y), "its heart in open sky");
        assert.ok(one.points.every((point) => point.x >= -1 && point.y >= -1 && point.x <= frame.width + 1 && point.y <= frame.height + 1), "wholly on the map");
        sizes.push(one.radiusKm);
    }
    const mean = sizes.reduce((sum, size) => sum + size, 0) / sizes.length;
    assert.ok(mean > 30 && mean < 120, `about Island size (${mean.toFixed(0)} km)`);
    // No room: the whole map land
    const all = [{ id: "all", operation: "add", points: [{ x: -1, y: -1 }, { x: frame.width + 1, y: -1 }, { x: frame.width + 1, y: frame.height + 1 }, { x: -1, y: frame.height + 1 }] }];
    assert.equal(Islands.one({ frame, seed: "full", masks: all }), null);
    assert.equal(Islands.scatter({ frame, seed: "full", masks: all }).length, 0);
    // Random mask with Sky or Coast only: a bite centred inside an island, none with no island
    const bite = Islands.bite({ seed: "bite", masks });
    assert.ok(bite.length >= 6);
    const centre = Islands.heartOf(bite);
    assert.ok(landOf(centre.x, centre.y), "over an island");
    assert.equal(Islands.bite({ seed: "bite", masks: [] }), null);
    assert.equal(Islands.bite({ seed: "bite", masks: [{ id: "hole", operation: "subtract", points: all[0].points }] }), null, "a Sky mask is no island");
});

test("added with its band above the surface's highest ground, its islands land masks, an anchor under each island; one a world", { skip: SURFACE_SKIP }, async () => {
    const app = await studio();
    const holder = app.aerial;
    const band = holder.nextBand();
    const digest = Digest.unpack(app.geology.surface.record);
    const peakKm = digest.peakM.reduce((most, value) => Math.max(most, value), 0) / 1000;
    assert.ok(band.base > peakKm && band.base <= SKY_LIMITS.MAX_BASE_KM && band.top > band.base, `the band ${band.base} to ${band.top} km over ground ${peakKm.toFixed(2)} km`);
    const map = await holder.add({ band });
    assert.ok(map && map.exists && map.changed && !map.stale);
    assert.equal(map.id, MAP_TYPES.AERIAL, "its id its type before its first save");
    assert.equal(map.file.seed, `${loadP0Surface().mapData.seed}-sky`);
    assert.equal(map.own.generationEngine, "guided", "islands are drawn as a Guided map's land masks");
    assert.equal(map.own.cloudSea, true);
    assert.equal(map.own.mapSeed, map.file.seed);
    const islands = map.file.islands.filter((row) => row.kind === "island");
    assert.ok(islands.length > 0 && map.masks.length === map.file.islands.length);
    assert.deepEqual(map.summary, { islands: islands.length, satellites: map.masks.length - islands.length, drawn: 0, edited: 0 });
    assert.ok(map.masks.every((mask) => mask.operation === "add" && mask.points.length >= 6 && mask.name));
    // An anchor under each island (not its satellites), on its own land
    const anchors = map.anchors;
    assert.equal(anchors.length, islands.length);
    for (const anchor of anchors) assert.ok(Islands.inside(map.masks.find((mask) => mask.id === anchor.island).points, anchor.x, anchor.y), `${anchor.island}'s anchor on its land`);
    assert.equal(map.islandAt(anchors[0].x, anchors[0].y)?.id, anchors[0].island);
    assert.equal(map.islandAt(-10, -10), null, "open sky");
    // One a world
    assert.equal(holder.addRefusal(), "exists");
    assert.equal(await holder.add({ band }), null);
    // Out of date once the surface's digest moves on
    app.geology.surface = { ...app.geology.surface, hash: "another" };
    assert.ok(map.stale);
});

test("Remake islands… keeps the reader's islands, an edited one and one drawn, and a deleted one stays deleted; one snapshot puts it back", { skip: SURFACE_SKIP }, async () => {
    const app = await studio();
    const map = await app.aerial.add({});
    const [edited, deleted] = map.masks.filter((mask) => map.file.islands.find((row) => row.id === mask.id)?.kind === "island");
    edited.points = edited.points.map((point) => ({ x: point.x + 3, y: point.y }));
    map.document.landMasks = map.masks.filter((mask) => mask.id !== deleted.id);
    const drawn = { id: "hand1", name: "Mine", operation: "add", points: [{ x: 5, y: 5 }, { x: 40, y: 5 }, { x: 40, y: 40 }, { x: 5, y: 40 }] };
    map.document.landMasks.push(drawn);
    assert.deepEqual({ drawn: map.summary.drawn, edited: map.summary.edited }, { drawn: 1, edited: 1 });
    const before = map.masks.length;
    const done = map.remake({ seed: "another sky" });
    assert.ok(done?.before);
    assert.ok(map.masks.find((mask) => mask.id === edited.id), "the edited island kept");
    assert.ok(map.masks.find((mask) => mask.id === "hand1"), "the drawn island kept");
    assert.ok(!map.masks.find((mask) => mask.id === deleted.id), "the deleted island stays deleted");
    assert.ok(map.report.kept >= 2);
    assert.equal(map.file.seed, "another sky");
    // The anchors follow the islands as they are now: the edited island keeps its anchor, the drawn one has none
    assert.ok(map.anchors.some((anchor) => anchor.island === edited.id));
    assert.ok(!map.anchors.some((anchor) => anchor.island === "hand1"));
    map.restore(done.before);
    assert.equal(map.masks.length, before);
    assert.notEqual(map.file.seed, "another sky");
});

test("saved with the world and read back the same; left out when its file can't be read; removed for the next save", { skip: SURFACE_SKIP }, async () => {
    const app = await studio();
    const map = await app.aerial.add({ name: "The high isles" });
    const entry = await map.saveEntry({ asNew: false });
    assert.deepEqual(Object.keys(entry.card).sort(), ["madeFrom", "name", "sky"]);
    const surface = { id: null, type: "surface", title: "Surface map", data: { mapWidth: 10, mapHeight: 10, mapPins: [] }, changed: true };
    const saved = await Worlds.save({ world: null, name: "Skyhold", settings: {}, maps: [surface, { ...entry, title: "The high isles", page: { name: "x", html: "" } }] });
    const card = saved.world.maps.find((each) => each.type === MAP_TYPES.AERIAL);
    assert.deepEqual(WorldRecord.skyBand(card.sky), map.band);
    map.saved(card.id);
    assert.equal(map.id, card.id);
    // Read back the same
    const again = await studio();
    await again.aerial.open(saved.world);
    await again.aerial.ready();
    const read = again.aerial.made;
    assert.ok(read, "read back");
    assert.deepEqual(read.fileNow(), map.fileNow());
    assert.equal(read.changed, false);
    // Left out (a newer version saved it): kept as it is, never read
    await platform.store.saveMapData("Skyhold: The high isles", { version: 99 }, card.id, {});
    const newer = await studio();
    await newer.aerial.open(saved.world);
    await newer.aerial.ready();
    assert.equal(newer.aerial.made, null);
    assert.equal(newer.aerial.leftOut.mapId, card.id);
    assert.equal(newer.aerial.addRefusal(), "exists", "no second one while it is left out");
    assert.ok(notices.some((text) => text.startsWith("FILRODENSWMB.UI.AerialLeftOutNotify")));
    // Removed: gone now, its saved id named for the next save
    assert.ok(newer.aerial.remove(card.id));
    assert.deepEqual(newer.aerial.removed, [card.id]);
    newer.aerial.saved();
    assert.deepEqual(newer.aerial.removed, []);
});

test("a file is read safely: an absent field its default, a newer one refused", () => {
    const file = AerialFile.create({ name: "", seed: "s", band: { base: 4, top: 7 }, own: { mapSeed: "s" } });
    assert.ok(AerialFile.check(AerialFile.write(file)).file);
    // Its band is what it is (as an Underground map's): one without it can't be read; every other field absent is its default
    assert.equal(AerialFile.check({ version: 1 }).refused, "unreadable");
    const bare = AerialFile.read({ version: 1, band: { base: 4, top: 7 } });
    assert.ok(bare, "a bare file read with its defaults");
    assert.deepEqual(bare.settings, AerialFile.settings({}));
    assert.deepEqual([bare.masks, bare.islands, bare.name], [[], [], ""]);
    assert.equal(AerialFile.check({ version: 99 }).refused, "newer");
    assert.equal(AerialFile.check("nonsense").file ?? null, null);
});

test("the climate beneath: warmer than below by Warmth on low ground, cooled by the island's own height, never by its band", { skip: SURFACE_SKIP }, async () => {
    const app = await studio();
    const map = await app.aerial.add({ band: { base: 4, top: 7 } });
    const base = map.own.climateBase;
    assert.ok(base && base.values instanceof Uint8Array);
    assert.equal(base.warmth, ISLAND_DEFAULTS.warmth);
    // The base is the surface's temperature below each island
    const digest = Digest.unpack(app.geology.surface.record);
    for (const anchor of map.anchors) assert.ok(Math.abs(ProceduralEngine.baseTemperatureAt(base, anchor.x, anchor.y) - Digest.sample(digest, anchor.x, anchor.y).temperature) <= 3 / 255, `${anchor.island}: the surface's below`);
    // A pixel's temperature over the base (one pixel wide, its row the anchor's)
    const at = map.anchors[0];
    const y = Math.round(at.y);
    const x = Math.round(at.x);
    const temperatureAt = (elevation, climateBase = base) => ProceduralEngine.prototype.getTemperatureAt.call(null, { base: climateBase, seaLevel: 0.4, altCooling: 0.6, width: x + 1, rowOffset: y }, Object.assign(new Float32Array(x + 1), { [x]: elevation }), x, y);
    const below = ProceduralEngine.baseTemperatureAt(base, x, y);
    assert.ok(Math.abs(temperatureAt(0.4) - Math.min(1, below + base.warmth)) < 1e-6, "its low ground: the surface's below plus Warmth");
    assert.ok(temperatureAt(0.9) < temperatureAt(0.4), "cooled by its own height");
    map.setWarmth(0.3);
    assert.equal(map.own.climateBase.warmth, 0.3);
    map.setBand({ base: 20, top: 25 });
    assert.equal(map.own.climateBase.warmth, 0.3, "the band changes how heights read, never the climate");
    assert.deepEqual(map.own.climateBase.values, base.values);
});

test("a height on the Aerial map reads as two figures through one Measure call, both in the world's unit: above the band's base, then above sea level", () => {
    const unit = { name: "km", km: 1, small: { name: "m", km: 0.001 } };
    const words = Measure.skyHeight(unit, { base: 4, top: 7 }, 200);
    assert.match(words, /^FILRODENSWMB\.UI\.MeasureSkyHeight:/);
    const values = JSON.parse(words.slice(words.indexOf(":") + 1));
    assert.match(values.high, /"value":"?0\.2"?,"unit":"km"/, "0.2 km high, in the world's unit");
    assert.match(values.above, /"value":"?4\.2"?,"unit":"km"/);
    assert.equal(Measure.skyHeight(unit, null, 200), "");
});

test("the settings split: a map's own settings are saved settings; its view reads and writes its own and passes the world's through", () => {
    const saved = new Set(MapSerializer.SAVED_SETTINGS);
    const ownOnly = ["springsBaked", "cloudSea", "climateBase"];
    for (const key of MapSettings.OWN) if (!ownOnly.includes(key)) assert.ok(saved.has(key), `${key} is a saved setting`);
    // The world's: cultures, biomes, styles, climate, unit and grid
    for (const key of ["cultures", "customBiomes", "customPinStyles", "globalTemp", "altCooling", "mapUnit", "gridType", "latTop"]) assert.ok(!MapSettings.isOwn(key), `${key} is the world's`);
    const world = { mapSeed: "surface", seaLevel: 0.4, cultures: ["a"], globalTemp: 0.5 };
    const own = MapSettings.ownFrom(world, { mapSeed: "sky", cultures: ["ignored"] });
    assert.deepEqual(own, { mapSeed: "sky", seaLevel: 0.4 }, "own keys only");
    const view = MapSettings.view(own, () => world);
    assert.equal(view.mapSeed, "sky");
    assert.deepEqual(view.cultures, ["a"]);
    view.seaLevel = 0.3;
    view.globalTemp = 0.6;
    assert.deepEqual([world.seaLevel, own.seaLevel, world.globalTemp], [0.4, 0.3, 0.6], "its own written to it, the world's to the world");
    assert.deepEqual(Object.keys(view).sort(), ["cultures", "globalTemp", "mapSeed", "seaLevel"]);
    assert.equal(AerialMap.ownFor(world, "x").oceanRidges, 0);
});

test("its own settings survive Foundry's store (Ken's 4b tests): written nested, read flat or nested, and a key lost read from the world", () => {
    const own = { mapSeed: "s-sky", seaLevel: 0.35, "noise.offsetX": 3, "noise.offsetY": 4, "noise.elevation.scale": 500, "noise.elevation.octaves": 8, "noise.elevation.stretch": 1.75, cloudSea: true };
    const written = AerialFile.write({ ...AerialFile.create({ seed: "s-sky", band: { base: 4, top: 7 }, own }), madeAt: "2026-12-18T00:00:00.000Z" });
    assert.ok(!Object.keys(written.own).some((key) => key.includes(".")), "no key with a dot in the file");
    assert.deepEqual(written.own.noise, { offsetX: 3, offsetY: 4, elevation: { scale: 500, octaves: 8, stretch: 1.75 } });
    // Foundry's update expands a key with dots into nested objects: a file written flat (before the fix) or nested reads the same
    const expand = (object) => {
        const out = {};
        for (const [key, value] of Object.entries(object)) {
            const parts = key.split(".");
            let at = out;
            for (const part of parts.slice(0, -1)) at = at[part] ??= {};
            at[parts.at(-1)] = value;
        }
        return out;
    };
    assert.deepEqual(AerialFile.read(written).own, AerialFile.own(own));
    assert.deepEqual(AerialFile.own(expand(own)), AerialFile.own(own));
    // A map saved in Foundry before the fix lost them: its settings view reads the world's, in reads and in a copy
    const world = { seaLevel: 0.4, "noise.offsetX": 0, "noise.elevation.scale": 400, latTop: 60 };
    const view = MapSettings.view({ seaLevel: 0.35 }, () => world);
    assert.equal(view["noise.elevation.scale"], 400);
    assert.equal(view.seaLevel, 0.35);
    assert.deepEqual({ ...view }, { "noise.offsetX": 0, "noise.elevation.scale": 400, latTop: 60, seaLevel: 0.35 });
});

test("its climate through a world file (Ken's 4b tests): written as text, and one exported as an object of numbers still read", () => {
    const climate = { columns: 2, rows: 1, block: 8, values: Uint8Array.from([7, 250]) };
    const file = AerialFile.write({ ...AerialFile.create({ seed: "s-sky", band: { base: 4, top: 7 } }), climate });
    assert.equal(typeof file.climate.values, "string");
    assert.deepEqual([...AerialFile.read(JSON.parse(JSON.stringify(file))).climate.values], [7, 250]);
    const exported = JSON.parse(JSON.stringify({ ...file, climate }));
    assert.deepEqual(exported.climate.values, { 0: 7, 1: 250 });
    assert.deepEqual([...AerialFile.read(exported).climate.values], [7, 250]);
    assert.equal(AerialFile.climate({ ...climate, values: { 0: 7, 1: 300 } }), null, "not bytes");
});
