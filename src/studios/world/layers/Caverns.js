import { Noise } from "./Noise.js";

/**
 * An Underground map's caverns as records (Sub B2b1, from P-layers Y6): each a polygon in
 * root-world pixels, as a Guided land mask is a polygon in map pixels, so the generator makes what
 * a reader would draw and both are edited alike.
 *
 * - **Its outline** is a keyed turning walk (LandMaskGenerator's rule for Guided's random shapes:
 *   steps whose turns add up to one full circle, so the walk winds once round its middle with bays
 *   and lobes; walks tried again where one crosses itself), sized so its area is the network's
 *   cavern's, with a few nodes only (8 for the smallest, at most 18), so it is quick to edit.
 * - **Its drawn walls** come from the map's **Cavern fracture**, as Coastline Fracture shapes a
 *   Guided mask's coast: a point is warped by root-world noise scaled to the cavern, then its
 *   signed distance to the outline, in radii, is moved by an edge noise. Octaves rise with the
 *   zoom, and the noise is keyed in the root world, so a regional world draws its parent's caverns
 *   in finer detail.
 * - **Where caverns overlap** the floor is one: a pixel belongs to the cavern it lies deepest in.
 *
 * A record:
 *
 *     { id, kind: "cavern" | "lake" | "sea", points: [x0, y0, x1, y1, …], heart: [x, y], rockM,
 *       moisture?, waterTable?, generated: { kind: "cavern", site: [i, j], edited, locked } | null }
 *
 * `heart` is where its tunnels meet (a generated cavern's site; a hand-drawn one's point furthest
 * inside its outline). Pure and deterministic; every number here shapes saved maps, so it is
 * fixed, and the hashes' purposes are never reused for another draw.
 */

/** Outlines. */
export const SHAPE = Object.freeze({
    /** Nodes for the smallest cavern, one more per 1 / NODES_PER_DOUBLING doublings of its radius in root pixels past 1, up to MAX_NODES. */
    MIN_NODES: 8,
    NODES_PER_DOUBLING: 2.5,
    MAX_NODES: 18,
    /** The turning walk's turn deviation and step lengths (LandMaskGenerator's RANDOM_LAND_MASK). */
    TURN_DEVIATION: Object.freeze({ MIN: 0.35, MAX: 0.8 }),
    STEP_LENGTH: Object.freeze({ MIN: 0.4, MAX: 1.3 }),
    /** A stretch along a random axis (area kept), weighted towards round. */
    MAX_STRETCH: 0.8,
    /** Walks tried before keeping one that crosses itself. */
    ATTEMPTS: 6,
    /** Coordinates are kept to this many root pixels. */
    QUANTUM: 1 / 16,
});

/** The cavern fracture at full strength (the setting at 1); Medium, the default, is half. */
export const FRACTURE = Object.freeze({
    /** The default setting (Medium: warp 0.45, edge 0.35). */
    DEFAULT: 0.5,
    /** The warp at full strength, as a share of the cavern's radius, and its noise cell as a share of the radius. */
    WARP: 0.9,
    WARP_CELL: 0.9,
    /** The edge's wander at full strength, in radii, and its cell relative to the warp's. */
    EDGE: 0.7,
    EDGE_CELL: 0.7,
    /** The smallest noise cell, in root pixels. */
    MIN_CELL_PX: 0.5,
    /** Octaves at zoom 1, one more for each doubling of the zoom. */
    BASE_OCTAVES: 3,
    /** A wall can lie this many radii outside the outline at full strength (the warp and the wander together, with room). */
    REACH: 1.2,
    /** A record smaller than this, in root pixels, is drawn as if it were this big. */
    MIN_RADIUS_PX: 0.25,
});

/** The hashes' purposes, each drawn once. */
const DRAW = Object.freeze({ WALK: 101 });
const WALL = Object.freeze({ WARP_X: 11, WARP_Y: 12, EDGE: 13 });
const TAU = Math.PI * 2;
/** The search for a hand-drawn cavern's heart: passes, and points along each side of a pass's box. */
const HEART = Object.freeze({ PASSES: 3, STEPS: 12, SHRINK: 6 });

export class Caverns {
    /**
     * The network's caverns as records (see the class comment).
     * @param {object} network - Realm.build's record.
     * @returns {object[]}
     */
    static fromNetwork(network) {
        return network.nodes.map((node) => {
            const radiusPx = node.radiusKm / network.kmPerPx;
            const unit = Caverns.turningWalk(Caverns.#stream(node.i, node.j, network.seed), Caverns.nodeCount(radiusPx));
            const points = unit.flatMap(([ux, uy]) => [Caverns.#q(node.x + ux * radiusPx), Caverns.#q(node.y + uy * radiusPx)]);
            const record = { id: node.id, kind: node.kind, points, heart: [node.x, node.y], rockM: node.rockM, generated: { kind: "cavern", site: [node.i, node.j], edited: false, locked: false } };
            if (node.moisture !== undefined) record.moisture = node.moisture;
            if (node.waterTable) record.waterTable = true;
            return record;
        });
    }

    /** A stream of keyed uniforms for one cavern's outline: the same for the same cavern every time. */
    static #stream(...key) {
        let k = 0;
        return () => Noise.hash01(...key, DRAW.WALK, k++);
    }

    static #q(value) {
        return Math.round(value / SHAPE.QUANTUM) * SHAPE.QUANTUM;
    }

    /**
     * How many nodes a cavern's outline gets, by its radius in root pixels.
     * @param {number} radiusPx
     * @returns {number}
     */
    static nodeCount(radiusPx) {
        const n = SHAPE.MIN_NODES + SHAPE.NODES_PER_DOUBLING * Math.log2(Math.max(1, radiusPx));
        return Math.min(SHAPE.MAX_NODES, Math.round(n));
    }

    /**
     * A closed turning walk of n nodes round (0, 0) with the unit disc's area.
     * @param {function(): number} random - Uniforms in [0, 1).
     * @param {number} n
     * @returns {Array<[number, number]>}
     */
    static turningWalk(random, n) {
        let best = null;
        for (let attempt = 0; attempt < SHAPE.ATTEMPTS; attempt++) {
            best = Caverns.#walkOnce(random, n);
            if (!Caverns.crossesItself(best)) break;
        }
        return best;
    }

    static #walkOnce(random, n) {
        const between = (min, max) => min + (max - min) * random();
        const gaussian = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(TAU * random());
        const deviation = between(SHAPE.TURN_DEVIATION.MIN, SHAPE.TURN_DEVIATION.MAX);
        const turns = Array.from({ length: n }, () => TAU / n + deviation * gaussian());
        const correction = (TAU - turns.reduce((sum, turn) => sum + turn, 0)) / n;
        let heading = random() * TAU;
        const steps = turns.map((turn) => {
            heading += turn + correction;
            const length = between(SHAPE.STEP_LENGTH.MIN, SHAPE.STEP_LENGTH.MAX);
            return [Math.cos(heading) * length, Math.sin(heading) * length];
        });
        // The steps' mean taken off each, so the walk closes
        const gx = steps.reduce((sum, p) => sum + p[0], 0) / n;
        const gy = steps.reduce((sum, p) => sum + p[1], 0) / n;
        let x = 0;
        let y = 0;
        let points = steps.map(([sx, sy]) => {
            const node = [x, y];
            x += sx - gx;
            y += sy - gy;
            return node;
        });
        // Stretched along a random axis (area kept), then centred and scaled to the unit disc's area
        const rotation = random() * TAU;
        const stretch = 1 + random() * random() * SHAPE.MAX_STRETCH;
        const [c, s] = [Math.cos(rotation), Math.sin(rotation)];
        points = points.map(([px, py]) => {
            const u = (px * c + py * s) * Math.sqrt(stretch);
            const v = (-px * s + py * c) / Math.sqrt(stretch);
            return [u * c - v * s, u * s + v * c];
        });
        const { cx, cy, area } = Caverns.centroidOf(points);
        const scale = Math.sqrt(Math.PI / Math.abs(area));
        return points.map(([px, py]) => [(px - cx) * scale, (py - cy) * scale]);
    }

    /**
     * A polygon's centroid and signed area.
     * @param {Array<[number, number]>} points
     * @returns {{cx: number, cy: number, area: number}}
     */
    static centroidOf(points) {
        let area = 0;
        let cx = 0;
        let cy = 0;
        for (let k = 0; k < points.length; k++) {
            const [x0, y0] = points[k];
            const [x1, y1] = points[(k + 1) % points.length];
            const cross = x0 * y1 - x1 * y0;
            area += cross;
            cx += (x0 + x1) * cross;
            cy += (y0 + y1) * cross;
        }
        area /= 2;
        return { cx: cx / (6 * area), cy: cy / (6 * area), area };
    }

    /**
     * Whether a polygon's sides cross.
     * @param {Array<[number, number]>} points
     * @returns {boolean}
     */
    static crossesItself(points) {
        const n = points.length;
        const side = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
        for (let i = 0; i < n; i++) {
            for (let j = i + 2; j < n; j++) {
                if (i === 0 && j === n - 1) continue;
                const [a, b, c, d] = [points[i], points[(i + 1) % n], points[j], points[(j + 1) % n]];
                if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return true;
            }
        }
        return false;
    }

    /**
     * A record's outline as points.
     * @param {object} record
     * @returns {Array<[number, number]>}
     */
    static outlineOf(record) {
        const out = [];
        for (let k = 0; k < record.points.length; k += 2) out.push([record.points[k], record.points[k + 1]]);
        return out;
    }

    /**
     * A record's size: the radius of the disc of its area, in root pixels.
     * @param {object} record
     * @returns {number}
     */
    static radiusOf(record) {
        return Math.sqrt(Math.abs(Caverns.centroidOf(Caverns.outlineOf(record)).area) / Math.PI);
    }

    /**
     * The signed distance from a point to a closed polygon (flat points), positive inside.
     * @param {number[]} points
     * @param {number} x
     * @param {number} y
     * @returns {number}
     */
    static signedDistance(points, x, y) {
        const n = points.length;
        let best = Infinity;
        let inside = false;
        for (let k = 0, j = n - 2; k < n; j = k, k += 2) {
            const ax = points[j];
            const ay = points[j + 1];
            const bx = points[k];
            const by = points[k + 1];
            if (ay > y !== by > y && x < ((ax - bx) * (y - by)) / (ay - by) + bx) inside = !inside;
            const dx = bx - ax;
            const dy = by - ay;
            const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
            const ex = ax + t * dx - x;
            const ey = ay + t * dy - y;
            best = Math.min(best, ex * ex + ey * ey);
        }
        return inside ? Math.sqrt(best) : -Math.sqrt(best);
    }

    /**
     * The records as drawn at a zoom through the cavern fracture: each one's box, and the score of a
     * point in it (how far inside its fractured wall, in radii; above 0 is floor).
     * @param {object[]} records
     * @param {object} options
     * @param {number} options.seed - The map's caverns' seed (its network's).
     * @param {number} [options.zoom]
     * @param {number} [options.fracture] - Cavern fracture, 0 to 1 (FRACTURE.DEFAULT is Medium).
     * @returns {{shapes: object[], score: function(object, number, number): number}}
     */
    static field(records, { seed, zoom = 1, fracture = FRACTURE.DEFAULT }) {
        const warp = FRACTURE.WARP * fracture;
        const edge = FRACTURE.EDGE * fracture;
        const octaves = FRACTURE.BASE_OCTAVES + Math.round(Math.log2(Math.max(1, zoom)));
        const shapes = records.map((record) => {
            const r = Math.max(Caverns.radiusOf(record), FRACTURE.MIN_RADIUS_PX);
            const pts = record.points;
            let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
            for (let k = 0; k < pts.length; k += 2) {
                x0 = Math.min(x0, pts[k]);
                x1 = Math.max(x1, pts[k]);
                y0 = Math.min(y0, pts[k + 1]);
                y1 = Math.max(y1, pts[k + 1]);
            }
            const reach = FRACTURE.REACH * fracture * r * 2 + 1 / Math.max(1, zoom);
            return { record, r, cell: Math.max(r * FRACTURE.WARP_CELL, FRACTURE.MIN_CELL_PX), box: [x0 - reach, y0 - reach, x1 + reach, y1 + reach] };
        });
        const score = (shape, x, y) => {
            const { r, cell } = shape;
            let wx = x;
            let wy = y;
            if (warp) {
                wx += Noise.fbm(x, y, cell, octaves, seed + WALL.WARP_X) * r * warp;
                wy += Noise.fbm(x, y, cell, octaves, seed + WALL.WARP_Y) * r * warp;
            }
            let s = Caverns.signedDistance(shape.record.points, wx, wy) / r;
            if (edge) s += edge * Noise.fbm(x, y, cell * FRACTURE.EDGE_CELL, octaves, seed + WALL.EDGE);
            return s;
        };
        return { shapes, score };
    }

    /**
     * The cavern under each pixel of a frame: its index in `records`, or -1 for rock. Each record is
     * drawn over its own box only, and a pixel goes to the cavern it lies deepest inside.
     * @param {object[]} records
     * @param {object} frame - The map's frame (see Frame.of): width, height, zoom, originX, originY.
     * @param {object} options - As field's (seed, fracture).
     * @returns {Int32Array}
     */
    static rasterise(records, frame, options) {
        const { shapes, score } = Caverns.field(records, { ...options, zoom: frame.zoom });
        const { width, height, zoom, originX, originY } = frame;
        const mask = new Int32Array(width * height).fill(-1);
        const best = new Float32Array(width * height);
        shapes.forEach((shape, k) => {
            const [bx0, by0, bx1, by1] = shape.box;
            const px0 = Math.max(0, Math.floor((bx0 - originX) * zoom));
            const px1 = Math.min(width - 1, Math.ceil((bx1 - originX) * zoom));
            const py0 = Math.max(0, Math.floor((by0 - originY) * zoom));
            const py1 = Math.min(height - 1, Math.ceil((by1 - originY) * zoom));
            for (let py = py0; py <= py1; py++) {
                const ry = originY + (py + 0.5) / zoom;
                for (let px = px0; px <= px1; px++) {
                    const s = score(shape, originX + (px + 0.5) / zoom, ry);
                    if (s <= 0) continue;
                    const at = py * width + px;
                    if (mask[at] < 0 || s > best[at]) {
                        mask[at] = k;
                        best[at] = s;
                    }
                }
            }
        });
        return mask;
    }

    /**
     * The heart of a cavern, in root pixels: a generated one's site while it lies inside its outline;
     * else the point furthest inside it (a coarse search, then finer ones).
     * @param {object} record
     * @returns {[number, number]}
     */
    static heartOf(record) {
        if (record.heart && Caverns.signedDistance(record.points, record.heart[0], record.heart[1]) > 0) return record.heart;
        const outline = Caverns.outlineOf(record);
        const xs = outline.map((p) => p[0]);
        const ys = outline.map((p) => p[1]);
        let best = [xs[0], ys[0]];
        let bestD = -Infinity;
        let [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        for (let pass = 0; pass < HEART.PASSES; pass++) {
            for (let i = 0; i <= HEART.STEPS; i++) {
                for (let j = 0; j <= HEART.STEPS; j++) {
                    const x = x0 + ((x1 - x0) * i) / HEART.STEPS;
                    const y = y0 + ((y1 - y0) * j) / HEART.STEPS;
                    const d = Caverns.signedDistance(record.points, x, y);
                    if (d > bestD) {
                        bestD = d;
                        best = [x, y];
                    }
                }
            }
            const wx = (x1 - x0) / HEART.SHRINK;
            const wy = (y1 - y0) / HEART.SHRINK;
            [x0, x1, y0, y1] = [best[0] - wx, best[0] + wx, best[1] - wy, best[1] + wy];
        }
        return [Caverns.#q(best[0]), Caverns.#q(best[1])];
    }

    /**
     * What a map's caverns hold: each kind's count.
     * @param {object[]} records
     * @returns {{cavern: number, lake: number, sea: number}}
     */
    static kinds(records) {
        const kinds = { cavern: 0, lake: 0, sea: 0 };
        for (const record of records) kinds[record.kind]++;
        return kinds;
    }
}
