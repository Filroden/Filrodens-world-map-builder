import { Delaunay } from "../../../../vendor/d3-delaunay/d3-delaunay.js";
import { createRoute } from "../mesh/Schema.js";
import { distanceField, extractPath, routePolyline } from "../mesh/RoutePath.js";
import { Caverns } from "./Caverns.js";
import { isKept } from "../app/Regeneration.js";
import { Noise } from "./Noise.js";
import { REALM, Realm } from "./Realm.js";
import { Water } from "./Water.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

/**
 * An Underground map's tunnels as routes on its band's own mesh (Sub B2b1, from P-layers Y6).
 *
 * The engine's logic stays the network's (Realm): the main ways are a spanning tree over the
 * caverns' Delaunay triangulation by cost (length, dearer through a breach), the side
 * tunnels a keyed share of the other short edges. What it makes is a route in the module's shape
 * (Schema.createRoute: waypoints in cells, legs traced through them, transport `tunnel`, class,
 * generated), so the Routes tool, its inspector, mass edit and Undo work on it as on a road.
 *
 * - **The tree is made over records,** so with nothing edited it gives exactly Realm's tunnels
 *   (ids, classes, keys); the tunnels a remake keeps join their caverns first, so the generator
 *   adds only what is missing.
 * - **A tunnel's waypoints** are its two caverns' hearts and, on a long tunnel, the first levels of
 *   the network's own midpoint displacement (Realm.displaced, the same keys), so its large-scale
 *   wander is the network's; each leg is a least-cost path on the band mesh under a rock-roughness
 *   cost keyed in the root world, so a waypoint moved by hand re-paths with the same character.
 * - **Transport `tunnel` passes every cell,** rock or floor; the cost only steers (roughness, and
 *   dearer where the band is breached).
 * - **Flooded by the band's water** (Sub B2b1b, P-layers Y7): a generated tunnel whose two ends'
 *   lowest mouths lie under the band's water is given the Flooded tunnel style (`styleByWater`),
 *   set again whenever Water level changes; that is the generator's, not an edit. A tunnel the
 *   reader restyled, or any of theirs, keeps its style.
 * - **Drawn,** a tunnel's line gets a keyed meander for the camera's scale, so up close it winds as a
 *   natural cave does; nothing is saved for it.
 */
export const TUNNEL = Object.freeze({
    /** A tunnel gets coarse waypoints until its pieces are this many mesh spacings long or less. */
    WAYPOINT_SPACINGS: 8,
    /** At most this many levels of coarse waypoints (1, 3 interior points). */
    MAX_WAYPOINT_LEVELS: 2,
    /** The leg cost: a step's length × (1 + ROUGH × rock roughness) × BREACH where the band is breached. */
    ROUGH: 2,
    ROUGH_CELL_SPACINGS: 3,
    ROUGH_OCTAVES: 3,
    /** Roughness is the noise × ROUGH_GAIN + ROUGH_BIAS, held to 0 to 1. */
    ROUGH_GAIN: 2,
    ROUGH_BIAS: 0.5,
    BREACH: 1.6,
    /** A leg's search stops past this many times its dearest straight way, plus SLACK_SPACINGS mesh spacings. */
    LIMIT: 1.15,
    SLACK_SPACINGS: 4,
    /** The drawn meander: midpoint displacement of the drawn line by MEANDER of a piece, until its pieces are MEANDER_PX screen pixels or less. */
    MEANDER: 0.3,
    MEANDER_PX: 6,
    MEANDER_LEVELS: 8,
    /** Meander levels are numbered from here, so they never share a key with the waypoints' levels. */
    MEANDER_LEVEL_BASE: 100,
});

/** The hashes' purposes, each drawn once. */
const DRAW = Object.freeze({ ROUGH: 21, MEANDER: 22 });
/** A hand-drawn cavern's grid key comes from its id, in ranges no generated site reaches. */
const HAND_SITE = Object.freeze({ MASK: 0xffff, J_BASE: 0x10000 });

export class Tunnels {
    /** A cavern's grid key: a generated one's site, a hand-drawn one's from its id. */
    static #siteOf(record) {
        if (record.generated?.site) return record.generated.site;
        return [Noise.seedOf(record.id) & HAND_SITE.MASK, HAND_SITE.J_BASE + (Noise.seedOf(`${record.id}:j`) & HAND_SITE.MASK)];
    }

    /**
     * The network over cavern records: the main ways and side tunnels as pairs of caverns, the kept
     * tunnels' caverns joined first.
     * @param {object[]} records - Cavern records (see Caverns).
     * @param {object} options
     * @param {function(number, number): object} options.digestAt - The surface above a root-world point (Digest.sample).
     * @param {number} options.topM - The band's top, metres below the datum.
     * @param {number} options.spacingPx - Cavern spacing in root pixels.
     * @param {number} options.seed - The network's seed.
     * @param {number} options.loops
     * @param {Array<[string, string]>} [options.kept] - Kept tunnels' caverns, by id.
     * @returns {Array<{a: number, b: number, class: string, key: number, id: string}>} By id.
     */
    static pairs(records, { digestAt, topM, spacingPx, seed, loops, kept = [] }) {
        if (records.length < 2) return [];
        const hearts = records.map((record) => Caverns.heartOf(record));
        const sites = records.map((record) => Tunnels.#siteOf(record));
        const { triangles, halfedges } = new Delaunay(Float64Array.from(hearts.flat()));
        const edges = [];
        for (let e = 0; e < triangles.length; e++) {
            if (halfedges[e] > e) continue;
            const a0 = triangles[e];
            const b0 = triangles[e % 3 === 2 ? e - 2 : e + 1];
            const [p, q] = records[a0].id < records[b0].id ? [a0, b0] : [b0, a0];
            const lengthPx = ExactMath.hypot(hearts[q][0] - hearts[p][0], hearts[q][1] - hearts[p][1]);
            const breach = Realm.breachShare(digestAt, hearts[p], hearts[q], topM);
            edges.push({ a: p, b: q, lengthPx, cost: lengthPx * (1 + REALM.BREACH_COST * breach), key: Noise.hashInts(sites[p][0], sites[p][1], sites[q][0], sites[q][1], seed) });
        }
        edges.sort((e, f) => e.cost - f.cost || e.key - f.key);
        const parent = Int32Array.from(records, (_, k) => k);
        const find = (k) => {
            while (parent[k] !== k) {
                parent[k] = parent[parent[k]];
                k = parent[k];
            }
            return k;
        };
        const index = new Map(records.map((record, k) => [record.id, k]));
        const keptPairs = new Set();
        for (const [x, y] of kept) {
            const a = index.get(x);
            const b = index.get(y);
            if (a === undefined || b === undefined) continue;
            parent[find(a)] = find(b);
            keptPairs.add(x < y ? `${x}|${y}` : `${y}|${x}`);
        }
        const out = [];
        for (const edge of edges) {
            if (keptPairs.has(`${records[edge.a].id}|${records[edge.b].id}`)) continue;
            const ra = find(edge.a);
            const rb = find(edge.b);
            const main = ra !== rb;
            if (main) parent[ra] = rb;
            else if (!Realm.isLoop(edge, spacingPx, seed, loops)) continue;
            out.push({ a: edge.a, b: edge.b, class: main ? "main" : "side", key: edge.key, id: `t${records[edge.a].id}-${records[edge.b].id}` });
        }
        return out.sort((t, u) => (t.id < u.id ? -1 : 1));
    }

    /**
     * The band mesh's cells as tunnels read them: each cell's roughness (0 to 1, keyed root-world
     * noise) and whether the band is breached under it.
     * @param {object} mesh - The band's display mesh, in map pixels.
     * @param {object} frame - The world's frame (see Frame.of).
     * @param {function(number, number): object} digestAt - By root-world point.
     * @param {number} topM
     * @param {number} seed
     * @returns {{rough: Float32Array, breach: Uint8Array}}
     */
    static cellsOf(mesh, frame, digestAt, topM, seed) {
        const n = mesh.cellCount;
        const rough = new Float32Array(n);
        const breach = new Uint8Array(n);
        const cell = (TUNNEL.ROUGH_CELL_SPACINGS * mesh.spacing) / frame.zoom;
        for (let c = 0; c < n; c++) {
            const rx = frame.originX + mesh.siteX(c) / frame.zoom;
            const ry = frame.originY + mesh.siteY(c) / frame.zoom;
            rough[c] = Math.max(0, Math.min(1, Noise.fbm(rx, ry, cell, TUNNEL.ROUGH_OCTAVES, seed + DRAW.ROUGH) * TUNNEL.ROUGH_GAIN + TUNNEL.ROUGH_BIAS));
            breach[c] = digestAt(rx, ry).lowM <= -topM ? 1 : 0;
        }
        return { rough, breach };
    }

    /**
     * The tunnel transport's step cost on the band mesh: every cell passable, roughness and breaches dearer.
     * @param {object} mesh
     * @param {{rough: Float32Array, breach: Uint8Array}} cells
     * @returns {function(number, number): number}
     */
    static cost(mesh, cells) {
        return (a, b) => mesh.distance(a, b) * (1 + TUNNEL.ROUGH * cells.rough[b]) * (cells.breach[b] ? TUNNEL.BREACH : 1);
    }

    /**
     * A terrain leg on the band mesh, its search bounded to a little past the dearest straight way.
     * @returns {number[]}
     */
    static leg(mesh, cost, from, to) {
        if (from === to) return [from];
        const limit = TUNNEL.LIMIT * mesh.distance(from, to) * (1 + TUNNEL.ROUGH) * TUNNEL.BREACH + TUNNEL.SLACK_SPACINGS * mesh.spacing;
        const { prev } = distanceField(mesh, cost, from, { target: to, limit });
        const path = extractPath(prev, from, to);
        return path ? Array.from(path) : [from, to];
    }

    /**
     * Each pair as a route on the band mesh (Schema.createRoute's shape).
     * @param {object[]} records
     * @param {Array} pairs - Tunnels.pairs'.
     * @param {object} mesh
     * @param {object} frame
     * @param {object} cells - Tunnels.cellsOf's.
     * @param {object} options
     * @param {number} options.seed
     * @param {{main: string, side: string}} options.styles - The Tunnel styles' ids by class.
     * @returns {object[]}
     */
    static routes(records, pairs, mesh, frame, cells, { seed, styles }) {
        const cost = Tunnels.cost(mesh, cells);
        const toMap = ([x, y]) => [(x - frame.originX) * frame.zoom, (y - frame.originY) * frame.zoom];
        let hint = 0;
        const cellAt = ([x, y]) => (hint = mesh.cellAt(Math.min(mesh.width - 1e-6, Math.max(0, x)), Math.min(mesh.height - 1e-6, Math.max(0, y)), hint));
        const maxPiece = TUNNEL.WAYPOINT_SPACINGS * mesh.spacing;
        return pairs.map((pair) => {
            let points = [Caverns.heartOf(records[pair.a]), Caverns.heartOf(records[pair.b])];
            for (let level = 0; level < TUNNEL.MAX_WAYPOINT_LEVELS; level++) {
                if (Tunnels.#longest(points) * frame.zoom <= maxPiece) break;
                points = Realm.displaced(points, pair.key, level, seed);
            }
            const waypoints = [];
            for (const p of points.map(toMap)) {
                const c = cellAt(p);
                if (waypoints.at(-1) !== c) waypoints.push(c);
            }
            if (waypoints.length < 2) waypoints.push(waypoints[0]);
            const legs = waypoints.slice(1).map((to, k) => Tunnels.leg(mesh, cost, waypoints[k], to));
            return createRoute({
                id: pair.id,
                quickStyle: styles[pair.class],
                mode: "terrain",
                waypoints,
                legs,
                class: pair.class,
                transport: "tunnel",
                smoothing: true,
                generated: { kind: "tunnel", tier: pair.class, from: records[pair.a].id, to: records[pair.b].id, key: pair.key, edited: false, locked: false },
            });
        });
    }

    /**
     * The generated tunnels' style by the band's water: a tunnel the generator made and the reader
     * hasn't touched (see Regeneration.isKept) is Flooded tunnel where both its ends' lowest mouths
     * lie under the band's water (Water.floodedTunnels), else its class's Tunnel style. The
     * reader's own (hand-drawn, edited or locked) are left as they are. Each route that changes is
     * a new object; the others are returned as they were.
     * @param {object[]} routes
     * @param {object[]} records - The map's caverns, with heights (see Water.fit).
     * @param {{band: object, waterLevel: number}} settings
     * @param {{main: string, side: string, flooded: string}} styles - The Tunnel styles' ids.
     * @returns {object[]}
     */
    static styleByWater(routes, records, settings, styles) {
        const flooded = Water.floodedTunnels(routes, records, settings);
        return routes.map((route, k) => {
            if (isKept(route) || !route.generated) return route;
            const style = flooded[k] ? styles.flooded : styles[route.class === "main" ? "main" : "side"];
            return route.quickStyle === style ? route : { ...route, quickStyle: style };
        });
    }

    static #longest(points) {
        let longest = 0;
        for (let k = 1; k < points.length; k++) longest = Math.max(longest, ExactMath.hypot(points[k][0] - points[k - 1][0], points[k][1] - points[k - 1][1]));
        return longest;
    }

    /**
     * A tunnel's drawn line in map pixels at a camera scale: the route's line (through its cells'
     * sites, corner-cut when smoothed), then a keyed meander until its pieces are MEANDER_PX screen
     * pixels or less. `scale` is screen pixels per map pixel.
     * @param {object} route
     * @param {object} mesh
     * @param {{scale?: number, seed?: number, meander?: number}} [options]
     * @returns {Array<[number, number]>}
     */
    static drawnLine(route, mesh, { scale = 1, seed = 0, meander = TUNNEL.MEANDER } = {}) {
        const flat = routePolyline(mesh, route.legs, route.smoothing);
        let points = [];
        for (let k = 0; k < flat.length; k += 2) points.push([flat[k], flat[k + 1]]);
        if (!meander || points.length < 2) return points;
        const key = route.generated?.key ?? Noise.seedOf(route.id);
        for (let level = 0; level < TUNNEL.MEANDER_LEVELS; level++) {
            if (Tunnels.#longest(points) * scale <= TUNNEL.MEANDER_PX) break;
            points = Realm.displaced(points, key, TUNNEL.MEANDER_LEVEL_BASE + level, seed + DRAW.MEANDER, meander);
        }
        return points;
    }

    /**
     * A line's length.
     * @param {Array<[number, number]>} points
     * @returns {number}
     */
    static lengthOf(points) {
        let total = 0;
        for (let k = 1; k < points.length; k++) total += ExactMath.hypot(points[k][0] - points[k - 1][0], points[k][1] - points[k - 1][1]);
        return total;
    }
}
