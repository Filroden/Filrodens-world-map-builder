// The hold on FA4b's layer map base (§6 Part D of its plan; MapKinds, decision 64's comparable
// layers): a pretend layer map type ("test"), its file on LayerFile, registered beside the World
// studio's own, is saved, saved as (left out, carried untouched), written to a world file and a
// backup and read back, undone and redone, and given its page and its entry's name, with no change
// outside its registration; since FA4c, given its overview card, its Map setup's status and Refresh
// from surface…, and painted with the shared painting pieces (PaintSession, PaintPointer); since
// FA4d, read by the information bar and Inspect, given its own Cartography (its scale bar, border
// and decorations, kept by its kind, with an undo step of its own) and its export's What; and the
// code those go through names no map type,
// but for the reasons listed here, each at its line.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { installPlatform, platform } from "../../src/platform/index.js";
import { createWebStore, MemoryRecords } from "../../src/platform/web/store.js";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
let next = 0;
const newId = () => `id${String(++next).padStart(14, "0")}`;
installPlatform({
    i18n: { localize: (key) => key, format: (key, values) => (key === "FILRODENSWMB.UI.MapEntryName" ? `${values.world}: ${values.map}` : key), lang: "en" },
    templates: { render: async (_path, context) => JSON.stringify(context) },
    utils: { ...platform.utils, randomID: newId },
    store: createWebStore(new MemoryRecords(), { newId }),
});

const { defineStudio } = await import("../../src/shell/StudioRegistry.js");
const { JournalPage } = await import("../../src/shell/JournalPage.js");
const { MapKinds, MAP_KINDS } = await import("../../src/studios/world/app/MapKinds.js");
const { MapPages } = await import("../../src/studios/world/app/MapPages.js");
const { LayerFile } = await import("../../src/studios/world/layers/LayerFile.js");
const { LayerHistory } = await import("../../src/studios/world/layers/LayerHistory.js");
const { WorldFile } = await import("../../src/studios/world/data/WorldFile.js");
const { Backup } = await import("../../src/studios/world/data/Backup.js");
const { Worlds } = await import("../../src/kernel/worlds/Worlds.js");
const { WorldOverview } = await import("../../src/studios/world/app/WorldOverview.js");
const { LayerRefresh } = await import("../../src/studios/world/layers/LayerRefresh.js");
const { PaintSession } = await import("../../src/studios/world/tools/PaintSession.js");
const { PaintPointer } = await import("../../src/studios/world/tools/PaintPointer.js");
const { MapReadout } = await import("../../src/studios/world/app/MapReadout.js");
const { MapSettings } = await import("../../src/studios/world/app/MapSettings.js");
const { MapCartography, LayerCartography } = await import("../../src/studios/world/app/MapCartography.js");

const TEST_VERSION = 1;

/** The pretend map's file: the header every layer map's has, and its marks. */
const TestFile = Object.freeze({
    create: ({ madeFrom = null, seed = "s", madeAt = null } = {}) => ({ version: TEST_VERSION, ...LayerFile.header({ madeFrom, madeAt, seed }), strokes: [], marks: [] }),
    check(raw) {
        const refused = LayerFile.refusal(raw, TEST_VERSION);
        return refused ?? { file: TestFile.read(raw) };
    },
    read(raw) {
        if (LayerFile.refusal(raw, TEST_VERSION)) return null;
        return { version: TEST_VERSION, ...LayerFile.header(raw), strokes: [], marks: Array.isArray(raw.marks) ? raw.marks.filter((mark) => Number.isFinite(mark?.x) && Number.isFinite(mark?.y)).map(({ x, y }) => ({ x, y })) : [] };
    },
    write: (file) => ({ version: TEST_VERSION, ...LayerFile.header(file), strokes: file.strokes ?? [], marks: file.marks ?? [] }),
});

/** A pretend map in the open world: its file, its saved id and its own undo steps. */
const testMap = (file = TestFile.create()) => ({
    id: "test-open",
    savedId: null,
    file,
    history: [],
    redo: [],
    setStrokes(strokes) {
        this.file = { ...this.file, strokes };
    },
});

/** The pretend kind: every member a layer map kind registers (MapKinds), none of the World studio's code touched. */
const TEST_KIND = Object.freeze({
    type: "test",
    layer: true,
    icon: "science",
    title: () => "Test map",
    lede: () => "A pretend map.",
    maps: (app) => (app.test ? [app.test.leftOut ? { id: app.test.id, savedId: app.test.savedId, leftOut: app.test.leftOut } : { id: app.test.id, savedId: app.test.savedId, map: app.test }] : []),
    file: TestFile,
    ready: async () => {},
    async save(app, { asNew }) {
        const map = app.test;
        if (!map || map.leftOut) return [];
        return [{ id: map.id, map, entry: { id: asNew ? null : map.savedId, type: "test", data: TestFile.write(map.file), changed: true, card: {}, blobs: [] }, saved: (savedId) => (map.savedId = savedId) }];
    },
    removed: () => [],
    history: Object.freeze({ owner: (app) => app.test ?? null, ledger: "testmarks", cancel: () => {}, after: () => {} }),
    cut: Object.freeze({
        taken: (map, plan) => map.file.marks.filter((mark) => mark.x >= plan.cropBox.x && mark.x < plan.cropBox.x + plan.cropBox.width),
        print: (app, plan) => (app.test ? TEST_KIND.cut.taken(app.test, plan) : []).length ? TEST_KIND.cut.taken(app.test, plan) : null,
        entries: async (app, plan) => [{ id: null, type: "test", title: TEST_KIND.title(), data: TestFile.write({ ...app.test.file, marks: TEST_KIND.cut.taken(app.test, plan) }), changed: true, card: {}, blobs: [], page: await MapPages.bare(TEST_KIND.title(), TEST_KIND.lede()) }],
    }),
    transfer: Object.freeze({
        key: "test",
        async gather(world) {
            const gathered = [];
            for (const card of (world.maps ?? []).filter((map) => map.type === "test")) {
                const raw = await platform.store.loadMapData(card.id);
                const file = TestFile.read(raw);
                gathered.push(file ? { file: TestFile.write(file), blobs: [] } : { file: raw, card: LayerFile.card(card), carried: true, blobs: [] });
            }
            return gathered;
        },
        part: () => "test",
        toBackup: (entries) => entries.map((entry) => LayerFile.pack(entry)),
        fromBackup: (content) => (Array.isArray(content) ? content.map((each) => LayerFile.unpack(each)) : []),
        async attach(worldId, entries, { page = null } = {}) {
            const world = await Worlds.get(worldId);
            const maps = [];
            for (const entry of entries) {
                const carried = entry.carried ? LayerFile.carried(entry) : null;
                const file = carried ? carried.file : TestFile.read(entry.file);
                if (!file) continue;
                maps.push({ id: null, type: "test", title: TEST_KIND.title(), data: carried ? file : TestFile.write(file), changed: true, card: carried?.card ?? {}, page: (await page?.(TEST_KIND.title())) ?? null });
            }
            return !!(await Worlds.save({ world, name: world.name, settings: world.settings, settingsChanged: false, maps }));
        },
    }),
    thumbnail: () => "data:image/webp;base64,VEVTVA==",
    // Its card's own lines (FA4c): the rest is every card's (WorldOverview.card)
    card: (_app, entry) => ({ go: "showTest", meta: entry.leftOut ? "Can't be opened" : "Made from the surface" }),
    made: (_app, map) => [MapPages.row("Seed", map.file.seed)],
    holds: (_app, map) => [MapPages.row("Marks", String(map.file.marks.length), { card: true })],
    unsaved: () => false,
    setup: (app) => ({ status: MapPages.setup(app, TEST_KIND, app.test, { ok: true }) }),
    // Refresh from surface… (LayerRefresh): its marks made again, one step on its own history
    refresh: Object.freeze({
        find: (app) => (app.test && !app.test.leftOut ? app.test : null),
        can: (map) => !!map.stale,
        line: "Refresh line",
        working: "Refreshing",
        undo: "Undo refresh",
        keeps: () => ["Kept"],
        run: (_app, map) => {
            const before = map.file;
            map.file = { ...map.file, marks: [{ x: 0, y: 0 }] };
            map.stale = false;
            return { before };
        },
        after: (app) => (app.refreshed = (app.refreshed ?? 0) + 1),
    }),
    page: (_app, map) => ({ name: "Test map", title: "Test map", lede: "A pretend map.", sections: [JournalPage.table("Holds", [["Marks", String(map.file.marks.length)]])] }),
    // What Show draws of it (FA4d): its marks, and the surface beneath at half strength
    view: Object.freeze({ defaults: Object.freeze({ marks: true, surface: true, opacity: 0.5 }), parts: Object.freeze(["marks"]), of: (app) => app.test?.view ?? null }),
    // The information bar (FA4d): the marks within a pixel of the pointer
    readout: Object.freeze({
        rows: [{ key: "test-marks", label: "Marks here" }],
        at: (app, x, y) => ({ "test-marks": String(app.test.file.marks.filter((mark) => Math.abs(mark.x - x) <= 1 && Math.abs(mark.y - y) <= 1).length) }),
    }),
    // Its own Cartography (FA4d): its settings and decorations kept by the map, as the Geology map's are
    cartography: Object.freeze({
        settings: (app) => app.test?.cartography.settings,
        decorations: (app) => app.test ?? null,
        changed: (app) => (app.test.changed = true),
    }),
    // Its export (FA4d): the setting remembering its What, and its Report's hint
    export: Object.freeze({ what: "exportWhatTest", sheetHint: "FILRODENSWMB.UI.ExportSheetHintMap" }),
    // Its pins' settlement maps (L-under b): its own source and a pin's place for the engine
    settlements: Object.freeze({
        source: (_app, entry) => ({ mapSeed: "TEST", madeFrom: entry.id, places: (entry.document.mapPins ?? []).map((pin) => ({ id: pin.id, kind: "town", name: pin.name, population: 900 })) }),
        pin: (_app, _entry, pinId) => ({ id: pinId, biome: null }),
    }),
});

const KINDS = { ...MAP_KINDS, test: TEST_KIND };
MapKinds.use(KINDS);
Worlds.titleOf = (card) => MapKinds.titleOf(card);
after(() => {
    MapKinds.use(null);
    Worlds.titleOf = null;
});

const surface = () => ({ id: null, type: "surface", title: "Surface map", data: { mapWidth: 10, mapHeight: 10, mapPins: [] }, changed: true });
const entryName = async (id) => (await platform.store.listMaps()).find((map) => map.id === id)?.name;

test("registered beside the World studio's kinds, it is checked as they are and read after them", () => {
    assert.doesNotThrow(() => defineStudio({ id: "hold", label: "l", mapTypes: ["surface", "geology", "underground", "aerial", "test"], stages: [{ id: "shape", label: "s" }], tools: [], maps: KINDS }));
    assert.deepEqual(MapKinds.layers().map((kind) => kind.type), ["geology", "underground", "aerial", "test"]);
    assert.equal(MapKinds.byLedger("testmarks"), TEST_KIND);
    assert.equal(MapKinds.titleOf({ type: "test" }), "Test map");
});

test("saved through its kind, its entry named for its world, its page its kind's; Save as carries it left out untouched", async () => {
    const app = { test: testMap({ ...TestFile.create(), marks: [{ x: 1, y: 2 }] }) };
    const [layer] = await TEST_KIND.save(app, { asNew: false });
    layer.entry.title = TEST_KIND.title(app, layer.map);
    layer.entry.page = await MapPages.of(app, TEST_KIND, layer.map);
    const saved = await Worlds.save({ world: null, name: "Holdfast", settings: {}, maps: [surface(), layer.entry] });
    layer.saved(saved.maps[1].id);
    assert.deepEqual(saved.world.maps.map((map) => map.type), ["surface", "test"]);
    assert.equal(await entryName(app.test.savedId), "Holdfast: Test map");
    assert.deepEqual(await platform.store.loadMapData(app.test.savedId), { version: 1, madeFrom: null, madeAt: null, seed: "s", strokes: [], marks: [{ x: 1, y: 2 }] });
    // Left out (saved by a newer version): Save as copies it as the store holds it, never read
    const newer = { version: 99, marks: "unreadable here" };
    await platform.store.saveMapData("Holdfast: Test map", newer, app.test.savedId, {});
    app.test.leftOut = { reason: "newer", version: 99 };
    const carried = MapKinds.layers().flatMap((kind) => kind.maps(app).filter((map) => map.leftOut && map.savedId).map((map) => ({ id: map.savedId, type: kind.type, carry: true })));
    const copy = await Worlds.save({ world: saved.world, name: "Holdfast (copy)", settings: {}, maps: [surface(), ...carried], asNew: true });
    const copied = copy.world.maps.find((map) => map.type === "test");
    assert.notEqual(copied.id, app.test.savedId);
    assert.deepEqual(await platform.store.loadMapData(copied.id), newer, "untouched");
    assert.equal(await entryName(copied.id), "Holdfast (copy): Test map");
});

test("written to a world file and a backup and read back, a left-out one carried as it came", async () => {
    const made = await Worlds.save({ world: null, name: "Travelling", settings: {}, maps: [surface(), { id: null, type: "test", title: "Test map", data: TestFile.write({ ...TestFile.create(), marks: [{ x: 3, y: 4 }] }), changed: true }, { id: null, type: "test", title: "Test map", data: { version: 99 }, changed: true }, { id: null, type: "test", title: "Test map", data: "damaged", changed: true }] });
    const gathered = await TEST_KIND.transfer.gather(made.world);
    // One newer, one unreadable (any value, a string here): both carried
    assert.deepEqual(gathered.map((entry) => !!entry.carried), [false, true, true]);
    // A world file
    const layers = gathered.map((entry, index) => ({ type: TEST_KIND.transfer.key, part: `${TEST_KIND.transfer.part(entry, index)}-${index}`, ...entry }));
    const written = JSON.parse(JSON.stringify(WorldFile.write({ name: "Travelling", mapId: made.maps[0].id, file: { mapWidth: 10, mapHeight: 10 }, layers, version: "5.0.0" })));
    const read = WorldFile.read(written);
    const arrived = read.layers.get("test");
    assert.equal(arrived.length, 3);
    const there = await Worlds.save({ world: null, name: "Arrived", settings: {}, maps: [surface()] });
    assert.ok(await TEST_KIND.transfer.attach(there.world.id, arrived, { page: (title) => MapPages.bare(title, TEST_KIND.lede()) }));
    const record = await Worlds.get(there.world.id);
    const kept = record.maps.filter((map) => map.type === "test");
    assert.deepEqual(await Promise.all(kept.map((map) => platform.store.loadMapData(map.id))), [{ version: 1, madeFrom: null, madeAt: null, seed: "s", strokes: [], marks: [{ x: 3, y: 4 }] }, { version: 99 }, "damaged"]);
    assert.deepEqual(await Promise.all(kept.map((map) => entryName(map.id))), ["Arrived: Test map", "Arrived: Test map", "Arrived: Test map"]);
    // A backup: its own folder, by its key
    const bytes = Backup.pack({ maps: [], assets: new Map(), layers: new Map([[TEST_KIND.transfer.key, new Map([[made.world.id, TEST_KIND.transfer.toBackup(gathered)]])]]), app: "web", version: "5.0.0" });
    const backup = Backup.read(bytes, { layers: MapKinds.layers().map((kind) => kind.transfer.key) });
    assert.deepEqual(TEST_KIND.transfer.fromBackup(backup.layerOf("test", made.world.id)), gathered.map(({ blobs: _blobs, ...entry }) => entry));
});

test("undone and redone by its own history, the map in view's", () => {
    const app = { test: testMap() };
    const kind = MapKinds.byLedger("testmarks");
    const map = kind.history.owner(app);
    LayerHistory.push(map, { type: "strokes", before: [], after: [{ id: "k1" }], label: { key: "x" } });
    map.setStrokes([{ id: "k1" }]);
    assert.ok(LayerHistory.can(map, true));
    LayerHistory.step(map, true);
    assert.deepEqual(map.file.strokes, []);
    LayerHistory.step(map, false);
    assert.deepEqual(map.file.strokes, [{ id: "k1" }]);
});

test("its page in the one shape, and a cut's page bare until its first save", async () => {
    const page = await MapPages.of({}, TEST_KIND, testMap({ ...TestFile.create(), marks: [{ x: 1, y: 1 }] }));
    const context = JSON.parse(page.html);
    assert.equal(page.name, "Test map");
    assert.deepEqual(context.sections.map((section) => [section.title, section.rows.map((row) => row.map((cell) => cell.text))]), [["Holds", [["Marks", "1"]]]]);
    const [entry] = await TEST_KIND.cut.entries({ test: testMap({ ...TestFile.create(), marks: [{ x: 1, y: 1 }, { x: 50, y: 1 }] }) }, { cropBox: { x: 0, y: 0, width: 10, height: 10 } });
    assert.deepEqual(entry.data.marks, [{ x: 1, y: 1 }]);
    assert.deepEqual(JSON.parse(entry.page.html).sections, []);
});

test("its overview card, its Map setup's status and Refresh from surface… are its kind's (FA4c)", async () => {
    const map = testMap({ ...TestFile.create({ seed: "sea" }), marks: [{ x: 1, y: 1 }, { x: 2, y: 2 }] });
    const app = { test: map, world: { maps: [] } };
    const card = WorldOverview.cards(app).find((each) => each.type === "test");
    assert.equal(card.name, "Test map");
    assert.equal(card.meta, "Made from the surface");
    assert.equal(card.go, "showTest");
    assert.ok(card.holds, "its Holds line from its kind's holds");
    const left = WorldOverview.card({ test: { ...map, leftOut: { reason: "newer" } } }, TEST_KIND, { id: map.id, savedId: null, leftOut: { reason: "newer" } });
    assert.deepEqual([left.leftOut, left.go, left.meta], [true, null, "Can't be opened"]);

    const { status } = TEST_KIND.setup(app);
    assert.deepEqual(status.made.map((row) => [row.label, row.value]), [["Seed", "sea"]], "Map setup's rows are the page's");
    assert.deepEqual(status.holds.map((row) => [row.label, row.value]), [["Marks", "2"]]);

    assert.equal(await LayerRefresh.now(app, TEST_KIND), false, "nothing to refresh");
    map.stale = true;
    assert.equal(await LayerRefresh.now({ ...app, viewOnly: true }, TEST_KIND), false, "never view only");
    assert.equal(await LayerRefresh.now(app, TEST_KIND), true);
    assert.deepEqual([map.file.marks, map.history.length, app.refreshed], [[{ x: 0, y: 0 }], 1, 1], "made again, one step on its own history");
    map.stale = true;
    map.leftOut = { reason: "newer" };
    assert.equal(await LayerRefresh.now(app, TEST_KIND), false, "a left-out map is never refreshed");
});

test("read by the information bar through its kind (FA4d): its rows drawn, the others off, dashes off the map", () => {
    const rows = MapReadout.context();
    assert.deepEqual(rows.find((entry) => entry.type === "test").rows, [{ key: "test-marks", label: "Marks here", id: "fwmb-readout-test-marks" }]);
    assert.deepEqual(rows.map((entry) => entry.type), ["surface", "geology", "underground", "aerial", "test"], "every kind's rows, in the kinds' order");
    // A bar of every kind's rows, as map.hbs draws it
    const elements = rows.flatMap((entry) => entry.rows.map((row) => ({ id: row.id, dataset: { readout: entry.type }, off: false, textContent: "–", toggleAttribute(_name, on) { this.off = on; } })));
    const bar = { dataset: {}, querySelectorAll: (selector) => (selector === "[data-readout]" ? elements : []), querySelector: (selector) => elements.find((element) => `#${element.id}` === selector) ?? null };
    const app = { mapType: "test", mapWidth: 10, mapHeight: 10, test: testMap({ ...TestFile.create(), marks: [{ x: 4, y: 4 }, { x: 5, y: 5 }] }), root: { querySelector: (selector) => (selector === ".fwmb-canvas-readout" ? bar : null) } };
    MapReadout.sync(app);
    assert.equal(bar.dataset.reading, "test");
    assert.deepEqual(elements.filter((element) => !element.off).map((element) => element.id), ["fwmb-readout-test-marks"]);
    MapReadout.write(app, 5, 4);
    assert.equal(bar.querySelector("#fwmb-readout-test-marks").textContent, "2");
    MapReadout.write(app, 12, 4);
    assert.equal(bar.querySelector("#fwmb-readout-test-marks").textContent, "–", "off the map");
});

test("painted with the shared pieces: its stroke one session, its tool one PaintPointer", () => {
    const map = testMap();
    const field = new Uint8Array(20 * 20);
    let session = null;
    const app = { test: map, uiState: { isEditMode: true } };
    const tool = PaintPointer.make(app, {
        size: () => 2,
        stroking: () => !!session,
        begin: () => ((session = new PaintSession("mark", 1, 2)), true),
        extend: (_app, x, y) => session.extend(x, y, 1, field, 20, 20),
        end: () => {
            if (session.painted) map.setStrokes([...map.file.strokes, session.stroke]);
            session = null;
        },
    });
    tool.down(5, 5, {});
    tool.move(10, 5, {});
    tool.up(10, 5, {});
    assert.equal(map.file.strokes.length, 1);
    assert.deepEqual(map.file.strokes[0].points.at(-1), { x: 10, y: 5 });
    assert.ok(field[5 * 20 + 7] === 1, "the buffer painted between the points");
});

test("given its own Cartography (FA4d): the Surface map's scale bar to start, its own once changed, saved in its file and read back, its decorations undone on its own history", () => {
    const uiState = { mapUnit: "league", cartographyScaleEnable: true, cartographyScaleMatchWorld: true, cartographyScaleInterval: 80, cartographyScaleValue: 1, cartographyScaleMajorTicks: 4, cartographyScaleMinorTicks: 2, cartographyScaleX: 40, cartographyScaleY: 900, cartographyBorderEnable: false, cartographyBorderStyle: "solid", cartographyBorderColor: "#000000", cartographyMode: "move" };
    const map = { ...testMap(), decorations: [] };
    map.cartography = new LayerCartography({ uiState }, null);
    const app = { uiState, test: map };
    const settings = TEST_KIND.cartography.settings(app);
    // The Surface map's to start, the world's unit and the tool's mode read through
    assert.equal(settings.cartographyScaleInterval, 80);
    assert.equal(settings.mapUnit, "league");
    assert.equal(settings.cartographyMode, "move");
    // Its own once changed, the Surface map's untouched
    settings.cartographyBorderEnable = true;
    settings.cartographyScaleX = 120;
    assert.equal(uiState.cartographyBorderEnable, false);
    assert.equal(uiState.cartographyScaleX, 40);
    // Its decorations: a step of its own history, undone and redone
    const compass = { id: "abcdefgh12345678", type: "decoration", kind: "compass", name: "Compass", x: 10, y: 10, rotation: 0, scale: 1, opacity: 1, visibility: "all" };
    LayerHistory.push(map, { type: "decorations", decorations: structuredClone(map.decorations), label: { key: "FILRODENSWMB.UI.LayerUndoDecorations" } });
    map.decorations = [...map.decorations, compass];
    LayerHistory.step(map, true);
    assert.deepEqual(map.decorations, []);
    assert.equal(map.changed, true);
    LayerHistory.step(map, false);
    assert.deepEqual(map.decorations.map((decoration) => decoration.id), [compass.id]);
    // Saved in its file, read back as LayerFile reads every layer map's
    const fields = map.cartography.fileFields(map.decorations);
    assert.equal(fields.cartography.borderEnable, true);
    assert.equal(fields.cartography.scaleX, 120);
    const read = LayerFile.cartographyOf(JSON.parse(JSON.stringify(fields)));
    assert.equal(read.cartography.scaleX, 120);
    assert.deepEqual(read.decorations.map((decoration) => decoration.id), [compass.id]);
    const again = MapCartography.settings(read.cartography, uiState);
    assert.equal(again.cartographyBorderEnable, true);
    assert.equal(again.mapUnit, "league");
    // A map never given settings writes none; one without decorations writes none
    assert.deepEqual(new LayerCartography({ uiState }, null).fileFields([]), {});
});

test("a map whose settings are a view over the world's (the Aerial map's) keeps its own Cartography, made or read back, the Surface map's untouched", () => {
    const world = { mapUnit: "league", cartographyScaleInterval: 80, cartographyBorderEnable: false };
    const app = { uiState: MapSettings.view({ seaLevel: 0.4 }, () => world) };
    const cartography = new LayerCartography(app, null);
    cartography.settings.cartographyScaleInterval = 250;
    assert.deepEqual([cartography.settings.cartographyScaleInterval, world.cartographyScaleInterval], [250, 80]);
    const again = new LayerCartography(app, cartography.fileFields([]).cartography);
    assert.deepEqual([again.settings.cartographyScaleInterval, world.cartographyScaleInterval, again.settings.mapUnit], [250, 80, "league"]);
});

test("its export's What is its own setting, and a kind without one, or with another's, is refused (FA4d)", () => {
    const studio = (maps) => defineStudio({ id: "hold", label: "l", mapTypes: ["surface", "geology", "underground", "aerial", "test"], stages: [{ id: "shape", label: "s" }], tools: [], maps });
    assert.throws(() => studio({ ...KINDS, test: { ...TEST_KIND, export: { what: "exportWhatSurface", sheetHint: "x" } } }), /export names no What setting of its own/);
    assert.throws(() => studio({ ...KINDS, test: { ...TEST_KIND, export: undefined } }), /export names no What setting/);
    assert.throws(() => studio({ ...KINDS, test: { ...TEST_KIND, cartography: { decorations: () => null } } }), /cartography has no settings\(\)/);
    assert.equal(new Set(MapKinds.all().map((kind) => kind.export.what)).size, MapKinds.all().length);
});

/**
 * The code a map's save, cut, fingerprint, Undo, thumbnails and transfer go through, which reads
 * every map type through MapKinds: each named by file, or by method in MapStudio (the rest of it
 * holds the maps' own tools). A line may still name a type only for a reason listed here.
 */
const SCANNED = [
    { file: "src/studios/world/data/WorldFile.js" },
    { file: "src/studios/world/data/Backup.js" },
    { file: "src/studios/world/app/MapTransfer.js" },
    { file: "src/studios/world/app/CropFingerprint.js" },
    { file: "src/studios/world/app/MapPages.js" },
    // FA4c: the overview's cards, Refresh from surface…, and MapStudio's places that read the
    // canvas tools' table (MapTools, itself a table by tool, which names the layer maps' tools)
    { file: "src/studios/world/app/WorldOverview.js" },
    { file: "src/studios/world/layers/LayerRefresh.js" },
    { file: "src/studios/world/app/MapStudio.js", methods: ["#barModeGroups", "#handleStudioKeydown", "#canvasInteractive", "#applyCanvasInteractivity", "#updateCanvasHint", "refreshLayer"] },
    // FA4d: the information bar and Inspect, read through each kind's readout and inspect
    { file: "src/studios/world/app/MapReadout.js" },
    { file: "src/studios/world/app/InspectView.js" },
    { file: "src/studios/world/app/MapStudio.js", methods: ["#bindCanvasCallbacks", "#syncReadout", "editIn"] },
    // FA4d: each map's Cartography and its export's What, read through each kind's cartography and export
    { file: "src/studios/world/app/MapCartography.js" },
    { file: "src/studios/world/app/MapStudio.js", methods: ["markDirty", "cartographySettings", "mapDecorations", "#decorationHolder", "decorationStep", "#drawCartography", "#updateCartography", "#syncScaleBarFields", "_onExportPng"] },
    // L-under b: settlement maps on every map, read through each kind's settlements
    { file: "src/studios/world/app/SettlementMaps.js" },
    { file: "src/studios/local/app/LocalController.js" },
    { file: "src/studios/world/app/MapStudio.js", methods: ["#saveWorld", "#cutWorld", "#mapCard", "#layerInView", "#layerStepNext", "#stepName", "#historyMapName", "#layerStepName", "#updateLayerHistoryButtons", "#stepLayerHistory", "#stepHistoryAction", "#processHistoryStep", "#drawMissingThumbnail", "#drawLayerThumbnails", "#writeThumbnails", "#writeThumbnailsNow"] },
];
const REASONS = [
    // A place's kind (a place below, PlaceInput's), not a map type: its style and hall levels
    'slot.input?.kind === "underground"',
    'record?.input?.kind !== "underground"',
    // The engine's module for places below (L-under a), not a map type: its level count
    'from "../engine/Underground.js"',
    // The map inspector's acts, each named by its action (the cards' `go` and `remove` name them too)
    "showGeology: (app) => app.showGeology()",
    "remakeGeology: (app) => app.remakeGeology()",
    "remakeUnderground: (app, map) => UndergroundStudio.remakeLeftOut(app, map.mapId)",
    "remakeAerial: (app, map) => AerialStudio.remakeLeftOut(app, map.mapId)",
    'import { AerialStudio } from "./AerialStudio.js"',
    // Add a map… (Sub B2a2): Underground maps are the only maps a world adds
    "add: { off: UndergroundStudio.addState(app).off }",
    'import { UndergroundStudio } from "./UndergroundStudio.js"',
    // The canvas hint's state, by tool: the layer maps' tools' modes (CanvasHints reads each)
    "geologyMode: GeologyRockTool.mode(this)",
    "undergroundPaintMode: UndergroundBiomeTool.mode(this)",
    // The world's datum, kept by the Geology map for the whole world (every map measures from it)
    "this.geology.worldDatum",
    // The Surface map's card names the digest the Geology map is made from (the world's, not a layer's)
    "this.geology.surfaceCard()",
    // The Underground map in view found again after a save, by its number (the view's, not the save's)
    "#undergroundNumber()",
    "this.underground.made.find((map) => map.number === shownNumber)",
    "this.#undergroundId = shown.id",
    // The Surface map's own settings that hold its layers' types and colours, left out of its content's hash
    '"undergroundBiomes", "undergroundBiomeColors", "customRocks", "customDeposits", "nextCustomRockId", "nextCustomDepositId", "geologyColors"',
];

/** A file's code without its comments, line by line, or a method's of it. */
function codeOf({ file, methods }) {
    const lines = readFileSync(join(ROOT, file), "utf8").replace(/\r\n/g, "\n").split("\n");
    const head = /^ {4}(?:static )?(?:async )?(?:get |set )?[#\w$]+\(.*\)\s*\{\s*$/;
    const spans = methods
        ? methods.map((name) => {
              const start = lines.findIndex((line) => head.test(line) && line.includes(`${name}(`));
              assert.ok(start >= 0, `${file} has ${name}`);
              let end = start + 1;
              while (end < lines.length && lines[end] !== "    }") end++;
              return [start, end];
          })
        : [[0, lines.length - 1]];
    const code = [];
    for (const [start, end] of spans) for (let at = start; at <= end; at++) code.push({ at: at + 1, text: lines[at].replace(/^\s*(\*|\/\*\*|\/\/).*$/, "").replace(/\s\/\/.*$/, "") });
    return code;
}

test("the code a map's save, cut, Undo, thumbnails, transfer, cards, refresh and canvas tools go through names no map type but for a listed reason", () => {
    const named = [];
    for (const entry of SCANNED) {
        for (const { at, text } of codeOf(entry)) {
            if (!/geology|underground|aerial/i.test(text)) continue;
            if (REASONS.some((reason) => text.includes(reason))) continue;
            named.push(`${entry.file}:${at}: ${text.trim()}`);
        }
    }
    assert.deepEqual(named, []);
});

test("given a run, as the Underground map's is (B3b), the pretend kind's run is read by its map type beside the World studio's, with its revision and inputs", () => {
    const run = {
        maps: (app) => (app.test?.file ? [{ id: "t1", type: "test", state: app.test.file.marks.length ? "current" : "noRun" }] : []),
        run: async () => ({ ran: true }),
        reads: () => [],
        reason: () => null,
        act: () => null,
        shows: () => "overview",
        effect: () => null,
        steps: () => ["run"],
        revision: { current: () => 1, of: (modelRun) => (modelRun ? 1 : null) },
        inputs: [],
    };
    const studio = defineStudio({ id: "hold-run", label: "l", mapTypes: ["surface", "geology", "underground", "aerial", "test"], stages: [{ id: "shape", label: "s" }], tools: [], maps: KINDS, runs: { test: run } });
    const registered = studio.runFor("test");
    assert.equal(typeof registered.maps, "function");
    assert.deepEqual(registered.maps({ test: testMap(TestFile.create()) }).map((map) => map.state), ["noRun"], "no run yet: could be done");
    assert.equal(registered.revision.current(), 1);
    assert.equal(studio.runFor("surface"), null, "the pretend studio registered no other run");
});

test("its pins' settlement maps through its kind's settlements alone (L-under b): the card offers one, made from its own source; a kind without has none", async () => {
    const { SettlementMaps } = await import("../../src/studios/world/app/SettlementMaps.js");
    const pin = { id: "tp1", name: "Testholm", x: 1, y: 1, generated: { kind: "town", tier: "town" } };
    const document = { mapPins: [pin] };
    const app = {
        definition: { mapKindFor: (type) => KINDS[type] ?? null },
        mapType: "test",
        mapPins: [pin],
        worldMaps: () => [{ id: "t1", type: "test", map: null, document }],
        uiState: { customPinStyles: [] },
        meshSession: { mesh: {} },
        world: { id: "w", settlements: [] },
        shell: { registry: { get: () => ({ create() {} }) } },
    };
    const card = SettlementMaps.pinCard(app, pin);
    assert.equal(card.none, true, "Make settlement map offered");
    const source = SettlementMaps.source(app, "test", "tp1");
    assert.deepEqual([source.mapSeed, source.madeFrom, source.places.map((place) => place.id)], ["TEST", "t1", ["tp1"]]);
    assert.equal(SettlementMaps.source(app, "test", "tp1"), source, "kept while its map is unchanged");
    const without = { ...app, definition: { mapKindFor: (type) => (type === "test" ? { ...TEST_KIND, settlements: undefined } : KINDS[type]) } };
    assert.equal(SettlementMaps.pinCard(without, pin), null, "a kind without settlements has none");
    // A map that can't be read yet (an Aerial map's terrain, made once shown) is read again when asked
    let ready = false;
    const later = { ...app, definition: { mapKindFor: (type) => (type === "test" ? { ...TEST_KIND, settlements: { ...TEST_KIND.settlements, source: (a, entry) => (ready ? TEST_KIND.settlements.source(a, entry) : null) } } : KINDS[type]) } };
    assert.equal(SettlementMaps.source(later, "test", "tp1"), null);
    ready = true;
    assert.equal(SettlementMaps.source(later, "test", "tp1")?.madeFrom, "t1", "none is never kept");
});
