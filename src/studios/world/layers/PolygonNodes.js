import { simplifyPolyline } from "../mesh/RouteEdits.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

/**
 * A closed polygon's points edited by hand (Sub B2b2, the Caverns tool): finding the node or side
 * under the pointer, and dragging, inserting, removing, moving the whole and scaling it about a
 * point, each giving new points (never changing the ones given). Points are flat
 * `[x0, y0, x1, y1, …]` in whatever space the caller works in (map pixels for the pointer), so a
 * tool converts at its edges.
 *
 * Keys as a Guided map's land masks and the Surface map's routes have them: drag a node to move it,
 * Shift+click a side to add one there, Ctrl+click a node to remove it.
 *
 * Pure.
 */

/** A polygon keeps at least this many nodes (it can enclose nothing with fewer). */
export const MIN_POLYGON_NODES = 3;

export const PolygonNodes = Object.freeze({
    /**
     * The node within `reach` of a point (the nearest), or -1.
     * @param {number[]} points
     * @param {number} x
     * @param {number} y
     * @param {number} reach
     * @returns {number} Its index (in nodes, not coordinates).
     */
    nodeAt(points, x, y, reach) {
        let best = -1;
        let bestD = reach;
        for (let k = 0; k < points.length; k += 2) {
            const d = ExactMath.hypot(points[k] - x, points[k + 1] - y);
            if (d <= bestD) {
                best = k / 2;
                bestD = d;
            }
        }
        return best;
    },

    /**
     * The side of the closed polygon within `reach` of a point (the nearest), with the point on it
     * nearest the given one and where a node there would go; or null.
     * @returns {{index: number, x: number, y: number, distance: number}|null} `index` the node's index once inserted.
     */
    sideAt(points, x, y, reach) {
        const n = points.length / 2;
        let best = null;
        for (let i = 0; i < n; i++) {
            const j = (i + 1) % n;
            const [ax, ay, bx, by] = [points[2 * i], points[2 * i + 1], points[2 * j], points[2 * j + 1]];
            const dx = bx - ax;
            const dy = by - ay;
            const length = dx * dx + dy * dy;
            const t = length ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / length)) : 0;
            const px = ax + t * dx;
            const py = ay + t * dy;
            const distance = ExactMath.hypot(px - x, py - y);
            if (distance <= reach && (!best || distance < best.distance)) best = { index: i + 1, x: px, y: py, distance };
        }
        return best;
    },

    /** The points with a node moved to (x, y). */
    move(points, index, x, y) {
        const out = [...points];
        out[2 * index] = x;
        out[2 * index + 1] = y;
        return out;
    },

    /** The points with a node inserted at `index`. */
    insert(points, index, x, y) {
        const out = [...points];
        out.splice(2 * index, 0, x, y);
        return out;
    },

    /** The points with a node removed, or null where that would leave too few. */
    remove(points, index) {
        if (points.length / 2 <= MIN_POLYGON_NODES) return null;
        const out = [...points];
        out.splice(2 * index, 2);
        return out;
    },

    /** The points moved by (dx, dy). */
    translate(points, dx, dy) {
        return points.map((value, k) => value + (k % 2 ? dy : dx));
    },

    /** The points scaled by `factor` about (cx, cy). */
    scale(points, cx, cy, factor) {
        return points.map((value, k) => (k % 2 ? cy + (value - cy) * factor : cx + (value - cx) * factor));
    },

    /** The points' bounds: [x0, y0, x1, y1]. */
    bounds(points) {
        let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
        for (let k = 0; k < points.length; k += 2) {
            x0 = Math.min(x0, points[k]);
            x1 = Math.max(x1, points[k]);
            y0 = Math.min(y0, points[k + 1]);
            y1 = Math.max(y1, points[k + 1]);
        }
        return [x0, y0, x1, y1];
    },

    /** The bounds' four corners, top-left first, clockwise. */
    corners(points) {
        const [x0, y0, x1, y1] = PolygonNodes.bounds(points);
        return [x0, y0, x1, y0, x1, y1, x0, y1];
    },

    /**
     * A freehand stroke as a polygon's nodes: the stroke's bends kept to within `tolerance` (see
     * simplifyPolyline), its last point dropped where it closes back on its first.
     * @param {number[]} stroke - Flat points along the stroke.
     * @param {number} tolerance
     * @returns {number[]} Flat points (fewer than MIN_POLYGON_NODES nodes when the stroke encloses nothing).
     */
    fromStroke(stroke, tolerance) {
        const kept = simplifyPolyline(stroke, tolerance).flatMap((index) => [stroke[2 * index], stroke[2 * index + 1]]);
        const n = kept.length / 2;
        if (n > MIN_POLYGON_NODES && ExactMath.hypot(kept[0] - kept[2 * n - 2], kept[1] - kept[2 * n - 1]) <= tolerance) kept.length -= 2;
        return kept;
    },

    /** The area the points enclose (unsigned). */
    area(points) {
        let sum = 0;
        const n = points.length / 2;
        for (let i = 0; i < n; i++) {
            const j = (i + 1) % n;
            sum += points[2 * i] * points[2 * j + 1] - points[2 * j] * points[2 * i + 1];
        }
        return Math.abs(sum) / 2;
    },
});
