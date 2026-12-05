import { Delaunay } from "../../../../vendor/d3-delaunay/d3-delaunay.js";
import { Digest } from "./Digest.js";
import { Noise } from "./Noise.js";

/**
 * The underground realm of an Underground map: the network of great caverns on its band and the
 * tunnels between them, made from the surface's digest.
 *
 * - **Caverns** stand at jittered-grid sites a set spacing apart in km, each hashed by its grid
 *   cell in the root world. A site is kept with a chance that rises with the rock over the band's
 *   top there, and gets a long-tailed size, larger under more rock. Under the sea or a lake a
 *   cavern floods (an underground sea or lake); under low, wet ground it floods from the water
 *   table (a dark lake inland, within the network rather than at its edge); where the ground dips
 *   below the band's top the band is breached and there is no cavern.
 * - **Tunnels** are a spanning tree over the caverns' Delaunay triangulation (the main ways), plus
 *   a share of the other short edges (side tunnels, the loops). The main ways prefer to run under
 *   land, so a crossing under the sea or a breach costs more when the tree is chosen; but every
 *   tunnel, wherever it runs, is an ordinary dry tunnel. Flooding a tunnel is a route style a user
 *   gives one, never something made here.
 * - **What it makes becomes records** (Sub B2b1, P-layers Y6): its caverns polygons (Caverns), its
 *   tunnels routes on the band's mesh (Tunnels), whose waypoints follow the first levels of its
 *   midpoint displacement (`displaced`) and whose tree and loops are its own (`isLoop`), so with
 *   nothing edited they are exactly its tunnels.
 *
 * The network is built once over the root world (a few hundred caverns); its records are saved in
 * the map's file, so the caverns never move until the map is made again from the surface, and a
 * regional world carries its parent's records from the cut.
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
    /** An underground sea or lake is this many times a dry cavern's size. */
    WET_SIZE: 6,
    LAKE_SIZE: 2,
    /** A cavern floods from the water table under ground at least this wet and at most this high (m above the datum), and grows this much. */
    WATER_TABLE: Object.freeze({ moisture: 0.65, lowM: 400, size: 6 }),
    MIN_RADIUS_KM: 0.6,
    MAX_RADIUS_KM: 45,
    /** A side tunnel joins caverns at most this many spacings apart. */
    LOOP_REACH: 2.2,
    /** When choosing the main ways, a tunnel's cost rises by this much times the share of its course under water or a breach. */
    WET_COST: 2.5,
    /** Midpoint displacement: the largest sideways offset, as a share of the segment's length. */
    WANDER: 0.45,
    /** A site is jittered inside its grid cell between this share and this share plus JITTER. */
    JITTER_START: 0.15,
    JITTER: 0.7,
    /** Points tested along a straight course for its share under water. */
    WET_STEPS: 8,
    /** Below this a log-normal draw's uniform is held, so its logarithm is finite. */
    MIN_UNIFORM: 1e-9,
});

/** The purposes of the network's hashes, each drawn once (see the note above). */
const DRAW = Object.freeze({ JITTER_X: 1, JITTER_Y: 2, KEEP: 3, SIZE_A: 4, SIZE_B: 5, LOOP: 6 });
/** A dry cavern's seepage is kept to the hundredth (see #cavernAt). */
const MOISTURE_STEPS = 100;

export class Realm {
    /**
     * The network over a root world's digest.
     * @param {object} spec
     * @param {object} spec.digest - The surface's digest (unpacked; see Digest.unpack) of a root world's map.
     * @param {object} spec.frame - That map's frame (Frame.of); it must cover its root world.
     * @param {{top: number, bottom: number}} spec.band - The band, km below the datum.
     * @param {number} spec.seed - The map's 32-bit seed.
     * @param {object} [spec.settings] - Cavern spacing, size and loops (REALM_DEFAULTS).
     * @returns {object} The network record: its caverns (`nodes`) and tunnels, with what made them.
     */
    static build({ digest, frame, band, seed, settings = {} }) {
        if (!Realm.coversRoot(frame)) throw new Error("a network is built over a root world; a regional world carries its parent's network");
        const s = { ...REALM_DEFAULTS, ...settings };
        // Root-world pixels; the digest is in the map's own pixels, zoom times finer
        const kmPerPx = frame.kmPerPx * frame.zoom;
        const zoom = frame.zoom;
        const digestAt = (x, y) => Digest.sample(digest, x * zoom, y * zoom);
        const spacingPx = s.spacingKm / kmPerPx;
        const topM = band.top * 1000;
        const { nodes, sites, breached } = Realm.#caverns({ frame, digestAt, spacingPx, topM, seed, sizeKm: s.sizeKm });
        const tunnels = Realm.#tunnels(nodes, { digestAt, topM, spacingPx, kmPerPx, seed, loops: s.loops });
        return { version: REALM_VERSION, seed, band: { ...band }, settings: s, kmPerPx, spacingPx, rootW: frame.rootW, rootH: frame.rootH, nodes, tunnels, stats: { sites, breached } };
    }

    /**
     * Whether a frame covers its whole root world. A hand-drawn map may have been enlarged, so its
     * zoom need not be 1; a regional map's origin or size gives it away.
     * @param {object} frame
     * @returns {boolean}
     */
    static coversRoot(frame) {
        return frame.originX === 0 && frame.originY === 0 && Math.abs(frame.width / frame.zoom - frame.rootW) < 1 && Math.abs(frame.height / frame.zoom - frame.rootH) < 1;
    }

    /** Every grid site: kept or not by the rock over it, sized and flooded by the surface above. */
    static #caverns({ frame, digestAt, spacingPx, topM, seed, sizeKm }) {
        const nodes = [];
        const columns = Math.ceil(frame.rootW / spacingPx);
        const rows = Math.ceil(frame.rootH / spacingPx);
        let sites = 0;
        let breached = 0;
        for (let j = 0; j < rows; j++) {
            for (let i = 0; i < columns; i++) {
                const x = (i + REALM.JITTER_START + REALM.JITTER * Noise.hash01(i, j, seed, DRAW.JITTER_X)) * spacingPx;
                const y = (j + REALM.JITTER_START + REALM.JITTER * Noise.hash01(i, j, seed, DRAW.JITTER_Y)) * spacingPx;
                if (x >= frame.rootW || y >= frame.rootH) continue;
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

    /** The cavern at one site under the rock above it, or null where the site holds none. */
    static #cavernAt({ i, j, x, y, above, topM, seed, sizeKm }) {
        const rockM = above.lowM + topM;
        const cover = Math.min(1, rockM / REALM.COVER_FULL_M);
        if (Noise.hash01(i, j, seed, DRAW.KEEP) > REALM.KEEP_MIN + REALM.KEEP_RANGE * cover) return null;
        // A log-normal size (Box–Muller from two draws)
        const u1 = Math.max(REALM.MIN_UNIFORM, Noise.hash01(i, j, seed, DRAW.SIZE_A));
        const u2 = Noise.hash01(i, j, seed, DRAW.SIZE_B);
        const normal = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
        const table = above.land && above.moisture >= REALM.WATER_TABLE.moisture && above.lowM <= REALM.WATER_TABLE.lowM;
        const kind = Realm.#kindOf(above, table);
        const radiusKm = Realm.#radiusOf({ sizeKm, normal, cover, kind, lakeNear: above.lakeNear, table });
        const node = { id: `c${i}_${j}`, i, j, x, y, radiusKm: +radiusKm.toFixed(3), kind, rockM: Math.round(rockM) };
        if (kind === "lake" && !above.lakeNear) node.waterTable = true;
        // The seepage above a dry cavern (the digest's moisture), kept so its floor's biome stays
        // as made until the caverns are (Sub B2a2b2a; see UndergroundFloor)
        if (kind === "cavern") node.moisture = Math.round(above.moisture * MOISTURE_STEPS) / MOISTURE_STEPS;
        return node;
    }

    /** A cavern's kind: an underground sea under the sea, a lake under a lake or the water table, else dry. */
    static #kindOf(above, table) {
        if (above.sea) return "sea";
        return above.lakeNear || table ? "lake" : "cavern";
    }

    /** A cavern's radius in km: its draw, larger under more rock, and larger again flooded. */
    static #radiusOf({ sizeKm, normal, cover, kind, lakeNear, table }) {
        let radiusKm = sizeKm * Math.exp(REALM.SIZE_SPREAD * normal) * (0.5 + cover);
        if (kind === "sea") radiusKm *= REALM.WET_SIZE;
        else if (lakeNear) radiusKm *= REALM.LAKE_SIZE;
        else if (table) radiusKm *= REALM.WATER_TABLE.size;
        return Math.min(REALM.MAX_RADIUS_KM, Math.max(REALM.MIN_RADIUS_KM, radiusKm));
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
     * The Delaunay triangulation's edges, each once, cheapest first by cost (length, more under
     * water), ties broken by the edge's key so the order never depends on the triangulation's.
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
            const lengthPx = Math.hypot(nodes[q].x - nodes[p].x, nodes[q].y - nodes[p].y);
            const wet = Realm.#wetShare(digestAt, nodes[p], nodes[q], topM);
            edges.push({ a: p, b: q, lengthPx, wet, cost: lengthPx * (1 + REALM.WET_COST * wet), key: Noise.hashInts(nodes[p].i, nodes[p].j, nodes[q].i, nodes[q].j, seed) });
        }
        return edges.sort((e, f) => e.cost - f.cost || e.key - f.key);
    }

    /** The share of a straight course that runs under water or through a breach. */
    static #wetShare(digestAt, a, b, topM) {
        const steps = REALM.WET_STEPS;
        let wet = 0;
        for (let k = 0; k <= steps; k++) {
            const at = digestAt(a.x + ((b.x - a.x) * k) / steps, a.y + ((b.y - a.y) * k) / steps);
            if (at.sea || at.lake || at.lowM <= -topM) wet++;
        }
        return wet / (steps + 1);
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
            const length = Math.hypot(x1 - x0, y1 - y0) || 1;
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
        for (const node of network.nodes) add(`${node.id},${node.x.toFixed(3)},${node.y.toFixed(3)},${node.radiusKm},${node.kind};`);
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
