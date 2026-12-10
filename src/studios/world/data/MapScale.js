/**
 * The map's scale as the World studio reads it from its state: kilometres per map pixel, the
 * world's unit, and the scale bar's tick and place. The unit and how measures are written are the
 * kernel's (MapUnit, Measure); the scale itself comes from the map's latitudes and world (see
 * Schema.effectiveKmPerPx).
 */
import { FILRODENSWMB } from "../../../config.js";
import { niceDistance, stepPlaces, unitOf, worldScaleTick } from "../../../kernel/data/MapUnit.js";
import { Measure } from "../../../kernel/data/Measure.js";
import { effectiveKmPerPx } from "../mesh/Schema.js";

/** The scale bar's interval when a map has none (as the bar has always drawn). */
const DEFAULT_INTERVAL_PX = 100;
/** How far the scale bar keeps from the map's edges, in pixels: room for its labels above it. */
const SCALE_BAR_MARGIN_PX = 50;

/**
 * Kilometres per map pixel for the studio's current state (its latitudes and world), as the
 * mesh and the generator use them.
 * @param {object} state - The studio's uiState (latTop, latBottom, world).
 * @param {number} mapHeight
 * @returns {number}
 */
export function kmPerPxOf(state, mapHeight) {
    return effectiveKmPerPx({ mapHeight, params: { latTop: state?.latTop, latBottom: state?.latBottom }, world: state?.world ?? null });
}

/**
 * The world's unit as the studio's state holds it (see MapUnit.unitOf): its name, the km in one
 * unit and settlement maps' smaller unit. Every measure the World studio shows is written in it.
 * @param {object} state - The studio's uiState.
 * @returns {{name: string, km: number, renamed: boolean, small: {name: string, km: number}}}
 */
export function mapUnitOf(state) {
    return unitOf(state);
}

/**
 * An elevation (the model's 0 to 1) as a height in metres from the map's own sea level, the datum
 * every height is measured from (§9, 9 of the Units plan): (elevation − sea level) × the metres in
 * one unit of elevation, as the generator, the Geology map and links read it.
 * @param {object} state - The studio's uiState (its seaLevel).
 * @param {number} elevation
 * @returns {number}
 */
export function heightOf(state, elevation) {
    return (elevation - seaLevelOf(state)) * FILRODENSWMB.MESH.METRES_PER_UNIT;
}

/** The step an elevation range's handles keep (the model's 0 to 1), its readings' precision converted. */
const ELEVATION_STEP = 0.01;

/**
 * How an elevation range reads (the biome and culture zone rule editors, a culture's zones; §9, 7
 * of the Units plan): each end a height from the map's sea level in the world's unit, with the
 * precision of the handles' step converted (0.01 of elevation is 100 m), and a range written with
 * its unit ("0.4–1.2 km"). The handles keep the model's step; only the readings change.
 * @param {object} state - The studio's uiState.
 * @returns {{unit: string, text: (elevation: number) => string, range: (from: number, to: number) => string}}
 */
export function elevationReading(state) {
    const unit = unitOf(state);
    const scale = FILRODENSWMB.MESH.METRES_PER_UNIT / 1000 / unit.km;
    const sea = seaLevelOf(state);
    const places = stepPlaces(niceDistance(ELEVATION_STEP * scale));
    const text = (elevation) => Measure.number((elevation - sea) * scale, places);
    return { unit: unit.name, text, range: (from, to) => Measure.range(unit, text(from), text(to)) };
}

/** The map's sea level, the default where it has none. */
export function seaLevelOf(state) {
    return Number.isFinite(state?.seaLevel) ? state.seaLevel : FILRODENSWMB.DEFAULTS.SEA_LEVEL;
}

/**
 * The scale bar's tick as it is drawn: from the world's scale when the bar matches it (a round
 * number in the world's unit), otherwise the bar's own interval and value.
 * @param {object} state - The studio's uiState.
 * @param {number} mapHeight
 * @returns {{value: number, intervalPx: number}}
 */
export function scaleBarTick(state, mapHeight) {
    const intervalPx = state.cartographyScaleInterval || DEFAULT_INTERVAL_PX;
    if (state.cartographyScaleMatchWorld === true) return worldScaleTick(kmPerPxOf(state, mapHeight), intervalPx, unitOf(state).km);
    return { value: state.cartographyScaleValue || 1, intervalPx };
}

/**
 * Where the scale bar can stand so that all of it is on the map: its position as set, moved in
 * just far enough that the bar and its labels clear the edges by MARGIN_PX. A bar wider than the
 * map starts at the margin.
 * @param {object} state - The studio's uiState (the bar's position, interval and ticks).
 * @param {number} mapWidth
 * @param {number} mapHeight
 * @returns {{x: number, y: number}}
 */
export function scaleBarOnMap(state, mapWidth, mapHeight) {
    const margin = SCALE_BAR_MARGIN_PX;
    const width = scaleBarTick(state, mapHeight).intervalPx * (state.cartographyScaleMajorTicks || 4);
    const x = Number.isFinite(state.cartographyScaleX) ? state.cartographyScaleX : margin;
    const y = Number.isFinite(state.cartographyScaleY) ? state.cartographyScaleY : mapHeight - margin;
    return {
        x: Math.max(margin, Math.min(x, mapWidth - margin - width)),
        y: Math.max(margin, Math.min(y, mapHeight - margin)),
    };
}

/** Significant figures kept in a scene's grid distance: enough for the ruler, without a long tail of digits. */
const GRID_DISTANCE_FIGURES = 3;

/**
 * The ground one grid cell covers, as Foundry's grid distance and units: the cell's width at the
 * map's scale, to three significant figures, in the world's unit (worked out from its size). A regional map keeps its parent's
 * grid size in pixels, so its cells measure less. The same at any export scale: a cell is the same
 * piece of the map.
 * @param {object} state - The studio's uiState (latitudes, world, map unit).
 * @param {number} mapHeight
 * @param {number} gridSize - The grid's size in map pixels.
 * @returns {{distance: number, units: string}|{}} Nothing when the scale cannot be worked out.
 */
export function gridDistanceOf(state, mapHeight, gridSize) {
    const unit = unitOf(state);
    const distance = (gridSize * kmPerPxOf(state, mapHeight)) / unit.km;
    if (!(distance > 0) || !Number.isFinite(distance)) return {};
    return { distance: Number(distance.toPrecision(GRID_DISTANCE_FIGURES)), units: unit.name };
}
