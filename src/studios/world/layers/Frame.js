import { effectiveKmPerPx } from "../mesh/Schema.js";

/**
 * The frame every map of a world shares: its size in pixels, its place in the root world (zoom,
 * origin and the root world's size) and its scale. Because every map of a world has the same frame,
 * a point on one map is the same point on every other, so the Geology map reads the surface above
 * any of its pixels with no conversion.
 *
 * Root-world coordinates are what features hashed "in the world" are keyed by (see Noise), so a
 * regional world finds exactly the rock its parent has inside the crop.
 *
 * Pure: plain records in, plain records out.
 */
export class Frame {
    /**
     * The frame of a map as saved, or of the open map's equivalent fields.
     * @param {object} mapData - Needs mapWidth, mapHeight and, optionally, world (zoom, originX,
     *   originY, rootW, rootH, areaFactor) and params (latTop, latBottom).
     * @returns {{width: number, height: number, zoom: number, originX: number, originY: number, rootW: number, rootH: number, kmPerPx: number}}
     */
    static of(mapData) {
        const width = mapData.mapWidth;
        const height = mapData.mapHeight;
        const world = mapData.world ?? null;
        const zoom = Frame.#positive(world?.zoom, 1);
        return {
            width,
            height,
            zoom,
            originX: Number(world?.originX) || 0,
            originY: Number(world?.originY) || 0,
            // A world that is not regional is its own root world
            rootW: Frame.#positive(world?.rootW, width / zoom),
            rootH: Frame.#positive(world?.rootH, height / zoom),
            kmPerPx: effectiveKmPerPx(mapData),
        };
    }

    /**
     * The frame of the world open in the studio, which each of its maps is at. The latitudes are
     * the world's, as its scale follows from them.
     * @param {object} app
     * @returns {ReturnType<typeof Frame.of>}
     */
    static ofStudio(app) {
        const state = app.worldState ?? app.uiState;
        return Frame.of({ mapWidth: app.mapWidth, mapHeight: app.mapHeight, world: state?.world ?? null, params: { latTop: state?.latTop, latBottom: state?.latBottom } });
    }

    /**
     * A map pixel position in root-world coordinates.
     * @param {ReturnType<typeof Frame.of>} frame
     * @param {number} x
     * @param {number} y
     * @returns {{x: number, y: number}}
     */
    static toRoot(frame, x, y) {
        return { x: frame.originX + x / frame.zoom, y: frame.originY + y / frame.zoom };
    }

    /**
     * Root-world coordinates in this frame's map pixels (which may fall outside the map).
     * @param {ReturnType<typeof Frame.of>} frame
     * @param {number} rx
     * @param {number} ry
     * @returns {{x: number, y: number}}
     */
    static fromRoot(frame, rx, ry) {
        return { x: (rx - frame.originX) * frame.zoom, y: (ry - frame.originY) * frame.zoom };
    }

    /**
     * A new layer map's settings sized to its world: each share of the frame's longer side in km,
     * on its setting's step and within its limits (the Aerial map's islands, an Underground map's
     * caverns).
     * @param {{width: number, height: number, kmPerPx: number}|null} frame
     * @param {Object<string, number>} shares - Each setting's share of the longer side.
     * @param {Object<string, {min: number, max: number, step: number}>} limits - Each setting's limits, in km.
     * @returns {Object<string, number>|null} The settings in km, or null for a frame with no size.
     */
    static sharesOf(frame, shares, limits) {
        const sideKm = Math.max(frame?.width ?? 0, frame?.height ?? 0) * (frame?.kmPerPx ?? 0);
        if (!(sideKm > 0)) return null;
        return Object.fromEntries(
            Object.entries(shares).map(([key, share]) => {
                const { min, max, step } = limits[key];
                // To twelve figures, so a step of a tenth leaves no binary tail
                const stepped = Number((Math.round((sideKm * share) / step) * step).toPrecision(12));
                return [key, Math.min(max, Math.max(min, stepped))];
            }),
        );
    }

    /** A positive number, or the fallback. */
    static #positive(value, fallback) {
        const number = Number(value);
        return number > 0 ? number : fallback;
    }
}
