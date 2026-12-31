// The Generate tool's panel (GeneratePanel): its settings kept valid with the map, the fields that
// write them, the estimate, Out of date, the notices, and what the last run made; and the Output
// switches as a run writes them (Materialise on the synthetic island).
import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";

const { installPlatform, platform } = await import("../../src/platform/index.js");
let nextId = 0;
installPlatform({
    i18n: { localize: (key) => key, format: (key, data) => `${key} ${JSON.stringify(data)}`, lang: "en" },
    notify: { info() {}, warn() {}, error() {} },
    utils: { ...platform.utils, randomID: () => `g${String(++nextId).padStart(15, "0")}`, deepClone: (value) => structuredClone(value) },
});

const { FILRODENSWMB } = await import("../../src/config.js");
const { GeneratePanel } = await import("../../src/studios/world/app/GeneratePanel.js");
const { AgeEventRows } = await import("../../src/studios/world/app/AgeEventRows.js");
const { Generation } = await import("../../src/studios/world/app/Generation.js");
const { panelSettings, resolveOutput } = await import("../../src/studios/world/generator/GeneratorSettings.js");
const { materialise } = await import("../../src/studios/world/generator/Materialise.js");
const { runGenerator } = await import("../../src/studios/world/generator/Pipeline.js");
const { MeshSession } = await import("../../src/studios/world/mesh/MeshSession.js");
const { MATERIALISE_NAMES, materialiseStyles } = await import("../generator/helpers.mjs");
const { HEIGHT, WIDTH, syntheticMap } = await import("../generator/synthetic.mjs");

/** A studio stand-in: no run yet, no mesh, the default settings. */
function studio(extra = {}) {
    let renders = 0;
    return {
        uiState: { mapSeed: "MAPSEED", generatorSettings: null, generatorStale: false },
        layerSets: [],
        mapPins: [],
        mapRoutes: [],
        pinHistory: [],
        pinRedoStack: [],
        modelRun: null,
        currentParentId: null,
        meshSession: null,
        markDirty() {},
        view: { render: () => renders++ },
        get renders() {
            return renders;
        },
        ...extra,
    };
}

/** A field's event as the panel receives it. */
const fieldEvent = (type, target) => ({ type, target: { value: "", checked: false, ...target } });

// ------------------------------------------------------------------ settings and fields

test("the settings start at their defaults and stay valid however they arrive", () => {
    const settings = panelSettings();
    assert.equal(settings.seed, "");
    assert.equal(settings.nameBase, FILRODENSWMB.GENERATOR.DEFAULT_NAME_BASE);
    assert.deepEqual(settings.world, { density: 1, urbanisation: 1, realmSpacing: 1, fragmentation: 1 });
    assert.deepEqual(settings.output, resolveOutput());
    const odd = panelSettings({ seed: "  abc ", world: { density: 99, realmSpacing: "x" }, output: { duchies: false, counties: true, places: { town: false }, labels: "yes" } });
    assert.equal(odd.seed, "abc");
    assert.equal(odd.world.density, FILRODENSWMB.GENERATOR.WORLD.density.max);
    assert.equal(odd.world.realmSpacing, 1);
    assert.equal(odd.output.counties, false, "no counties without duchies");
    assert.equal(odd.output.places.town, false);
    assert.equal(odd.output.places.city, true);
    assert.equal(odd.output.labels, true);
});

test("a slider writes when let go, a text field when left, a tick at once; other fields are not the panel's", () => {
    const app = studio();
    const density = { name: "generator.world.density", type: "range", value: "2" };
    assert.equal(GeneratePanel.handleInput(app, fieldEvent("input", density)), true);
    assert.equal(GeneratePanel.settings(app).world.density, 1, "dragging writes nothing");
    GeneratePanel.handleInput(app, fieldEvent("change", density));
    assert.equal(GeneratePanel.settings(app).world.density, 2);
    GeneratePanel.handleInput(app, fieldEvent("change", { name: "generator.seed", type: "text", value: "Avalon" }));
    assert.equal(GeneratePanel.settings(app).seed, "Avalon");
    GeneratePanel.handleInput(app, fieldEvent("change", { name: "generator.output.duchies", type: "checkbox", checked: false }));
    assert.equal(GeneratePanel.settings(app).output.counties, false);
    assert.ok(app.renders > 0, "the panel redraws an Output change");
    assert.equal(GeneratePanel.handleInput(app, fieldEvent("change", { name: "seaLevel", type: "range", value: "0.5" })), false);
    GeneratePanel.handleInput(app, fieldEvent("change", { name: "generator.__proto__.polluted", type: "text", value: "x" }));
    assert.equal({}.polluted, undefined);
});

test("the Ages section: each age's row in brief; add copies the present's era and strife, remove, move earlier and later, each a run out of date", () => {
    let stale = 0;
    const app = studio({ uiState: { mapSeed: "M", generatorSettings: { ages: [{ era: "afterPlague", strife: "peaceful", event: { kind: "invasion", culture: "elves" } }] }, generatorStale: false, cultures: [{ id: "elves", name: "Elves" }] }, markGeneratorStale: () => stale++ });
    GeneratePanel.editAges(app, "add");
    const ages = GeneratePanel.settings(app).ages;
    assert.deepEqual(ages.map(({ era, strife, events }) => ({ era, strife, events })), [
        { era: "afterPlague", strife: "peaceful", events: [{ kind: "invasion", culture: "elves" }] },
        { era: "afterPlague", strife: "peaceful", events: [] },
    ], "a new age copies the present's era and strife, with no events");
    assert.equal(new Set(ages.map((age) => age.id)).size, 2, "each age its own id");
    const first = ages[0].id;
    GeneratePanel.editAges(app, "down", 0);
    assert.equal(GeneratePanel.settings(app).ages[1].id, first, "an age keeps its id as it moves");
    GeneratePanel.editAges(app, "up", 1);
    const rows = GeneratePanel.context(app).ages.rows;
    assert.match(rows[1].label, /GenerateAgePresent/);
    assert.equal(rows[0].summary, "FILRODENSWMB.UI.GenerateEraAfterPlague · FILRODENSWMB.UI.GenerateStrifePeaceful" + " · FILRODENSWMB.UI.GenerateAgeEventsOne {\"count\":1}");
    assert.equal(rows[1].summary, "FILRODENSWMB.UI.GenerateEraAfterPlague · FILRODENSWMB.UI.GenerateStrifePeaceful");
    assert.deepEqual([rows[0].canUp, rows[0].canDown, rows[1].canDown], [false, true, false]);
    GeneratePanel.editAges(app, "remove", 0);
    GeneratePanel.editAges(app, "remove", 0);
    assert.equal(GeneratePanel.settings(app).ages.length, 1, "at least one age");
    assert.ok(stale >= 4);
});

test("an age's events: each kind once, peoples events naming a free culture, the others a place; an older age's one event as a list of one", () => {
    const cultures = [{ id: "elves", name: "Elves" }, { id: "dwarves", name: "Dwarves" }];
    const age = { id: "a", events: [] };
    const first = AgeEventRows.firstFree(age, cultures);
    assert.deepEqual(first, { kind: "invasion", culture: "elves" }, "the first kind the age lacks, naming a free culture");
    age.events.push(first);
    assert.deepEqual(AgeEventRows.firstFree(age, cultures), { kind: "arrival", culture: "dwarves" }, "a second peoples event names the culture left");
    assert.deepEqual(AgeEventRows.fresh("civilWar", first, age, cultures), { kind: "civilWar", place: null });
    assert.deepEqual(AgeEventRows.fresh("famine", first, age, cultures), { kind: "famine" });
    assert.deepEqual(AgeEventRows.fresh("migration", first, age, cultures, "dwarves"), { kind: "migration", culture: "dwarves" });
    assert.equal(AgeEventRows.firstFree({ id: "b", events: [] }, []).kind, "plague", "without cultures no peoples event");
    const app = studio({ uiState: { mapSeed: "M", generatorSettings: null, generatorStale: false, cultures } });
    const rows = AgeEventRows.rows(app, { id: "a", events: [first, { kind: "civilWar", place: null }] }).rows;
    const kinds = rows[0].groups.flatMap((group) => group.kinds);
    assert.deepEqual(rows[0].groups.map((group) => group.label), ["FILRODENSWMB.UI.GenerateEventGroupPeoples", "FILRODENSWMB.UI.GenerateEventGroupHardship", "FILRODENSWMB.UI.GenerateEventGroupRealms", "FILRODENSWMB.UI.GenerateEventGroupProsperity"]);
    assert.equal(kinds.find((kind) => kind.value === "civilWar").disabled, true, "a kind already in the age cannot be chosen again");
    assert.equal(rows[0].hint, "FILRODENSWMB.UI.GenerateEventHintInvasion");
    assert.equal(rows[1].placeLabel, "FILRODENSWMB.UI.GenerateEventPlaceLargestRealm");
    // After a run, the present's realm events name the realm they act on, as the map shows it
    const level = { id: "realms", regions: [{ name: "Persteria", generated: { run: "r1", kind: "realm", population: 5 } }, { name: "Thaxted", generated: { run: "r1", kind: "realm", population: 9 } }] };
    const ran = studio({ uiState: { mapSeed: "M", generatorSettings: null, generatorStale: false, cultures }, modelRun: { run: "r1" }, meshSession: { layerSets: [{ levels: [level] }], regionAt: (id, x) => (id === "realms" && x < 50 ? level.regions[0] : null) } });
    const named = (events, present) => AgeEventRows.rows(ran, { id: "a", events }, { present }).rows.map((row) => row.placeLabel);
    assert.deepEqual(named([{ kind: "civilWar", place: null }, { kind: "union", place: { x: 10, y: 1 } }, { kind: "collapse", place: { x: 90, y: 1 } }], true), [
        'FILRODENSWMB.UI.GenerateEventPlaceLargestNamed {"name":"Thaxted"}',
        'FILRODENSWMB.UI.GenerateEventPlaceInRealm {"name":"Persteria"}',
        "FILRODENSWMB.UI.GenerateEventPlaceNearestRealm",
    ]);
    assert.deepEqual(named([{ kind: "civilWar", place: null }], false), ["FILRODENSWMB.UI.GenerateEventPlaceLargestRealm"], "an earlier age's realms are not the map's");
    const older = studio({ uiState: { mapSeed: "M", generatorSettings: { ages: [{ era: "highMedieval", strife: "troubled", event: { kind: "arrival", culture: "elves" } }] }, generatorStale: false, cultures } });
    assert.deepEqual(GeneratePanel.settings(older).ages[0].events, [{ kind: "arrival", culture: "elves" }]);
    assert.match(AgeEventRows.label({ kind: "arrival", culture: "elves" }, cultures), /GenerateEventArrival .*Elves/);
    assert.equal(AgeEventRows.label({ kind: "arrival", culture: "gone" }, []), null, "a culture since deleted names no event");
});

// ------------------------------------------------------------------ estimate, staleness, notices, results

test("each World slider double-clicks back to its default", () => {
    const { world } = GeneratePanel.context(studio());
    assert.equal(world.length, 4);
    for (const field of world) assert.equal(field.resetTo, String(FILRODENSWMB.GENERATOR.WORLD[field.name.split(".").at(-1)].default), field.name);
});

test("the estimate grows with the map and warns past a minute", () => {
    const small = GeneratePanel.estimateSeconds({ width: 1000, height: 1000, modelCount: 2000, cellCount: 60000 });
    const large = GeneratePanel.estimateSeconds({ width: 2000, height: 1600, modelCount: 14293, cellCount: 200000 });
    assert.ok(small < large);
    assert.ok(large > 2 && large < 6, `P0JBVA is about 3 s (${large.toFixed(1)})`);
    assert.equal(GeneratePanel.estimateSeconds(null), null);
    const huge = studio({ meshSession: { mesh: { width: 4000, height: 4000, modelCount: 120000, cellCount: 1e6 } } });
    const estimate = GeneratePanel.context(huge).estimate;
    assert.equal(estimate.unit, "FILRODENSWMB.UI.UnitMinutes");
    assert.equal(estimate.long, true);
    const mesh = { width: 2000, height: 1600, modelCount: 14293, cellCount: 200000 };
    const three = studio({ meshSession: { mesh }, uiState: { mapSeed: "M", generatorSettings: { ages: [{}, {}, {}] }, generatorStale: false } });
    assert.ok(Math.abs(GeneratePanel.context(three).estimate.seconds - 3 * large) < 1e-9, "each age adds a run's time");
});

test("Out of date shows only for a map with a run, and the notices follow the map", () => {
    const app = studio({ uiState: { mapSeed: "S", generatorStale: true } });
    assert.equal(GeneratePanel.context(app).stale, false, "no run, nothing to be out of date");
    app.modelRun = { run: "mine", stats: {} };
    const context = GeneratePanel.context(app);
    assert.equal(context.stale, true);

    const regional = studio({ currentParentId: "parent", mapPins: [{ generated: { run: "parents" } }] });
    assert.deepEqual(GeneratePanel.context(regional).notices, ["FILRODENSWMB.UI.GenerateInheritedNotice"]);
    regional.mapPins = [{ name: "hand-made" }];
    assert.deepEqual(GeneratePanel.context(regional).notices, []);

    const land = new Uint8Array(100).fill(1);
    const small = studio({ meshSession: { mesh: { width: 10, height: 10, modelCount: 100, cellCount: 100 }, aggregates: { land } } });
    assert.ok(GeneratePanel.context(small).notices.includes("FILRODENSWMB.UI.GenerateSmallWorldNotice"));
});

test("the settlement pins a run could not build on are listed in Results under one heading per reason, its tooltip giving the detail", () => {
    const pins = [{ id: "a", name: "Ushaak" }, { id: "b", name: "Tower of the Raathmuarglig" }, { id: "c", name: "Uvamag" }, { id: "d", name: "" }, { id: "e", name: "Seaport" }];
    const unhonoured = [
        { pin: "a", kind: "town", reason: "islet" },
        { pin: "b", kind: "castle", reason: "islet" },
        { pin: "c", kind: "town", reason: "islet" },
        { pin: "e", kind: "port", reason: "dry" },
        { pin: "d", kind: "city", reason: "water" },
        { pin: "gone", kind: "city", reason: "water" },
        { pin: "a", kind: "town", reason: "unknown" },
    ];
    const app = studio({ mapPins: pins, modelRun: { run: "mine", stats: {}, seats: { used: 5, unhonoured } } });
    assert.ok(!GeneratePanel.context(app).notices.some((notice) => notice.items), "no longer in the Run section (UC, board U3)");
    const groups = GeneratePanel.results(app).notices;
    assert.deepEqual(groups, [
        { text: "FILRODENSWMB.UI.GenerateSeatWaterHeading", hint: "FILRODENSWMB.UI.GenerateSeatWaterHint", items: ["FILRODENSWMB.UI.GenerateSeatUnnamed"] },
        { text: "FILRODENSWMB.UI.GenerateSeatIsletHeading", hint: "FILRODENSWMB.UI.GenerateSeatIsletHint", items: ["Tower of the Raathmuarglig", "Ushaak", "Uvamag"] },
        { text: "FILRODENSWMB.UI.GenerateSeatDryHeading", hint: "FILRODENSWMB.UI.GenerateSeatDryHint", items: ["Seaport"] },
    ], "by reason, names in order, a deleted pin and an unknown reason left out, a reason with none left giving no notice");
});

test("Results list the pins the run could not bring to their entered population, and where entered towns' people went", () => {
    const pins = [{ id: "k", name: "Kingsbridge" }, { id: "h", name: "Harrowgate" }, { id: "o", name: "Oakham" }, { id: "s", name: "Stoneford" }, { id: "b", name: "Brill" }];
    const seats = {
        used: 5,
        unhonoured: [],
        short: [{ pin: "k", entered: 40000, made: 22140.4 }, { pin: "h", entered: 12000, made: 9600 }, { pin: "gone", entered: 5000, made: 10 }],
        givenUp: [{ pin: "o", toTowns: 1800, toCountry: 0 }, { pin: "s", toTowns: 0, toCountry: 600 }, { pin: "b", toTowns: 250, toCountry: 50 }],
    };
    const app = studio({ mapPins: pins, modelRun: { run: "mine", stats: {}, seats } });
    const [short, given] = GeneratePanel.results(app).notices;
    assert.equal(short.text, "FILRODENSWMB.UI.GenerateSeatShortHeading");
    assert.equal(short.hint, "FILRODENSWMB.UI.GenerateSeatShortHint");
    assert.equal(short.items.length, 2, "a deleted pin left out");
    assert.equal(given.text, "FILRODENSWMB.UI.GenerateSeatGivenHeading");
    assert.deepEqual(
        given.items.map((item) => item.split(" ")[0]),
        ["FILRODENSWMB.UI.GenerateSeatGivenBoth", "FILRODENSWMB.UI.GenerateSeatGivenTowns", "FILRODENSWMB.UI.GenerateSeatGivenCountry"],
        "in name order, each saying where its people went",
    );
    assert.match(short.items[0], /"name":"Harrowgate"/, "in name order");
    assert.match(short.items[1], /"made":"22,140"/, "the figures rounded and grouped");
    assert.deepEqual(GeneratePanel.results(studio({ mapPins: pins, modelRun: { run: "mine", stats: {}, seats: { used: 1, unhonoured: [] } } })).notices, [], "none without anything to say");
});

test("the results count what the last run left on the map", () => {
    const run = "last";
    const app = studio({
        modelRun: { run, stats: { population: 12345 } },
        layerSets: [{ levels: [{ regions: [{ generated: { run, kind: "realm" } }, { generated: { run: "older", kind: "realm" } }] }, { regions: [{ generated: { run, kind: "duchy" } }] }] }],
        mapPins: [{ generated: { run, tier: "capital", kind: "town" } }, { generated: { run, tier: "town", kind: "town" } }, { generated: { run, tier: "castle", kind: "castle" } }, { name: "mine" }],
        mapRoutes: [{ transport: "road", generated: { run } }, { transport: "sea", generated: { run } }, { transport: "road" }],
    });
    const results = Object.fromEntries(GeneratePanel.results(app).rows.map((row) => [row.label.replace("FILRODENSWMB.UI.GenerateResult", ""), row.value]));
    assert.deepEqual(results, { Realms: "1", Duchies: "1", Counties: "0", Capitals: "1", Cities: "0", Towns: "1", Castles: "1", Roads: "1", RiverTrade: "0", SeaLanes: "1" });
    assert.equal(GeneratePanel.results(app).population, "12,345");
    assert.equal(GeneratePanel.results(app).density, null, "a run that did not count its land gives no people per km²");
    app.modelRun.stats.landKm2 = 2000;
    assert.match(GeneratePanel.results(app).density, /GenerateResultDensityValue.*"6\.2"/, "under 10 with one decimal");
    app.modelRun.stats.landKm2 = 500;
    assert.match(GeneratePanel.results(app).density, /"25"/, "else whole");
    assert.deepEqual(Generation.counts(app), { realms: 2, places: 3, routes: 2 });
});

// ------------------------------------------------------------------ the Output switches

let island = null;
async function islandRun() {
    if (island) return island;
    const { mesh, buffers, makePayload } = syntheticMap();
    const aggregates = mesh.aggregate({ elevation: buffers.elevation, waterMask: buffers.waterMask, seaLevel: makePayload().seaLevel });
    const result = await runGenerator(makePayload(), { pause: () => Promise.resolve() });
    island = { mesh, aggregates, result };
    return island;
}

async function materialiseWith(output) {
    const { mesh, aggregates, result } = await islandRun();
    const session = new MeshSession({ mesh, meshBlock: { seed: 7, spacing: 4, cells: mesh.cellCount, width: WIDTH, height: HEIGHT, version: 1 }, layerSets: [], owners: {}, aggregates });
    let next = 0;
    return { result, made: materialise(session, result, { runId: "run", idFactory: () => `id${++next}`, layerSets: [], names: MATERIALISE_NAMES, watersPx: 24, ...materialiseStyles(), output }) };
}

test("Output decides the levels, the places, the routes and the names a run writes", async () => {
    const all = (await materialiseWith({})).made;
    assert.equal(all.set.levels.length, 3);

    const { made, result } = await materialiseWith({ duchies: false, places: { town: false, castle: false }, routes: { sea: false }, labels: false });
    assert.deepEqual(made.set.levels.map((level) => level.name), ["Realms"], "realms only");
    assert.equal(Object.keys(made.owners).length, 1);
    assert.ok(made.pins.every((pin) => pin.generated.kind !== "castle"));
    assert.ok(made.pins.every((pin) => result.places[pin.generated.sourceId].tier !== 2 || result.places[pin.generated.sourceId].capital), "no towns but capitals");
    assert.ok(made.pins.some((pin) => pin.generated.tier === "capital"), "capitals always");
    assert.ok(made.routes.every((route) => route.transport !== "sea"));
    assert.ok(made.pins.every((pin) => pin.label.visibility === "none"));
    assert.ok(made.set.levels[0].regions.every((region) => region.label.visibility === "none"));
    const unnamed = (await materialiseWith({ labels: false })).made;
    assert.ok(unnamed.set.levels.every((level) => level.regions.every((region) => region.label.visibility === "none")), "no level's names");

    const noCounties = (await materialiseWith({ counties: false })).made;
    assert.deepEqual(noCounties.set.levels.map((level) => level.name), ["Realms", "Duchies"]);
});

test("the results count ruins, abandoned castles and old roads apart from the present's places and roads; the history switch shows with more than one age", () => {
    const gen = (kind, extra = {}) => ({ generated: { run: "r", kind, ...extra } });
    const app = studio({
        modelRun: { run: "r", stats: { population: 10 } },
        mapPins: [gen("town", { tier: "town" }), gen("ruin", { tier: "ruin" }), gen("ruin", { tier: "ruin" }), gen("abandonedCastle", { tier: "abandonedCastle" })],
        mapRoutes: [{ transport: "road", ...gen("route") }, { transport: "road", ...gen("route", { oldRoad: true }) }],
    });
    const rows = Object.fromEntries(GeneratePanel.results(app).rows.map((row) => [row.label.replace("FILRODENSWMB.UI.GenerateResult", ""), row.value]));
    assert.equal(rows.Towns, "1");
    assert.equal(rows.Ruins, "2");
    assert.equal(rows.AbandonedCastles, "1");
    assert.equal(rows.Roads, "1");
    assert.equal(rows.OldRoads, "1");
    assert.equal(GeneratePanel.context(app).output.showHistory, false);
    GeneratePanel.editAges(app, "add");
    assert.equal(GeneratePanel.context(app).output.showHistory, true);
    assert.equal(GeneratePanel.context(app).output.history, true);
});

// ------------------------------------------------------------------ the Underground section (U-surface)

test("the Underground section: each Off or On following its default until set, its lines counting cultures; setting one keeps it, marks a run out of date only where it changes what the run does, and is refused where the map holds its parent's run", () => {
    let stale = 0;
    const app = studio({ markGeneratorStale: () => stale++ });
    app.uiState.cultures = [{ id: "a", name: "Valefolk" }];
    const pressed = (part) => part.choices.find((choice) => choice.on).value;
    let section = GeneratePanel.context(app).underground;
    assert.deepEqual([pressed(section.settlements), pressed(section.mines)], ["off", "on"]);
    assert.equal(section.settlements.line, "FILRODENSWMB.UI.UndergroundSettlementsNone");
    assert.ok(section.settlements.cultures, "where cultures live is said in World › Cultures");
    assert.equal(section.mines.line, "FILRODENSWMB.UI.UndergroundMinesOn");
    app.uiState.cultures.push({ id: "b", name: "Hillfolk", dwelling: "both" }, { id: "c", name: "Stonefolk", dwelling: "underground" });
    section = GeneratePanel.context(app).underground;
    assert.equal(pressed(section.settlements), "on", "on once a culture lives below");
    assert.equal(section.settlements.line, 'FILRODENSWMB.UI.UndergroundSettlementsOnMany {"count":2}');
    assert.ok(!("underground" in app.uiState.generatorSettings), "nothing saved until set");
    GeneratePanel.setUnderground(app, "settlements", false);
    GeneratePanel.setUnderground(app, "mines", false);
    assert.deepEqual(app.uiState.generatorSettings.underground, { settlements: false, mines: false });
    section = GeneratePanel.context(app).underground;
    assert.equal(section.settlements.line, "FILRODENSWMB.UI.UndergroundSettlementsOffOne", "the culture living only below goes unplaced");
    assert.ok(section.settlements.quiet, "said quietly: a choice, never a warning");
    assert.equal(section.mines.line, "FILRODENSWMB.UI.UndergroundMinesOff");
    assert.equal(stale, 2, "both changed what the run does (U2a)");
    GeneratePanel.setUnderground(app, "mines", false);
    assert.equal(stale, 2, "set to what it already was: nothing a run reads changed");
    GeneratePanel.setUnderground(app, "other", true);
    assert.deepEqual(app.uiState.generatorSettings.underground, { settlements: false, mines: false });
    const held = studio({ currentParentId: "parent", parentRun: { run: "p" } });
    GeneratePanel.setUnderground(held, "mines", false);
    assert.ok(!("underground" in (held.uiState.generatorSettings ?? {})));
    assert.ok(GeneratePanel.context(held).underground.held, "read only");
    // Its parent deleted, the world is its own: nothing is held, though its map still names the one it came from
    assert.ok(!GeneratePanel.context({ ...held, world: { held: false, parentWorldId: null } }).underground.held);
    assert.ok(GeneratePanel.context({ ...held, world: { held: true, parentWorldId: "parent" } }).underground.held);
});

// ------------------------------------------------------------------ on an Underground map (B3b)

/** A studio stand-in with an Underground map in view: its document the band's, its file its own. */
function bandStudio({ cultures = [] } = {}) {
    const document = { mapPins: [], mapRoutes: [], layerSets: [], modelRun: null };
    const band = { id: "u1", document, file: { seed: "BANDSEED", number: 1, band: { top: 0.5, bottom: 2 } }, names: { full: "Underground 1" }, changed: false };
    const app = studio({ mapType: "underground", underground: { ordered: [band] }, document });
    app.uiState.cultures = cultures;
    app.uiState.generatorSettings = panelSettings({ seed: "surface seed", world: { density: 1.4 } });
    return { app, band };
}

test("on an Underground map: its own sections, its settings its own over the Surface map's, the ages the world's, and the quiet line with no one below", () => {
    const { app, band } = bandStudio();
    const context = GeneratePanel.context(app);
    assert.equal(context.band, true);
    assert.equal(context.underground, null, "no Underground section below ground");
    assert.equal(context.quiet, "FILRODENSWMB.UI.BandNoCulturesLine", "nothing to run, said quietly");
    assert.deepEqual(context.output.places.map((place) => place.name), ["generator.output.places.city", "generator.output.places.largeTown", "generator.output.places.town", "generator.output.places.castle"]);
    assert.deepEqual(context.output.routes.map((route) => route.name), ["generator.output.routes.road"]);
    assert.equal(context.mapSeed, "BANDSEED", "the band's own seed followed");
    assert.equal(GeneratePanel.settings(app).world.density, 1.4, "the Surface map's until changed");
    // A field changed: kept in the band's file, the Surface map's settings untouched
    GeneratePanel.handleInput(app, fieldEvent("change", { name: "generator.world.density", type: "range", value: "0.6" }));
    assert.equal(band.file.runSettings.world.density, 0.6);
    assert.equal(band.changed, true);
    assert.equal(app.uiState.generatorSettings.world.density, 1.4);
    assert.equal(GeneratePanel.settings(app).world.density, 0.6);
    // An age added from the band's panel is the world's
    GeneratePanel.editAges(app, "add");
    assert.equal(app.uiState.generatorSettings.ages.length, 2);
    assert.equal(band.file.runSettings.ages, undefined, "never kept with the band");
    const { app: peopled } = bandStudio({ cultures: [{ id: "c1", name: "Stonefolk", dwelling: "underground" }] });
    assert.equal(GeneratePanel.context(peopled).quiet, null);
});
