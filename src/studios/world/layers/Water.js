import { Caverns } from "./Caverns.js";
import { Noise } from "./Noise.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

/**
 * An Underground map's water by height, not by the surface (Sub B2b1b, from P-layers Y7; Ken,
 * 2026-12-05). A band 8 km down floods as it would 0.5 km down only where its own water says so.
 *
 * Each cavern keeps three depths in its band, in metres below the datum, and two draws of its own:
 *
 *     { floorM, ceilingM, mouthM, pool, fill }
 *
 * - **floorM,** its lowest point: from a smooth noise field over the band, a few cavern spacings
 *   across and keyed by the band's top, so neighbouring caverns lie at like depths, the band has
 *   basins and ridges, and each band has its own.
 * - **ceilingM,** from its size: HEIGHT_RATIO of its radius, at least MIN_HEIGHT_M, at most
 *   MAX_HEIGHT_SHARE of the band (in a band too thin for both, the band's share wins).
 * - **mouthM,** its lowest mouth (where its lowest tunnel leaves), keyed between floor and ceiling.
 * - **pool** and **fill,** its own draws: whether it pools, and how full.
 *
 * Every one is keyed by the cavern's heart and the map's caverns' seed, so the same records always
 * get the same heights, and a record made before them (by B2b1) is given them on reading (fit).
 *
 * Two waters, from the Terrain card's **Water level** and **Lakes** (applied at once), unless the
 * reader chose a cavern's water in its inspector (its record's `water`: dry, a dark lake of its own,
 * or drowned; Sub B2b2):
 * - **The band's water:** one level a band, Water level 0 at the band's bottom and 1 at its top. A
 *   cavern whose lowest mouth lies below it is open to it and fills to it: it lies in the
 *   **underground sea**, with a shore where its floor rises above the level, or is **drowned**
 *   where the level is over its ceiling. A tunnel floods where both its ends' mouths lie under it.
 * - **Each cavern's own pool:** a cavern above the band's water pools once its wetness (half its
 *   own draw, half the seepage above it) passes 1 − Lakes, and the further it passes the fuller
 *   its pool, so raising Lakes both adds pools and fills them. A pool stays below its lowest mouth
 *   (water higher would drain down the tunnel), so a pool never floods a tunnel.
 *
 * **The floor's relief per pixel** needs no terrain model: a bowl rising from the cavern's lowest
 * point to its wall (the distance to the wall the floor already has), tilted each cavern its own
 * way and pocked by low-frequency noise keyed in the root world. Water lies wherever the relief is
 * below the water that applies, so pools sit off-centre and shorelines wander.
 *
 * Pure and deterministic. Every number here shapes saved maps' water, so it is fixed; the draws'
 * purposes are never reused.
 */
export const WATER = Object.freeze({
    /** The floor field's first noise cell, in cavern spacings, and its octaves. */
    FLOOR_CELL_SPACINGS: 4,
    FLOOR_OCTAVES: 3,
    /** How hard the floor field is pushed to the band's top and bottom (1 keeps fbm's spread). */
    FLOOR_CONTRAST: 1.4,
    /** A cavern's height as a share of its radius, at least MIN_HEIGHT_M, at most MAX_HEIGHT_SHARE of the band (Ken, 2026-12-05). */
    HEIGHT_RATIO: 0.12,
    MIN_HEIGHT_M: 100,
    MAX_HEIGHT_SHARE: 0.4,
    /** A cavern's lowest mouth above its floor, as a share of its height: at least MOUTH_MIN, at most MOUTH_MIN + MOUTH_RANGE. */
    MOUTH_MIN: 0.15,
    MOUTH_RANGE: 0.55,
    /** A pool rises at most this share of the way from its floor to its lowest mouth. */
    POOL_MAX: 0.9,
    /** How far a cavern's wetness must pass Lakes' threshold for its pool to be full. */
    POOL_RAMP: 0.4,
    /** How much a pool's own draw varies its fullness (0 none: the wetness alone). */
    POOL_SPREAD: 0.5,
    /** How much whether a cavern pools leans on its seepage (Ken, 2026-12-05: half), against its own draw. */
    SEEPAGE_WEIGHT: 0.5,
    /** The seepage of a cavern that keeps none (a dark water cavern made before B2b1b). */
    UNKNOWN_SEEPAGE: 0.5,
    /** The floor's relief: the bowl's power (above 1, flatter in the middle), the noise's share, its cell in radii and its octaves. */
    BOWL_POWER: 1.5,
    RELIEF_NOISE: 0.45,
    RELIEF_CELL_RADII: 0.7,
    RELIEF_OCTAVES: 2,
    /** How far the floor tilts across the cavern (a share of its height over one radius), each its own way. */
    TILT: 0.35,
    /** A pixel of dry floor this close to water (in pixels) is its shore (Water.mask's). */
    SHORE_PX: 1.5,
    /** Heights are kept to whole metres, draws to hundredths. */
    DRAW_STEPS: 100,
    /** A heart is keyed to this many steps a root pixel (Caverns' quantum). */
    HEART_STEPS: 16,
});

/** Map setup's water settings: their defaults (Ken, 2026-12-05) and ranges. */
export const WATER_DEFAULTS = Object.freeze({ waterLevel: 0.2, lakes: 0.5 });

/** The draws' purposes, each named so no two share a stream. */
const DRAW = Object.freeze({ FLOOR: 71, MOUTH: 72, POOL: 73, RELIEF: 74, FILL: 75, TILT: 76 });
const M_PER_KM = 1000;

/** What a pixel holds in the water mask. */
export const HOLDS = Object.freeze({ ROCK: 0, FLOOR: 1, SHORE: 2, POOL: 3, SEA: 4, DROWNED: 5 });

/** The water a reader may choose for a cavern (its record's `water`; none: from Water level and Lakes). */
export const WATER_CHOICES = Object.freeze(["dry", "lake", "drowned"]);

/** A cavern's kinds by its water: dry, with a dark lake, in the underground sea, drowned. */
export const WATER_KINDS = Object.freeze(["cavern", "lake", "sea", "drowned"]);

/** A record's height fields. */
const HEIGHT_FIELDS = Object.freeze(["floorM", "ceilingM", "mouthM", "pool", "fill"]);

export class Water {
    /**
     * Each record's heights in its band (see the class comment), keyed by its heart.
     * @param {object} record - A cavern record (see Caverns).
     * @param {object} network - What the records were made with: its band, kmPerPx, spacingPx and seed.
     * @returns {{floorM: number, ceilingM: number, mouthM: number, pool: number, fill: number}}
     */
    static heightsOf(record, { band, kmPerPx, spacingPx, seed }) {
        const topM = band.top * M_PER_KM;
        const thickM = (band.bottom - band.top) * M_PER_KM;
        const [hx, hy] = Caverns.heartOf(record);
        const radiusM = Caverns.radiusOf(record) * kmPerPx * M_PER_KM;
        const heightM = Math.min(WATER.MAX_HEIGHT_SHARE * thickM, Math.max(WATER.MIN_HEIGHT_M, WATER.HEIGHT_RATIO * radiusM));
        // Each band its own basins: the field keyed by the band's top too
        const cell = WATER.FLOOR_CELL_SPACINGS * spacingPx;
        const field = Math.min(1, Math.max(0, 0.5 + WATER.FLOOR_CONTRAST * Noise.fbm(hx, hy, cell, WATER.FLOOR_OCTAVES, Noise.hashInts(seed, DRAW.FLOOR, Math.round(band.top * M_PER_KM)))));
        const floorM = topM + heightM + (thickM - heightM) * field;
        const [kx, ky] = [Math.round(hx * WATER.HEART_STEPS), Math.round(hy * WATER.HEART_STEPS)];
        const mouthShare = WATER.MOUTH_MIN + WATER.MOUTH_RANGE * Noise.hash01(kx, ky, seed, DRAW.MOUTH);
        const step = (value) => Math.round(value * WATER.DRAW_STEPS) / WATER.DRAW_STEPS;
        return {
            floorM: Math.round(floorM),
            ceilingM: Math.round(floorM - heightM),
            mouthM: Math.round(floorM - heightM * mouthShare),
            pool: step(Noise.hash01(kx, ky, seed, DRAW.POOL)),
            fill: step(Noise.hash01(kx, ky, seed, DRAW.FILL)),
        };
    }

    /**
     * Whether a record's heights can be read in a band: each finite, ceiling above mouth above
     * floor, all within the band; its draws 0 to 1.
     * @param {object} record
     * @param {{top: number, bottom: number}} band
     * @returns {boolean}
     */
    static hasHeights(record, band) {
        const { floorM, ceilingM, mouthM, pool, fill } = record ?? {};
        if (![floorM, ceilingM, mouthM, pool, fill].every(Number.isFinite)) return false;
        const topM = band.top * M_PER_KM;
        const bottomM = band.bottom * M_PER_KM;
        return topM <= ceilingM && ceilingM < mouthM && mouthM < floorM && floorM <= bottomM && pool >= 0 && pool <= 1 && fill >= 0 && fill <= 1;
    }

    /**
     * The records with heights: each with its own kept where they can be read in the band, others
     * (a record made before B2b1b, or kept by a remake that moved the band) given them. A record
     * that keeps its own is returned as it is.
     * @param {object[]} records
     * @param {object} network - What they were made with (see heightsOf).
     * @returns {object[]}
     */
    static fit(records, network) {
        return records.map((record) => (Water.hasHeights(record, network.band) ? record : { ...record, ...Water.heightsOf(record, network) }));
    }

    /**
     * A record's height fields only (as a file writes them).
     * @param {object} record
     * @returns {object}
     */
    static fieldsOf(record) {
        return Object.fromEntries(HEIGHT_FIELDS.map((field) => [field, record[field]]));
    }

    /**
     * The band's water level as a depth (m below the datum): the band's bottom at 0, its top at 1.
     * @param {{top: number, bottom: number}} band
     * @param {number} level
     * @returns {number}
     */
    static levelM(band, level) {
        return (band.bottom - (band.bottom - band.top) * level) * M_PER_KM;
    }

    /**
     * Each cavern's water: its kind (WATER_KINDS), where its water comes from (`band`, `pool` or
     * null), and how high it stands as a share of the cavern's height (0 dry, 1 or more drowned).
     * @param {object[]} records - With heights (see fit).
     * @param {{band: object, waterLevel: number, lakes: number}} settings
     * @returns {Array<{kind: string, source: string|null, share: number}>}
     */
    static waters(records, { band, waterLevel, lakes }) {
        const levelM = Water.levelM(band, waterLevel);
        return records.map((record) => {
            const heightM = record.floorM - record.ceilingM;
            // The reader's own choice in the cavern's inspector (Sub B2b2) wins over its heights
            if (record.water === "dry") return { kind: "cavern", source: null, share: 0 };
            if (record.water === "drowned") return { kind: "drowned", source: "band", share: 1 };
            if (record.water === "lake") return { kind: "lake", source: "pool", share: (WATER.POOL_MAX * (1 - WATER.POOL_SPREAD + WATER.POOL_SPREAD * record.fill) * (record.floorM - record.mouthM)) / heightM };
            // Open to the band's water: its lowest mouth below the level
            if (record.mouthM > levelM) {
                const share = (record.floorM - levelM) / heightM;
                return { kind: share >= 1 ? "drowned" : "sea", source: "band", share };
            }
            // Its own pool, below its lowest mouth: once its wetness passes 1 − Lakes, the fuller the further it passes
            const seepage = Number.isFinite(record.moisture) ? record.moisture : WATER.UNKNOWN_SEEPAGE;
            const wetness = (1 - WATER.SEEPAGE_WEIGHT) * record.pool + WATER.SEEPAGE_WEIGHT * seepage;
            const excess = wetness - (1 - lakes);
            if (lakes <= 0 || excess <= 0) return { kind: "cavern", source: null, share: 0 };
            const fullness = Math.min(1, excess / WATER.POOL_RAMP) * (1 - WATER.POOL_SPREAD + WATER.POOL_SPREAD * record.fill);
            const poolM = WATER.POOL_MAX * fullness * (record.floorM - record.mouthM);
            return { kind: "lake", source: "pool", share: poolM / heightM };
        });
    }

    /**
     * Whether each tunnel floods: both its ends' lowest mouths under the band's water. A tunnel
     * names its caverns by index (a pair: `a`, `b`) or by id (a route's generated `from` and `to`).
     * @param {object[]} tunnels
     * @param {object[]} records - With heights.
     * @param {{band: object, waterLevel: number}} settings
     * @returns {boolean[]}
     */
    static floodedTunnels(tunnels, records, { band, waterLevel }) {
        const levelM = Water.levelM(band, waterLevel);
        const byId = new Map(records.map((record) => [record.id, record]));
        return tunnels.map((tunnel) => {
            const a = tunnel.a !== undefined ? records[tunnel.a] : byId.get(tunnel.generated?.from);
            const b = tunnel.b !== undefined ? records[tunnel.b] : byId.get(tunnel.generated?.to);
            return !!a && !!b && a.mouthM > levelM && b.mouthM > levelM;
        });
    }

    /** A cavern's tilt: its heart, and the way its floor falls (a unit vector). */
    static tiltOf(record, seed) {
        const [hx, hy] = Caverns.heartOf(record);
        const angle = 2 * Math.PI * Noise.hash01(Math.round(hx * WATER.HEART_STEPS), Math.round(hy * WATER.HEART_STEPS), seed, DRAW.TILT);
        return { hx, hy, dx: ExactMath.cos(angle), dy: ExactMath.sin(angle) };
    }

    /**
     * The floor's height at a point, as a share of its cavern's height (0 its lowest, about 1 at
     * its wall): a bowl from the distance to the wall, pocked by noise keyed in the root world
     * (the tilt is added by wet).
     * @param {number} rootX
     * @param {number} rootY
     * @param {number} inward - The distance to the wall as a share of the cavern's deepest (0 at the wall, 1 at its middle).
     * @param {number} radiusPx - The cavern's radius in root-world pixels (the noise's scale).
     * @param {number} seed
     * @returns {number}
     */
    static relief(rootX, rootY, inward, radiusPx, seed) {
        const bowl = ExactMath.pow(1 - Math.min(1, inward), WATER.BOWL_POWER);
        const noise = 0.5 + Noise.fbm(rootX, rootY, WATER.RELIEF_CELL_RADII * radiusPx, WATER.RELIEF_OCTAVES, seed + DRAW.RELIEF);
        return (1 - WATER.RELIEF_NOISE) * bowl + WATER.RELIEF_NOISE * noise;
    }

    /**
     * Where the water lies over a frame: what each pixel holds (HOLDS: rock, floor, pool, sea or
     * drowned; no shore), from the cavern mask, each cavern's water and the floor's relief.
     * @param {Int32Array} mask - The cavern under each pixel (its index in `records`, -1 rock).
     * @param {object[]} records
     * @param {object[]} waters - Water.waters.
     * @param {{width: number, height: number, originX: number, originY: number, zoom: number}} frame
     * @param {number} seed - The map's caverns' seed.
     * @param {{wall?: ArrayLike<number>, step?: number}} [options] - Each pixel's distance to its
     *   cavern's wall in `step`s a pixel (the floor's own); made here when not given.
     * @returns {Uint8Array}
     */
    static wet(mask, records, waters, frame, seed, { wall = null, step = 1 } = {}) {
        const { width, height } = frame;
        const count = width * height;
        const toWall = wall ?? chamfer(width, height, (pixel) => mask[pixel] >= 0);
        // Each cavern's deepest pixel from its wall: the bowl's scale
        const depth = new Float32Array(records.length);
        for (let pixel = 0; pixel < count; pixel++) {
            const index = mask[pixel];
            if (index >= 0 && toWall[pixel] > depth[index]) depth[index] = toWall[pixel];
        }
        const holds = new Uint8Array(count);
        const radii = new Float32Array(records.length);
        const tilts = new Array(records.length);
        for (let pixel = 0; pixel < count; pixel++) {
            const index = mask[pixel];
            if (index < 0) continue;
            const water = waters[index];
            if (water.kind === "drowned") {
                holds[pixel] = HOLDS.DROWNED;
                continue;
            }
            if (!(water.share > 0)) {
                holds[pixel] = HOLDS.FLOOR;
                continue;
            }
            if (!tilts[index]) {
                radii[index] = Math.max(1 / frame.zoom, Caverns.radiusOf(records[index]));
                tilts[index] = Water.tiltOf(records[index], seed);
            }
            const x = pixel % width;
            const y = (pixel - x) / width;
            const rootX = frame.originX + (x + 0.5) / frame.zoom;
            const rootY = frame.originY + (y + 0.5) / frame.zoom;
            const tilt = tilts[index];
            const across = ((rootX - tilt.hx) * tilt.dx + (rootY - tilt.hy) * tilt.dy) / radii[index];
            const inward = toWall[pixel] / Math.max(step, depth[index]);
            const relief = Water.relief(rootX, rootY, inward, radii[index], seed) + WATER.TILT * across;
            holds[pixel] = relief < water.share ? (water.source === "band" ? HOLDS.SEA : HOLDS.POOL) : HOLDS.FLOOR;
        }
        return holds;
    }

    /**
     * The water mask over a frame (wet, with the dry floor within SHORE_PX of water its shore).
     * @param {Int32Array} mask
     * @param {object[]} records
     * @param {object[]} waters
     * @param {object} frame
     * @param {number} seed
     * @returns {Uint8Array}
     */
    static mask(mask, records, waters, frame, seed) {
        const holds = Water.wet(mask, records, waters, frame, seed);
        const near = chamfer(frame.width, frame.height, (pixel) => Water.isWater(holds[pixel]), false);
        for (let pixel = 0; pixel < holds.length; pixel++) if (holds[pixel] === HOLDS.FLOOR && near[pixel] <= WATER.SHORE_PX) holds[pixel] = HOLDS.SHORE;
        return holds;
    }

    /** Whether a pixel's hold is water. */
    static isWater(value) {
        return value === HOLDS.POOL || value === HOLDS.SEA || value === HOLDS.DROWNED;
    }
}

/**
 * A two-pass chamfer distance (in pixels, 1 and √2 steps) from every pixel to the nearest pixel
 * outside (where `inside` is false). The frame's edge counts as outside unless `edgeOutside` is false.
 */
function chamfer(width, height, inside, edgeOutside = true) {
    const edge = edgeOutside ? 1 : Infinity;
    const d = new Float32Array(width * height);
    for (let k = 0; k < d.length; k++) d[k] = inside(k) ? Infinity : 0;
    const diag = Math.SQRT2;
    const pass = (y, x, k, dx, dy) => {
        let best = d[k];
        best = Math.min(best, x + dx >= 0 && x + dx < width ? d[k + dx] + 1 : edge);
        const row = y + dy;
        if (row >= 0 && row < height) {
            best = Math.min(best, d[k + dy * width] + 1);
            if (x > 0) best = Math.min(best, d[k + dy * width - 1] + diag);
            if (x < width - 1) best = Math.min(best, d[k + dy * width + 1] + diag);
        } else best = Math.min(best, edge);
        d[k] = best;
    };
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (d[y * width + x] !== 0) pass(y, x, y * width + x, -1, -1);
    for (let y = height - 1; y >= 0; y--) for (let x = width - 1; x >= 0; x--) if (d[y * width + x] !== 0) pass(y, x, y * width + x, 1, 1);
    return d;
}
