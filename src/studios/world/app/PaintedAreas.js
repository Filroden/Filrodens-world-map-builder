import { platform } from "../../../platform/index.js";
import { MapStateManager } from "./MapStateManager.js";
import { BIOME_SIDE } from "../generation/BiomePlacement.js";

/**
 * What a map shows painted, by what was painted (Sub B2b4b; Ken, 2026-12-07): the Geology map's
 * rock, an Underground map's biomes and the Surface map's biomes, each listed in its painting tool's
 * panel the same way (parts/painted-list.hbs): its colour, name, share and Zoom to. It is what the
 * paint shows now, not the strokes, so Erase and paint that can't show where it lies (a land biome
 * on what is now sea) are left out.
 *
 * - **The Geology map:** RockStrokes.painted, as before.
 * - **An Underground map:** UndergroundMap.paintedBiomes (the floor's classes where the paint
 *   changed them).
 * - **The Surface map:** here (surface). Its paint is BrushEngine's biome override layer, which
 *   holds a stroke's biome wherever the stroke wrote it (see PaintStrokes on why the Surface map
 *   keeps its own); a pixel counts where its biome may lie as the map draws it (a biome the world
 *   still has, on land or under or over the water, as ProceduralEngine.resolveBiomeLookup decides).
 */

/** A share (0 to 1) as a percentage. */
const PERCENT = 100;

export class PaintedAreas {
    /**
     * Counts a pixel for a key, growing its area's box.
     * @param {Map<*, {pixels: number, bounds: object}>} areas
     */
    static grow(areas, key, x, y) {
        const area = areas.get(key);
        if (!area) {
            areas.set(key, { pixels: 1, bounds: { minX: x, minY: y, maxX: x, maxY: y } });
            return;
        }
        area.pixels++;
        const { bounds } = area;
        if (x < bounds.minX) bounds.minX = x;
        if (x > bounds.maxX) bounds.maxX = x;
        if (y < bounds.minY) bounds.minY = y;
        if (y > bounds.maxY) bounds.maxY = y;
    }

    /**
     * A list's rows (parts/painted-list.hbs): each area with its name, colour and its share as text.
     * @param {{key: string, share: number}[]} areas
     * @param {{nameOf: function(string): string, colourOf: function(string): string, shareKey: string, tinyKey: string}} words
     * @returns {{key: string, name: string, colour: string, area: string}[]}
     */
    static rows(areas, { nameOf, colourOf, shareKey, tinyKey }) {
        const lang = platform.i18n.lang;
        return areas.map(({ key, share }) => {
            const percent = +(share * PERCENT).toFixed(1);
            return { key, name: nameOf(key), colour: colourOf(key), area: percent === 0 ? platform.i18n.localize(tinyKey) : platform.i18n.format(shareKey, { share: percent.toLocaleString(lang) }) };
        });
    }

    /** Frames a painted area on the map. */
    static zoomTo(app, bounds) {
        if (!bounds) return;
        app.canvasEngine?.zoomToFeature([{ x: bounds.minX, y: bounds.minY }, { x: bounds.maxX + 1, y: bounds.maxY + 1 }]);
    }

    /** The Surface map's painted biomes last worked out, with what they were worked out from. */
    static #surfaceKept = new WeakMap();

    /**
     * The Surface map's painted biomes as shown now: each biome id painted and showing, with its
     * pixels, its share of the map and its box, by id. Worked out again only when the strokes, the
     * sea level or the world's biomes change.
     * @param {object} app - The studio.
     * @returns {{key: number, pixels: number, share: number, bounds: object}[]}
     */
    static surface(app) {
        const overrides = app.currentBiomeOverrides;
        const elevation = app.currentElevationData;
        if (!overrides || !elevation || !app.mapWidth) return [];
        const history = app.brushEngine?.history ?? [];
        const stamp = { strokes: history.length, last: history.at(-1) ?? null, overrides, seaLevel: app.uiState.seaLevel, biomes: app.uiState.customBiomes, colours: app.customBiomeColors };
        const kept = PaintedAreas.#surfaceKept.get(app);
        if (kept && Object.keys(stamp).every((key) => kept.stamp[key] === stamp[key])) return kept.areas;
        let params;
        try {
            params = MapStateManager.getDerivedMapParameters(app.uiState, app.customBiomeColors ?? {}).params;
        } catch {
            return [];
        }
        const width = app.mapWidth;
        const tally = new Map();
        const { biomePalette: palette, biomeSides: sides, seaLevel } = params;
        const water = app.bufferWaterMask;
        for (let pixel = 0; pixel < overrides.length; pixel++) {
            const id = overrides[pixel];
            if (!id) continue;
            // The paint shows where its biome may lie as the map draws it (see ProceduralEngine.resolveBiomeLookup):
            // a biome the world still has, on land, or under or over the water
            const side = palette?.[id] ? (sides?.[id] ?? 0) : 0;
            const wet = elevation[pixel] < seaLevel || (water ? water[pixel] > 0 : false);
            if (wet ? side & (BIOME_SIDE.UNDERWATER | BIOME_SIDE.OVERWATER) : side & BIOME_SIDE.LAND) PaintedAreas.grow(tally, id, pixel % width, Math.floor(pixel / width));
        }
        const areas = [...tally].sort(([a], [b]) => a - b).map(([key, area]) => ({ key, pixels: area.pixels, share: area.pixels / overrides.length, bounds: area.bounds }));
        PaintedAreas.#surfaceKept.set(app, { stamp, areas });
        return areas;
    }
}
