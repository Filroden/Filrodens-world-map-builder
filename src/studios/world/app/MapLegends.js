import { FILRODENSWMB } from "../../../config.js";
import { platform } from "../../../platform/index.js";
import { AreaKinds } from "../../../kernel/export/AreaKinds.js";
import { ColorMath } from "../../../kernel/util/ColorMath.js";
import { GeologyLayer } from "../canvas/GeologyLayer.js";
import { ProceduralEngine } from "../generation/ProceduralEngine.js";
import { GeologyTypes } from "../layers/GeologyTypes.js";
import { UndergroundReading } from "./UndergroundReading.js";
import { UndergroundFloor } from "../layers/UndergroundFloor.js";
import { ThematicSource } from "../thematic/ThematicData.js";
import { CultureMarkers } from "./CultureMarkers.js";
import { GroundReading } from "./GroundReading.js";
import { MapStateManager } from "./MapStateManager.js";
import { ThematicRun } from "./ThematicRun.js";
import { ThematicView } from "./ThematicView.js";
import { LINK_KINDS } from "../../../kernel/worlds/WorldRecord.js";
import { LinkStyles } from "./LinkStyles.js";
import { LinkTool } from "./LinkTool.js";
import { WorldLinks } from "./WorldLinks.js";

/**
 * What a World studio map's Report holds in its Legend box (see MapLegend, MapReport), by map
 * type: each map type registers one in the studio's definition (`legend`). Opened once for an
 * export dialogue, it gives, for any area, the description of what that area shows, through the
 * map controls as they are (Show and Visibility), so the legend lists only what the image draws.
 *
 * What the area holds is read through an index of the map made the first time it is asked (see
 * AreaKinds), so moving the area in the dialogue asks again cheaply.
 */

/** A culture's run cell covers many pixels: the cultures are read every few pixels. */
const CULTURE_STEP_PX = 4;

/** The fill of a deposit generated from the surface, and of one placed by hand (as GeologyLayer draws them). */
const DEPOSIT_FILL = Object.freeze({ generated: "#ffffff", hand: "#ffe08a" });

/** An [r, g, b] colour as "#rrggbb" (black for none). */
function hexOf(rgb) {
    return Array.isArray(rgb) ? ColorMath.rgbToHex(rgb) : "#000000";
}

/** A lazily made value, made the first time it is read. */
function later(make) {
    let made = null;
    return () => {
        made ??= make();
        return made;
    };
}

// ------------------------------------------------------------------ the Surface map

/**
 * The Surface map's legend: the biomes the area shows (the land's and the sea's, as the Show menu's
 * Biomes rows draw them), then the shown thematic view's key and Trade's (see
 * ThematicView.legendSections), its classes listing only the cultures the area holds.
 */
export const SURFACE_LEGEND = terrainLegend({ sky: false });

/**
 * The Aerial map's legend (Layers 4c): the Surface map's, with no biomes of the sea (its sea is a
 * sea of cloud, drawn over them), then **Open sky** where the area shows any, in the cloud's colour.
 */
export const AERIAL_LEGEND = terrainLegend({ sky: true });

/** A map of terrain's legend (see SURFACE_LEGEND); `sky` for a sea of cloud. */
function terrainLegend({ sky }) {
    return Object.freeze({
        open(app) {
            const { i18n } = platform;
            const land = app.terrainLayerShown?.("landBiomes") ?? true;
            const sea = !sky && (app.terrainLayerShown?.("seaBiomes") ?? true);
            const layer = ThematicView.shownLayer(app);
            const biomes = later(() => biomeIndex(app));
            const cultures = later(() => cultureIndex(app));
            return {
                describe(area) {
                    const sections = [];
                    if (land || sea) {
                        const entries = biomes()
                            .read(area)
                            .filter((biome) => (biome.sea ? sea : land))
                            .map((biome) => ({ kind: "swatch", colour: biome.colour, label: biome.name }));
                        // The open sky between the islands, where the area shows any
                        if (sky && biomes().read(area).some((biome) => biome.sea)) entries.push({ kind: "swatch", colour: hexOf(FILRODENSWMB.DISPLAY.CLOUD_SEA.COLOUR), label: i18n.localize("FILRODENSWMB.UI.AerialOpenSky") });
                        if (entries.length) sections.push({ title: i18n.localize("FILRODENSWMB.UI.LayerBiomes"), entries });
                    }
                    const classes = layer && ThematicSource.isClassLayer(layer.id) ? cultures().in(area) : null;
                    sections.push(...ThematicView.legendSections(app, { cultures: classes }));
                    sections.push(...linkSections(app, area));
                    return { sections };
                },
            };
        },
    });
}

/**
 * The biomes of the map, as the biome layer paints them: per pixel, the land's biome, or under
 * water the one seen from above (see GroundReading), each with its name and colour.
 */
function biomeIndex(app) {
    const width = app.mapWidth;
    const { params } = MapStateManager.getDerivedMapParameters(app.uiState, app.customBiomeColors);
    const seaLevel = app.uiState.seaLevel;
    const elevation = app.currentElevationData;
    const moisture = app.currentMoistureData;
    const temperature = app.currentTemperatureData;
    const overrides = app.currentBiomeOverrides;
    const found = new Map();
    const kinds = new AreaKinds({ width, height: app.mapHeight }, (x, y) => {
        const index = y * width + x;
        if (!elevation) return null;
        const { land, visible } = ProceduralEngine.resolveBiomeLookup(overrides?.[index] ?? 0, elevation[index], moisture?.[index] ?? 0, temperature?.[index] ?? 0, seaLevel, app.bufferWaterMask, index, params.customBiomeRules, params.biomePalette, params.biomeSides);
        const lookup = land ?? visible;
        if (lookup === null || lookup === undefined) return null;
        const key = `${land == null ? "sea" : "land"}:${lookup}`;
        if (!found.has(key)) found.set(key, { sea: land == null, name: GroundReading.biomeName(app, lookup), colour: hexOf(params.biomePalette?.[lookup] ?? FILRODENSWMB.BIOMES[lookup]) });
        return key;
    });
    return {
        /** The biomes in an area: the land's first, then the sea's, each by name. */
        read(area) {
            const biomes = [...kinds.in(area)].map((key) => found.get(key));
            return biomes.sort((a, b) => Number(a.sea) - Number(b.sea) || a.name.localeCompare(b.name, platform.i18n.lang));
        },
    };
}

/** The leading culture of the run's cell under each land point (as the culture view draws it), by its index in the run. */
function cultureIndex(app) {
    const source = ThematicRun.source(app);
    const mesh = app.meshSession?.mesh;
    return new AreaKinds(
        { width: app.mapWidth, height: app.mapHeight },
        (x, y) => {
            if (!source || !mesh || !CultureMarkers.isLand(app, x, y)) return null;
            return source.cultureAt(mesh.cellAt(x, y))?.index ?? null;
        },
        { step: CULTURE_STEP_PX },
    );
}

// ------------------------------------------------------------------ links (both maps)

/** The glyph a link's legend row is drawn with (the Link style's icon is a picture, not a letter). */
const LINK_GLYPH = "⇅";

/**
 * The Links section (Sub B2b3): a row for each kind of link (cave mouth, shaft) with an end on
 * the map in view inside the area, while Show's Links is on, in the Link style's colour.
 * @returns {object[]} No section, or one.
 */
function linkSections(app, area) {
    const { i18n } = platform;
    const here = WorldLinks.here(app);
    if (!here || !LinkTool.shown(app)) return [];
    const frame = WorldLinks.frame(app);
    const kinds = new Set();
    for (const link of WorldLinks.on(app, here)) {
        const at = WorldLinks.toMap(app, link, frame);
        if (at.x >= area.x && at.y >= area.y && at.x < area.x + area.width && at.y < area.y + area.height) kinds.add(link.kind);
    }
    if (!kinds.size) return [];
    const colour = LinkStyles.look().color;
    const entries = Object.values(LINK_KINDS).filter((kind) => kinds.has(kind)).map((kind) => ({ kind: "symbol", glyph: LINK_GLYPH, colour, label: LinkTool.kindName({ kind }) }));
    return [{ title: i18n.localize("FILRODENSWMB.UI.LegendLinks"), entries }];
}

// ------------------------------------------------------------------ the Geology map

/**
 * The Geology map's legend: the rock types the area shows (built-in and
 * custom, painted or made from the surface), then the types of the deposits drawn there, as an
 * image export draws them (Visibility's filters, thinned at 1×; see GeologyLayer.exportedDeposits).
 */
export const GEOLOGY_LEGEND = Object.freeze({
    open(app) {
        const { i18n } = platform;
        const made = app.geology?.made ?? null;
        const { rock = true, deposits: depositsShown = true } = app.geology?.view ?? {};
        const types = GeologyTypes.current;
        const rocks = later(() => (made?.raster ? new AreaKinds({ width: app.mapWidth, height: app.mapHeight }, (x, y) => made.raster[y * app.mapWidth + x] || null) : null));
        const drawn = later(() => GeologyLayer.exportedDeposits(made?.deposits ?? [], (visibility) => app.canvasEngine?.isDrawn(visibility) ?? visibility === "all"));
        return {
            describe(area) {
                if (!made) return { sections: [] };
                const sections = [];
                if (rock && rocks()) {
                    const codes = rocks().in(area);
                    const entries = types.rocks.filter((type) => codes.has(type.code)).map((type) => ({ kind: "swatch", colour: type.hex, label: type.name }));
                    if (entries.length) sections.push({ title: i18n.localize("FILRODENSWMB.UI.GeologyRock"), entries });
                }
                if (depositsShown) {
                    const entries = depositEntries(types, drawn(), area);
                    if (entries.length) sections.push({ title: i18n.localize("FILRODENSWMB.UI.GeologyDeposits"), entries });
                }
                return { sections };
            },
        };
    },
});

/**
 * The deposit types drawn inside an area, in the types' order, each by its symbol: a custom type in
 * its colour, a built-in one in the generated deposits' white, or the gold of those placed by hand
 * when every one of that type in the area was placed by hand.
 */
function depositEntries(types, deposits, area) {
    const generated = new Map();
    const inside = (deposit) => deposit.x >= area.x && deposit.x <= area.x + area.width && deposit.y >= area.y && deposit.y <= area.y + area.height;
    for (const deposit of deposits) {
        if (!inside(deposit) || !types.hasDeposit(deposit.kind)) continue;
        generated.set(deposit.kind, (generated.get(deposit.kind) ?? false) || deposit.made !== "hand");
    }
    return types.deposits
        .filter((type) => generated.has(type.key))
        .map((type) => ({ kind: "symbol", glyph: type.symbol, colour: type.hex ?? (generated.get(type.key) ? DEPOSIT_FILL.generated : DEPOSIT_FILL.hand), label: type.name }));
}

// ------------------------------------------------------------------ an Underground map

/**
 * An Underground map's legend (Sub B2a2b2a): the floor's biomes and shores the area shows (Caverns
 * in the Show menu), then its dark water (Dark water), each in its colour, in the floor's order (see
 * UndergroundFloor.kinds). Tunnels are drawn as lines, not areas, and are named by Inspect. Since
 * B3c, the shown thematic view's key and Trade's after them, as the Surface map's (its pins and
 * realms, as the Surface map's, are named on the map, not in the legend).
 */
export const UNDERGROUND_LEGEND = Object.freeze({
    open(app) {
        const { i18n } = platform;
        const map = app.undergroundShown ?? null;
        const floor = map?.floor?.() ?? null;
        const show = { caverns: map?.view?.caverns !== false, water: map?.view?.water !== false };
        const table = floor?.kinds ?? UndergroundFloor.kinds;
        const kinds = later(() => (floor ? new AreaKinds({ width: floor.width, height: floor.height }, (x, y) => UndergroundFloor.shownKind(floor.classes[y * floor.width + x], show, table) || null) : null));
        const layer = ThematicView.shownLayer(app);
        const cultures = later(() => cultureIndex(app));
        const thematic = (area) => ThematicView.legendSections(app, { cultures: layer && ThematicSource.isClassLayer(layer.id) ? cultures().in(area) : null });
        return {
            describe(area) {
                if (!floor || !kinds()) return { sections: [...thematic(area), ...linkSections(app, area)] };
                const found = kinds().in(area);
                // Kinds of one colour share a row, named together (a dark lake and the underground sea, both shores; Sub B2b2)
                const entries = (group) => {
                    const rows = new Map();
                    for (const [index, kind] of table.entries()) {
                        if (kind.group !== group || !found.has(index)) continue;
                        const name = UndergroundReading.kindName(kind);
                        const row = rows.get(kind.colour);
                        if (!row) rows.set(kind.colour, { kind: "swatch", colour: kind.colour, label: name, names: [name] });
                        else if (!row.names.includes(name)) {
                            row.names.push(name);
                            row.label = i18n.format("FILRODENSWMB.UI.LegendTwoNames", { first: row.label, second: name.toLocaleLowerCase(i18n.lang) });
                        }
                    }
                    return [...rows.values()].map(({ names, ...entry }) => entry);
                };
                const sections = [];
                const floorEntries = entries("floor");
                if (floorEntries.length) sections.push({ title: i18n.localize("FILRODENSWMB.UI.UndergroundFloorLegend"), entries: floorEntries });
                const waterEntries = entries("water");
                if (waterEntries.length) sections.push({ title: i18n.localize("FILRODENSWMB.UI.UndergroundDarkWater"), entries: waterEntries });
                sections.push(...thematic(area), ...linkSections(app, area));
                return { sections };
            },
        };
    },
});
