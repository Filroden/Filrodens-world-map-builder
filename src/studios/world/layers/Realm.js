import { Delaunay } from "../../../../vendor/d3-delaunay/d3-delaunay.js";
import { Digest } from "./Digest.js";
import { Noise } from "./Noise.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

/**
 * The underground realm of an Underground map: the network of great caverns on its band and the
 * tunnels between them, made from the surface's digest.
 *
 * - **Caverns** stand at jittered-grid sites a set spacing apart in km, each hashed by its grid
 *   cell in the root world. A site is kept with a chance that rises with the rock over the band's
 *   top there, and gets a long-tailed size, larger under more rock, and keeps the seepage above it
 *   (the digest's moisture). Where the ground dips below the band's top the band is breached and
 *   there is no cavern. **The surface floods nothing** (Sub B2b1b, P-layers Y7): a cavern's water
 *   comes from its heights in the band and Map setup's Water level and Lakes (see Water).
 * - **Tunnels** are a spanning tree over the caverns' Delaunay triangulation (the main ways), plus
 *   a share of the other short edges (side tunnels, the loops). The main ways avoid breaches, a
 *   crossing through one costing more when the tree is chosen (Ken, 2026-12-05: the surface's
 *   water no longer counts).
 * - **What it makes becomes records** (Sub B2b1, P-layers Y6): its caverns polygons (Caverns), its
 *   tunnels routes on the band's mesh (Tunnels), whose waypoints follow the first levels of its
 *   midpoint displacement (`displaced`) and whose tree and loops are its own (`isLoop`), so with
 *   nothing edited they are exactly its tunnels.
 *
 * The network is built once over the root world (a few hundred caverns); its records are saved in
 * the map's file, so the caverns never move until the map is made again from the surface, and a
 * regional world carries its parent's records from the cut. A regional world with no parent left
 * can be given a network of its own, over its crop.
 *
 * Pure and deterministic: no Math.random, the same answer on the main thread, in a worker and under
 * Node. Every number and step here shapes saved maps the next time they are made, so they are
 * fixed; the hashes' purposes (the last argument of each Noise.hash01 call) must never be reused
 * for another draw.
 */

/** The network record's version. */
export const REALM_VERSION = 1;

/** The settings an Underground map's Map setup shows, with the band: their defaults. */
export const REALM_DEFAULTS = Object.freeze({
    /** Cavern spacing: km between candidate sites. */
    spacingKm: 110,
    /** Cavern size: the median cavern radius in km under middling rock. */
    sizeKm: 2.6,
    /** Loops: the share of short non-tree edges that become side tunnels. */
    loops: 0.22,
});

/** The model's fixed numbers. */
export const REALM = Object.freeze({
    /** Rock over the band's top at which a site is surest to hold a cavern, in metres. */
    COVER_FULL_M: 3000,
    /** The chance a site holds a cavern under no rock, and how much full rock adds to it. */
    KEEP_MIN: 0.15,
    KEEP_RANGE: 0.8,
    /** Spread of the log-normal cavern sizes. */
    SIZE_SPREAD: 0.85,
    MIN_RADIUS_KM: 0.6,
    /** The largest cavern's radius, up to a Cavern size of CAP_SIZE_KM; past it the cap grows in step with Cavern size (see Realm.maxRadiusKm). */
    MAX_RADIUS_KM: 45,
    CAP_SIZE_KM: 12,
    /** A side tunnel joins caverns at most this many spacings apart. */
    LOOP_REACH: 2.2,
    /** When choosing the main ways, a tunnel's cost rises by this much times the share of its course through a breach. */
    BREACH_COST: 2.5,
    /** Midpoint displacement: the largest sideways offset, as a share of the segment's length. */
    WANDER: 0.45,
    /** A site is jittered inside its grid cell between this share and this share plus JITTER. */
    JITTER_START: 0.15,
    JITTER: 0.7,
    /** Points tested along a straight course for its share through a breach. */
    BREACH_STEPS: 8,
    /** Below this a log-normal draw's uniform is held, so its logarithm is finite. */
    MIN_UNIFORM: 1e-9,
});

/** The purposes of the network's hashes, each drawn once (see the note above). */
const DRAW = Object.freeze({ JITTER_X: 1, JITTER_Y: 2, KEEP: 3, SIZE_A: 4, SIZE_B: 5, LOOP: 6 });
/** A cavern's seepage is kept to the hundredth (see #cavernAt). */
const MOISTURE_STEPS = 100;

export class Realm {
    /**
     * The network over a map's digest: the caverns whose sites lie on the map. A root world's map
     * covers them all; a regional world with no parent left (one released as its parent was deleted,
     * or cloned as new) makes those of its own crop, keyed in the root world as its other maps are.
     * @param {object} spec
     * @param {object} spec.digest - The surface's digest (unpacked; see Digest.unpack).
     * @param {object} spec.frame - That map's frame (Frame.of).
     * @param {{top: number, bottom: number}} spec.band - The band, km below the datum.
     * @param {number} spec.seed - The map's 32-bit seed.
     * @param {object} [spec.settings] - Cavern spacing, size and loops (REALM_DEFAULTS).
     * @returns {object} The network record: its caverns (`nodes`) and tunnels, with what made them.
     */
    static build({ digest, frame, band, seed, settings = {} }) {
        const s = { ...REALM_DEFAULTS, ...settings };
        // Root-world pixels; the digest is in the map's own pixels, zoom times finer
        const kmPerPx = frame.kmPerPx * frame.zoom;
        const digestAt = Digest.byRoot(digest, frame);
        const spacingPx = s.spacingKm / kmPerPx;
        const topM = band.top * 1000;
        const { nodes, sites, breached } = Realm.#caverns({ frame, digestAt, spacingPx, topM, seed, sizeKm: s.sizeKm });
        const tunnels = Realm.#tunnels(nodes, { digestAt, topM, spacingPx, kmPerPx, seed, loops: s.loops });
        return { version: REALM_VERSION, seed, band: { ...band }, settings: s, kmPerPx, spacingPx, rootW: frame.rootW, rootH: frame.rootH, nodes, tunnels, stats: { sites, breached } };
    }

    /** Every grid site on the map: kept or not by the rock over it, sized and flooded by the surface above. */
    static #caverns({ frame, digestAt, spacingPx, topM, seed, sizeKm }) {
        const nodes = [];
        // The map's part of the root world: all of it, but for a regional world's crop (an edge a
        // rounding short of the root world's is the root world's)
        const edge = (end, root) => (root - end < 1 ? root : end);
        const right = edge(frame.originX + frame.width / frame.zoom, frame.rootW);
        const bottom = edge(frame.originY + frame.height / frame.zoom, frame.rootH);
        const columns = Math.ceil(right / spacingPx);
        const rows = Math.ceil(bottom / spacingPx);
        let sites = 0;
        let breached = 0;
        for (let j = Math.floor(frame.originY / spacingPx); j < rows; j++) {
            for (let i = Math.floor(frame.originX / spacingPx); i < columns; i++) {
                const x = (i + REALM.JITTER_START + REALM.JITTER * Noise.hash01(i, j, seed, DRAW.JITTER_X)) * spacingPx;
                const y = (j + REALM.JITTER_START + REALM.JITTER * Noise.hash01(i, j, seed, DRAW.JITTER_Y)) * spacingPx;
                if (x < frame.originX || y < frame.originY || x >= right || y >= bottom) continue;
                sites++;
                const above = digestAt(x, y);
                if (above.lowM <= -topM) {
                    breached++;
                    continue;
                }
                const node = Realm.#cavernAt({ i, j, x, y, above, topM, seed, sizeKm });
                if (node) nodes.push(node);
            }
        }
        return { nodes, sites, breached };
    }

    /**
     * The largest radius a cavern takes at a Cavern size: MAX_RADIUS_KM up to CAP_SIZE_KM, so every
     * map made at those sizes stays as it was, then the same multiple of the size.
     * @param {number} sizeKm
     * @returns {number} In km.
     */
    static maxRadiusKm(sizeKm) {
        return REALM.MAX_RADIUS_KM * Math.max(1, sizeKm / REALM.CAP_SIZE_KM);
    }

    /** The cavern at one site under the rock above it, or null where the site holds none. */
    static #cavernAt({ i, j, x, y, above, topM, seed, sizeKm }) {
        const rockM = above.lowM + topM;
        const cover = Math.min(1, rockM / REALM.COVER_FULL_M);
        if (Noise.hash01(i, j, seed, DRAW.KEEP) > REALM.KEEP_MIN + REALM.KEEP_RANGE * cover) return null;
        // A log-normal size (Box–Muller from two draws)
        const u1 = Math.max(REALM.MIN_UNIFORM, Noise.hash01(i, j, seed, DRAW.SIZE_A));
        const u2 = Noise.hash01(i, j, seed, DRAW.SIZE_B);
        const normal = Math.sqrt(-2 * ExactMath.log(u1)) * ExactMath.cos(2 * Math.PI * u2);
        const radiusKm = Math.min(Realm.maxRadiusKm(sizeKm), Math.max(REALM.MIN_RADIUS_KM, sizeKm * ExactMath.exp(REALM.SIZE_SPREAD * normal) * (0.5 + cover)));
        // The seepage above it (the digest's moisture), kept so its floor's biome and its pool stay
        // as made until the caverns are (see UndergroundFloor and Water)
        return { id: `c${i}_${j}`, i, j, x, y, radiusKm: +radiusKm.toFixed(3), rockM: Math.round(rockM), moisture: Math.round(above.moisture * MOISTURE_STEPS) / MOISTURE_STEPS };
    }

    /** The main ways (a minimum spanning tree by cost, Kruskal's) and the side tunnels (loops). */
    static #tunnels(nodes, { digestAt, topM, spacingPx, kmPerPx, seed, loops }) {
        if (nodes.length < 2) return [];
        const edges = Realm.#edges(nodes, digestAt, topM, seed);
        const parent = Int32Array.from(nodes, (_, k) => k);
        const find = (k) => {
            while (parent[k] !== k) {
                parent[k] = parent[parent[k]];
                k = parent[k];
            }
            return k;
        };
        const tunnels = [];
        for (const edge of edges) {
            const ra = find(edge.a);
            const rb = find(edge.b);
            const main = ra !== rb;
            if (main) parent[ra] = rb;
            else if (!Realm.isLoop(edge, spacingPx, seed, loops)) continue;
            tunnels.push({
                id: `t${nodes[edge.a].id}-${nodes[edge.b].id}`,
                a: edge.a,
                b: edge.b,
                class: main ? "main" : "side",
                key: edge.key,
                lengthKm: +(edge.lengthPx * kmPerPx).toFixed(1),
            });
        }
        return tunnels.sort((t, u) => (t.id < u.id ? -1 : 1));
    }

    /** Whether an edge the tree didn't need becomes a side tunnel: short enough, and drawn by its key (Tunnels.networkOver reads it too). */
    static isLoop(edge, spacingPx, seed, loops) {
        return edge.lengthPx < REALM.LOOP_REACH * spacingPx && Noise.hash01(edge.key, seed, DRAW.LOOP) < loops;
    }

    /**
     * The Delaunay triangulation's edges, each once, cheapest first by cost (length, more through
     * a breach), ties broken by the edge's key so the order never depends on the triangulation's.
     */
    static #edges(nodes, digestAt, topM, seed) {
        const points = new Float64Array(nodes.length * 2);
        nodes.forEach((node, k) => {
            points[2 * k] = node.x;
            points[2 * k + 1] = node.y;
        });
        const { triangles, halfedges } = new Delaunay(points);
        const edges = [];
        for (let e = 0; e < triangles.length; e++) {
            if (halfedges[e] > e) continue;
            const a = triangles[e];
            const b = triangles[e % 3 === 2 ? e - 2 : e + 1];
            const [p, q] = nodes[a].id < nodes[b].id ? [a, b] : [b, a];
            const lengthPx = ExactMath.hypot(nodes[q].x - nodes[p].x, nodes[q].y - nodes[p].y);
            const breach = Realm.breachShare(digestAt, [nodes[p].x, nodes[p].y], [nodes[q].x, nodes[q].y], topM);
            edges.push({ a: p, b: q, lengthPx, breach, cost: lengthPx * (1 + REALM.BREACH_COST * breach), key: Noise.hashInts(nodes[p].i, nodes[p].j, nodes[q].i, nodes[q].j, seed) });
        }
        return edges.sort((e, f) => e.cost - f.cost || e.key - f.key);
    }

    /**
     * The share of a straight course that runs through a breach (the ground below the band's top),
     * which Tunnels reads too, so there is one copy of the rule.
     * @param {function(number, number): object} digestAt
     * @param {[number, number]} a
     * @param {[number, number]} b
     * @param {number} topM
     * @returns {number}
     */
    static breachShare(digestAt, a, b, topM) {
        const steps = REALM.BREACH_STEPS;
        let breached = 0;
        for (let k = 0; k <= steps; k++) if (digestAt(a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps).lowM <= -topM) breached++;
        return breached / (steps + 1);
    }

    /**
     * One level of midpoint displacement: a point added in each segment, pushed sideways by its
     * hash, at most `wander` of the segment's length (the network's own by default). Tunnels reads it
     * for a tunnel's coarse waypoints and its drawn meander, so there is one copy of the arithmetic.
     * @param {Array<[number, number]>} points
     * @param {number} key
     * @param {number} level
     * @param {number} seed
     * @param {number} [wander]
     * @returns {Array<[number, number]>}
     */
    static displaced(points, key, level, seed, wander = REALM.WANDER) {
        const next = [points[0]];
        for (let k = 0; k < points.length - 1; k++) {
            const [x0, y0] = points[k];
            const [x1, y1] = points[k + 1];
            const length = ExactMath.hypot(x1 - x0, y1 - y0) || 1;
            const offset = (Noise.hash01(key, level, k, seed) - 0.5) * wander * length;
            next.push([(x0 + x1) / 2 - ((y1 - y0) / length) * offset, (y0 + y1) / 2 + ((x1 - x0) / length) * offset], [x1, y1]);
        }
        return next;
    }

    /**
     * A short fingerprint of a network (FNV-1a over its caverns and tunnels): the same network
     * always gives the same one.
     * @param {object} network
     * @returns {string}
     */
    static fingerprint(network) {
        let h = 0x811c9dc5;
        const add = (text) => {
            for (let k = 0; k < text.length; k++) h = Math.imul(h ^ text.charCodeAt(k), 0x01000193);
        };
        for (const node of network.nodes) add(`${node.id},${node.x.toFixed(3)},${node.y.toFixed(3)},${node.radiusKm};`);
        for (const tunnel of network.tunnels) add(`${tunnel.id},${tunnel.class};`);
        return (h >>> 0).toString(16).padStart(8, "0");
    }

    /**
     * The number of separate networks: 1 when every cavern can reach every other along tunnels.
     * @param {object} network
     * @returns {number}
     */
    static components(network) {
        const parent = Int32Array.from(network.nodes, (_, k) => k);
        const find = (k) => {
            while (parent[k] !== k) {
                parent[k] = parent[parent[k]];
                k = parent[k];
            }
            return k;
        };
        for (const tunnel of network.tunnels) parent[find(tunnel.a)] = find(tunnel.b);
        const roots = new Set();
        for (let k = 0; k < network.nodes.length; k++) roots.add(find(k));
        return roots.size;
    }
}
