// FA3, built once: each kind of the world's maps registers its run (MapRuns; what Update all,
// Generate's guard and the notice block wherever a map's state shows read of it), checked by the
// registry as the legends are; Show's rows and Thematic views registered per map type; the styles
// a world lacks added from their seeds (StyleSeeds); and one biome editor for both biome tables,
// each refusing a change in view only and replacing the world's list.
import "../mesh/foundry-stubs.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";

const { installPlatform, platform } = await import("../../src/platform/index.js");
let confirmed = true;
installPlatform({
    ...platform,
    worldLocks: undefined,
    i18n: { localize: (key) => `«${key}»`, format: (key, data) => `«${key}» ${Object.values(data ?? {}).join(",")}`, lang: "en" },
    dialogs: { ...platform.dialogs, confirm: async () => confirmed },
});
const { FILRODENSWMB } = await import("../../src/config.js");
const { defineStudio } = await import("../../src/shell/StudioRegistry.js");
const { WORLD_DEFINITION } = await import("../../src/studios/world/definition.js");
const { MAP_RUNS, MAP_ORDER } = await import("../../src/studios/world/app/MapRuns.js");
const { StyleSeeds } = await import("../../src/studios/world/app/StyleSeeds.js");
const { BiomeEditor, SURFACE_BIOMES } = await import("../../src/studios/world/app/BiomeEditor.js");
const { UndergroundBiomeEditor, UNDERGROUND_BIOMES } = await import("../../src/studios/world/app/UndergroundBiomeEditor.js");

const minimal = (extra) => ({ id: "t", label: "T", mapTypes: ["a", "b"], stages: [], tools: [], ...extra });
const run = { maps: () => [], run: async () => ({}), reads: () => [], reason: () => null, act: () => null, shows: () => "overview", effect: () => null };

test("every kind of the world's maps registers its run, in the order maps are brought up to date; the registry refuses a run without its members (FA3, 8.1)", () => {
    assert.deepEqual(Object.keys(MAP_RUNS), MAP_ORDER.filter((type) => type !== "aerial"), "Geology, Surface, Underground, then settlement maps");
    for (const type of Object.keys(MAP_RUNS)) {
        const registered = WORLD_DEFINITION.runFor(type);
        assert.equal(registered, MAP_RUNS[type], type);
        for (const member of ["maps", "run", "reads", "reason", "act", "shows", "effect"]) assert.equal(typeof registered[member], "function", `${type}.${member}`);
    }
    assert.equal(WORLD_DEFINITION.runFor("aerial"), null, "none until Layers 4 adds it");
    assert.equal(defineStudio(minimal({ runs: { a: run } })).runFor("a"), run);
    assert.throws(() => defineStudio(minimal({ runs: { a: { ...run, reads: undefined } } })), /the run for a has no reads\(\)/);
    // What its notice block item says and does (FA4a): each refused when missing
    for (const member of ["reason", "act", "shows", "effect"]) assert.throws(() => defineStudio(minimal({ runs: { a: { ...run, [member]: undefined } } })), new RegExp(`the run for a has no ${member}\\(\\)`));
});

test("each of Show's rows is a part of its own, and Thematic views list the layers and lines each map type offers (FA3, 6.3)", () => {
    const surface = WORLD_DEFINITION.mapControlsFor("surface");
    for (const part of ["terrain", "biomes", "infrastructure", "mines", "regions", "labels", "cartography"]) assert.ok(surface.show.includes(part), part);
    assert.ok(!surface.show.includes("surface"), "no longer one part for all of them");
    assert.deepEqual(surface.thematic.layers, FILRODENSWMB.THEMATIC.LAYERS.map((layer) => layer.id));
    assert.deepEqual(surface.thematic.lines, [...FILRODENSWMB.THEMATIC.LINES]);
    assert.equal(WORLD_DEFINITION.mapControlsFor("geology").thematic, null, "no Thematic views menu");
    const controls = (thematic, menus = ["show", "thematic"]) => minimal({ mapControls: { a: { menus, show: [], thematic } } });
    assert.deepEqual(defineStudio(controls({ layers: ["x"], lines: [] })).mapControlsFor("a").thematic, { layers: ["x"], lines: [] });
    assert.throws(() => defineStudio(controls({ layers: ["x"], lines: [] }, ["show"])), /no Thematic views menu/);
    assert.throws(() => defineStudio(controls({ layers: ["x"] })), /no thematic lines list/);
});

test("StyleSeeds: the seeds a world lacks added, named in its language; one it has kept as the user left it; none on a held regional world when asked (FA3, 8.4)", () => {
    const seeds = [
        { id: "a", nameKey: "FILRODENSWMB.UI.A", color: "#111111" },
        { id: "b", nameKey: "FILRODENSWMB.UI.B", color: "#222222" },
    ];
    const app = { uiState: { customLabelStyles: [{ id: "a", name: "Mine", color: "#ffffff" }] }, world: null };
    const first = StyleSeeds.ensure(app, { set: "customLabelStyles", seeds });
    assert.equal(first.added, true);
    assert.deepEqual(app.uiState.customLabelStyles, [{ id: "a", name: "Mine", color: "#ffffff" }, { id: "b", name: "«FILRODENSWMB.UI.B»", color: "#222222" }]);
    assert.equal(first.styles.get("a").name, "Mine", "the user's own kept");
    assert.equal(StyleSeeds.ensure(app, { set: "customLabelStyles", seeds }).added, false, "nothing to add twice");
    const fresh = { uiState: {}, world: null };
    StyleSeeds.ensure(fresh, { set: "customRouteStyles", seeds: [seeds[0]] });
    assert.equal(fresh.uiState.customRouteStyles.length, 1, "the list made where the world had none");
    const held = { uiState: {}, world: { held: true } };
    assert.equal(StyleSeeds.ensure(held, { set: "customRouteStyles", seeds, held: false }).added, false);
    assert.equal(held.uiState.customRouteStyles, undefined);
});

/** A studio as the biome editors read it. */
const studio = (extra = {}) => {
    const marks = { dirty: 0, stale: 0, repaint: 0, underground: 0 };
    return {
        marks,
        uiState: { customBiomes: [], undergroundBiomes: [], undergroundBiomeColors: {}, cultures: [] },
        customBiomeColors: {},
        root: null,
        view: null,
        markDirty: () => marks.dirty++,
        markGeneratorStale: () => marks.stale++,
        _repaintCanvas: () => marks.repaint++,
        undergroundChanged: () => marks.underground++,
        ...extra,
    };
};

test("one biome editor for both tables: added, changed and deleted as new lists, each by its table's description (FA3, 9.1)", async () => {
    for (const [table, Editor] of [[SURFACE_BIOMES, BiomeEditor], [UNDERGROUND_BIOMES, UndergroundBiomeEditor]]) {
        const app = studio();
        const before = app.uiState[table.stored];
        const id = await BiomeEditor.add(app, table);
        assert.notEqual(app.uiState[table.stored], before, `${table.stored}: a new list`);
        const biome = Editor.find(app, id);
        assert.match(biome.name, /New/, `${table.stored}: named as the table names a new one`);
        const list = app.uiState[table.stored];
        assert.equal(BiomeEditor.store(app, table, biome, { ...biome, name: "Renamed" }), true);
        assert.notEqual(app.uiState[table.stored], list, "changed as a new list");
        assert.equal(biome.name === "Renamed", false, "the biome found before is left as it was");
        assert.equal(Editor.find(app, id).name, "Renamed");
        assert.equal(BiomeEditor.store(app, table, Editor.find(app, id), { ...Editor.find(app, id) }), false, "nothing changed, nothing stored");
        assert.equal(await BiomeEditor.delete(app, id, table), true);
        assert.equal(Editor.find(app, id), null);
    }
    // The Surface table's numbers: a change to what Generate reads marks the run Out of date
    const app = studio();
    const id = await BiomeEditor.add(app);
    BiomeEditor.store(app, SURFACE_BIOMES, BiomeEditor.find(app, id), { ...BiomeEditor.find(app, id), behavesLike: "DESERT" });
    assert.equal(app.marks.stale, 1);
    assert.ok(SURFACE_BIOMES.numbers.length > 0);
    assert.equal(UNDERGROUND_BIOMES.numbers, SURFACE_BIOMES.numbers, "the Surface table's numbers, read by an Underground map's run (B3b)");
    // The Underground table's limit
    const full = studio();
    full.uiState.undergroundBiomes = Array.from({ length: FILRODENSWMB.UNDERGROUND.MAX_CUSTOM_BIOMES }, (_, index) => ({ id: index + 1, name: `B${index}`, color: [0, 0, 0], where: "floor", rules: [] }));
    assert.equal(await UndergroundBiomeEditor.add(full), null, "at the most a world holds");
});

test("in view only, neither table's biomes are added, changed or deleted (FA3, 9.1: the Surface table's change refused too)", async () => {
    for (const [table, Editor] of [[SURFACE_BIOMES, BiomeEditor], [UNDERGROUND_BIOMES, UndergroundBiomeEditor]]) {
        const app = studio();
        app.uiState[table.stored] = [{ id: 1, name: "Kept", color: [1, 2, 3], where: "floor", placement: FILRODENSWMB.BIOME_PLACEMENT.LAND, rules: [] }];
        app.viewOnly = true;
        const list = app.uiState[table.stored];
        assert.equal(await BiomeEditor.add(app, table), null, `${table.stored}: add`);
        assert.equal(BiomeEditor.store(app, table, list[0], { ...list[0], name: "Changed" }), false, `${table.stored}: change`);
        assert.equal(await BiomeEditor.delete(app, 1, table), false, `${table.stored}: delete`);
        assert.equal(app.uiState[table.stored], list, "the world's list untouched");
        assert.equal(Editor.find(app, 1).name, "Kept");
        assert.equal(app.marks.dirty, 0);
    }
    // The Surface inspector's own apply refused too (it had no check before FA3)
    const app = studio({ viewOnly: true });
    app.uiState.customBiomes = [{ id: 1, name: "Kept", color: [1, 2, 3], placement: FILRODENSWMB.BIOME_PLACEMENT.LAND, rules: [] }];
    const elements = { biomeName: { value: "Changed" }, biomeCode: { value: "" }, biomeColor: { value: "#010203" }, biomePlacement: { value: FILRODENSWMB.BIOME_PLACEMENT.LAND }, biomeBehavesLike: { value: "" } };
    assert.equal(BiomeEditor.KIND.apply(app, app.uiState.customBiomes[0], null, { elements }), false);
    assert.equal(app.uiState.customBiomes[0].name, "Kept");
});

test("an Underground map's run (B3b): no run is could be done where a people lives below, Out of date by its caverns or by what its run read, Older by its revision; its steps and acts follow", () => {
    const UNDERGROUND_RUN = WORLD_DEFINITION.runFor("underground");
    const band = (extra = {}) => ({ id: "u1", names: { full: "Underground 1" }, document: { modelRun: null }, stale: false, carried: false, ...extra });
    const app = (maps, cultures = []) => ({ uiState: { cultures }, underground: { made: maps, ordered: maps, leftOut: [] }, document: null });
    const below = [{ id: "c1", dwelling: "underground" }];
    assert.equal(UNDERGROUND_RUN.maps(app([band()]))[0].state, "current", "no one lives below: nothing to do");
    const could = UNDERGROUND_RUN.maps(app([band()], below))[0];
    assert.equal(could.state, "noRun", "could be done, never counted");
    assert.deepEqual(UNDERGROUND_RUN.steps(could), ["run"]);
    assert.equal(UNDERGROUND_RUN.act(could, app([band()], below), "noRun").action, "goToMapTool", "a Go to its Peoples and realms");
    const caverns = UNDERGROUND_RUN.maps(app([band({ stale: true })], below))[0];
    assert.equal(caverns.state, "stale");
    assert.deepEqual(UNDERGROUND_RUN.steps(caverns), ["refresh"], "with no run yet, its caverns refreshed only");
    assert.deepEqual(UNDERGROUND_RUN.steps({ ...caverns, run: true }), ["refresh", "run"], "with one, refreshed first, then run again");
    assert.equal(UNDERGROUND_RUN.act(caverns, app([]), "needs").action, "refreshFromSurface");
    assert.equal(UNDERGROUND_RUN.maps(app([band({ carried: true })], below))[0].state, "current", "a held regional world's band is never run");
    assert.equal(UNDERGROUND_RUN.revision.of(null), null);
    assert.equal(UNDERGROUND_RUN.revision.of({}), 1, "a run before bandRevision was kept is the first");
    assert.equal(UNDERGROUND_RUN.revision.current(), FILRODENSWMB.GENERATOR.BAND.REVISION);
});
