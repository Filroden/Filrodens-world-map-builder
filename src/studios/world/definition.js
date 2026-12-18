/**
 * What the World studio registers with the shell (see StudioRegistry.defineStudio): its map
 * types, the rail's stages and the tools in them, the occasional tools at the rail's foot, each
 * tool's Next footer and what its editing does (its state word).
 *
 * A world has its Surface map, its Geology map and any Underground maps. The Surface map's rail
 * holds every stage: Shape, Populate and Finish, then Explore, whose tools (Inspect, History,
 * Travel, the 3D view) read the map rather than change it (`mode: "explore"`, their panels tagged
 * read only). Reference image is an occasional tool (no stage); Worlds has no stage either and
 * opens from the world bar's name menu.
 *
 * A layer map's rail holds the tools its type lists (`mapTypes`): the Geology map its Map setup,
 * Rock and deposits, Cartography, Export and Inspect; an Underground map its Map setup, Caverns,
 * Biomes, then (with its run, B3) the Surface map's Populate and Explore tools: Influences, Peoples
 * and realms, Regions, Routes and pins, Links, Labels, Cartography, Export, Inspect, History and
 * Travel (not the 3D view, which stays the Surface map's). A tool that is the same act as a
 * Surface tool names it with `sameAs`, so the tool in use stays as the layer switcher changes map.
 * Worlds, Reference image and the world's own rail are offered on every map type.
 *
 * Each map type registers its map controls (`mapControls`): the Surface map offers Visibility, Show
 * and Thematic views; the Geology map Visibility and Show, its Show menu holding its rock and
 * deposits, the map aids and the surface shown beneath. Thematic views read a generator run's
 * cells, which the Geology map has none of. Each registers, too, the legend its Report holds
 * (`legend`; see MapLegends). Show's rows are each a part of their own (FA3, 6.3: Terrain, Biomes,
 * Places and routes, Mines, Regions, Labels, Cartography), and Thematic views list the layers and
 * lines the map type offers (`thematic`), so a map type offers the rows it has (B3: an Underground
 * map's regions, labels and places, without Terrain or Biomes).
 *
 * Each kind of the world's maps registers what the rest of the studio reads of it (`maps`; FA4b, see
 * MapKinds): its title, its maps, its file, history, cut, transfer, thumbnail, card and page.
 *
 * Each kind of the world's maps registers its run (`runs`; FA3, see MapRuns): what Generate all,
 * Generate's guard and the action notice at the head of every tool read of it, so none of them
 * tells map types apart by name. Settlement maps are listed too, as the world holds them.
 *
 * The world has a rail of its own (S0 step 4), shown while World is chosen in the
 * layer switcher: the overview, the world's settings editors, and what acts on the whole world.
 * Parts a later step builds are drawn in their places, disabled, with a tooltip (`later`).
 */
import { defineStudio } from "../../shell/StudioRegistry.js";
import { FILRODENSWMB } from "../../config.js";
import { MAP_RUNS } from "./app/MapRuns.js";
import { MAP_KINDS } from "./app/MapKinds.js";
import { AERIAL_LEGEND, GEOLOGY_LEGEND, SURFACE_LEGEND, UNDERGROUND_LEGEND } from "./app/MapLegends.js";
import { GEOLOGY_INSPECT } from "./inspect/GeologyKinds.js";
import { SURFACE_INSPECT } from "./inspect/SurfaceKinds.js";
import { AERIAL_INSPECT } from "./inspect/AerialKinds.js";
import { UNDERGROUND_INSPECT } from "./inspect/UndergroundKinds.js";

const SURFACE = ["surface"];
const GEOLOGY = ["geology"];
const UNDERGROUND = ["underground"];
/** Every map with a run of its own: History and Travel (B3, decision 64; the Aerial map's in Layers 4c). */
const EXPLORED = ["surface", "underground", "aerial"];
/** Every map with a run of its own: the Surface map, every Underground map and the Aerial map (Layers 4b), its Populate tools. */
const RUN_MAPS = ["surface", "underground", "aerial"];
// The Surface map's shaping tools offered on the Aerial map too (Layers 4): Map setup (its own
// setup in place of the Terrain card, the land masks its islands), Terrain, Biomes and Features
const SKY_TOO = ["surface", "aerial"];
// Links on every map they join (sky anchors and landings on the Aerial map, Layers 4)
const LINKED = ["surface", "underground", "aerial"];
/** Every map type: the tools a world's every map offers (Worlds, Reference image, the world's own). */
const ALL = ["surface", "geology", "underground", "aerial"];

/**
 * A tool on the Surface map, in Create unless said. Its lede (S0 step 6) is the sentence under its
 * panel's title, `FILRODENSWMB.UI.Lede<Id>`; a tool with no panel of its own, or whose page draws
 * its own (the world's, see WorldEditors), passes `lede: null`. A tool on more than one map may
 * give another map's its own (`ledes`, by map type; Routes and pins on an Underground map, Sub B2b1),
 * and so its Next (`nexts`, by map type, FA4c 1.3: until B3c, Links on an Underground map, which
 * had no Labels then).
 */
const tool = (id, stage, icon, label, { mode = "create", next = null, nexts = null, stateWord = null, lede = `FILRODENSWMB.UI.Lede${id.charAt(0).toUpperCase()}${id.slice(1)}`, ledes = null, mapTypes = SURFACE, sameAs = null } = {}) => ({ id, stage, mode, icon, label, mapTypes, next, nexts, stateWord, lede, ledes, sameAs });
const next = (toolId, reason) => ({ tool: toolId, reason });

export const WORLD_DEFINITION = defineStudio({
    id: "world",
    label: "FILRODENSWMB.UI.StudioWorld",
    mapTypes: ALL,
    // The panel's header numbers each stage's tools in order ("Shape · 2 of 4") except Populate's,
    // which are worked in any order; Explore's tools are outside the order of work (no Next leads
    // to them)
    stages: [
        { id: "shape", label: "FILRODENSWMB.UI.StageShape" },
        { id: "populate", label: "FILRODENSWMB.UI.StagePopulate", numbered: false },
        { id: "finish", label: "FILRODENSWMB.UI.StageFinish" },
        { id: "explore", label: "FILRODENSWMB.UI.StageExplore", numbered: false, optional: true },
    ],
    worldStages: [
        { id: "worldSettings", label: "FILRODENSWMB.UI.StageWorldSettings" },
        { id: "worldWhole", label: "FILRODENSWMB.UI.StageWorldWhole" },
    ],
    // What the pointer does while a tool is editing, named in the state block and on the bar: a
    // word per tool, or per mode where the tool's modes do different things (STATE_WORDS gives each
    // word's strings). Cartography has no edit toggle (its decorations can always be moved), so its
    // word stands for the tool. Tools with none have no editing at all.
    tools: [
        tool("scene", "shape", "grid-on", "FILRODENSWMB.UI.ToolCreateMap", { mapTypes: SKY_TOO, ledes: { aerial: "FILRODENSWMB.UI.LedeAerialSetup" }, next: next("terrain", "FILRODENSWMB.UI.NextReasonScene"), nexts: { aerial: next("terrain", "FILRODENSWMB.UI.NextReasonAerialSetup") }, stateWord: { select: "drawing", draw: "drawing", move: "drawing", resize: "drawing", lift: "painting" } }),
        tool("terrain", "shape", "landscape", "FILRODENSWMB.UI.ToolTerrain", { mapTypes: SKY_TOO, next: next("climate", "FILRODENSWMB.UI.NextReasonTerrain"), nexts: { aerial: next("biomes", "FILRODENSWMB.UI.NextReasonAerialTerrain") }, stateWord: "terraforming" }),
        // The climate the world record keeps, shown on its Surface map (S0 step 4c-2; Ken,
        // 2026-11-20): a world has one Surface map, so it is stored with the world
        tool("climate", "shape", "temperature", "FILRODENSWMB.UI.ToolClimate", { next: next("biomes", "FILRODENSWMB.UI.NextReasonClimate") }),
        tool("biomes", "shape", "forest", "FILRODENSWMB.UI.ToolBiomes", { mapTypes: SKY_TOO, next: next("features", "FILRODENSWMB.UI.NextReasonBiomes"), stateWord: "painting" }),
        // Select starts editing in River (see PickTool.settleForEditing)
        tool("features", "shape", "ssid-chart", "FILRODENSWMB.UI.ToolFeatures", { mapTypes: SKY_TOO, next: next("influences", "FILRODENSWMB.UI.NextReasonFeatures"), stateWord: { select: "drawing", spring: "placing", river: "drawing", fault: "drawing" } }),
        // The Populate tools on every map with a run (the Aerial map's in Layers 4b)
        tool("influences", "populate", "tune", "FILRODENSWMB.UI.ToolInfluences", { mapTypes: RUN_MAPS, next: next("generate", "FILRODENSWMB.UI.NextReasonInfluences"), stateWord: "painting" }),
        // Also on an Underground map (B3b) and the Aerial map (Layers 4b): its own run, its sections chosen by map type (GeneratePanel)
        tool("generate", "populate", "generate", "FILRODENSWMB.UI.ToolGenerate", { mapTypes: RUN_MAPS, ledes: { underground: "FILRODENSWMB.UI.LedeGenerateUnderground", aerial: "FILRODENSWMB.UI.LedeGenerateAerial" }, next: next("regions", "FILRODENSWMB.UI.NextReasonGenerate") }),
        tool("regions", "populate", "pentagon", "FILRODENSWMB.UI.ToolRegions", { mapTypes: RUN_MAPS, next: next("infrastructure", "FILRODENSWMB.UI.NextReasonRegions"), stateWord: "painting" }),
        // Also on an Underground map (Sub B2b1): its tunnels, in Route mode only until its places (B3)
        tool("infrastructure", "populate", "location-city", "FILRODENSWMB.UI.ToolInfrastructure", { mapTypes: RUN_MAPS, ledes: { underground: "FILRODENSWMB.UI.LedeInfrastructureUnderground", aerial: "FILRODENSWMB.UI.LedeInfrastructureAerial" }, next: next("links", "FILRODENSWMB.UI.NextReasonInfrastructure"), stateWord: { pin: "placing", route: "drawing" } }),
        // The world's links between its maps (Sub B2b3; boards Sb6 and Sb6b): cave mouths and shafts
        tool("links", "populate", "link-vertical", "FILRODENSWMB.UI.LinksTool", { mapTypes: LINKED, lede: "FILRODENSWMB.UI.LinksToolHint", next: next("labels", "FILRODENSWMB.UI.NextReasonLinks"), stateWord: "placing" }),
        tool("labels", "populate", "insert-text", "FILRODENSWMB.UI.ToolLabels", { mapTypes: RUN_MAPS, next: next("cartography", "FILRODENSWMB.UI.NextReasonLabels"), stateWord: "placing" }),
        // On every map (FA4d, §8 question 9): each map its own scale bar, border and decorations (see MapCartography)
        tool("cartography", "finish", "explore", "FILRODENSWMB.UI.ToolCartography", { mapTypes: ALL, next: next("export", "FILRODENSWMB.UI.NextReasonCartography"), stateWord: "placing" }),
        tool("export", "finish", "png", "FILRODENSWMB.UI.ToolExport", { mapTypes: ALL }),
        // The Geology map's Map setup: what it is made from, Refresh from surface, what it holds
        tool("geologySetup", "shape", "grid-on", "FILRODENSWMB.UI.ToolCreateMap", { mapTypes: GEOLOGY, sameAs: "scene", next: next("geologyRock", "FILRODENSWMB.UI.NextReasonGeologySetup") }),
        // Rock and deposits: painting rock as strokes, and placing, changing and removing deposits (see GeologyRockTool)
        tool("geologyRock", "shape", "landslide", "FILRODENSWMB.UI.ToolGeologyRock", { mapTypes: GEOLOGY, next: next("cartography", "FILRODENSWMB.UI.NextReasonLabels"), stateWord: { select: "painting", paint: "painting", erase: "painting", place: "placing" } }),
        // An Underground map's Map setup (Sub B2a2): its band, its cavern settings, Refresh from
        // surface and Remove; its Export comes in B2a2b2b2
        tool("undergroundSetup", "shape", "grid-on", "FILRODENSWMB.UI.ToolCreateMap", { mapTypes: UNDERGROUND, sameAs: "scene", lede: "FILRODENSWMB.UI.LedeUndergroundSetup", next: next("undergroundCaverns", "FILRODENSWMB.UI.NextReasonUndergroundSetup") }),
        // The Caverns tool (Sub B2b2): draw, reshape, move, resize and delete caverns, with the
        // Terrain card (Cavern fracture, Water level, Lakes); its icon the Surface map's Terrain tool's
        tool("undergroundCaverns", "shape", "landscape", "FILRODENSWMB.UI.ToolCaverns", { mapTypes: UNDERGROUND, sameAs: "terrain", lede: "FILRODENSWMB.UI.LedeCaverns", next: next("undergroundBiomes", "FILRODENSWMB.UI.NextReasonUndergroundCaverns"), stateWord: "shaping" }),
        // The Biomes tool on an Underground map (Sub B2b4; see UndergroundBiomeTool): its floor's
        // biomes painted over the world's rules, laid out as the Surface map's Biomes tool, its icon too
        tool("undergroundBiomes", "shape", "forest", "FILRODENSWMB.UI.ToolBiomes", { mapTypes: UNDERGROUND, sameAs: "biomes", lede: "FILRODENSWMB.UI.LedeUndergroundBiomes", next: next("influences", "FILRODENSWMB.UI.NextReasonUndergroundBiomes"), stateWord: "painting" }),
        tool("inspect", "explore", "info", "FILRODENSWMB.UI.ToolInspect", { mode: "explore", mapTypes: ALL }),
        tool("history", "explore", "history", "FILRODENSWMB.UI.ToolHistory", { mode: "explore", mapTypes: EXPLORED }),
        tool("travel", "explore", "travel-explore", "FILRODENSWMB.UI.ToolTravel", { mode: "explore", mapTypes: EXPLORED, ledes: { underground: "FILRODENSWMB.UI.LedeTravelUnderground", aerial: "FILRODENSWMB.UI.LedeTravelAerial" } }),
        // The map shown in 3D, with no panel; any other tool goes back to the flat map. On the
        // Aerial map (Layers 4c) its islands over a flat sea of cloud
        tool("threeD", "explore", "three-d", "FILRODENSWMB.UI.ThreeDView", { mode: "explore", lede: null, mapTypes: SKY_TOO }),
        tool("reference", null, "image", "FILRODENSWMB.UI.ToolReference", { mapTypes: ALL }),
        tool("manage", null, "folder-open", "FILRODENSWMB.UI.ToolManage", { lede: null, mapTypes: ALL }),
        // The world's own (S0 step 4), on the world's rail (see WorldEditors)
        tool("worldOverview", "worldSettings", "public", "FILRODENSWMB.UI.WorldOverview", { lede: null, mapTypes: ALL }),
        tool("worldSetup", "worldSettings", "tune", "FILRODENSWMB.UI.WorldSetup", { lede: null, mapTypes: ALL }),
        tool("worldCultures", "worldSettings", "groups", "FILRODENSWMB.UI.WorldCultures", { lede: null, mapTypes: ALL }),
        tool("worldAges", "worldSettings", "history", "FILRODENSWMB.UI.WorldAges", { lede: null, mapTypes: ALL }),
        // Styles and icons keeps its v4.3 id (library): it left the map's rail for the world's
        tool("library", "worldSettings", "palette", "FILRODENSWMB.UI.ToolLibrary", { lede: null, mapTypes: ALL }),
        tool("worldBiomes", "worldSettings", "forest", "FILRODENSWMB.UI.WorldBiomes", { lede: null, mapTypes: ALL }),
        tool("worldGeology", "worldSettings", "strata", "FILRODENSWMB.UI.WorldGeology", { lede: null, mapTypes: ALL }),
        // Update all acts at once (its dialogue), with no panel of its own (FA4a: Generate all renamed)
        { ...tool("worldUpdateAll", "worldWhole", "run", "FILRODENSWMB.UI.UpdateAll", { lede: null, mapTypes: ALL }), act: "updateAll" },
        // Cut regional world… (S0 step 5; board W7): the crop on the Surface map's canvas, beside
        // the world's rail, with its panel
        tool("worldCut", "worldWhole", "crop", "FILRODENSWMB.UI.CutRegionalWorld", { mapTypes: ALL }),
    ],
    // The occasional tools: the Appearance menu (the reader's colour theme, see AppearanceMenu)
    // sits among them, and on the web the full-screen toggle (shown only where the host can go
    // full screen). The 3D view is the Explore stage's third tool.
    occasional: [
        { tool: "reference" },
        { menu: "appearance", icon: "contrast", label: "FILRODENSWMB.UI.Appearance" },
        { action: "toggleFullscreen", icon: "fullscreen", label: "FILRODENSWMB.UI.FullScreen", host: "fullscreen" },
    ],
    // The engine is named in the header of the tools it shapes
    engineInHeader: ["scene", "terrain"],
    // What Inspect reads on each map type (EX1): the Surface map's pins, routes, custom rivers,
    // named natural features and regions, then the ground (see SurfaceKinds); the Geology map's
    // deposits, then its rock (see GeologyKinds); an Underground map's caverns, dark water and
    // tunnels, then its floor or rock with the rock above (Sub B2a2b2b1; see UndergroundKinds)
    // The Aerial map (Layers 4) reads as the Surface map does, its ground two heights or open sky
    // (GroundReading), and its islands too (4c; see AerialKinds)
    inspect: { surface: SURFACE_INSPECT, geology: GEOLOGY_INSPECT, underground: UNDERGROUND_INSPECT, aerial: AERIAL_INSPECT },
    // The map controls each map type offers (see StudioRegistry's MapControlsDefinition, map.hbs)
    mapControls: {
        // Links (Sub B2b3) on the Surface map and every Underground map, which they join
        surface: {
            menus: ["visibility", "show", "thematic"],
            show: ["terrain", "biomes", "infrastructure", "mines", "links", "regions", "labels", "cartography", "aids", "detail", "otherMaps"],
            thematic: { layers: FILRODENSWMB.THEMATIC.LAYERS.map((layer) => layer.id), lines: [...FILRODENSWMB.THEMATIC.LINES] },
        },
        // Each layer map's own Cartography (FA4d) under Show, as the Surface map's
        geology: { menus: ["visibility", "show"], show: ["geology", "cartography", "aids", "otherMaps", "otherMapsOpacity"] },
        // An Underground map's Visibility (FA2, 6.2: its tunnels, pins and links by who sees them,
        // as the Surface map's) and Show: its caverns, dark water and tunnels (Sub B2a2b2a), its
        // run's places and roads, mines, regions, labels and the detail level (B3c, FA3's 6.3), the
        // map aids and the surface beneath; and Thematic views of its run (B3c): every layer but
        // the land cleared for farming (no farms below), and the trade lines
        underground: {
            menus: ["visibility", "show", "thematic"],
            show: ["underground", "infrastructure", "mines", "links", "regions", "labels", "cartography", "aids", "detail", "otherMaps", "otherMapsOpacity"],
            thematic: { layers: FILRODENSWMB.THEMATIC.LAYERS.map((layer) => layer.id).filter((id) => id !== "cleared"), lines: [...FILRODENSWMB.THEMATIC.LINES] },
        },
        // The Aerial map (Layers 4a): its terrain and biomes as the Surface map's, its links, its
        // Cartography, the map aids and the surface beneath its sea of cloud; its run's places and
        // air lanes, regions, labels and the detail level (4b); Thematic views of its run, every
        // layer, the land cleared for farming included (4c: islands farm)
        aerial: {
            menus: ["visibility", "show", "thematic"],
            show: ["terrain", "biomes", "infrastructure", "links", "regions", "labels", "cartography", "aids", "detail", "otherMaps", "otherMapsOpacity"],
            thematic: { layers: FILRODENSWMB.THEMATIC.LAYERS.map((layer) => layer.id), lines: [...FILRODENSWMB.THEMATIC.LINES] },
        },
    },
    // What each map type's Report holds as its legend (see MapLegends)
    legend: { surface: SURFACE_LEGEND, geology: GEOLOGY_LEGEND, underground: UNDERGROUND_LEGEND, aerial: AERIAL_LEGEND },
    // What bringing each kind of the world's maps up to date takes (FA3; see MapRuns), in Generate all's order
    runs: MAP_RUNS,
    // What the save, the cut, the crop fingerprint, world files, backups, Undo and Redo, the
    // thumbnails and the journal pages read of each kind of the world's maps (FA4b; see MapKinds)
    maps: MAP_KINDS,
});
