import { Delaunay } from "../../../../vendor/d3-delaunay/d3-delaunay.js";
import { Digest } from "./Digest.js";
import { Frame } from "./Frame.js";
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
 *   gives one, never something made here. At world scale a tunnel is far narrower than a pixel, so
 *   it is a route, not carved rock: its course is the straight edge with seeded midpoint
 *   displacement, keyed by the tunnel and the level, so a regional map adds finer levels without
 *   moving the coarse points.
 * - **The cavern sampler** is a land sampler, `at(rootX, rootY)` giving 1 in a cavern and 0 in
 *   rock, with a `fillRow` that decides a whole row of an ownership grid at once: the interface the
 *   coast pipeline takes from Guided masks and Tectonics v2 plates, so cavern walls take Coastline
 *   Fracture. Caverns are warped discs read in root-world coordinates, with more noise octaves as
 *   the zoom rises.
 *
 * The network is built once over the root world (a few hundred caverns), so every regional crop
 * carries its parent's network, as a regional map carries its parent's run, and finds exactly the
 * same caverns and tunnels. Its record is saved whole in the map's file, so the caverns never move
 * until the map is made again from the surface.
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
    /** A course is refined until its segments are this many output pixels long or less. */
    SEGMENT_PX: 6,
    /** Midpoint displacement stops after this many levels whatever the zoom. */
    MAX_LEVELS: 24,
    /** A site is jittered inside its grid cell between this share and this share plus JITTER. */
    JITTER_START: 0.15,
    JITTER: 0.7,
    /** Points tested along a straight course for its share under water. */
    WET_STEPS: 8,
    /** A cavern's walls are tested out to this many radii from its middle. */
    REACH_RADII: 2,
    /** A wall's warp, as a share of the radius, and its noise cell as a share of the radius (at least MIN_CELL_PX). */
    WARP: 0.9,
    MIN_CELL_PX: 0.5,
    /** How far the edge wanders in and out (in radii) and the size of that noise relative to the warp's. */
    EDGE_WANDER: 0.6,
    EDGE_CELL: 0.7,
    /** Wall octaves at zoom 1; one more for each doubling of the zoom. */
    BASE_OCTAVES: 3,
    /** Below this a log-normal draw's uniform is held, so its logarithm is finite. */
    MIN_UNIFORM: 1e-9,
});

/** The purposes of the network's hashes, each drawn once (see the note above). */
const DRAW = Object.freeze({ JITTER_X: 1, JITTER_Y: 2, KEEP: 3, SIZE_A: 4, SIZE_B: 5, LOOP: 6 });
/** The wall noise's seed offsets: the two warps and the edge's wander. */
const WALL = Object.freeze({ WARP_X: 1, WARP_Y: 2, EDGE: 3 });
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
            else if (!Realm.#isLoop(edge, spacingPx, seed, loops)) continue;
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

    /** Whether an edge the tree didn't need becomes a side tunnel: short enough, and drawn by its key. */
    static #isLoop(edge, spacingPx, seed, loops) {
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
     * A tunnel's course in root-world coordinates, refined by midpoint displacement until its
     * segments are at most `segmentPx` pixels long at the given zoom. Level n's points never move
     * as finer levels are added.
     * @param {object} network
     * @param {object} tunnel
     * @param {number} [zoom]
     * @param {number} [segmentPx]
     * @returns {Array<[number, number]>}
     */
    static course(network, tunnel, zoom = 1, segmentPx = REALM.SEGMENT_PX) {
        const a = network.nodes[tunnel.a];
        const b = network.nodes[tunnel.b];
        let points = [
            [a.x, a.y],
            [b.x, b.y],
        ];
        for (let level = 0; level < REALM.MAX_LEVELS; level++) {
            if (Realm.#longest(points) * zoom <= segmentPx) break;
            points = Realm.#displaced(points, tunnel.key, level, network.seed);
        }
        return points;
    }

    /** The longest segment of a course. */
    static #longest(points) {
        let longest = 0;
        for (let k = 1; k < points.length; k++) longest = Math.max(longest, Math.hypot(points[k][0] - points[k - 1][0], points[k][1] - points[k - 1][1]));
        return longest;
    }

    /** One level of midpoint displacement: a point added in each segment, pushed sideways by its hash. */
    static #displaced(points, key, level, seed) {
        const next = [points[0]];
        for (let k = 0; k < points.length - 1; k++) {
            const [x0, y0] = points[k];
            const [x1, y1] = points[k + 1];
            const length = Math.hypot(x1 - x0, y1 - y0) || 1;
            const offset = (Noise.hash01(key, level, k, seed) - 0.5) * REALM.WANDER * length;
            next.push([(x0 + x1) / 2 - ((y1 - y0) / length) * offset, (y0 + y1) / 2 + ((x1 - x0) / length) * offset], [x1, y1]);
        }
        return next;
    }

    /**
     * The caverns as a land sampler over the root world, for a map at `zoom` (more octaves of wall
     * detail as the zoom rises). `at(rootX, rootY)` is 1 in a cavern and 0 in rock; `nodeAt` gives
     * the cavern's index, or -1; `fillRow(row)` decides one row of an ownership grid (the coast
     * pipeline's row: `ownership`, `offset`, `width`, `worldY`, `u0`, `cellsPerPixel`, in root-world
     * pixels) with exactly `at`'s answer for every cell, testing only the caverns that reach the row.
     * @param {object} network
     * @param {number} [zoom]
     * @returns {{at: function(number, number): number, nodeAt: function(number, number): number, fillRow: function(object): void}}
     */
    static sampler(network, zoom = 1) {
        const octaves = REALM.BASE_OCTAVES + Math.round(Math.log2(Math.max(1, zoom)));
        const buckets = Realm.#buckets(network);
        const radiusPx = network.nodes.map((node) => node.radiusKm / network.kmPerPx);
        const inCavern = (k, x, y) => Realm.#inside(network, k, radiusPx[k], x, y, octaves);
        const nodeAt = (x, y) => {
            const list = buckets.at(x, y);
            if (!list) return -1;
            for (const k of list) if (inCavern(k, x, y)) return k;
            return -1;
        };
        const fillRow = (row) => Realm.#fillRow(row, { network, radiusPx, buckets, inCavern });
        return { at: (x, y) => (nodeAt(x, y) >= 0 ? 1 : 0), nodeAt, fillRow };
    }

    /**
     * The caverns in buckets one spacing square: each bucket lists every cavern whose reach (its
     * walls can lie up to REACH_RADII radii from its middle) overlaps it, in the network's order.
     */
    static #buckets(network) {
        const size = network.spacingPx;
        const columns = Math.ceil(network.rootW / size) + 1;
        const rows = Math.ceil(network.rootH / size) + 1;
        const lists = Array.from({ length: columns * rows }, () => []);
        network.nodes.forEach((node, k) => {
            const reach = (REALM.REACH_RADII * node.radiusKm) / network.kmPerPx;
            const c0 = Math.max(0, Math.floor((node.x - reach) / size));
            const c1 = Math.min(columns - 1, Math.floor((node.x + reach) / size));
            const r0 = Math.max(0, Math.floor((node.y - reach) / size));
            const r1 = Math.min(rows - 1, Math.floor((node.y + reach) / size));
            for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) lists[r * columns + c].push(k);
        });
        return {
            size,
            columns,
            rows,
            lists,
            /** The bucket holding a root-world point, or null outside the root world's buckets. */
            at(x, y) {
                const c = Math.floor(x / size);
                const r = Math.floor(y / size);
                if (c < 0 || r < 0 || c >= columns || r >= rows) return null;
                return lists[r * columns + c];
            },
        };
    }

    /** Whether a root-world point lies inside one cavern's warped walls. */
    static #inside(network, k, radius, x, y, octaves) {
        const node = network.nodes[k];
        if (Math.abs(x - node.x) > REALM.REACH_RADII * radius || Math.abs(y - node.y) > REALM.REACH_RADII * radius) return false;
        const seed = network.seed;
        const cell = Math.max(radius * REALM.WARP, REALM.MIN_CELL_PX);
        const dx = Noise.fbm(x, y, cell, octaves, seed + WALL.WARP_X) * radius * REALM.WARP;
        const dy = Noise.fbm(x, y, cell, octaves, seed + WALL.WARP_Y) * radius * REALM.WARP;
        const d = Math.hypot(x + dx - node.x, y + dy - node.y) / radius;
        return d < 1 + REALM.EDGE_WANDER * Noise.fbm(x, y, cell * REALM.EDGE_CELL, octaves, seed + WALL.EDGE);
    }

    /**
     * One row of an ownership grid: 1 wherever a cavern's walls hold the cell. Only the caverns in
     * the buckets the row crosses are tried, and each only over the cells its reach spans, so a row
     * costs its caverns' widths rather than every cell times every cavern. A cell is set when any
     * cavern holds it, which is `at`'s answer: a cavern holding a point always lies in that point's
     * bucket, since its reach is what placed it in buckets. Cells are written only with 1, so the
     * row must start at 0 (the coast pipeline's grid does).
     */
    static #fillRow(row, { network, radiusPx, buckets, inCavern }) {
        const { ownership, offset, width, worldY, u0, cellsPerPixel } = row;
        const r = Math.floor(worldY / buckets.size);
        if (r < 0 || r >= buckets.rows) return;
        const tried = new Set();
        for (let c = 0; c < buckets.columns; c++) {
            for (const k of buckets.lists[r * buckets.columns + c]) {
                if (tried.has(k)) continue;
                tried.add(k);
                const node = network.nodes[k];
                const reach = REALM.REACH_RADII * radiusPx[k];
                if (Math.abs(worldY - node.y) > reach) continue;
                const x0 = Math.max(0, Math.ceil((node.x - reach - u0) * cellsPerPixel));
                const x1 = Math.min(width - 1, Math.floor((node.x + reach - u0) * cellsPerPixel));
                for (let x = x0; x <= x1; x++) {
                    const worldX = u0 + x / cellsPerPixel;
                    if (ownership[offset + x] === 0 && buckets.at(worldX, worldY) && inCavern(k, worldX, worldY)) ownership[offset + x] = 1;
                }
            }
        }
    }

    /**
     * The cavern under each pixel of a frame (its index, or -1 for rock).
     * @param {object} network
     * @param {object} frame - Frame.of.
     * @returns {Int32Array}
     */
    static mask(network, frame) {
        const sampler = Realm.sampler(network, frame.zoom);
        const mask = new Int32Array(frame.width * frame.height);
        for (let y = 0; y < frame.height; y++) {
            for (let x = 0; x < frame.width; x++) {
                const root = Frame.toRoot(frame, x + 0.5, y + 0.5);
                mask[y * frame.width + x] = sampler.nodeAt(root.x, root.y);
            }
        }
        return mask;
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
