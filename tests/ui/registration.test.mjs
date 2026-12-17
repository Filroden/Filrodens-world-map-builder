// The studios' registration with the shell (S0 step 1): every tool a studio registers has a stage
// (or is occasional), a mode, its map types, an icon and a name in en.json; the rail is drawn from
// it; switching to a map type without the open tool opens that stage's first tool (decision 21);
// and the Local studio registers and opens, empty.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Window } from "happy-dom";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const STRINGS = JSON.parse(readFileSync(join(ROOT, "languages/en.json"), "utf8"));

const window = new Window({ url: "http://localhost/" });
Object.assign(globalThis, { window, document: window.document });
after(() => window.happyDOM.close());

const { installPlatform } = await import("../../src/platform/index.js");
const attached = [];
installPlatform({
    i18n: { localize: (key) => key, format: (key) => key, lang: "en" },
    dialogs: { attach: (root) => (attached.push(root), () => attached.splice(attached.indexOf(root), 1)) },
    fonts: { list: () => [] },
});

const { defineStudio, MODES, StudioRegistry } = await import("../../src/shell/StudioRegistry.js");
const { Shell } = await import("../../src/shell/Shell.js");
const { WORLD_DEFINITION } = await import("../../src/studios/world/definition.js");
const { LocalStudio } = await import("../../src/studios/local/LocalStudio.js");

test("every tool the World studio registers has a stage or is occasional, a mode, map types, an icon and a name", () => {
    for (const tool of WORLD_DEFINITION.tools) {
        assert.ok(tool.stage === null || WORLD_DEFINITION.stage(tool.stage), `${tool.id}'s stage`);
        assert.ok(MODES.includes(tool.mode), `${tool.id}'s mode`);
        assert.ok(tool.mapTypes.length && tool.mapTypes.every((type) => WORLD_DEFINITION.mapTypes.includes(type)), `${tool.id}'s map types`);
        assert.ok(tool.icon, `${tool.id}'s icon`);
        assert.ok(STRINGS[tool.label], `${tool.label} is in en.json`);
        if (tool.next) assert.ok(STRINGS[tool.next.reason], `${tool.next.reason} is in en.json`);
    }
    for (const stage of WORLD_DEFINITION.stages) assert.ok(STRINGS[stage.label], `${stage.label} is in en.json`);
    assert.ok(STRINGS[WORLD_DEFINITION.label] && STRINGS[LocalStudio.definition.label], "the studios' names are in en.json");
});

test("the rail is the registration's: one mode's stages (every mode's when none is named)", () => {
    const ids = (stages) => stages.map((stage) => [stage.id, stage.tools.map((tool) => tool.id)]);
    assert.deepEqual(ids(WORLD_DEFINITION.railStages("surface")), [
        ["shape", ["scene", "terrain", "climate", "biomes", "features"]],
        ["populate", ["influences", "generate", "regions", "infrastructure", "links", "labels"]],
        ["finish", ["cartography", "export"]],
        ["explore", ["inspect", "history", "travel", "threeD"]],
    ]);
    assert.deepEqual(ids(WORLD_DEFINITION.railStages("surface", "explore")), [["explore", ["inspect", "history", "travel", "threeD"]]]);
    assert.equal(WORLD_DEFINITION.railStages("surface", "create").length, 3);
    // The studio's one rail (S0 step 6, as v4's): every stage, Explore after Finish
    assert.deepEqual(WORLD_DEFINITION.railStages("surface").map((stage) => stage.id), ["shape", "populate", "finish", "explore"]);
    assert.ok(WORLD_DEFINITION.offers("manage", "surface"), "an occasional tool is offered");
    assert.equal(WORLD_DEFINITION.offers("nothing", "surface"), false);
});

test("switching to a map type keeps the tool where it is offered, else opens its stage's first tool", () => {
    const studio = defineStudio({
        id: "test",
        label: "FILRODENSWMB.UI.StudioWorld",
        mapTypes: ["surface", "aerial"],
        stages: [{ id: "shape", label: "s" }, { id: "populate", label: "p" }],
        tools: [
            { id: "terrain", stage: "shape", mode: "create", icon: "i", label: "l", mapTypes: ["surface", "aerial"] },
            { id: "rivers", stage: "shape", mode: "create", icon: "i", label: "l", mapTypes: ["surface"] },
            { id: "islands", stage: "shape", mode: "create", icon: "i", label: "l", mapTypes: ["aerial"] },
            { id: "regions", stage: "populate", mode: "create", icon: "i", label: "l", mapTypes: ["surface"] },
            { id: "routes", stage: "populate", mode: "create", icon: "i", label: "l", mapTypes: ["surface", "aerial"] },
        ],
    });
    assert.equal(studio.toolForMapType("terrain", "aerial"), "terrain", "kept where the new map has it");
    assert.equal(studio.toolForMapType("rivers", "aerial"), "terrain", "else its stage's first tool there");
    assert.equal(studio.toolForMapType("regions", "aerial"), "routes");
    assert.deepEqual(studio.stageTools("terrain", "aerial").map((tool) => tool.id), ["terrain", "islands"]);
});

test("a tool registered the same as another (FA2, 1.1) is its counterpart on the other's map type, both ways", () => {
    const studio = defineStudio({
        id: "test",
        label: "FILRODENSWMB.UI.StudioWorld",
        mapTypes: ["surface", "aerial", "deep"],
        stages: [{ id: "shape", label: "s" }],
        tools: [
            { id: "terrain", stage: "shape", mode: "create", icon: "i", label: "l", mapTypes: ["surface"] },
            { id: "biomes", stage: "shape", mode: "create", icon: "i", label: "l", mapTypes: ["surface"] },
            { id: "clouds", stage: "shape", mode: "create", icon: "i", label: "l", mapTypes: ["aerial"] },
            { id: "skyBiomes", stage: "shape", mode: "create", icon: "i", label: "l", mapTypes: ["aerial"], sameAs: "biomes" },
            { id: "deepBiomes", stage: "shape", mode: "create", icon: "i", label: "l", mapTypes: ["deep"], sameAs: "biomes" },
        ],
    });
    assert.equal(studio.toolForMapType("biomes", "aerial"), "skyBiomes", "not its stage's first (clouds)");
    assert.equal(studio.toolForMapType("skyBiomes", "surface"), "biomes");
    assert.equal(studio.toolForMapType("skyBiomes", "deep"), "deepBiomes", "two counterparts of one tool");
    assert.equal(studio.toolForMapType("terrain", "aerial"), "clouds", "none: its stage's first");
    assert.equal(studio.tool("terrain").sameAs, null);
});

test("a registration that does not hold together is refused", () => {
    const base = { id: "bad", label: "l", mapTypes: ["surface"], stages: [{ id: "shape", label: "s" }] };
    const tool = { id: "a", stage: "shape", mode: "create", icon: "i", label: "l", mapTypes: ["surface"] };
    assert.throws(() => defineStudio({ ...base, tools: [{ ...tool, stage: "nowhere" }] }), /unknown stage/);
    assert.throws(() => defineStudio({ ...base, tools: [{ ...tool, mode: "paint" }] }), /no mode/);
    assert.throws(() => defineStudio({ ...base, tools: [{ ...tool, mapTypes: ["underground"] }] }), /map type/);
    assert.throws(() => defineStudio({ ...base, tools: [tool, tool] }), /twice/);
    assert.throws(() => defineStudio({ ...base, tools: [{ ...tool, next: { tool: "b", reason: "r" } }] }), /Next/);
    assert.throws(() => defineStudio({ ...base, tools: [{ ...tool, sameAs: "b" }] }), /same as/, "a counterpart not registered");
    assert.throws(() => defineStudio({ ...base, tools: [{ ...tool, sameAs: "b" }, { ...tool, id: "b", sameAs: "c" }, { ...tool, id: "c" }] }), /same as/, "a counterpart that names its own");
    const registry = new StudioRegistry([LocalStudio]);
    assert.throws(() => registry.register(LocalStudio), /twice/);
});

test("each map kind the World studio registers names every member its kind needs; one that doesn't is refused (FA4b)", () => {
    for (const type of WORLD_DEFINITION.mapTypes) {
        const kind = WORLD_DEFINITION.mapKindFor(type);
        assert.ok(kind, `${type} is registered`);
        for (const member of ["title", "maps", "thumbnail", "card", "page"]) assert.equal(typeof kind[member], "function", `${type}'s ${member}`);
        if (!kind.layer) continue;
        for (const member of ["ready", "save", "removed", "setup", "lede", "made", "holds", "unsaved"]) assert.equal(typeof kind[member], "function", `${type}'s ${member}`);
        // Refresh from surface… (FA4c, 5.2): what LayerRefresh reads of it
        for (const member of ["find", "can", "keeps", "run", "after"]) assert.equal(typeof kind.refresh[member], "function", `${type}'s refresh.${member}`);
        for (const member of ["line", "working", "undo"]) assert.match(kind.refresh[member], /^FILRODENSWMB\.UI\./, `${type}'s refresh.${member}`);
    }
    const base = { id: "bad", label: "l", mapTypes: ["surface", "geology"], stages: [{ id: "shape", label: "s" }], tools: [] };
    const geology = WORLD_DEFINITION.mapKindFor("geology");
    assert.doesNotThrow(() => defineStudio({ ...base, maps: { geology } }));
    assert.throws(() => defineStudio({ ...base, maps: { underground: geology } }), /map type/);
    assert.throws(() => defineStudio({ ...base, maps: { geology: { ...geology, thumbnail: undefined } } }), /no thumbnail/);
    assert.throws(() => defineStudio({ ...base, maps: { geology: { ...geology, holds: undefined } } }), /no holds/);
    assert.throws(() => defineStudio({ ...base, maps: { geology: { ...geology, refresh: { ...geology.refresh, undo: "" } } } }), /no undo key/);
    assert.throws(() => defineStudio({ ...base, maps: { geology: { ...geology, cut: { ...geology.cut, print: null } } } }), /no print/);
    assert.throws(() => defineStudio({ ...base, maps: { geology: { ...geology, transfer: { ...geology.transfer, key: "Geology/" } } } }), /transfer key/);
    assert.throws(() => defineStudio({ ...base, mapTypes: ["geology", "surface"], maps: { geology, surface: { ...geology, type: "surface" } } }), /transfer key/, "two kinds' folders the same");
    // FA4d: the information bar's rows (every type's) and Show's view (a layer map's)
    for (const type of WORLD_DEFINITION.mapTypes) assert.ok(WORLD_DEFINITION.mapKindFor(type).readout.rows.length, `${type}'s readout`);
    assert.throws(() => defineStudio({ ...base, maps: { geology: { ...geology, readout: undefined } } }), /no readout rows/);
    assert.throws(() => defineStudio({ ...base, maps: { geology: { ...geology, readout: { ...geology.readout, at: null } } } }), /no at/);
    assert.throws(() => defineStudio({ ...base, maps: { geology: { ...geology, readout: { ...geology.readout, rows: [{ key: "rock" }] } } } }), /no label/);
    const surface = WORLD_DEFINITION.mapKindFor("surface");
    assert.throws(() => defineStudio({ ...base, mapTypes: ["geology", "surface"], maps: { geology, surface: { ...surface, readout: { ...surface.readout, rows: [{ key: "rock", label: "l" }] } } } }), /no key of its own/, "two kinds' rows the same key");
    assert.throws(() => defineStudio({ ...base, maps: { geology: { ...geology, view: { ...geology.view, of: null } } } }), /no of/);
    assert.throws(() => defineStudio({ ...base, maps: { geology: { ...geology, view: { ...geology.view, defaults: { rock: true, deposits: true, surface: true, opacity: 2 } } } } }), /opacity/);
    assert.throws(() => defineStudio({ ...base, maps: { geology: { ...geology, view: { ...geology.view, parts: ["rock", "faults"] } } } }), /part its defaults lack/);
    assert.notEqual(geology.view.defaults.opacity, WORLD_DEFINITION.mapKindFor("underground").view.defaults.opacity, "the opacities differ on purpose (board Sb4)");
});

test("the Local studio registers beside the World studio, its rail Map setup, Export and Households and supply (L-surface)", () => {
    const world = { definition: WORLD_DEFINITION, create: () => ({ mount() {}, canClose: async () => true, destroy() {} }) };
    const shell = new Shell({ studios: [world, LocalStudio] });
    assert.deepEqual(shell.registry.ids(), ["world", "local"]);
    const local = shell.registry.get("local");
    assert.equal(local.definition.id, "local");
    assert.deepEqual(
        local.definition.railStages("settlement").map((stage) => [stage.id, stage.tools.map((tool) => tool.id)]),
        [["shape", ["mapSetup"]], ["finish", ["export"]], ["explore", ["households"]]],
    );
    // Export is step 5's, Households and supply step 3's: both built, each with its lede
    assert.ok(!local.definition.tool("export").later);
    assert.equal(local.definition.tool("export").lede, "FILRODENSWMB.UI.LedeSettlementExport");
    assert.ok(!local.definition.tool("households").later);
    assert.equal(local.definition.tool("households").mode, "explore");
    assert.equal(local.definition.tool("households").lede, "FILRODENSWMB.UI.LedeHouseholds");
    // Its map controls' Thematic views: the five household views
    assert.deepEqual(LocalStudio.views.map((view) => view.id), ["people", "group", "culture", "wealth", "age"]);
    // The World studio mounts its controller (the open world is its host): it is made with one
    const controller = local.create(shell, { world: () => null });
    assert.equal(controller.isOpen, false);
    assert.equal(controller.isDirty, false);
    assert.equal(typeof local.rules.check, "function");
});

test("the shell opens the first studio unless told otherwise, and refuses one it does not have", () => {
    const world = { definition: WORLD_DEFINITION, create: () => ({}) };
    assert.equal(new Shell({ studios: [world, LocalStudio] }).definition.id, "world");
    assert.throws(() => new Shell({ studios: [world], studio: "local" }), /no studio/);
});

test("every tool with an editing state, and every tool whose Select picks, is a MapTools registration (FA4c 1.2)", async () => {
    const { MapTools } = await import("../../src/studios/world/app/MapTools.js");
    const registered = new Set(MapTools.ids());
    const editing = WORLD_DEFINITION.tools.filter((tool) => tool.stateWord).map((tool) => tool.id);
    assert.deepEqual(editing.filter((id) => !registered.has(id)), []);
    for (const id of registered) assert.ok(WORLD_DEFINITION.tools.some((tool) => tool.id === id), `${id} is a tool the studio registers`);
});

test("a map type's own Next (FA4c 1.3): since B3c every tool's Next is offered on each of its maps (Links leads to Labels below too); one to a tool that map type lacks is refused", () => {
    const links = WORLD_DEFINITION.tools.find((tool) => tool.id === "links");
    assert.equal(links.next.tool, "labels");
    // Labels is on an Underground map too (B3c); on the Aerial map Links leads to Cartography until Labels is registered there (Layers 4b)
    assert.deepEqual(Object.keys(links.nexts), ["aerial"]);
    for (const each of WORLD_DEFINITION.tools) {
        for (const type of each.mapTypes) {
            const to = each.nexts?.[type] ?? each.next;
            if (to?.tool) assert.ok(WORLD_DEFINITION.tools.find((other) => other.id === to.tool).mapTypes.includes(type), `${each.id}'s Next on the ${type} map is there`);
        }
    }
    // Cartography on every map (FA4d), so Rock and deposits leads there too, and Cartography to Export
    const byId = (id) => WORLD_DEFINITION.tools.find((tool) => tool.id === id);
    assert.equal(byId("geologyRock").next.tool, "cartography");
    assert.deepEqual([...byId("cartography").mapTypes].sort(), ["aerial", "geology", "surface", "underground"]);
    assert.equal(byId("cartography").next.tool, "export");
    const base = { id: "nexts", label: "x", mapTypes: ["a", "b"], stages: [{ id: "s", label: "x" }] };
    const tool = (id, extra = {}) => ({ id, stage: "s", mode: "create", icon: "i", label: "x", mapTypes: ["a"], ...extra });
    assert.throws(() => defineStudio({ ...base, tools: [tool("one", { mapTypes: ["a", "b"], nexts: { b: { tool: "two" } } }), tool("two")] }), /does not offer/);
    assert.throws(() => defineStudio({ ...base, tools: [tool("one", { nexts: { b: { tool: "two" } } }), tool("two", { mapTypes: ["b"] })] }), /not on/);
});
