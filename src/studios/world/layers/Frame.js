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

    /** A positive number, or the fallback. */
    static #positive(value, fallback) {
        const number = Number(value);
        return number > 0 ? number : fallback;
    }
}
