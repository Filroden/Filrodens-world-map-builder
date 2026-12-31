// Input safety: every hostile input the import and the editors can meet is either kept as harmless
// data or refused with a readable, localised reason. Covers the structural walk (Sanitize.plainTree),
// the allow-list of a map's fields (MapRules, MapImport), the free-text limits on import and export,
// image sniffing (ImageCheck), the values the inspector applies (MapRules.typed), the journal's
// escaping, the owner decoder's guard, the web host's merge, and the names imports are given.
// SVG cleaning needs a real browser and is checked in svg-clean.test.mjs.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import Handlebars from "handlebars";

const { FILRODENSWMB } = await import("../../src/config.js");
const { MapImport } = await import("../../src/studios/world/data/MapImport.js");
const { overLimit, typed } = await import("../../src/studios/world/data/MapRules.js");
const { ImportRefusal, Sanitize } = await import("../../src/kernel/data/Sanitize.js");
const { ImageCheck } = await import("../../src/kernel/data/ImageCheck.js");
const { MapNames } = await import("../../src/studios/world/data/MapNames.js");
const { MapJson } = await import("../../src/studios/world/data/MapJson.js");
const { createMeshBlock, createLayerSet, createLevel, addRegion, normaliseAreaFactor } = await import("../../src/studios/world/mesh/Schema.js");
const { decodeOwners, encodeOwners } = await import("../../src/studios/world/mesh/OwnerLayer.js");
const { encodeModelRun } = await import("../../src/studios/world/generator/ModelRun.js");
const { resolveSettings } = await import("../../src/studios/world/generator/GeneratorSettings.js");
const GeneratorRevisionModule = await import("../../src/studios/world/generator/GeneratorRevision.js");
const webUtils = await import("../../src/platform/web/utils.js");
const { registerHelpers } = await import("../../src/platform/web/templates.js");

const EN = JSON.parse(readFileSync(new URL("../../languages/en.json", import.meta.url), "utf8"));
const i18n = {
    localize: (key) => EN[key] ?? key,
    format: (key, data = {}) => (EN[key] ?? key).replaceAll(/\{(\w+)\}/g, (_, name) => String(data[name] ?? `{${name}}`)),
};

const SCRIPT = `<script>alert("x")</script><img src=x onerror=alert(1)>`;
const HOSTILE_COLOUR = "red;background:url(https://example.com/x.png)";

/** A small but complete v4 map, as an export writes it: every kind of object, a layer set with owners. */
function v4Map() {
    const base = JSON.parse(readFileSync(new URL("../mesh/fixtures/p0jbva.json", import.meta.url), "utf8"));
    const mapData = { ...base, vectorSchemaVersion: FILRODENSWMB.VECTOR_SCHEMA_VERSION };
    mapData.mesh = createMeshBlock(mapData, { cells: 4 });
    const level = createLevel({ id: "levelAAAAAAAAAAA", name: "Realms" });
    addRegion(level, { id: "regionAAAAAAAAAA", name: "Zor", description: "A realm.", fillColor: "#336699", label: { fontFamily: "Cinzel", fontSize: 1, fillColor: "#ffffff" } });
    mapData.layerSets = [createLayerSet({ id: "setAAAAAAAAAAAAA", name: "Political", levels: [level] })];
    delete mapData.regionLayers;
    mapData.mapPins = [{ id: "pinAAAAAAAAAAAAA", name: "Harbour", description: "A port.", icon: "map_pin", x: 10, y: 20, color: "#ffffff", scale: 1, visibility: "all", label: { fontFamily: "EB Garamond", fontSize: 1, fillColor: "#dedcd3" } }];
    mapData.mapLabels = [{ id: "labelAAAAAAAAAAA", name: "The Sea", x: 5, y: 5, rotation: 0, fontFamily: "Noto Serif", fontSize: 1, fillColor: "#e0f0fa", visibility: "all" }];
    mapData.mapDecorations = [{ id: "decoAAAAAAAAAAAA", type: "decoration", name: "Rose", src: "assets/rose.webp", x: 1, y: 1, rotation: 0, scale: 1, visibility: "all" }];
    mapData.tectonicFaults = [{ id: "faultAAAAAAAAAAA", name: "Spine", description: "", points: [{ x: 0, y: 0 }], type: "range", thickness: 40, strength: 0.5, revision: 2, style: "fold" }];
    mapData.manualRivers = [{ id: "riverAAAAAAAAAAA", name: "Long", points: [{ x: 0, y: 0 }], width: 4 }];
    mapData.landMasks = [{ id: "maskAAAAAAAAAAAA", name: "Isle", operation: "add", points: [{ x: 0, y: 0 }] }];
    mapData.customRouteStyles = [{ id: "route-style-road", name: "Road", color: "#5a3a1e", thickness: 2, style: "solid", outline: true, smoothing: false }];
    mapData.customRegionStyles = [{ id: "regionStyleAAAAA", name: "Fill", fillColor: "transparent", fillStyle: "solid" }];
    mapData.customLabelStyles = [{ id: "label-style-realm", name: "Realm", fontFamily: "Cinzel", fontSize: 1.8, fillColor: "#dedcd3", maxChars: 0, justify: "center", bold: true, italic: false }];
    mapData.customPinStyles = [{ id: "pinStyleAAAAAAAA", name: "Town", icon: "map_pin", scale: 1, color: "#ffffff", detailLevel: 1, label: { fontSize: 1, visibility: "all", quickStyle: "custom" } }];
    mapData.sizeRevision = FILRODENSWMB.SYMBOLS.REVISION;
    mapData.generatorRevision = FILRODENSWMB.GENERATOR.REVISION;
    mapData.mapUnit = "leagues";
    mapData.thematic = { fill: "population", opacity: 0.6 };
    mapData.params = { ...mapData.params, cartography: { ...mapData.params.cartography, scaleMatchWorld: true } };
    mapData.generatorSettings = { seed: "Avalon", nameBase: "Nordic", world: { density: 1.5, urbanisation: 1, realmSpacing: 0.8, fragmentation: 1 }, output: { duchies: true, counties: false, places: { city: true, largeTown: true, town: false, castle: true }, routes: { road: true, river: false, sea: true }, labels: true } };
    mapData.cultures = [{ id: "cultureAAAAAAAAA", name: "Hillfolk", color: "#8a6a4a", nameBase: "Nordic", openness: 0.3, density: 1.5, habitat: { temperature: [0, 0.4], moisture: null, height: [0.6, 1], relief: [0.05, 0.25], coast: -0.5, river: 0.5 }, homelands: [{ x: 12, y: 30 }, { x: 80, y: 44.5 }] }];
    mapData.customBiomes = [{ id: 14, name: "Moor", code: "MR", color: [90, 80, 70], placement: "land", behavesLike: "TAIGA", rules: [{ elevation: [[0.2, 0.4, false, true]], moisture: [], temperature: [] }] }];
    return JSON.parse(JSON.stringify(MapJson.toExport(mapData, { levelAAAAAAAAAAA: encodeOwners(new Int32Array([0, 0, -1, 0])) })));
}

/** Runs `fn` with an import or text limit changed, then puts it back. */
function withLimit(group, key, value, fn) {
    const before = FILRODENSWMB.LIMITS[group][key];
    FILRODENSWMB.LIMITS[group][key] = value;
    try {
        return fn();
    } finally {
        FILRODENSWMB.LIMITS[group][key] = before;
    }
}

const refusedFor = (reason) => (error) => error instanceof ImportRefusal && error.reason === reason;

// ------------------------------------------------------------------ the allow-list keeps a real map whole

test("a complete v4 map, and the older sample maps, pass the importer with nothing dropped or changed", () => {
    const file = v4Map();
    const { mapData, owners, corrected } = MapImport.read(structuredClone(file));
    assert.equal(corrected, 0);
    const { owners: fileOwners, ...rest } = file;
    for (const level of rest.layerSets[0].levels) level.ownersKey = `owners.${level.id}`;
    assert.deepEqual(mapData, rest);
    assert.deepEqual(owners, fileOwners);
    for (const name of ["fwmb_eldoria.json", "fwmb_aethoria.json"]) {
        const sample = JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"));
        const result = MapImport.read(structuredClone(sample));
        assert.equal(result.corrected, 0, name);
        // The one value an import has always repaired rather than kept: the area factor
        normaliseAreaFactor(sample);
        assert.deepEqual(result.mapData, sample, name);
    }
});

test("maps the studio exported itself (the tutorial's checkpoints) import with nothing corrected", () => {
    const folder = new URL("../../tests/fixtures/tutorial-v4/", import.meta.url);
    const names = readdirSync(folder).filter((name) => name.endsWith(".json"));
    assert.ok(names.length > 0, "no tutorial checkpoints");
    for (const name of names) {
        const result = MapImport.read(JSON.parse(readFileSync(new URL(name, folder), "utf8")));
        assert.equal(result.corrected, 0, name);
    }
});

// ------------------------------------------------------------------ script tags in every text field

test("script and markup in every text field are kept as text, never as markup", () => {
    const file = v4Map();
    file.seed = SCRIPT;
    file.mapUnit = SCRIPT;
    file.params.cartography = { ...file.params.cartography, scaleUnits: SCRIPT };
    file.mapPins[0].name = SCRIPT;
    file.mapPins[0].description = SCRIPT;
    file.mapLabels[0].name = SCRIPT;
    file.mapDecorations[0].name = SCRIPT;
    file.tectonicFaults[0].name = SCRIPT;
    file.tectonicFaults[0].description = SCRIPT;
    file.manualRivers[0].name = SCRIPT;
    file.landMasks[0].name = SCRIPT;
    file.layerSets[0].name = SCRIPT;
    file.layerSets[0].levels[0].name = SCRIPT;
    file.layerSets[0].levels[0].titleTemplate = SCRIPT;
    file.layerSets[0].levels[0].regions[0].name = SCRIPT;
    file.layerSets[0].levels[0].regions[0].description = SCRIPT;
    for (const list of ["customRouteStyles", "customRegionStyles", "customLabelStyles", "customPinStyles", "customBiomes"]) file[list][0].name = SCRIPT;
    file.customBiomes[0].code = SCRIPT;

    const { mapData } = MapImport.read(file);
    assert.equal(mapData.mapPins[0].name, SCRIPT, "stored as the text it is");
    assert.equal(mapData.mapUnit, SCRIPT, "the map's unit is plain text too");

    // The journal page: escaped, so the description reads as the characters typed
    const html = Sanitize.textToHtml(mapData.mapPins[0].description);
    assert.ok(!html.includes("<script") && !html.includes("<img"), html);
    assert.ok(html.includes("&lt;script&gt;"));
    assert.equal(Sanitize.textToHtml("One\nTwo\n\nThree"), "<p>One<br>Two</p><p>Three</p>");

    // The templates: Handlebars escapes every value it writes
    const handlebars = Handlebars.create();
    registerHelpers(handlebars, i18n);
    const field = handlebars.compile(`<input name="pinName" maxlength="{{fwmbTextLimit 'name'}}" value="{{pin.name}}"><textarea>{{pin.description}}</textarea>`);
    const rendered = field({ pin: mapData.mapPins[0] });
    assert.ok(!rendered.includes("<script") && !rendered.includes("<img"), rendered);
    assert.ok(rendered.includes(`maxlength="${FILRODENSWMB.LIMITS.TEXT.NAME}"`));
});

// ------------------------------------------------------------------ __proto__, constructor, prototype

test("__proto__, constructor and prototype keys are dropped at every depth and pollute nothing", () => {
    const file = v4Map();
    const text = JSON.stringify(file)
        .replace("{", '{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},')
        .replace('"mapPins":[{', '"mapPins":[{"__proto__":{"polluted":true},')
        .replace('"noise":{', '"noise":{"__proto__":{"polluted":true},');
    const parsed = JSON.parse(text);
    assert.ok(Object.hasOwn(parsed, "__proto__"), "JSON.parse makes the key an own property");

    const { mapData } = MapImport.read(parsed);
    assert.equal({}.polluted, undefined);
    assert.equal(Object.getPrototypeOf(mapData), Object.prototype);
    assert.ok(!Object.hasOwn(mapData, "__proto__") && !Object.hasOwn(mapData, "constructor"));
    assert.ok(!Object.hasOwn(mapData.mapPins[0], "__proto__"));
    assert.equal(mapData.mapPins[0].polluted, undefined);
    assert.equal(mapData.params.noise.polluted, undefined);

    // The web host's merge (Foundry's mergeObject's stand-in) skips them too, dotted or not
    const target = {};
    webUtils.mergeObject(target, JSON.parse('{"__proto__":{"polluted":true},"a.__proto__.polluted":true,"constructor.prototype.polluted":true,"ok":1}'));
    assert.equal({}.polluted, undefined);
    assert.deepEqual(target, { ok: 1 });
});

test("a key the rules do not know is dropped; a style file's entries are rebuilt the same way", () => {
    const file = v4Map();
    file.injected = SCRIPT;
    file.mapPins[0].onclick = SCRIPT;
    const { mapData } = MapImport.read(file);
    assert.ok(!("injected" in mapData) && !("onclick" in mapData.mapPins[0]));

    const styles = MapImport.readStyles({ categories: { customRouteStyles: [{ id: "x", name: "Road", color: HOSTILE_COLOUR, style: "constructor", thickness: 2, extra: 1 }], __proto__: [] } });
    assert.deepEqual(styles.categories.customRouteStyles, [{ name: "Road", thickness: 2 }]);
    assert.equal(styles.corrected, 2);
    assert.throws(() => MapImport.readStyles({ nothing: true }), refusedFor("notStyles"));
});

// ------------------------------------------------------------------ oversized and malformed structure

test("oversized arrays, too many values, deep nesting and huge strings are refused before they reach the map", () => {
    withLimit("IMPORT", "ARRAY_LENGTH", 100, () => {
        const file = v4Map();
        file.history = Array.from({ length: 101 }, () => ({ layer: "terrain", tool: "raise", points: [] }));
        assert.throws(() => MapImport.read(file), refusedFor("tooLarge"));
    });
    withLimit("IMPORT", "VALUES", 100, () => assert.throws(() => MapImport.read(v4Map()), refusedFor("tooLarge")));
    let nested = {};
    const deep = nested;
    for (let i = 0; i < 40; i++) nested = nested.next = {};
    assert.throws(() => Sanitize.plainTree(deep), refusedFor("damaged"));
    withLimit("IMPORT", "STRING_LENGTH", 1000, () => {
        const file = v4Map();
        file.mapDecorations[0].src = `data:image/png;base64,${"A".repeat(2000)}`;
        assert.throws(() => MapImport.read(file), refusedFor("tooLarge"));
    });
});

test("a file that is not a map, or whose map data is damaged, is refused with its reason", () => {
    assert.throws(() => MapImport.parse("{ not json"), refusedFor("notMap"));
    assert.throws(() => MapImport.read({ hello: "world" }), refusedFor("notMap"));
    assert.throws(() => MapImport.read([]), refusedFor("notMap"));

    const huge = v4Map();
    huge.mapWidth = 1e9;
    assert.throws(() => MapImport.read(huge), refusedFor("damaged"), "a map size that would allocate billions of cells");

    const fine = v4Map();
    fine.mesh.spacing = 0.5;
    assert.throws(() => MapImport.read(fine), refusedFor("damaged"), "a mesh finer than the map's size allows");

    const badId = v4Map();
    badId.layerSets[0].levels[0].id = "owners.-=evil";
    assert.throws(() => MapImport.read(badId), refusedFor("damaged"), "an id other objects refer to, that would be read as a path");

    const twice = v4Map();
    twice.customRouteStyles.push({ ...twice.customRouteStyles[0] });
    assert.throws(() => MapImport.read(twice), refusedFor("damaged"));

    // Ids nothing refers to are simply replaced
    const pins = v4Map();
    pins.mapPins.push({ ...pins.mapPins[0] }, { ...pins.mapPins[0], id: "a.b" });
    const ids = MapImport.read(pins, { newId: (() => { let n = 0; return () => `new${n++}`; })() }).mapData.mapPins.map((pin) => pin.id);
    assert.deepEqual(ids, ["pinAAAAAAAAAAAAA", "new1", "new0"]);
});

test("owner arrays are kept only for the map's own layers, and the decoder refuses an impossible length", () => {
    const file = v4Map();
    file.owners.someoneElse = file.owners.levelAAAAAAAAAAA;
    file.owners.levelAAAAAAAAAAA += "!";
    const { owners, corrected } = MapImport.read(file);
    assert.deepEqual(owners, {});
    assert.equal(corrected, 2);

    // A run-length header claiming a billion cells, which would allocate gigabytes
    const header = Buffer.from([0x80, 0x94, 0xeb, 0xdc, 0x03, 0x01, 0x01]).toString("base64");
    assert.throws(() => decodeOwners(header), /Owner data is corrupt/);
});

/** A four-cell generator run as a map saves it (see ModelRun). */
function savedModelRun() {
    const cells = { capacity: [10, 20, 0, 5], population: [8, 15, 0, 4], landArea: [600, 512.5, 0, 80], security: [1, 0.5, 0, 0.25], cleared: [0.5, 0.5, 0, 0], water: [0, 0, 1, 0], realm: [0, 0, -1, 1], duchy: [0, 1, -1, 2], county: [0, 1, -1, 3], culture: [0, 0, -1, 0] };
    const result = {
        modelCells: { ...cells, shareStart: [0, 1, 2, 2, 3], shareCulture: [0, 0, 0], shareValue: [1, 1, 1] },
        settings: resolveSettings({}, "SEED"),
        cellCount: 4,
        cultures: [{ name: "Northfolk", nameBase: "english", homeland: 0 }],
        stats: { kingdoms: 2, independents: 0 },
        trade: { from: [0, 1], to: [1, 3], kind: [0, 2], value: [1, 0.25] },
        history: [{
            development: 0.5,
            plague: 0,
            strife: 0.2,
            places: [0, 1, 1, 3, 2, 0],
            placeNames: ["Ashby", "Brook"],
            castles: [1],
            castleNames: ["Crag"],
            castleKeeps: ["keep"],
            seats: [0, -1],
            realmNames: ["Ashmark", "Brookland"],
            realmPeople: [1200, 300],
            realm: [0, 0, -1, 1],
            culture: [0, 0, -1, 0],
            roadFrom: [0, 1],
            roadTo: [1, 3],
        }],
    };
    return JSON.parse(JSON.stringify(encodeModelRun(result, "runAAAAAAAAAAAAA")));
}

test("a regional map's copy of its parent's run passes the importer whole, and a damaged one is dropped", async () => {
    const { cropRun } = await import("../../src/studios/world/generator/ParentRun.js");
    const copyOf = () => cropRun(savedModelRun(), { sites: [0, 0, 10, 0, 0, 10, 10, 10], spacingPx: 10, spacingKm: 25, crop: { x: 0, y: 0, width: 10, height: 10 }, zoomScale: 2 });
    const file = v4Map();
    file.parentRun = copyOf();
    const kept = MapImport.read(file);
    assert.deepEqual(kept.mapData.parentRun, file.parentRun);
    assert.equal(kept.corrected, 0);
    const damaged = (change) => {
        const broken = v4Map();
        broken.parentRun = copyOf();
        change(broken.parentRun);
        return MapImport.read(broken);
    };
    const short = damaged((copy) => (copy.sites.x.data = copy.sites.x.data.slice(0, 8)));
    assert.equal(short.mapData.parentRun, null, "fewer sites than cells");
    assert.equal(short.corrected, 1);
    assert.equal(damaged((copy) => (copy.cells.population.data = copy.cells.population.data.slice(0, 4))).mapData.parentRun, null, "an array shorter than the cells");
    assert.equal(damaged((copy) => (copy.origin = "self")).mapData.parentRun, null, "not a parent's run");
    assert.equal(damaged((copy) => (copy.spacingPx = "wide")).mapData.parentRun, null, "no spacing");
});

test("a fill-in's marks pass the importer, and a hostile one is dropped", () => {
    const file = v4Map();
    file.infillPending = true;
    file.shoresPlaced = true;
    file.mapPins[0].generated = { run: "runAAAAAAAAAAAAA", kind: "town", tier: "marketTown", sourceId: 0, population: 400, infill: true, edited: false, locked: false };
    const kept = MapImport.read(file);
    assert.equal(kept.mapData.infillPending, true);
    assert.equal(kept.mapData.shoresPlaced, true);
    assert.equal(kept.mapData.mapPins[0].generated.infill, true);
    assert.equal(kept.mapData.mapPins[0].generated.tier, "marketTown");

    const hostile = v4Map();
    hostile.infillPending = SCRIPT;
    hostile.shoresPlaced = SCRIPT;
    hostile.mapPins[0].generated = { run: "runAAAAAAAAAAAAA", kind: "town", infill: SCRIPT };
    const cleaned = MapImport.read(hostile);
    assert.notEqual(cleaned.mapData.infillPending, SCRIPT);
    assert.notEqual(cleaned.mapData.shoresPlaced, SCRIPT);
    assert.notEqual(cleaned.mapData.mapPins[0].generated?.infill, SCRIPT);
});

test("a saved model run passes the importer whole, and a damaged or hostile one is dropped", () => {
    const file = v4Map();
    file.modelRun = savedModelRun();
    const kept = MapImport.read(file);
    assert.deepEqual(kept.modelRun, file.modelRun);
    assert.equal(kept.corrected, 0);

    const hostile = (change) => {
        const damaged = v4Map();
        damaged.modelRun = savedModelRun();
        change(damaged.modelRun);
        return MapImport.read(damaged);
    };
    const short = hostile((run) => (run.cells.population.data = run.cells.population.data.slice(0, 4)));
    assert.equal(short.modelRun, null, "an array shorter than the run's cells");
    assert.equal(short.corrected, 1);
    assert.equal(hostile((run) => (run.cells.realm.data = "not base64!")).modelRun, null);
    assert.equal(hostile((run) => (run.cells.landArea.data = run.cells.landArea.data.slice(0, 8))).modelRun, null, "a land area shorter than the run's cells");
    assert.equal(hostile((run) => (run.cells.tradeTo.data = run.cells.tradeTo.data.slice(0, 1))).modelRun, null, "trade arrays of different lengths");
    assert.equal(hostile((run) => (run.cells.tradeFrom.data = btoa(String.fromCharCode(0, 9)))).modelRun, null, "a trade edge from a cell the run does not have");
    assert.equal(hostile((run) => (run.cells.tradeKind.data = btoa(String.fromCharCode(0, 7)))).modelRun, null, "an unknown transport");
    assert.ok(hostile((run) => ["tradeFrom", "tradeTo", "tradeKind", "tradeValue"].forEach((name) => delete run.cells[name])).modelRun, "a run saved before trade was kept is whole");
    // An earlier age: its names run with its places, castles and realms, and its arrays with the cells
    const age = (change) => hostile((run) => change(run.history[0])).modelRun;
    assert.equal(age((saved) => saved.placeNames.pop()), null, "a place with no name");
    assert.equal(age((saved) => saved.castleKeeps.push("tower")), null, "more keeps than castles");
    assert.equal(age((saved) => saved.realmNames.pop()), null, "a realm with no name");
    assert.equal(age((saved) => saved.realmPeople.push(5)), null, "more people counts than realms");
    assert.equal(age((saved) => (saved.culture.data = saved.culture.data.slice(0, 4))), null, "cultures shorter than the run's cells");
    assert.equal(age((saved) => delete saved.roadTo), null, "a road with one end");
    assert.equal(age((saved) => (saved.roadTo.data = btoa(String.fromCharCode(1, 9)))), null, "a road to a cell the run does not have");
    assert.equal(age((saved) => (saved.seats = [0, -2])), null, "a seat that is no cell");
    assert.ok(age((saved) => ["placeNames", "castleNames", "castleKeeps", "realmNames", "realmPeople", "culture", "roadFrom", "roadTo"].forEach((name) => delete saved[name])), "an age saved before names, cultures and roads were kept is whole");
    assert.equal(age((saved) => (saved.placeNames[0] = 7)).history[0].placeNames[0], "7", "a name is text");
    // A run saved before land areas were kept is whole: only its density layers have no data
    const older = hostile((run) => delete run.cells.landArea);
    assert.ok(older.modelRun && !older.modelRun.cells.landArea);
    assert.equal(hostile((run) => (run.cellCount = 1e12)).modelRun, null, "a cell count past the mesh's limit");
    assert.equal(hostile((run) => (run.cells.shareStart.data = btoa(String.fromCharCode(9, 0, 0, 0, 0)))).modelRun, null, "shares that run backwards");
    const scripted = hostile((run) => {
        run.cultures[0].name = SCRIPT;
        run.__proto__ = { polluted: true };
        run.extra = "dropped";
    });
    assert.equal(scripted.modelRun.cultures[0].name, SCRIPT, "a name is kept as text");
    assert.equal(scripted.modelRun.extra, undefined);
    assert.equal({}.polluted, undefined);
    assert.equal(MapImport.read(v4Map()).modelRun, null, "a map without a run has none");
});

// ------------------------------------------------------------------ colors, enums, numbers, fonts, images

test("the map's generator revision is a whole number in range, and a map without one reads as the oldest", () => {
    const { GeneratorRevision } = GeneratorRevisionModule;
    for (const [value, kept] of [[2, 2], [5000, 1000], [-4, 0]]) {
        const file = v4Map();
        file.generatorRevision = value;
        assert.equal(MapImport.read(file).mapData.generatorRevision, kept, String(value));
    }
    for (const bad of ["2", "<b>2</b>", null, { revision: 2 }]) {
        const file = v4Map();
        file.generatorRevision = bad;
        const { mapData } = MapImport.read(file);
        assert.ok(!("generatorRevision" in mapData), JSON.stringify(bad));
        assert.equal(GeneratorRevision.of(mapData), FILRODENSWMB.GENERATOR.REVISIONS.LEGACY);
    }
    for (const odd of [0, 2.6]) assert.equal(GeneratorRevision.of({ generatorRevision: odd }), FILRODENSWMB.GENERATOR.REVISIONS.LEGACY, `${odd}: not a revision, so read as the oldest`);
});

test("an age's events keep to their rules: known kinds, a culture's id, a place as a point; an older age's one event is kept as it was", () => {
    const file = v4Map();
    file.generatorSettings = {
        ...file.generatorSettings,
        ages: [
            { era: "darkAge", strife: "troubled", events: [{ kind: "civilWar", place: { x: 10, y: 20 } }, { kind: "arrival", culture: "elves" }, { kind: "conquest" }, { kind: "disaster", place: { x: "<b>", y: 1 } }, { kind: "famine", place: { x: 1e9, y: 0 }, extra: "<script>" }] },
            { era: "highMedieval", strife: "troubled", event: { kind: "invasion", culture: "elves" } },
            { era: "goldenAge", strife: "troubled", events: "many" },
        ],
    };
    const ages = MapImport.read(file).mapData.generatorSettings.ages;
    assert.deepEqual(ages[0].events[0], { kind: "civilWar", place: { x: 10, y: 20 } });
    assert.deepEqual(ages[0].events[1], { kind: "arrival", culture: "elves" });
    assert.ok(!ages[0].events.some((event) => event?.kind === "conquest"), "an unknown kind goes");
    assert.ok(ages[0].events.every((event) => !event || (!("extra" in event) && !(event.place && !Number.isFinite(event.place.x)))), "unknown fields and a bad place go");
    assert.equal(ages[0].era, "darkAge", "the new eras are known");
    assert.deepEqual(ages[1].event, { kind: "invasion", culture: "elves" });
    assert.ok(!("events" in ages[2]), "events that are not a list go");
    assert.ok(!("era" in ages[2]), "an unknown era goes");
});

test("the map's painted influences keep to their rules: each kind encoded text, anything else dropped", () => {
    const file = v4Map();
    file.influences = { capacity: "BQYC", security: "AA==", extra: "BQYC", __proto__: { polluted: true } };
    assert.deepEqual(MapImport.read(structuredClone(file)).mapData.influences, { capacity: "BQYC", security: "AA==" });
    file.influences = { capacity: SCRIPT, security: 3 };
    assert.deepEqual(MapImport.read(structuredClone(file)).mapData.influences, {}, "text that is not encoded steps is dropped");
    for (const bad of ["BQYC", 7, ["BQYC"]]) {
        file.influences = bad;
        assert.ok(!("influences" in MapImport.read(structuredClone(file)).mapData), JSON.stringify(bad));
    }
    file.influences = null;
    assert.equal(MapImport.read(structuredClone(file)).mapData.influences, null);
    assert.equal({}.polluted, undefined);
    // Text that passes as encoded but is not the map's cells is read as no painting (see tests/mesh/influences.test.mjs)
});

test("what a run gave a settlement pin, and the run's report of its seats, keep to their rules", () => {
    const file = v4Map();
    file.mapPins[0].modelled = { run: "runAAAAAAAAAAAAA", sourceId: 3, tier: "city", population: 15000, culture: "cultureAAAAAAAAA", mix: [{ culture: "cultureAAAAAAAAA", share: 1 }], capital: false, fortified: true, port: false };
    file.modelRun = { ...savedModelRun(), seats: { used: 2, unhonoured: [{ pin: "pinAAAAAAAAAAAAA", kind: "port", reason: "dry" }] } };
    const kept = MapImport.read(structuredClone(file));
    assert.deepEqual(kept.mapData.mapPins[0].modelled, file.mapPins[0].modelled);
    assert.deepEqual(kept.modelRun.seats, file.modelRun.seats);
    assert.equal(kept.corrected, 0);

    file.mapPins[0].modelled = { run: "<b>x</b>", population: -5, tier: SCRIPT, capital: "yes", port: true, __proto__: { polluted: true } };
    file.modelRun.seats = { used: 2, unhonoured: [{ pin: "pinAAAAAAAAAAAAA", kind: "dragon", reason: "dry" }, { pin: "pinAAAAAAAAAAAAA", kind: "port", reason: SCRIPT }] };
    const { mapData, modelRun } = MapImport.read(file);
    const modelled = mapData.mapPins[0].modelled;
    assert.ok(!("capital" in modelled), "a flag that is no flag is dropped");
    assert.equal(modelled.port, true);
    assert.equal(modelled.population, 0, "people are kept in range");
    assert.equal({}.polluted, undefined);
    assert.deepEqual(modelRun?.seats?.unhonoured.map((entry) => Object.keys(entry).sort()) ?? [], [["pin", "reason"], ["kind", "pin"]], "an unknown kind or reason is dropped");
});

test("a pin's entered figures, and the run's report of entered towns, keep to their rules", () => {
    const file = v4Map();
    file.mapPins[0].userFigures = { population: 40000 };
    file.modelRun = { ...savedModelRun(), seats: { used: 1, unhonoured: [], short: [{ pin: "pinAAAAAAAAAAAAA", entered: 40000, made: 22000 }], givenUp: [{ pin: "pinAAAAAAAAAAAAA", toTowns: 1800, toCountry: 0 }] } };
    const kept = MapImport.read(structuredClone(file));
    assert.deepEqual(kept.mapData.mapPins[0].userFigures, { population: 40000 });
    assert.deepEqual(kept.modelRun.seats, file.modelRun.seats);
    assert.equal(kept.corrected, 0);

    file.mapPins[0].userFigures = { population: 1e12, flag: "<b>x</b>", __proto__: { polluted: true } };
    file.modelRun.seats.short = [{ pin: "pinAAAAAAAAAAAAA", entered: -3, made: SCRIPT }];
    const { mapData, modelRun } = MapImport.read(file);
    assert.deepEqual(mapData.mapPins[0].userFigures, { population: 1e7 }, "people kept in range, an unknown key dropped");
    assert.equal({}.polluted, undefined);
    assert.equal(modelRun.seats.short[0].entered, 0);
    assert.ok(!("made" in modelRun.seats.short[0]), "a figure that is no number is dropped");
    file.mapPins[0].userFigures = "forty thousand";
    assert.equal(MapImport.read(file).mapData.mapPins[0].userFigures, undefined, "a record that is no record is dropped");
});

test("a region's cultures, and the run's report of minority regions, keep to their rules", () => {
    const file = v4Map();
    const region = () => file.layerSets[0].levels[0].regions[0];
    region().cultures = [{ culture: "cultureAAAAAAAAA", share: 60 }, { culture: "cultureBBBBBBBBB", share: 30 }];
    file.modelRun = { ...savedModelRun(), regionCultures: { minority: [{ level: "realm", key: 1, culture: "cultureAAAAAAAAA", share: 0.3 }] } };
    const kept = MapImport.read(structuredClone(file));
    const keptRegion = kept.mapData.layerSets[0].levels[0].regions[0];
    assert.deepEqual(keptRegion.cultures, region().cultures, "kept as given, the rest Unassigned");
    assert.deepEqual(kept.modelRun.regionCultures, file.modelRun.regionCultures);
    assert.equal(kept.corrected, 0);

    region().cultures = [{ culture: SCRIPT, share: 10 }, { culture: "cultureAAAAAAAAA", share: 70.5 }, { culture: "cultureAAAAAAAAA", share: 10 }, "x", { culture: "cultureBBBBBBBBB", share: 20, __proto__: { polluted: true } }];
    file.modelRun.regionCultures.minority = [{ level: "empire", key: -1, culture: SCRIPT, share: 7 }];
    const { mapData, modelRun } = MapImport.read(structuredClone(file));
    assert.deepEqual(mapData.layerSets[0].levels[0].regions[0].cultures, [{ culture: "cultureAAAAAAAAA", share: null }, { culture: "cultureBBBBBBBBB", share: null }], "no id, a repeat and no entry dropped; a share that is no whole percent takes the shares away");
    assert.equal({}.polluted, undefined);
    assert.deepEqual(modelRun.regionCultures.minority[0], { key: 0, share: 1 }, "a level and culture that break their rules are dropped, figures kept in range");
    region().cultures = [{ culture: "cultureAAAAAAAAA", share: 80 }, { culture: "cultureBBBBBBBBB", share: 40 }];
    assert.deepEqual(MapImport.read(structuredClone(file)).mapData.layerSets[0].levels[0].regions[0].cultures.map((entry) => entry.share), [null, null], "shares over 100 in all are taken away");
    region().cultures = "Hillfolk";
    assert.equal(MapImport.read(file).mapData.layerSets[0].levels[0].regions[0].cultures, undefined, "a list that is no list is dropped");
});

test("a run's fingerprint of the map's own items it read keeps to its rules", () => {
    const file = v4Map();
    const inputs = { routes: "302dc36a", seats: "ea11758b", regions: "", rivers: "5c5cca25", features: "0badf00d", influences: "811c9dc5" };
    file.modelRun = { ...savedModelRun(), inputs };
    const kept = MapImport.read(structuredClone(file)).modelRun;
    assert.deepEqual(kept.inputs, { routes: "302dc36a", seats: "ea11758b", rivers: "5c5cca25", features: "0badf00d", influences: "811c9dc5" }, "an empty value is no key, so dropped");
    file.modelRun.inputs = { routes: SCRIPT, seats: 7, rivers: "5c5cca25", extra: "x", __proto__: { polluted: true } };
    const { modelRun } = MapImport.read(file);
    assert.deepEqual(modelRun.inputs, { rivers: "5c5cca25" }, "what is no key is dropped, and nothing else is kept");
    assert.equal({}.polluted, undefined);
});

test("a custom river's label and the source of its name keep to their rules", () => {
    const file = v4Map();
    file.manualRivers = [{ id: "riverAAAAAAAAAAA", name: "Silverrun", points: [{ x: 0, y: 0 }], width: 4, nameSource: "random", nameRoll: 2, label: { visibility: "gm", fontSize: 2, x: 10, y: 20, quickStyle: "label-style-river" } }];
    const kept = MapImport.read(structuredClone(file)).mapData.manualRivers[0];
    assert.deepEqual([kept.nameSource, kept.nameRoll, kept.label.visibility, kept.label.fontSize, kept.label.x, kept.label.quickStyle], ["random", 2, "gm", 2, 10, "label-style-river"]);
    file.manualRivers[0].nameSource = SCRIPT;
    file.manualRivers[0].label = { visibility: "everyone", fontFamily: SCRIPT, x: "far", __proto__: { polluted: true } };
    const cleaned = MapImport.read(file).mapData.manualRivers[0];
    assert.notEqual(cleaned.nameSource, SCRIPT);
    assert.ok(!("visibility" in (cleaned.label ?? {})) && !("x" in (cleaned.label ?? {})), "an unknown visibility and a position that is no number are dropped");
    assert.notEqual(cleaned.label?.fontFamily, SCRIPT);
    assert.equal({}.polluted, undefined);
});

test("a fill-in's fingerprint of what it read keeps to its rules", () => {
    const file = v4Map();
    file.infillInputs = { places: "302dc36a", routes: "ea11758b", influences: "811c9dc5" };
    assert.deepEqual(MapImport.read(structuredClone(file)).mapData.infillInputs, file.infillInputs);
    file.infillInputs = { places: SCRIPT, routes: 7, influences: "811c9dc5", extra: "x", __proto__: { polluted: true } };
    assert.deepEqual(MapImport.read(file).mapData.infillInputs, { influences: "811c9dc5" }, "what is no key is dropped, and nothing else is kept");
    assert.equal({}.polluted, undefined);
});

test("a colour such as red;background:url(…) never passes, in a file or in the inspector", () => {
    const file = v4Map();
    file.mapPins[0].color = HOSTILE_COLOUR;
    file.mapLabels[0].fillColor = HOSTILE_COLOUR;
    file.layerSets[0].levels[0].regions[0].fillColor = HOSTILE_COLOUR;
    file.layerSets[0].levels[0].style.lineColor = HOSTILE_COLOUR;
    file.customRouteStyles[0].color = HOSTILE_COLOUR;
    file.params.cartography = { ...file.params.cartography, borderColor: HOSTILE_COLOUR };
    file.customBiomes[0].color = ["red", 0, 0];
    const { mapData, corrected } = MapImport.read(file);
    assert.equal(corrected, 7);
    assert.ok(!JSON.stringify(mapData).includes("url("));
    assert.ok(!("color" in mapData.mapPins[0]), "dropped, so the load path's default applies");

    // The inspector keeps the object's own value when a typed one fails
    const pin = { color: "#123456", visibility: "gm", scale: 1, name: "Harbour" };
    assert.deepEqual(typed("pin", { color: HOSTILE_COLOUR, visibility: "constructor", scale: Number.NaN, name: "x".repeat(500) }, pin), { color: "#123456", visibility: "gm", scale: 1, name: "x".repeat(FILRODENSWMB.LIMITS.TEXT.NAME) });
    assert.deepEqual(typed("region", { fillColor: "transparent", label: { fillColor: HOSTILE_COLOUR, fontFamily: 'Cinzel"; color: red' } }, { fillColor: "#000000", label: { fillColor: "#ffffff", fontFamily: "Cinzel" } }), { fillColor: "transparent", label: { fillColor: "#ffffff", fontFamily: "Cinzel" } });
});

test("enums, numbers, font names and image sources are checked by their rules", () => {
    assert.equal(Sanitize.oneOf("constructor", ["solid", "dashed"]), null);
    assert.equal(Sanitize.number(Number.POSITIVE_INFINITY), null);
    assert.equal(Sanitize.number(5, { min: 0, max: 1 }), 1);
    assert.equal(Sanitize.fontFamily("Noto Serif"), "Noto Serif");
    assert.equal(Sanitize.fontFamily("Fell'); background: url(x"), null);
    assert.equal(Sanitize.imageSource("worlds/w/fwmb-assets/a.webp"), "worlds/w/fwmb-assets/a.webp");
    for (const bad of ["javascript:alert(1)", "https://example.com/x.png", "../../etc/passwd", "/abs/x.png", "a.png');background:url(x", "data:text/html;base64,PHNjcmlwdD4="]) assert.equal(Sanitize.imageSource(bad), null, bad);
    assert.equal(Sanitize.imageSource("https://assets.forge-vtt.com/x.png", { remote: true }), "https://assets.forge-vtt.com/x.png");
    assert.equal(Sanitize.imageSource("data:image/png;base64,iVBORw0KGgo="), "data:image/png;base64,iVBORw0KGgo=");

    const file = v4Map();
    file.mapDecorations[0].src = "javascript:alert(1)";
    file.mapRoutes = [{ id: "routeAAAAAAAAAAA", style: "constructor", mode: "__proto__", waypoints: [1, -1, 2.5, "x", 3], legs: [[1, "x", 3]], transport: "road" }];
    file.history = [{ layer: "terrain", tool: "raise;", size: "huge", points: [{ x: 1, y: 2 }, { x: "a" }, [3, 4], 5] }];
    file.customBiomes[0].behavesLike = "DEEP_OCEAN";
    file.customBiomes[0].properties = { farming: 0.5, cover: 0, travel: "slow", raiders: 2, __proto__: { polluted: true }, food: 9 };
    file.cultures[0].habitat.temperature = [0.6, 0.2];
    file.cultures[0].habitat.relief = ["low", 1];
    file.cultures[0].openness = 7;
    file.cultures[0].homelands.push({ x: "1", y: 2 }, [3, 4]);
    file.cultures[0].names = { form: "patronymic", order: "<b>first</b>", lineage: null, wife: "keeps", lists: { m: "Ann" } };
    file.cultures[0].households = { heads: "kings" };
    file.thematic = { fill: "__proto__", opacity: 40 };
    file.travel = { mode: "dragon", season: "monsoon", speeds: { foot: 5000, sea: -3, riverUp: "fast" }, start: { x: 10, y: "2" } };
    file.manualRivers = [
        { id: "riverAAAAAAAAAAA", name: "Text width", points: [{ x: 0, y: 0 }], width: "6" },
        { id: "riverBBBBBBBBBBB", name: "Word width", points: [{ x: 0, y: 0 }], width: "wide" },
    ];
    const { mapData } = MapImport.read(file);
    assert.equal(mapData.manualRivers[0].width, 6, "a river's width saved as text by an older version is read as its number");
    assert.ok(!("width" in mapData.manualRivers[1]), "a width that is no number is dropped");
    assert.deepEqual(mapData.travel, { speeds: { foot: FILRODENSWMB.TRAVEL_TIME.SPEED_RANGE.MAX, sea: FILRODENSWMB.TRAVEL_TIME.SPEED_RANGE.MIN } }, "an unknown way of travel or season, a speed that is no number and a broken start are dropped; speeds are kept in range");
    assert.deepEqual(mapData.thematic, { opacity: FILRODENSWMB.THEMATIC.OPACITY_RANGE.MAX }, "an unknown thematic layer is dropped and the opacity kept in range");
    assert.ok(!("temperature" in mapData.cultures[0].habitat) && !("relief" in mapData.cultures[0].habitat), "a band must be two numbers, low first");
    assert.equal(mapData.cultures[0].openness, 1);
    assert.deepEqual(mapData.cultures[0].homelands, [{ x: 12, y: 30 }, { x: 80, y: 44.5 }]);
    assert.deepEqual(mapData.cultures[0].names, { form: "patronymic", lineage: null, wife: "keeps" }, "a culture's names settings (N3): known choices or Automatic (null); an unknown one dropped, read as Automatic; the deferred lists not kept");
    assert.deepEqual(mapData.cultures[0].households, {});
    assert.ok(!("src" in mapData.mapDecorations[0]));
    assert.ok(!("behavesLike" in mapData.customBiomes[0]), "Behaves like names only a land biome the generator knows");
    assert.deepEqual(mapData.customBiomes[0].properties, { farming: 0.5, cover: 0.1, raiders: 2 }, "a biome's own numbers keep only known properties, in range: cover 0 is raised to its least (clearing divides by it); a word and an unknown key are dropped");
    assert.equal({}.polluted, undefined);
    assert.deepEqual(mapData.mapRoutes[0], { id: "routeAAAAAAAAAAA", waypoints: [1, 3], legs: [[1, 3]], transport: "road" });
    assert.deepEqual(mapData.history[0], { layer: "terrain", points: [{ x: 1, y: 2 }, [3, 4], 5] });
});

test("an image is known by its bytes: an SVG renamed .png is an SVG, and an unknown file is refused", async () => {
    const svg = new TextEncoder().encode(`<?xml version="1.0"?>\n<!-- icon --><svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(2)</script></svg>`);
    assert.equal(ImageCheck.sniff(svg), "svg");
    assert.equal(ImageCheck.sniff(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])), "png");
    assert.equal(ImageCheck.sniff(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), "jpeg");
    assert.equal(ImageCheck.sniff(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ")), "webp");
    assert.equal(ImageCheck.sniff(new TextEncoder().encode("<html><body>not an image</body></html>")), null);

    // Named and typed as a PNG, it is still an SVG; with no browser to clean it with, it is refused
    // rather than passed through (the browser test checks the cleaning itself)
    const renamed = new File([svg], "icon.png", { type: "image/png" });
    await assert.rejects(ImageCheck.checkFile(renamed), refusedFor("image"));
    await assert.rejects(ImageCheck.checkFile(new File([new TextEncoder().encode("<html></html>")], "x.png")), refusedFor("image"));

    // Raster images are decoded to prove they are images, within the size limits
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
    const decodeAs = (width, height) => async () => ({ width, height, close() {} });
    assert.equal((await ImageCheck.check(png, { decode: decodeAs(100, 50) })).type, "png");
    await assert.rejects(ImageCheck.check(png, { decode: decodeAs(9000, 10) }), refusedFor("image"));
    await assert.rejects(ImageCheck.check(png, { decode: () => Promise.reject(new Error("broken")) }), refusedFor("image"));
    await withLimit("IMAGE", "BYTES", 4, () => assert.rejects(ImageCheck.check(png, { decode: decodeAs(1, 1) }), refusedFor("image")));

    // A data URL is retyped by what its bytes are
    const url = `data:image/webp;base64,${Buffer.from(png).toString("base64")}`;
    assert.ok((await ImageCheck.checkDataUrl(url, { decode: decodeAs(4, 4) })).startsWith("data:image/png;base64,"));
});

// ------------------------------------------------------------------ text limits

test("text past its limit refuses an import, naming where, and an export lists every one", () => {
    const file = v4Map();
    file.mapPins[0].description = "d".repeat(FILRODENSWMB.LIMITS.TEXT.DESCRIPTION + 1);
    file.mapLabels[0].name = "l".repeat(FILRODENSWMB.LIMITS.TEXT.LABEL + 1);
    file.mapUnit = "u".repeat(FILRODENSWMB.LIMITS.TEXT.NAME + 1);
    let refusal;
    assert.throws(
        () => MapImport.read(file),
        (error) => {
            refusal = error;
            return refusedFor("textTooLong")(error);
        },
    );
    const message = Sanitize.refusalMessage(refusal, i18n);
    assert.equal(message, `This file can’t be imported: the map unit of the map is ${FILRODENSWMB.LIMITS.TEXT.NAME + 1} characters long, and the limit is ${FILRODENSWMB.LIMITS.TEXT.NAME}. 2 more texts are over their limits too.`);

    // Raising the limit (as for testing) lets the same file in
    withLimit("TEXT", "DESCRIPTION", 1e6, () => withLimit("TEXT", "LABEL", 1e6, () => assert.ok(MapImport.read(v4Map()))));

    const entries = overLimit(file, { "FILRODENSWMB.UI.LimitFieldName": "n".repeat(FILRODENSWMB.LIMITS.TEXT.NAME + 1) });
    assert.deepEqual(
        entries.map((entry) => Sanitize.limitLine(entry, i18n)),
        [
            `the map: name, ${FILRODENSWMB.LIMITS.TEXT.NAME + 1} characters (the limit is ${FILRODENSWMB.LIMITS.TEXT.NAME})`,
            `the map: map unit, ${FILRODENSWMB.LIMITS.TEXT.NAME + 1} characters (the limit is ${FILRODENSWMB.LIMITS.TEXT.NAME})`,
            `the pin “Harbour”: description, ${FILRODENSWMB.LIMITS.TEXT.DESCRIPTION + 1} characters (the limit is ${FILRODENSWMB.LIMITS.TEXT.DESCRIPTION})`,
            `the label “${"l".repeat(40)}…”: text, ${FILRODENSWMB.LIMITS.TEXT.LABEL + 1} characters (the limit is ${FILRODENSWMB.LIMITS.TEXT.LABEL})`,
        ],
    );
    assert.deepEqual(overLimit(v4Map()), []);
});

test("every refusal has a localised message", () => {
    for (const reason of ["tooLarge", "notMap", "notStyles", "damaged", "image"]) {
        const message = Sanitize.refusalMessage(new ImportRefusal(reason), i18n);
        assert.ok(!message.startsWith("FILRODENSWMB.") && !/\{\w+\}/.test(message), `${reason}: ${message}`);
    }
});

// ------------------------------------------------------------------ names

test("an exported file carries the map's name, as typed, and an older file without one reads as null", () => {
    const named = MapImport.read(JSON.parse(JSON.stringify(MapJson.toExport(v4Map(), {}, "Harbour Town"))));
    assert.equal(named.name, "Harbour Town");
    assert.ok(!("name" in named.mapData), "kept apart from the map data, as a save keeps it");
    assert.equal(MapImport.read(v4Map()).name, null);
    const blank = v4Map();
    blank.name = "   ";
    assert.equal(MapImport.read(blank).name, null);
    const long = v4Map();
    long.name = "n".repeat(FILRODENSWMB.LIMITS.TEXT.NAME + 1);
    assert.throws(() => MapImport.read(long), refusedFor("textTooLong"));
});

test("an imported map keeps its name, numbered only when a saved map already has it", () => {
    const numbered = (name, number) => i18n.format("FILRODENSWMB.UI.NumberedMapName", { name, number });
    assert.equal(MapNames.fromFileName("fwmb_harbour.json", "Unnamed map"), "harbour");
    assert.equal(MapNames.fromFileName(".json", "Unnamed map"), "Unnamed map");
    assert.equal(MapNames.fromFileName(`${"x".repeat(300)}.json`, "U").length, FILRODENSWMB.LIMITS.TEXT.NAME);
    assert.equal(MapNames.unique("Harbour", ["Coast"], numbered), "Harbour");
    assert.equal(MapNames.unique("Harbour", ["Harbour", "Harbour (2)"], numbered), "Harbour (3)");
    assert.deepEqual(MapNames.namesIn([{ name: "A", children: [{ name: "B", children: [] }] }, { name: "C" }]), ["A", "B", "C"]);
});

test("a drawn decoration's fields are kept to their rules: unknown kinds, designs and colors go, numbers stay in range, titles are plain text within their limit", () => {
    const file = v4Map();
    file.mapDecorations.push({
        id: "roseAAAAAAAAAAAA",
        type: "decoration",
        name: "Compass rose",
        kind: "compass",
        design: "classic",
        size: 144,
        x: 10,
        y: 10,
        colors: { light: "#f3e9cf", dark: HOSTILE_COLOUR, letter: "#123456", glow: "#ffffff" },
        fontFamily: "Cinzel",
        bold: true,
        points: 12,
        rings: 5,
        north: "fleur",
        letters: "every",
        letterSize: 0.3,
        upright: "yes",
        backingOpacity: 0.85,
        title: SCRIPT,
        subtitle: "In the fourth age",
        maxWidth: 4,
    });
    file.mapDecorations.push({ id: "plateAAAAAAAAAAA", type: "decoration", name: "Cartouche", kind: "cartouche", design: "ribbon", titleSource: "elsewhere", subtitleFontFamily: "EB Garamond", subtitleItalic: "no", capitals: true, x: 5, y: 5 });
    file.mapDecorations.push({ id: "oddAAAAAAAAAAAAA", type: "decoration", name: "Odd", kind: "sundial", design: "nonsense", size: -3, fontFamily: "Fell'); background: url(x", x: 1, y: 1 });
    const { mapData } = MapImport.read(file);
    const [, rose, plate, odd] = mapData.mapDecorations;
    assert.deepEqual([plate.kind, plate.design, plate.subtitleFontFamily, plate.capitals], ["cartouche", "ribbon", "EB Garamond", true]);
    assert.ok(!("titleSource" in plate) && !("subtitleItalic" in plate), "an unknown title source and a non-boolean italic are dropped");
    assert.deepEqual(rose.colors, { light: "#f3e9cf", letter: "#123456" }, "a hostile colour and an unknown colour key are dropped");
    assert.deepEqual([rose.kind, rose.design, rose.size, rose.fontFamily, rose.bold, rose.north, rose.letterSize, rose.backingOpacity], ["compass", "classic", 144, "Cinzel", true, "fleur", 0.3, 0.85]);
    for (const dropped of ["points", "letters", "upright"]) assert.ok(!(dropped in rose), `${dropped} outside its rule is dropped`);
    assert.deepEqual([rose.rings, rose.maxWidth], [2, 1], "numbers are kept in their ranges");
    assert.equal(rose.title, SCRIPT, "markup in a title is kept as plain text");
    assert.equal(rose.subtitle, "In the fourth age");
    const long = v4Map();
    long.mapDecorations.push({ id: "roseBBBBBBBBBBBB", type: "decoration", name: "Cartouche", kind: "cartouche", subtitle: "x".repeat(Sanitize.textLimit("name") + 1), x: 1, y: 1 });
    let refusal;
    assert.throws(
        () => MapImport.read(long),
        (error) => {
            refusal = error;
            return refusedFor("textTooLong")(error);
        },
        "an over-long subtitle refuses the import, as every over-long text does",
    );
    assert.match(Sanitize.refusalMessage(refusal, i18n), /the subtitle of the decoration/);
    assert.equal(typed("decoration", { subtitle: "y".repeat(5000) }, {}).subtitle.length, Sanitize.textLimit("name"), "the inspector cuts it to the limit");
    for (const dropped of ["kind", "design", "fontFamily"]) assert.ok(!(dropped in odd), `an unknown or unsafe ${dropped} is dropped`);
    assert.equal(odd.size, 1, "a negative size is raised to the least");
    const applied = typed("decoration", { design: "sundial", letters: "all", colors: { accent: "red;x", dark: "#000000" } }, rose);
    assert.deepEqual([applied.design, applied.letters, applied.colors.accent, applied.colors.dark], ["classic", "all", undefined, "#000000"], "the inspector keeps the current value where a typed one fails");
});

test("where a name came from and its roll are kept to their rules", () => {
    const file = v4Map();
    const [region] = file.layerSets[0].levels[0].regions;
    Object.assign(region, { nameSource: "random", nameRoll: 4 });
    Object.assign(file.mapPins[0], { nameSource: "<b>typed</b>", nameRoll: -1 });
    const { mapData } = MapImport.read(file);
    const kept = mapData.layerSets[0].levels[0].regions[0];
    assert.deepEqual([kept.nameSource, kept.nameRoll], ["random", 4]);
    assert.ok(!("nameSource" in mapData.mapPins[0]), "an unknown source is dropped");
    assert.equal(mapData.mapPins[0].nameRoll, 0, "a roll is kept in its range, as every number is");
    assert.equal(typed("route", { nameSource: "<i>random</i>" }, { nameSource: "typed" }).nameSource, "typed", "the inspector's check keeps the route's own source");
    // A map saved before names had sources reads as it did: no field, nothing added
    const older = MapImport.read(v4Map()).mapData;
    assert.ok(!("nameSource" in older.mapPins[0]) && !("nameSource" in older.layerSets[0].levels[0].regions[0]));
});

test("a region's Independent choice and the parent a run gave it are true or false, and absent on older maps", () => {
    const file = v4Map();
    const [region] = file.layerSets[0].levels[0].regions;
    Object.assign(region, { independent: true, parentFromRun: "<b>yes</b>" });
    const { mapData } = MapImport.read(file);
    const kept = mapData.layerSets[0].levels[0].regions[0];
    assert.equal(kept.independent, true);
    assert.ok(!("parentFromRun" in kept), "a value that is not true or false is dropped");
    assert.equal(typed("region", { independent: "true" }, { independent: false }).independent, false, "the inspector keeps the region's own");
    const older = MapImport.read(v4Map()).mapData.layerSets[0].levels[0].regions[0];
    assert.ok(!("independent" in older) && !("parentFromRun" in older), "nothing is added to a region saved before");
});

test("a culture's climate is biomes or zones, its biomes ids and its zones rule rows; a realm's ruling culture is a culture's id; a drawn region's figures keep to their rules; an older culture reads as it did", () => {
    const file = v4Map();
    Object.assign(file.cultures[0].habitat, {
        climate: "<script>",
        biomes: [7, "8", -2, 999, 10.5, 40],
        zones: [{ elevation: [[0.2, 0.8, false, false]], moisture: [[0, 1, true, true]], temperature: [[0.1, 0.4, false, false], ["x", 1]] }, "zone"],
    });
    const [region] = file.layerSets[0].levels[0].regions;
    region.generated = { run: "r1", kind: "realm", sourceId: 0, rulingCulture: "<b>c</b>", edited: false, locked: false };
    const { mapData } = MapImport.read(file);
    const habitat = mapData.cultures[0].habitat;
    assert.ok(!("climate" in habitat), "an unknown climate is dropped");
    assert.deepEqual(habitat.biomes, [7, 40], "whole biome ids in range only");
    assert.deepEqual(habitat.zones, [{ elevation: [[0.2, 0.8, false, false]], moisture: [[0, 1, true, true]], temperature: [[0.1, 0.4, false, false]] }]);
    assert.ok(!("rulingCulture" in mapData.layerSets[0].levels[0].regions[0].generated), "not an id");
    file.cultures[0].habitat.climate = "biomes";
    region.generated.rulingCulture = "cultureAAAAAAAAA";
    const again = MapImport.read(file).mapData;
    assert.equal(again.cultures[0].habitat.climate, "biomes");
    assert.equal(again.layerSets[0].levels[0].regions[0].generated.rulingCulture, "cultureAAAAAAAAA");
    // What a run made of a drawn region: its figures, to their rules
    region.modelled = { run: "r1", kind: "realm", tier: "kingdom", sourceId: 2, population: -5, culture: "cultureAAAAAAAAA", rulingCulture: 7, edited: true };
    const modelled = MapImport.read(file).mapData.layerSets[0].levels[0].regions[0].modelled;
    assert.deepEqual({ ...modelled, population: undefined }, { run: "r1", kind: "realm", tier: "kingdom", sourceId: 2, population: undefined, culture: "cultureAAAAAAAAA", rulingCulture: 7 }, "an unknown field is dropped");
    assert.ok(modelled.population >= 0, "a count is never negative");
    const older = MapImport.read(v4Map()).mapData.cultures[0].habitat;
    assert.ok(!("climate" in older) && !("biomes" in older) && !("zones" in older), "nothing is added to a culture saved before");
    assert.deepEqual(older.temperature, [0, 0.4]);
});

test("a natural feature's label keeps its feature record within its rules", () => {
    const file = v4Map();
    Object.assign(file.mapLabels[0], { feature: { kind: "sea", cell: 8, runs: [3, 10, 5, 4, 9, 7], x: 5, y: 5, rotation: 0, fontSize: 3.2, text: "Grey Sea", style: "label-style-ocean-sea" } });
    file.mapLabels.push({ ...file.mapLabels[0], id: "labelBBBBBBBBBBB", feature: { kind: "volcano", cell: -2, runs: [1, "x", 2], path: [{ x: 1, y: 2 }, { x: "evil" }], text: SCRIPT, style: "a b" } });
    const { mapData } = MapImport.read(file);
    const [kept, odd] = mapData.mapLabels;
    assert.deepEqual(kept.feature, { kind: "sea", cell: 8, runs: [3, 10, 5, 4, 9, 7], x: 5, y: 5, rotation: 0, fontSize: 3.2, text: "Grey Sea", style: "label-style-ocean-sea" });
    assert.ok(!("kind" in odd.feature) && !("style" in odd.feature), "an unknown kind and a bad style id are dropped");
    assert.equal(odd.feature.cell, 1, "a cell size is kept in its range");
    assert.deepEqual(odd.feature.runs, [1, 2]);
    assert.deepEqual(odd.feature.path, [{ x: 1, y: 2 }]);
    assert.equal(odd.feature.text, SCRIPT, "the text it was given stays plain text");
    assert.ok(!("feature" in MapImport.read(v4Map()).mapData.mapLabels[0]), "a label with none reads as before");
});

test("a culture's Dwelling and mining affinity, and Peoples and realms' Underground settings, keep to their rules; an older culture and map read as they did", () => {
    const file = v4Map();
    Object.assign(file.cultures[0], { dwelling: "<script>", miningAffinity: 7 });
    file.generatorSettings.underground = { settlements: "yes", mines: false, extra: SCRIPT };
    const { mapData } = MapImport.read(file);
    assert.ok(!("dwelling" in mapData.cultures[0]), "an unknown Dwelling is dropped (it reads as on the surface)");
    assert.ok(mapData.cultures[0].miningAffinity <= 1 && mapData.cultures[0].miningAffinity >= -1, "kept within -1 to 1");
    assert.deepEqual(mapData.generatorSettings.underground, { mines: false }, "true or false only, unknown fields dropped");
    Object.assign(file.cultures[0], { dwelling: "underground", miningAffinity: -0.4 });
    file.generatorSettings.underground = { settlements: true, mines: true };
    const again = MapImport.read(file).mapData;
    assert.equal(again.cultures[0].dwelling, "underground");
    assert.equal(again.cultures[0].miningAffinity, -0.4);
    assert.deepEqual(again.generatorSettings.underground, { settlements: true, mines: true });
    const older = MapImport.read(v4Map()).mapData;
    assert.ok(!("dwelling" in older.cultures[0]) && !("miningAffinity" in older.cultures[0]) && !("underground" in older.generatorSettings), "nothing is added to a map saved before");
    // The inspector's values go through the same rules
    assert.equal(typed("culture", { dwelling: "sky", miningAffinity: "0.5" }, { dwelling: "both" }).dwelling, "both", "an unknown choice keeps the current one");
});

test("an Underground map's file (Sub B2b1, B2b1b): hostile caverns and tunnels kept as plain text or dropped, every route a tunnel, heights out of the band given again", async () => {
    const { UndergroundFile } = await import("../../src/studios/world/layers/UndergroundFile.js");
    const { Water } = await import("../../src/studios/world/layers/Water.js");
    const network = { version: 1, seed: 7, band: { top: 0.5, bottom: 2 }, settings: {}, kmPerPx: 2, spacingPx: 50, rootW: 100, rootH: 100, stats: {} };
    const mesh = createMeshBlock({ mapWidth: 100, mapHeight: 100, seed: "s", params: {} });
    const square = [10, 10, 16, 10, 16, 16, 10, 16];
    const raw = {
        version: 1,
        number: 1,
        name: SCRIPT,
        seed: "s",
        band: { top: 0.5, bottom: 2 },
        settings: { fracture: "__proto__", waterLevel: 7, lakes: "<script>" },
        mesh,
        network,
        caverns: [
            { id: "c0_0", kind: "cavern", points: square, rockM: 900, name: SCRIPT, onclick: "alert(1)", generated: { kind: "cavern", site: [0, 0], edited: "yes" } },
            { id: "__proto__", kind: "cavern", points: square, rockM: 900 },
            { id: "c1_0", kind: "constructor", points: square, rockM: 900 },
            { id: "c2_0", kind: "cavern", points: square.map(String), rockM: 900 },
            // Heights (Sub B2b1b): out of the band, out of order, not numbers, a draw past 1
            { id: "c3_0", points: square, rockM: 900, floorM: 9e9, ceilingM: 600, mouthM: 700, pool: 0.5, fill: 0.5 },
            { id: "c4_0", points: square, rockM: 900, floorM: 1500, ceilingM: 1600, mouthM: 1550, pool: 0.5, fill: 0.5 },
            { id: "c5_0", points: square, rockM: 900, floorM: "__proto__", ceilingM: {}, mouthM: [], pool: 5, fill: -1 },
        ],
        removed: ["constructor", "c9_9"],
        routes: [
            { id: "tunnelAAAAAAAAAA", name: SCRIPT, description: SCRIPT, transport: "road", class: "constructor", quickStyle: SCRIPT, waypoints: [1, 3], legs: [[1, 2, 3]], onload: "x" },
            { id: "tunnelBBBBBBBBBB", transport: "tunnel", waypoints: [1, "x", 3], legs: [[1, 3]] },
        ],
    };
    const read = UndergroundFile.read(raw);
    assert.equal(read.name, SCRIPT.slice(0, 60), "a map's name is plain text");
    assert.equal(read.settings.fracture, 0.5, "a setting that is no number its default");
    assert.deepEqual([read.settings.waterLevel, read.settings.lakes], [0.2, 0.5], "out of range, or no number: its default");
    assert.deepEqual(read.caverns.map((cavern) => cavern.id), ["c0_0", "c1_0", "c3_0", "c4_0", "c5_0"], "a cavern of no id or shape dropped");
    assert.equal(read.caverns[1].kind, undefined, "a kind (B2b1's, or any other) left behind");
    // Heights that can't be read in the band, given again from the cavern's heart: in the band and in order
    const keyed = Water.fieldsOf(Water.fit([{ points: square, heart: null }], network)[0]);
    for (const cavern of read.caverns.slice(2)) {
        assert.ok(Water.hasHeights(cavern, network.band), `${cavern.id}'s heights in the band and in order`);
        assert.deepEqual(Water.fieldsOf(cavern), keyed, `${cavern.id}'s heights its own again`);
    }
    assert.equal(read.caverns[0].name, SCRIPT.slice(0, 60));
    assert.equal("onclick" in read.caverns[0], false, "unknown fields dropped");
    assert.equal(read.caverns[0].generated.edited, false, "true or false only");
    assert.deepEqual(read.removed, ["c9_9"]);
    assert.equal(read.routes.length, 2);
    const [first] = read.routes;
    assert.equal(first.transport, "tunnel", "every route of an Underground map a tunnel");
    assert.equal(first.class, null, "a class that is no tunnel's dropped");
    assert.equal("onload" in first, false);
    assert.ok(typeof first.name === "string" && typeof first.description === "string", "names and descriptions plain text");
    assert.deepEqual(read.routes[1].waypoints, [1, 3], "a waypoint that is no cell dropped");
    // Whatever the file held, writing it again gives only what was read
    assert.deepEqual(UndergroundFile.read(UndergroundFile.write(raw)), read);
});

test("the world's links (Sub B2b3): a link to a map not in the world, a shaft between bands that aren't neighbours, a cave mouth on a deeper band and a point outside the world dropped; names and readings kept as plain text", async () => {
    const { LINK_KINDS, MAP_TYPES, WorldRecord } = await import("../../src/kernel/worlds/WorldRecord.js");
    const world = {
        maps: [
            { id: "s", type: MAP_TYPES.SURFACE },
            { id: "u1", type: MAP_TYPES.UNDERGROUND, band: { top: 0.5, bottom: 2 } },
            { id: "u2", type: MAP_TYPES.UNDERGROUND, band: { top: 2, bottom: 4 } },
            { id: "u3", type: MAP_TYPES.UNDERGROUND, band: { top: 4, bottom: 6 } },
        ],
    };
    const root = { width: 1000, height: 500 };
    const base = { kind: LINK_KINDS.CAVE_MOUTH, x: 10, y: 10, upper: "s", lower: "u1" };
    const hostile = [
        { ...base, id: "a1", lower: "elsewhere" },
        { ...base, id: "a2", kind: LINK_KINDS.SHAFT, upper: "u1", lower: "u3" },
        { ...base, id: "a3", lower: "u2" },
        { ...base, id: "a4", x: 1001 },
        { ...base, id: "a5", y: Number.NaN },
        { ...base, id: "a6", __proto__: { polluted: true }, name: "<script>alert(1)</script>Kineley Delve", description: "<b>deep</b>", reading: { digest: "0123456789abcdef0123456789abcdef", height: 1240, slope: 4, land: "land", faces: 210, road: "<a href=x>the Kingsway</a>", nearest: [{ name: "<img onerror=x>Castford", km: 31, bearing: 12 }], culture: "<i>Hillfolk</i>" } },
    ];
    const links = WorldRecord.validLinks(world, hostile, root);
    assert.deepEqual(links.map((link) => link.id), ["a6"]);
    const [kept] = links;
    assert.equal(kept.name, "scriptalert(1)/scriptKineley Delve");
    assert.equal(kept.description, "bdeep/b");
    assert.equal(kept.reading.road, "a href=xthe Kingsway/a");
    assert.equal(kept.reading.nearest[0].name, "img onerror=xCastford");
    assert.equal(kept.reading.culture, "iHillfolk/i");
    assert.equal(Object.hasOwn(kept, "polluted"), false, "only its own fields copied");
});

test("a count the map keeps is a whole number: a file's fraction is rounded", () => {
    assert.equal(typed("pin", { userFigures: { population: 123.7 } }, {}).userFigures.population, 124);
});
