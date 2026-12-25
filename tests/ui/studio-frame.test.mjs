// The studio's frame: the rail's tools and stages (FILRODENSWMB.STUDIO), the width and height
// rules StudioLayout writes, the hint's items and inks, and the keyboard shortcuts sheet, which is
// built from the same lists as the hint. Layout itself needs a browser and is checked by the smoke
// checks; here are the rules and the data behind it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { ICONS_SHEET, stylesheet } from "../support/stylesheets.mjs";
import { Window } from "happy-dom";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const STRINGS = JSON.parse(readFileSync(join(ROOT, "languages/en.json"), "utf8"));
const ICONS = stylesheet(ICONS_SHEET);

const { FILRODENSWMB } = await import("../../src/config.js");
const { widthClass, railFold, RAIL_FOLDS, STUDIO_WIDTH } = await import("../../src/shell/StudioLayout.js");
const { CanvasHints } = await import("../../src/studios/world/canvas/CanvasHints.js");
const { CanvasHint } = await import("../../src/shell/CanvasHint.js");
const { MapTools } = await import("../../src/studios/world/app/MapTools.js");
const { MapKinds } = await import("../../src/studios/world/app/MapKinds.js");
const { MapStudio } = await import("../../src/studios/world/app/MapStudio.js");

// The World studio's registration (src/studios/world/definition.js), in the shapes these checks read
const { WORLD_DEFINITION } = await import("../../src/studios/world/definition.js");
const TOOLS = Object.fromEntries(WORLD_DEFINITION.tools.map((tool) => [tool.id, tool]));
/** A map type's rail: each stage with the tools that map type offers in it (empty stages left out). */
const railOf = (mapType) => WORLD_DEFINITION.stages.map((stage) => ({ ...stage, tools: WORLD_DEFINITION.tools.filter((tool) => tool.stage === stage.id && tool.mapTypes.includes(mapType)).map((tool) => tool.id) })).filter((stage) => stage.tools.length);
const STAGES = railOf("surface");
const OCCASIONAL = WORLD_DEFINITION.occasional;

test("the studio's width classes switch at 1,400 and 1,200px, and the rail folds only as far as it must to fit", () => {
    assert.deepEqual([STUDIO_WIDTH.COMPACT_BELOW, STUDIO_WIDTH.NARROW_BELOW], [1400, 1200]);
    assert.equal(widthClass(3840), "wide");
    assert.equal(widthClass(1400), "wide");
    assert.equal(widthClass(1399), "compact");
    assert.equal(widthClass(1200), "compact");
    assert.equal(widthClass(1199), "narrow");
    assert.equal(widthClass(1100), "narrow");
    // A rail of a given length at each fold, in a studio of a given height
    const fold = (height, lengths) => railFold((at) => lengths[RAIL_FOLDS.indexOf(at)] > height);
    const rail = [1000, 780, 660, 530];
    assert.equal(fold(1100, rail), null, "it all fits");
    assert.equal(fold(800, rail), "dense", "the stage names become dividers first, the occasional tools kept");
    assert.equal(fold(700, rail), "", "then the occasional tools fold");
    assert.equal(fold(600, rail), "scroll", "then the rail scrolls (the file actions are the world bar's)");
    assert.equal(fold(400, rail), "scroll", "no further");
});

test("the rail holds the stages in order (the optional one last), then the occasional tools", () => {
    assert.deepEqual(
        STAGES.map((stage) => [stage.id, stage.tools]),
        [
            ["shape", ["scene", "terrain", "climate", "biomes", "features"]],
            ["populate", ["influences", "generate", "regions", "infrastructure", "links", "labels"]],
            ["finish", ["cartography", "export"]],
            ["explore", ["inspect", "history", "travel", "threeD"]],
        ],
    );
    assert.deepEqual(
        OCCASIONAL.map((entry) => entry.tool ?? entry.action ?? entry.menu),
        ["reference", "appearance", "toggleFullscreen"],
    );
});

test("the Geology map's rail is its Map setup, Rock and deposits, Cartography (FA4d), Export and Inspect; Worlds, the occasional tools and the world's rail are on every map (Layers 1, Sub B2a2)", () => {
    assert.deepEqual(
        railOf("geology").map((stage) => [stage.id, stage.tools]),
        [
            ["shape", ["geologySetup", "geologyRock"]],
            ["finish", ["cartography", "export"]],
            ["explore", ["inspect"]],
        ],
    );
    assert.equal(TOOLS.geologySetup.next.tool, "geologyRock", "Map setup's Next leads to Rock and deposits");
    assert.equal(TOOLS.geologyRock.icon, "landslide");
    for (const id of ["manage", "reference", "worldOverview", "worldSetup", "worldUpdateAll", "worldCut"]) assert.deepEqual([...TOOLS[id].mapTypes], ["surface", "geology", "underground", "aerial"], `${id} is on every map`);
    // Switching map keeps the tool where the other map has it, else its stage's first (decision 21)
    assert.equal(WORLD_DEFINITION.toolForMapType("export", "geology"), "export");
    // Cartography on every map (FA4d): switching keeps it
    assert.equal(WORLD_DEFINITION.toolForMapType("cartography", "geology"), "cartography");
    assert.equal(WORLD_DEFINITION.toolForMapType("cartography", "underground"), "cartography");
    assert.equal(WORLD_DEFINITION.toolForMapType("terrain", "geology"), "geologySetup");
    assert.equal(WORLD_DEFINITION.toolForMapType("inspect", "geology"), "inspect");
    assert.equal(WORLD_DEFINITION.toolForMapType("geologyRock", "surface"), "scene");
    assert.equal(WORLD_DEFINITION.toolForMapType("geologySetup", "surface"), "scene");
    // Its counterpart where the other map has one (FA2, 1.1): the Map setups, Terrain and Caverns, the two Biomes
    assert.equal(WORLD_DEFINITION.toolForMapType("scene", "geology"), "geologySetup");
    assert.equal(WORLD_DEFINITION.toolForMapType("geologySetup", "underground"), "undergroundSetup");
    assert.equal(WORLD_DEFINITION.toolForMapType("biomes", "underground"), "undergroundBiomes");
    assert.equal(WORLD_DEFINITION.toolForMapType("undergroundBiomes", "surface"), "biomes");
    assert.equal(WORLD_DEFINITION.toolForMapType("undergroundCaverns", "surface"), "terrain");
    assert.equal(WORLD_DEFINITION.toolForMapType("biomes", "geology"), "geologySetup", "no Biomes there: its stage's first");
});

test("an Underground map's rail is its Map setup (Sub B2a2a), Caverns (Sub B2b2), Biomes (Sub B2b4), the Surface map's Populate tools (B3b, B3c), Cartography (FA4d), Export (Sub B2a2b2b2), Inspect (Sub B2a2b2b1), History and Travel (B3c); switching to one keeps Worlds and the world's tools", () => {
    assert.deepEqual(
        railOf("underground").map((stage) => [stage.id, stage.tools]),
        [
            ["shape", ["undergroundSetup", "undergroundCaverns", "undergroundBiomes"]],
            ["populate", ["influences", "generate", "regions", "infrastructure", "links", "labels"]],
            ["finish", ["cartography", "export"]],
            ["explore", ["inspect", "history", "travel"]],
        ],
    );
    assert.ok(!WORLD_DEFINITION.tool("threeD").mapTypes.includes("underground"), "the 3D view stays the Surface map's");
    assert.equal(WORLD_DEFINITION.toolForMapType("export", "underground"), "export", "switching keeps Export");
    assert.equal(WORLD_DEFINITION.toolForMapType("inspect", "underground"), "inspect");
    assert.equal(WORLD_DEFINITION.toolForMapType("infrastructure", "underground"), "infrastructure", "its tunnels are routes");
    assert.equal(WORLD_DEFINITION.toolForMapType("terrain", "underground"), "undergroundCaverns", "Terrain's counterpart (FA2, 1.1)");
    assert.equal(WORLD_DEFINITION.toolForMapType("geologyRock", "underground"), "undergroundSetup");
    assert.equal(WORLD_DEFINITION.toolForMapType("manage", "underground"), "manage");
    assert.equal(WORLD_DEFINITION.toolForMapType("undergroundSetup", "surface"), "scene");
    assert.equal(WORLD_DEFINITION.toolForMapType("undergroundCaverns", "underground"), "undergroundCaverns");
    assert.equal(WORLD_DEFINITION.tool("undergroundCaverns").icon, "landscape", "the Surface map's Terrain tool's icon (Ken, 2026-12-05)");
    assert.deepEqual([WORLD_DEFINITION.tool("undergroundBiomes").icon, WORLD_DEFINITION.tool("undergroundBiomes").label], [WORLD_DEFINITION.tool("biomes").icon, WORLD_DEFINITION.tool("biomes").label], "the Surface map's Biomes tool's icon and name (Ken, 2026-12-07)");
    // Its Visibility menu (FA2, 6.2) and Show: its own parts (Caverns, Dark water, Tunnels; Sub B2a2b2a), since B3c its pins, mines, regions, labels and detail level, its own Cartography (FA4d), the map aids and the surface beneath; and Thematic views, without Cleared land (no clearing below)
    const controls = WORLD_DEFINITION.mapControlsFor("underground");
    assert.deepEqual([controls.menus, controls.show], [["visibility", "show", "thematic"], ["underground", "infrastructure", "mines", "links", "regions", "labels", "cartography", "aids", "detail", "otherMaps", "otherMapsOpacity"]]);
    assert.deepEqual(controls.thematic.layers, FILRODENSWMB.THEMATIC.LAYERS.map((layer) => layer.id).filter((id) => id !== "cleared"));
    assert.deepEqual(controls.thematic.lines, [...FILRODENSWMB.THEMATIC.LINES]);
});

test("every tool on the rail has an icon with a mask and a name in en.json, and a panel", () => {
    const railTools = [...STAGES.flatMap((stage) => stage.tools), ...railOf("geology").flatMap((stage) => stage.tools), ...railOf("underground").flatMap((stage) => stage.tools), ...OCCASIONAL.filter((entry) => entry.tool).map((entry) => entry.tool), "manage"];
    for (const id of railTools) {
        const tool = TOOLS[id];
        assert.ok(tool, `${id} is registered`);
        assert.ok(STRINGS[tool.label], `${tool.label} is in en.json`);
        assert.match(ICONS, new RegExp(`\\.fwmb-icon--${tool.icon} \\{`), `${tool.icon} has an icon mask`);
        assert.doesNotThrow(() => readFileSync(join(ROOT, `templates/world/tools-${id}.hbs`)), `templates/world/tools-${id}.hbs exists`);
    }
    for (const stage of STAGES) assert.ok(STRINGS[stage.label], `${stage.label} is in en.json`);
    for (const entry of OCCASIONAL.filter((item) => item.action || item.menu)) {
        if (entry.action) assert.ok(MapStudio.ACTIONS[entry.action], `${entry.action} has a handler`);
        assert.ok(STRINGS[entry.label], `${entry.label} is in en.json`);
        assert.match(ICONS, new RegExp(`\\.fwmb-icon--${entry.icon} \\{`), `${entry.icon} has an icon mask`);
    }
    // The Appearance menu's actions, and full screen's other face
    for (const action of ["toggleAppearance", "chooseAppearance"]) assert.ok(MapStudio.ACTIONS[action], `${action} has a handler`);
    assert.match(ICONS, /\.fwmb-icon--fullscreen_exit \{/);
    assert.ok(STRINGS["FILRODENSWMB.UI.ExitFullScreen"] && STRINGS["FILRODENSWMB.UI.AppearanceTooltip"]);
});

test("the map controls' toggles have names in en.json and icons with masks", () => {
    for (const layer of [...FILRODENSWMB.STUDIO.VIEW_LAYERS, ...FILRODENSWMB.STUDIO.OVERLAY_LAYERS]) {
        assert.ok(STRINGS[layer.label], `${layer.label} is in en.json`);
        assert.match(ICONS, new RegExp(`\\.fwmb-icon--${layer.icon} \\{`), `${layer.icon} has an icon mask`);
    }
    // The three menus (S0 step 6b) and Show's own rows
    for (const key of ["Visibility", "ShowMenu", "ThematicLayers", "ShowMapAids", "ShowOtherMaps", "ShowTheSurface", "VisibilityEveryone", "VisibilityGMOnly"]) assert.ok(STRINGS[`FILRODENSWMB.UI.${key}`], `${key} is in en.json`);
    assert.equal(STRINGS["FILRODENSWMB.UI.ThematicLayers"], "Thematic views");
});

test("a hint lists the mode's actions first in the normal ink, then movement, muted", () => {
    const items = CanvasHints.getItems("regionPaint");
    assert.deepEqual(
        items.map((item) => [item.key.replace("FILRODENSWMB.UI.Hint", ""), item.more]),
        [
            ["RegionPaint", false],
            ["RegionPaintShift", false],
            ["Pan", true],
            ["Zoom", true],
        ],
    );
    // A held item's list has no movement; viewing has nothing but movement
    assert.ok(CanvasHints.getItems("heldPin").every((item) => !item.more));
    assert.ok(CanvasHints.getItems("view").every((item) => item.more));
});

test("on a touch screen a hint is worded for the finger, where a finger can make the action", () => {
    const { CONTEXTS, COMMON, TOUCH } = FILRODENSWMB.UI.CANVAS_HINTS;
    const suffixes = (context, options) => CanvasHints.getItems(context, options).map((item) => item.key.replace("FILRODENSWMB.UI.Hint", ""));
    assert.deepEqual(suffixes("pinPlace", { touch: true }), ["PlacePinTouch", "MovePin", "ResizePinTouch", "DeletePin", "EditPinTouch", "PanTouch", "ZoomTouch"]);
    assert.deepEqual(suffixes("pinPlace"), [...CONTEXTS.pinPlace, ...COMMON], "the mouse's wording by default");

    const used = new Set([...COMMON, ...Object.values(CONTEXTS).flat()]);
    for (const [suffix, touch] of Object.entries(TOUCH)) {
        assert.ok(used.has(suffix), `${suffix} is a hint`);
        assert.ok(STRINGS[`FILRODENSWMB.UI.Hint${touch}`], `${touch} has a string`);
        assert.doesNotMatch(STRINGS[`FILRODENSWMB.UI.Hint${touch}`], /click|scroll/i, `${touch} is worded for a finger`);
    }
});

test("only a screen whose main pointer is a finger counts as a touch screen", () => {
    const media = (matches) => ({ matchMedia: (query) => ({ matches: matches && query.includes("hover: none") && query.includes("pointer: coarse") }) });
    assert.equal(CanvasHint.isTouchScreen(media(true)), true);
    assert.equal(CanvasHint.isTouchScreen(media(false)), false);
    assert.equal(CanvasHint.isTouchScreen({}), false, "no matchMedia, no touch");
});

test("the hint draws one item per action, movement muted", () => {
    const window = new Window();
    after(() => window.happyDOM.close());
    const element = window.document.createElement("div");
    CanvasHint.render(element, CanvasHints.getItems("terrain"), (key) => key);
    const children = [...element.children];
    assert.deepEqual(
        children.map((child) => [child.textContent, child.classList.contains("fwmb-more")]),
        [
            ["FILRODENSWMB.UI.HintPaintTerrain", false],
            ["FILRODENSWMB.UI.HintPan", true],
            ["FILRODENSWMB.UI.HintZoom", true],
        ],
    );
    assert.ok(children.every((child) => child.tagName === "SPAN"), "the hint holds nothing to click");
    assert.ok(MapStudio.ACTIONS.openShortcuts, "the shortcuts sheet still has its action");
});

test("the shortcuts sheet covers every hint context, and every string it uses exists", () => {
    const { CONTEXTS } = FILRODENSWMB.UI.CANVAS_HINTS;
    // Each tool's section from its registration (MapTools, FA4c), the rest the sheet's own
    const GROUPS = MapTools.sheet(WORLD_DEFINITION, MapKinds.all());
    const SHEET = GROUPS.flatMap((group) => group.sections);
    // Everywhere first, a heading per map type, the rest last (Ken's FA4c tests, 10); Links under the Surface map's and the Underground maps'
    assert.equal(GROUPS[0].title, "FILRODENSWMB.UI.ShortcutsEverywhere");
    assert.equal(GROUPS.at(-1).title, FILRODENSWMB.UI.SHORTCUTS.OTHER);
    assert.equal(GROUPS.filter((group) => group.sections.includes(MapTools.of("links").sheet)).length, 2);
    const listed = SHEET.flatMap((tool) => tool.tables.map((table) => table.context));
    // "view" has no actions of its own (only movement, which "everywhere" lists); a Select mode's
    // list with editing off ("…Off") is its Select list's first part, which the sheet lists
    for (const context of Object.keys(CONTEXTS).filter((name) => name.endsWith("Off"))) {
        const select = CONTEXTS[context.slice(0, -3)];
        assert.deepEqual(CONTEXTS[context], select.slice(0, CONTEXTS[context].length), context);
    }
    assert.deepEqual(Object.keys(CONTEXTS).filter((context) => context !== "view" && !context.endsWith("Off") && !listed.includes(context)), []);
    for (const context of listed) assert.ok(context === "everywhere" || context in CONTEXTS, `${context} is a hint context`);
    // Escape is a key only for a draft or a stroke under way, never to let go or to close (FA4c §10, 5)
    const keys = SHEET.flatMap((tool) => tool.tables.flatMap((table) => table.keys ?? []));
    assert.ok(!keys.some((key) => /LetGo|Close/.test(key)), "no Escape to let go");

    const missing = [];
    const localize = (key) => {
        if (!(key in STRINGS)) missing.push(key);
        return key;
    };
    const sheet = CanvasHints.sheet(localize, GROUPS);
    assert.equal(sheet.flatMap((group) => group.tools).length, SHEET.length);
    assert.ok(sheet.every((group) => group.tools.every((tool) => tool.tables.every((table) => table.rows.length > 0))), "no table is empty");
    assert.deepEqual(missing, []);
});
