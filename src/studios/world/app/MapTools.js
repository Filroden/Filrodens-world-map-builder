import { FILRODENSWMB } from "../../../config.js";
import { CavernTool } from "../layers/CavernTool.js";
import { GeologyRockTool } from "../layers/GeologyRockTool.js";
import { UndergroundBiomeTool } from "../layers/UndergroundBiomeTool.js";
import { InfluencePainter } from "./InfluencePainter.js";
import { LinkTool } from "./LinkTool.js";
import { MaskTool } from "./MaskTool.js";
import { PickTool } from "./PickTool.js";
import { RegionPainter } from "./RegionPainter.js";
import { RouteTool } from "./RouteTool.js";

/**
 * Every canvas tool's wiring in one table, keyed by tool id (FA4c, 1.2; was six places in
 * MapStudio): what the studio reads of a tool, by its registration, never by its name.
 *
 * An entry may give:
 * - `modes(app, group, mode)`: the bar's mode groups (`group(label, key, modes)` folds a group's
 *   least used modes into More, see STUDIO.FOLD_RANK; `mode(...)` is one mode button);
 * - `bar(app)`: the bar's other fields, merged into the edit toolbar's context;
 * - `pointer(app)`: its pointer tool on the canvas, or null (PickTool's Select when it gives none);
 * - `keys(app, event)`: its keys on the canvas, true when it used one (Escape only for a draft
 *   or a stroke under way: Ken, FA4c §10, 5);
 * - `picksWhenOff(app)`: whether the map takes its clicks with editing off (its Select mode);
 * - `selecting(app)`: whether its Select mode is the one chosen, so the state block reads
 *   **Editing** rather than what its other modes do ("Placing"; FA5c, the visual audit's sc 15, 92);
 *   picksWhenOff when not given;
 * - `sheet`: its part of the keyboard shortcuts sheet (`{title, tables: [{caption, context,
 *   keys}]}`: each table the hint context whose actions it lists, then the keys it takes there,
 *   as suffixes of `FILRODENSWMB.UI.Shortcut…` keys).
 *
 * The Surface map's tools built in MapStudio point at its code (Ken, FA4c §10, 4; moving it out is
 * the RF review's canvas controller). The table's order is the sheet's.
 */

const ui = (suffix) => `FILRODENSWMB.UI.${suffix}`;
/** A tool's mode buttons from its own `toolbarModes` list (`{value, label, tooltip, icon, active}`). */
const listed = (action, entries, mode) => entries.map((entry) => mode(action, "mode", entry.value, entry.label, entry.tooltip, entry.icon, entry.active));
/** A mode named from its value ("raise" → ModeRaise), as Influences' and Regions' are. */
const named = (value) => ui(`Mode${value.charAt(0).toUpperCase()}${value.slice(1)}`);
const isRouteMode = (app) => app.activeTool === "infrastructure" && app.uiState.activeInfraMode === "route";

/** The Select and Place modes of a tool that places things (pins, labels; see PickTool). */
function pickModes(app, group, mode, key, label) {
    const short = { select: ui("ModeSelect"), place: ui("ModePlace") };
    return group(label, key, PickTool.toolbarModes(app).map((entry) => mode("setPickMode", "mode", entry.value, short[entry.value], entry.label, entry.icon, entry.active)));
}

/** One table of the sheet. */
const table = (caption, context, keys = []) => ({ caption: caption ? ui(caption) : null, context, keys });

export const MAP_TOOLS = Object.freeze({
    // A Guided map's land masks, on the Caverns tool's modes (MaskTool, FA4c 3.4); what Draw makes is its bar's choice
    [MaskTool.ID]: {
        modes: (app, group, mode) => (MaskTool.applies(app) ? [group(ui("ModesMask"), "scene", listed("setMaskMode", MaskTool.toolbarModes(app), mode))] : []),
        bar: (app) => ({ maskBar: MaskTool.applies(app) ? MaskTool.barContext(app) : null }),
        // The Aerial map's Lift brush (Layers 4c) paints with the shared brush while chosen, with editing on
        pointer: (app) => (MaskTool.lifting(app) ? (app.uiState.isEditMode ? MaskTool.liftTool(app) : null) : MaskTool.applies(app) && (app.uiState.isEditMode || MaskTool.mode(app) === "select") ? MaskTool.tool(app) : null),
        brush: (app) => MaskTool.applies(app) && MaskTool.lifting(app),
        keys: (app, event) => MaskTool.handleKey(app, event),
        picksWhenOff: (app) => MaskTool.applies(app) && MaskTool.mode(app) === "select",
        sheet: {
            title: ui("ToolCreateMap"),
            tables: [table("ShortcutsLandMaskSelect", "maskSelect"), table("ShortcutsLandMaskDraw", "maskDraw"), table("ShortcutsLandMaskMove", "maskMove"), table("ShortcutsLandMaskResize", "maskResize"), { ...table("ShortcutsLift", "maskLift", ["StopStroke"]), mapTypes: ["aerial"] }],
        },
    },
    worldCut: {
        // Cut regional world…'s crop takes the map's drags
        picksWhenOff: () => true,
        selecting: () => false,
        sheet: { title: ui("CutRegionalWorld"), tables: [table(null, "crop")] },
    },
    terrain: {
        modes(app, group, mode) {
            const tool = app.uiState.terrainBrushTool;
            const brush = (value, label, tooltip, icon, iconClass) => mode("setBrushTool", "tool", value, ui(label), ui(tooltip), icon, tool === value, iconClass ? { iconClass } : {});
            return [
                group(ui("ModesBrush"), "terrain", [
                    brush("raise", "ModeRaise", "ToolRaise", "edit-arrow-up"),
                    brush("lower", "ModeLower", "ToolLower", "edit-arrow-down"),
                    brush("smooth", "ModeSmooth", "ToolSmooth", "landscape"),
                    brush("roughen", "ModeRoughen", "ToolRoughen", "scatter-plot"),
                    brush("slopeUp", "ModeSlopeUp", "ToolSlopeUp", "slope"),
                    brush("level", "ModeLevel", "ToolLevel", "plateau"),
                    brush("slopeDown", "ModeSlopeDown", "ToolSlopeDown", "slope", "fwmb-icon--reverse"),
                ]),
            ];
        },
        brush: true,
        sheet: { title: ui("ToolTerrain"), tables: [table(null, "terrain")] },
    },
    biomes: {
        modes(app, group, mode) {
            const erasing = app.uiState.brushBiome === FILRODENSWMB.BIOME_IDS.ERASER;
            return [
                group(ui("ModesBrush"), "biomes", [
                    mode("setBrushTool", "tool", "paint", ui("ModePaint"), ui("ToolPaint"), "format-paint", !erasing),
                    mode("setBrushBiome", "biome", String(FILRODENSWMB.BIOME_IDS.ERASER), ui("ModeErase"), ui("ToolEraseBiome"), "ink-eraser", erasing),
                ]),
            ];
        },
        brush: true,
        sheet: { title: ui("ToolBiomes"), tables: [table("ShortcutsPaint", "biomes"), table("ShortcutsErase", "biomesErase")] },
    },
    features: {
        modes(app, group, mode) {
            const current = app.uiState.activeFeatureMode;
            const feature = (value, label, tooltip, icon) => mode("setFeatureMode", "mode", value, ui(label), ui(tooltip), icon, current === value);
            return [group(ui("ModesFeatures"), "features", [feature("select", "ModeSelect", "FeatureModeSelect", "select"), feature("spring", "ModeSource", "ToolAddSpring", "water-drop"), feature("river", "ModeRiver", "ToolDrawRiver", "water"), feature("fault", "ModeFault", "ToolDrawFault", "timeline")])];
        },
        picksWhenOff: (app) => PickTool.selecting(app),
        sheet: { title: ui("ToolFeatures"), tables: [table("ShortcutsSelect", "featureSelect"), table("ShortcutsRiverSources", "spring"), table("ShortcutsLines", "line")] },
    },
    influences: {
        modes: (app, group, mode) => [group(ui("ModesInfluence"), "influences", InfluencePainter.toolbarContext(app).modes.map((entry) => mode("setInfluenceMode", "mode", entry.value, named(entry.value), entry.label, entry.icon, entry.active)))],
        pointer: (app) => InfluencePainter.tool(app),
        brush: true,
        keys: (app, event) => InfluencePainter.handleKey(app, event),
        sheet: {
            title: ui("ToolInfluences"),
            tables: [table("ShortcutsRaise", "influenceRaise", ["StopStroke"]), table("ShortcutsLower", "influenceLower", ["StopStroke"]), table("ShortcutsErase", "influenceErase", ["StopStroke"])],
        },
    },
    generate: {
        sheet: { title: ui("ToolGenerate"), tables: [table("ShortcutsHomeland", "homeland"), table("ShortcutsEventPlace", "eventPlace")] },
    },
    regions: {
        modes: (app, group, mode) => [group(ui("ModesRegion"), "regions", RegionPainter.toolbarContext(app).modes.map((entry) => mode("setRegionMode", "mode", entry.value, named(entry.value), entry.label, entry.icon, entry.active)))],
        pointer: (app) => RegionPainter.tool(app),
        keys: (app, event) => RegionPainter.handleKey(app, event),
        picksWhenOff: (app) => RegionPainter.mode(app) === "select",
        sheet: {
            title: ui("ToolRegions"),
            tables: [table("ShortcutsSelect", "regionSelect"), table("ShortcutsPaint", "regionPaint", ["StopStroke"]), table("ShortcutsErase", "regionErase", ["StopStroke"]), table("ShortcutsFill", "regionFill")],
        },
    },
    infrastructure: {
        modes(app, group, mode) {
            const s = app.uiState;
            // Pins on every map that has them: an Underground map's places too (B3b; decision 65)
            const pins = [mode("setInfraMode", "mode", "pin", ui("ModePinShort"), ui("ModePin"), "place", s.activeInfraMode === "pin")];
            const groups = [group(ui("ModesPlace"), "place", [...pins, mode("setInfraMode", "mode", "route", ui("ModeRouteShort"), ui("ModeRoute"), "timeline", s.activeInfraMode === "route")])];
            if (isRouteMode(app)) {
                const labels = { select: "ModeSelect", draw: "ModeDraw", edit: "ModeWaypoints" };
                groups.push(group(ui("ModesRoute"), "route", RouteTool.toolbarContext(app).modes.map((entry) => mode("setRouteMode", "mode", entry.value, ui(labels[entry.value]), entry.label, entry.icon, entry.active))));
            } else {
                groups.push(pickModes(app, group, mode, "pin", ui("ModesPin")));
            }
            return groups;
        },
        pointer: (app) => (isRouteMode(app) ? RouteTool.tool(app) : PickTool.tool(app)),
        keys: (app, event) => isRouteMode(app) && RouteTool.handleKey(app, event),
        picksWhenOff: (app) => (isRouteMode(app) ? RouteTool.mode(app) === "select" : PickTool.selecting(app)),
        sheet: {
            title: ui("ToolInfrastructure"),
            tables: [table("ShortcutsPinSelect", "pinSelect"), table("ShortcutsPinPlace", "pinPlace"), table("ShortcutsRouteSelect", "routeSelect"), table("ShortcutsRouteDraw", "routeDraw"), table("ShortcutsRouteEdit", "routeEdit")],
        },
    },
    labels: {
        modes: (app, group, mode) => [pickModes(app, group, mode, "label", ui("ModesLabel"))],
        picksWhenOff: (app) => PickTool.selecting(app),
        sheet: { title: ui("ToolLabels"), tables: [table("ShortcutsSelect", "labelSelect"), table("ShortcutsPlace", "labelPlace")] },
    },
    cartography: {
        modes(app, group, mode) {
            const moving = app.uiState.cartographyMode === "move";
            return [
                group(ui("ModesCartography"), "cartography", [
                    mode("setCartographyMode", "mode", "select", ui("ModeSelect"), ui("DecorationModeSelect"), "select", !moving),
                    mode("setCartographyMode", "mode", "move", ui("ModeMove"), ui("DecorationModeMove"), "open-with", moving),
                ]),
            ];
        },
        // No edit toggle: its decorations and scale bar can be moved whenever it is open
        picksWhenOff: () => true,
        selecting: (app) => app.uiState.cartographyMode !== "move",
        sheet: { title: ui("ToolCartography"), tables: [table("ShortcutsSelect", "cartographySelect"), table("ShortcutsMove", "cartography")] },
    },
    [CavernTool.ID]: {
        modes: (app, group, mode) => [group(ui("ModesCaverns"), "caverns", listed("setCavernMode", CavernTool.toolbarModes(app), mode))],
        bar: (app) => ({ cavernBar: CavernTool.barContext(app) }),
        pointer: (app) => (app.uiState.isEditMode || CavernTool.mode(app) === "select" ? CavernTool.tool(app) : null),
        keys: (app, event) => CavernTool.handleKey(app, event),
        picksWhenOff: (app) => CavernTool.mode(app) === "select",
        sheet: {
            title: ui("ToolCaverns"),
            tables: [table("ShortcutsSelect", "cavernsSelect"), table("ShortcutsCavernDraw", "cavernsDraw"), table("ShortcutsMove", "cavernsMove"), table("ShortcutsResize", "cavernsResize")],
        },
    },
    [UndergroundBiomeTool.ID]: {
        modes: (app, group, mode) => [group(ui("ModesBrush"), "undergroundBiomes", listed("setUndergroundPaintMode", UndergroundBiomeTool.toolbarModes(app), mode))],
        bar: (app) => ({ undergroundBiomesBar: UndergroundBiomeTool.barContext(app) }),
        pointer: (app) => (app.uiState.isEditMode ? UndergroundBiomeTool.tool(app) : null),
        brush: true,
        sheet: { title: ui("ShortcutsUndergroundBiomes"), tables: [table("ShortcutsPaint", "undergroundBiomesPaint"), table("ShortcutsErase", "undergroundBiomesErase")] },
    },
    [LinkTool.ID]: {
        modes: (app, group, mode) => [group(ui("ModesLinks"), "links", listed("setLinkMode", LinkTool.toolbarModes(app), mode))],
        bar: (app) => ({ linkBar: LinkTool.barContext(app) }),
        pointer: (app) => (app.uiState.isEditMode || LinkTool.mode(app) === "select" ? LinkTool.tool(app) : null),
        keys: (app, event) => LinkTool.handleKey(app, event),
        picksWhenOff: (app) => LinkTool.mode(app) === "select",
        sheet: { title: ui("LinksTool"), tables: [table("ShortcutsSelect", "linksSelect"), table("ShortcutsPlace", "linksPlace"), table("ShortcutsMove", "linksMove")] },
    },
    [GeologyRockTool.ID]: {
        modes: (app, group, mode) => [group(ui("ModesGeologyRock"), "geologyRock", listed("setGeologyMode", GeologyRockTool.toolbarModes(app), mode))],
        bar: (app) => ({ geologyBar: GeologyRockTool.barContext(app) }),
        pointer: (app) => GeologyRockTool.tool(app),
        brush: (app) => GeologyRockTool.painting(app),
        // Its Select mode picks deposits without editing
        picksWhenOff: () => true,
        selecting: (app) => GeologyRockTool.mode(app) === "select",
        sheet: {
            title: ui("ToolGeologyRock"),
            tables: [table("ShortcutsSelect", "geologySelect"), table("ShortcutsPaint", "geologyPaint"), table("ShortcutsErase", "geologyErase"), table("ShortcutsPlace", "geologyPlace")],
        },
    },
    inspect: { sheet: { title: ui("ToolInspect"), tables: [table(null, "inspect")] } },
    travel: { sheet: { title: ui("ToolTravel"), tables: [table(null, "travel")] } },
});

export class MapTools {
    /** The registrations in use (a test may hand its own; see use). */
    static #tools = MAP_TOOLS;

    /** Uses another table (tests). */
    static use(tools) {
        MapTools.#tools = tools ?? MAP_TOOLS;
    }

    /** A tool's registration, or null. */
    static of(id) {
        return MapTools.#tools[id] ?? null;
    }

    /** Every registered tool's id, in the table's order. */
    static ids() {
        return Object.keys(MapTools.#tools);
    }

    /** One of the bar's mode buttons. */
    static mode(action, attr, value, label, tooltip, icon, checked, extra = {}) {
        return { action, attr, value, label, tooltip, icon, checked, ...extra };
    }

    /**
     * The bar's mode groups for the active tool. Modes listed in STUDIO.FOLD_RANK for their group
     * fold into More when the bar runs short (their rank: least used first). A group with one mode
     * is no choice and is left out (Ken's call 14, FA5b: an Underground map's lone Route).
     */
    static modeGroups(app) {
        const modes = MapTools.of(app.activeTool)?.modes;
        if (!modes) return [];
        const foldable = (group, value) => {
            const index = (FILRODENSWMB.STUDIO.FOLD_RANK[group] ?? []).indexOf(value);
            return index === -1 ? 0 : index + 1;
        };
        const group = (label, key, list) => {
            for (const entry of list) entry.foldable = foldable(key, entry.value);
            return { label, modes: list, hasFoldable: list.some((entry) => entry.foldable) };
        };
        return modes(app, group, MapTools.mode).filter((each) => each.modes.length > 1);
    }

    /** The active tool's other bar fields (merged into the edit toolbar's context). */
    static bar(app) {
        return MapTools.of(app.activeTool)?.bar?.(app) ?? {};
    }

    /** The canvas's pointer tool for the active tool and mode, or null (see StudioCanvas.pointerToolProvider). */
    static pointer(app) {
        const entry = MapTools.of(app.activeTool);
        return entry?.pointer ? entry.pointer(app) : PickTool.tool(app);
    }

    /** The active tool's keys. @returns {boolean} Whether it used the key. */
    static keys(app, event) {
        return !!MapTools.of(app.activeTool)?.keys?.(app, event);
    }

    /** Whether the map takes the active tool's clicks with editing off (its Select mode). */
    static picksWhenOff(app) {
        const entry = MapTools.of(app.activeTool);
        return entry?.picksWhenOff ? !!entry.picksWhenOff(app) : PickTool.selecting(app);
    }

    /** Whether the active tool's Select mode is chosen (see `selecting`). */
    static selecting(app) {
        const entry = MapTools.of(app.activeTool);
        if (entry?.selecting) return !!entry.selecting(app);
        return MapTools.picksWhenOff(app);
    }

    /** Whether the active tool paints with a brush (its ring shown on the map). */
    static brush(app) {
        const brush = MapTools.of(app.activeTool)?.brush;
        return typeof brush === "function" ? !!brush(app) : !!brush;
    }

    /**
     * The keyboard shortcuts sheet's groups (see CanvasHints.sheet), each a heading over its
     * sections (Ken's FA4c tests, 10): what works everywhere first; then one per map type, in the
     * kinds' order, with the tools it offers in the table's order (a tool on several, such as Links,
     * under each); then the rest (holding, the reference image, the 3D view;
     * FILRODENSWMB.UI.SHORTCUTS). A tool the studio doesn't register (Cut regional world's crop) is
     * its first map type's.
     *
     * @param {object} definition - The studio's definition (its tools and their map types).
     * @param {{type: string, sheetTitle: string}[]} kinds - The map types' kinds, in order (each with its heading's key).
     * @returns {{title: string, sections: object[]}[]}
     */
    static sheet(definition, kinds) {
        const { EVERYWHERE, AFTER, OTHER } = FILRODENSWMB.UI.SHORTCUTS;
        const entries = Object.entries(MapTools.#tools).filter(([, entry]) => entry.sheet);
        const typesOf = (id) => definition.tool(id)?.mapTypes ?? [definition.mapTypes[0]];
        // A table may be one map type's only (`mapTypes`: the Aerial map's Lift brush in Map setup, Layers 4c)
        const sectionFor = (entry, type) => (entry.sheet.tables.some((each) => each.mapTypes) ? { ...entry.sheet, tables: entry.sheet.tables.filter((each) => !each.mapTypes || each.mapTypes.includes(type)) } : entry.sheet);
        const groups = kinds.map((kind) => {
            const tools = entries.filter(([id]) => typesOf(id).includes(kind.type));
            return { title: kind.sheetTitle, ids: tools.map(([id]) => id), sections: tools.map(([, entry]) => sectionFor(entry, kind.type)) };
        });
        const maps = groups
            .map((group, index) => {
                const earlier = groups.slice(0, index).filter((each) => each.sections.length);
                // A map type whose tools are all an earlier one's (the Aerial map's, the Surface map's;
                // Layers 4) adds no heading of its own, but for any table only it has (4c: Lift)
                if (!earlier.length || !group.ids.every((id) => earlier.some((each) => each.ids.includes(id)))) return group;
                const seen = new Set(earlier.flatMap((each) => each.sections.flatMap((section) => section.tables.map((each) => `${section.title}|${each.context}`))));
                const sections = group.sections.map((section) => ({ ...section, tables: section.tables.filter((each) => !seen.has(`${section.title}|${each.context}`)) })).filter((section) => section.tables.length);
                return { ...group, sections };
            })
            .filter((group) => group.sections.length)
            .map(({ title, sections }) => ({ title, sections }));
        return [{ title: EVERYWHERE.title, sections: [{ ...EVERYWHERE, title: null }] }, ...maps, { title: OTHER, sections: AFTER }];
    }
}
