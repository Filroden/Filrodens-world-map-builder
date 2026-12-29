// What the wiki's shots files share: the tutorial's checkpoints by name, and the studio's controls
// they use most.
import { LAYERED } from "../lib/worlds.mjs";

/** The version 4 tutorial's checkpoints (tests/fixtures/tutorial-v4), by what the map is at that point. */
export const MAP = Object.freeze({
    masks: "01-new-world",
    terrain: "04-rivers-and-faults",
    generated: "05-populating-the-world",
    regions: "06-realms-and-provinces",
    routes: "07-roads-and-sea-lanes",
    places: "08-places-and-labels",
    explored: "09-exploring-the-world",
    finished: "10-finishing-and-sharing",
    regional: "11-a-regional-map",
    sketch: "12-further-tips",
    /** The finished world with every kind of map, and three settlement maps (lib/worlds.mjs). */
    layered: LAYERED,
    /** The tutorial's own files, which readers download: its finished world, and the regional world cut from it. */
    tutorialWorld: "samples/tutorial/17-exporting-and-sharing.json",
    tutorialRegion: "samples/tutorial/18-a-regional-world.json",
});

/** The open inspector, and the open modal dialogue. */
export const INSPECTOR = "dialog.fwmb-inspector[open]";
export const DIALOG = "dialog.fwmb-overlay-modal[open]";

/** A map controls button that opens a menu, by its name. */
export const menuButton = (name) => `.fwmb-map-menu[data-action="toggleLayerMenu"][aria-label^="${name}"]`;

/** Opens the Show menu, then the menu of one of its rows ("terrain", "regions", "detail"). */
export const showPart = (part) => [
    { do: "click", target: menuButton("Show") },
    { do: "click", target: `[data-action="openShowPart"][data-show-part="${part}"]` },
];

/** Hides the regions' fills: their button in Show's Regions menu. */
export const hideFills = [...showPart("regions"), { do: "click", target: '[data-show-panel="regions"] [data-action="toggleContentRow"][data-content-kind="fills"]' }, { do: "click", target: menuButton("Show") }];

/** Opens Worlds from the world bar's Open world… */
export const openWorlds = [{ do: "click", target: '.fwmb-barbtn[data-action="changeTool"][data-tool="manage"]' }, { do: "settle" }];

/** A row of a long list (pins, routes, labels), by its name. */
export const listRow = (type, name) => `.fwmb-list-item[data-type="${type}"]:has(.fwmb-name:text-is("${name}"))`;

/** A row of the Regions tool's lists, by its name. */
export const regionRow = (kind, name) => `.fwmb-${kind}-row:has(:text-is("${name}"))`;

/** Opens one of the world's pages (World in the layer switcher, then its tool on the rail). */
export const worldTool = (tool) => [
    { do: "click", target: ".fwmb-layers > .fwmb-layer--world" },
    { do: "click", target: `.fwmb-rail-btn[data-tool="${tool}"]` },
    { do: "settle" },
];

/** Shows one of the world's maps from the layer switcher, by the start of its name. */
export const showMap = (name) => [{ do: "click", target: `.fwmb-layers .fwmb-layer[aria-label^="${name}"]` }, { do: "settle" }];

/** Opens a settlement map from the world bar's Settlement maps menu. */
export const openSettlement = (name) => [
    { do: "click", target: ".fwmb-worldbar-settlements > .fwmb-barbtn" },
    { do: "click", target: `[data-action="openSettlementMap"]:has-text("${name}")` },
    { do: "expect", check: () => !!document.querySelector(".fwmb-settlement-canvas"), message: "the settlement map shows", within: 300000 },
    { do: "settle" },
];

/** A row of a world page's table, by a name in it. */
export const tableRow = (name) => `[data-region="context"] tr:has(:text-is("${name}"))`;

/** Cuts a regional world from a crop of the Surface map, names it, and saves it (it opens once cut). */
export const cutRegional = (from, to, name) => [
    ...worldTool("worldCut"),
    { do: "set", field: 'input[name="regionalTargetWidth"]', value: 1600 },
    { do: "drag", from, to },
    { do: "click", target: '[data-region="context"] [data-action="cutRegionalWorld"]' },
    { do: "dialog", button: "ok", input: name },
    { do: "settle" },
    { do: "click", target: '[data-action="saveMap"]' },
    { do: "settle" },
];

/** Closes an open menu. */
export const ESCAPE = { do: "key", key: "Escape" };

/** The Red Hills on the world map, and the east of the continent with Islemark. */
export const HILLS = [1000, 300, 1440, 760];
export const EAST = [1000, 300, 1700, 1100];

/** Exports the open map through Export image as a PNG at 1× into the temporary folder, as `file`. */
export const exportPng = (file) => [
    { do: "tool", tool: "export" },
    { do: "click", target: '[data-region="context"] [data-action="exportPng"]' },
    { do: "waitForDialog" },
    { do: "set", field: `${DIALOG} input[name="exportScale"]`, value: "1", commit: "Enter" },
    { do: "download", target: `${DIALOG} [data-overlay-action="export"]`, file },
];
