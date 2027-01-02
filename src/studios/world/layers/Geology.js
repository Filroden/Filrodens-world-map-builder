import { Digest, FLAG } from "./Digest.js";
import { Frame } from "./Frame.js";
import { Noise } from "./Noise.js";
import { Plates } from "./Plates.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

/**
 * The Geology map: what rock lies under each pixel, and the deposits in it (ore, stone, gems,
 * salt), made from the surface's digest.
 *
 * **Rock classes**, worked out per digest sample from what every map has (height, the relief
 * round a sample, moisture, rivers and the sea) and sharpened by the drawn faults and, on maps
 * drawn with plates, the plate boundaries (Plates):
 * - **granite:** the cores of high ranges, where the ground stands well above the land round it;
 * - **metamorphic:** the flanks of ranges and old worn uplands;
 * - **volcanic:** along rift, subduction and hotspot faults, and the arcs of high coastal ranges;
 * - **limestone:** wet hill country and uplands, in patches (karst: caves and cave mouths);
 * - **alluvium:** low, flat ground along rivers;
 * - **sedimentary:** the plains and basins between.
 * Edges between classes wander by noise keyed to root-world position, so a regional world reads
 * the same rock as its parent, in finer detail.
 *
 * **Deposits** stand at jittered-grid sites a set spacing apart in km, hashed by their grid cell in
 * the root world (so their ids, `d<i>_<j>`, are stable through a refresh), kept with a chance set
 * by the rock (mountains richest), each with a kind drawn by the rock's weights (salt only where
 * dry) and a richness from 0 to 1.
 *
 * **Custom rock types** (see GeologyTypes) are painted only: the raster holds a custom type's id
 * (16 to 255) where it is painted, and the class it behaves like is read through `behaves`, a
 * table from raster code to class (the built-in classes alone when none is given). A deposit on it
 * is the class's, its `rock` the custom type's key ("c17").
 *
 * What a user does to the map (painted rock, hand-placed deposits, and generated ones changed or
 * removed) is saved; everything else is made again from the digest, so a refresh never changes a
 * user's edits.
 *
 * Pure: the digest, the frame and the seed in; typed arrays and plain records out. Changing a
 * constant here changes every Geology map the next time it is made.
 */

export const GEOLOGY_VERSION = 1;
export const CLASSES = Object.freeze(["water", "sedimentary", "limestone", "metamorphic", "granite", "volcanic", "alluvium"]);
export const ROCK = Object.freeze(Object.fromEntries(CLASSES.map((name, k) => [name, k])));
export const KINDS = Object.freeze(["ore", "stone", "gems", "salt"]);

export const GEOLOGY = Object.freeze({
    /** Heights in metres above the world's datum. */
    GRANITE_M: 2600,
    METAMORPHIC_M: 2000,
    /** How much the granite and metamorphic heights move with the class mix noise. */
    HEIGHT_MIX_M: 400,
    /** Ground standing this far above the land round it (within UPLIFT_KM) is a range's core. */
    UPLIFT_KM: 40,
    CORE_UPLIFT_M: 150,
    /** Ground standing this far above its surroundings (and above FLANK_M) is a range's flank. */
    FLANK_UPLIFT_M: 200,
    FLANK_M: 900,
    /** A range fault's core is granite only above this height. */
    RANGE_CORE_M: 1200,
    /** Relief over RELIEF_KM (highest less lowest, in km, so every scale reads it alike) that marks broken, hard country. */
    RUGGED_M: 300,
    RELIEF_KM: 12,
    /** Alluvium: this close to a river, this low and this flat. */
    ALLUVIUM_KM: 15,
    ALLUVIUM_M: 500,
    ALLUVIUM_RELIEF_M: 150,
    /** Limestone patches: wetter than this, where the patch noise passes LIMESTONE_NOISE, below LIMESTONE_TOP_M, in hill country. */
    LIMESTONE_MOISTURE: 0.35,
    LIMESTONE_NOISE: 0.12,
    LIMESTONE_TOP_M: 2200,
    LIMESTONE_RELIEF_M: 80,
    LIMESTONE_UPLAND_M: 300,
    /** Volcanic arcs: high ground this close to the sea, where the arc noise passes ARC_NOISE. */
    ARC_KM: 100,
    ARC_M: 2500,
    ARC_NOISE: 0.18,
    /** Noise sizes in km: the wander of class edges, the class mix, the limestone patches. */
    WARP_KM: 25,
    MIX_KM: 60,
    PATCH_KM: 35,
    /** How far class edges wander, as a share of WARP_KM. */
    WARP_SHARE: 0.6,
    /** Deposits: candidate sites this many km apart; kept by the rock; salt only below this moisture. */
    DEPOSIT_SPACING_KM: 45,
    KEEP: Object.freeze([0, 0.3, 0.5, 0.7, 0.8, 0.7, 0.3]),
    SALT_MOISTURE: 0.3,
    /** Below this slope (degrees) a coast counts as a dry flat where salt can lie. */
    SALT_FLAT_DEG: 1,
    /** Kind weights by class: ore, stone, gems, salt (salt only where dry). */
    WEIGHTS: Object.freeze([
        [0, 0, 0, 0],
        [0.15, 0.45, 0.05, 0.35],
        [0.15, 0.7, 0.05, 0.1],
        [0.35, 0.3, 0.35, 0],
        [0.45, 0.3, 0.25, 0],
        [0.4, 0.3, 0.3, 0],
        [0.5, 0.35, 0.1, 0.05],
    ]),
    /** Richness: long-tailed around RICHNESS_MEDIAN, raised in the mountains (full at MOUNTAIN_M). */
    RICHNESS_MEDIAN: 0.3,
    RICHNESS_SPREAD: 0.6,
    RICHNESS_MIN: 0.05,
    MOUNTAIN_M: 3000,
    MOUNTAIN_BASE: 0.7,
    MOUNTAIN_GAIN: 0.8,
});

/** The fault types that make volcanic rock, and those that raise ranges. */
const VOLCANIC_FAULTS = new Set(["rift", "subduction", "hotspot"]);
const RANGE_FAULTS = new Set(["range", "mountain", "convergent"]);
/** A fault saved without a thickness is this thick (map pixels). */
const DEFAULT_FAULT_THICKNESS = 60;
/** Where a band's values start: far beyond any band. */
const FAR = 1e9;
/** The class noise's octaves and seed offsets. */
const CLASS_OCTAVES = 3;
const MIX_SEED = 11;
const PATCH_SEED = 12;
const WARP_SEED_X = 21;
const WARP_SEED_Y = 22;
/** Deposits' hash streams: position (x, y), keep, kind, richness (two draws). */
const DEPOSIT_X = 31;
const DEPOSIT_Y = 32;
const DEPOSIT_KEEP = 33;
const DEPOSIT_KIND = 34;
const DEPOSIT_RICH_U = 35;
const DEPOSIT_RICH_V = 36;
/** A deposit's site lies within the middle of its grid cell: this margin, then JITTER of the cell. */
const SITE_MARGIN = 0.1;
const SITE_JITTER = 0.8;
/** The smallest hash value the richness's logarithm reads (a hash can be 0). */
const MIN_DRAW = 1e-9;
/** Deposit positions are saved to two decimal places of a pixel; richness to three. */
const POSITION_PLACES = 2;
const RICHNESS_PLACES = 3;
/** The index of salt among KINDS (and the WEIGHTS columns). */
const SALT = 3;
/** The rock raster's codes: one byte each. */
const CODES = 256;

/** The built-in classes' table (see the class comment's `behaves`): each class its own. */
const BUILT_IN = Uint8Array.from({ length: CODES }, (_, code) => (code < CLASSES.length ? code : 0));

/** A raster code's rock key: a built-in class's name, else a custom type's "c" and its id. */
function rockKey(code) {
    return code < CLASSES.length ? CLASSES[code] : `c${code}`;
}

/**
 * One row of the rock raster (see Geology.raster): each pixel's sample class, read at a position
 * wandered by root-world noise. Water stays water, and land never reads water from a wandered
 * neighbour. A plain function with its inputs held in locals, since it runs once per pixel and a
 * method call with object reads per pixel doubles its cost.
 */
function rasterRow(raster, { classes, columns, rows, block }, frame, seed, { cell, px, octaves }, y) {
    const { width, originX, originY, zoom } = frame;
    const row = Math.min(rows - 1, Math.floor(y / block)) * columns;
    const rootY = originY + (y + 0.5) / zoom;
    for (let x = 0; x < width; x++) {
        const pixel = y * width + x;
        const own = row + Math.min(columns - 1, Math.floor(x / block));
        if (!classes[own]) continue;
        const rootX = originX + (x + 0.5) / zoom;
        const wx = x + Noise.fbm(rootX, rootY, cell, octaves, seed + WARP_SEED_X) * px;
        const wy = y + Noise.fbm(rootX, rootY, cell, octaves, seed + WARP_SEED_Y) * px;
        const cx = Math.min(columns - 1, Math.max(0, Math.floor(wx / block)));
        const cy = Math.min(rows - 1, Math.max(0, Math.floor(wy / block)));
        raster[pixel] = classes[cy * columns + cx] || classes[own];
    }
}

export class Geology {
    /**
     * The faults that make rock, reduced to what the rock reads (type, points, thickness), in the
     * order drawn. Frozen in the digest, so a fault edited on the Surface map changes nothing here
     * until a refresh.
     * @param {object[]} faults - The Surface map's faults.
     * @returns {{type: string, points: {x: number, y: number}[], thickness: number|null}[]}
     */
    static faultsOf(faults) {
        return (faults ?? [])
            .filter((fault) => VOLCANIC_FAULTS.has(fault?.type) || RANGE_FAULTS.has(fault?.type))
            .map((fault) => ({ type: fault.type, points: (fault.points ?? []).map(({ x, y }) => ({ x, y })), thickness: Number.isFinite(fault.thickness) ? fault.thickness : null }));
    }

    /**
     * The seed a Geology map is made with: from its Surface map's seed. A regional world keeps its
     * parent's seed, so it reads the same rock as its parent.
     * @param {string} mapSeed
     * @returns {number}
     */
    static seedOf(mapSeed) {
        return Noise.seedOf(`${mapSeed}:geology`);
    }

    /**
     * Makes the Geology map from a digest: plate bands where the digest has plates, the classes,
     * the raster and the generated deposits.
     * @param {object} spec
     * @param {object} spec.digest - Unpacked (see Digest.unpack), with its faults and plates.
     * @param {object} spec.frame - The world's frame (see Frame.of).
     * @param {number} spec.seed - See seedOf.
     * @param {Uint8Array|null} [spec.paint] - The painted rock (see RockStrokes): per pixel, 0 for
     *     none or the code painted, which wins over the generated rock.
     * @param {Uint8Array} [spec.behaves] - From raster code to class (see the class comment).
     * @returns {{samples: object, generated: Uint8Array, raster: Uint8Array, deposits: object[], boundaries: object[]|null}}
     *     `generated` is the rock made from the surface; `raster` the rock shown, the paint over it.
     */
    static make({ digest, frame, seed, paint = null, behaves = BUILT_IN }) {
        const bands = digest.plates ? Plates.bands({ model: digest.plates, digest, frame, seed }) : null;
        const samples = Geology.classify({ digest, frame, faults: digest.faults ?? [], plates: bands, seed });
        const generated = Geology.raster(samples, frame, seed);
        const raster = paint ? Geology.painted(generated, paint, behaves) : generated;
        return { samples, generated, raster, deposits: Geology.deposits({ raster, digest, frame, seed, behaves }), boundaries: bands?.boundaries ?? null };
    }

    /**
     * The rock shown (a new array): water wherever the generated rock is water (rock is never
     * painted over water), else the paint wherever there is some of a type the world has, and the
     * generated rock elsewhere (a custom type deleted since shows the rock beneath again).
     * @param {Uint8Array} generated
     * @param {Uint8Array} paint - 0 for none, else the code painted.
     * @param {Uint8Array} [behaves] - From raster code to class: a code it gives none is not shown.
     * @returns {Uint8Array}
     */
    static painted(generated, paint, behaves = BUILT_IN) {
        const raster = new Uint8Array(generated.length);
        for (let pixel = 0; pixel < raster.length; pixel++) {
            const rock = generated[pixel];
            const code = paint[pixel];
            raster[pixel] = rock === ROCK.water || !behaves[code] ? rock : code;
        }
        return raster;
    }

    /**
     * The rock class of every digest sample (0 for water).
     * @param {object} spec
     * @param {object} spec.digest
     * @param {object} spec.frame
     * @param {object[]} [spec.faults] - Faults that make rock, in map pixels.
     * @param {{volcanic: Float32Array, range: Float32Array, shear: Float32Array}|null} [spec.plates] - Plate bands.
     * @param {number} spec.seed
     * @returns {{classes: Uint8Array, columns: number, rows: number, block: number}}
     */
    static classify({ digest, frame, faults = [], plates = null, seed }) {
        const { columns, rows, block } = digest;
        const kmPerSample = block * frame.kmPerPx;
        const count = columns * rows;
        const fields = Geology.#sampleFields(digest, faults, plates, kmPerSample);
        const classes = new Uint8Array(count);
        const rootKm = frame.kmPerPx * frame.zoom;
        for (let s = 0; s < count; s++) {
            if (!(digest.flags[s] & FLAG.LAND)) continue;
            const root = Frame.toRoot(frame, ((s % columns) + 0.5) * block, (Math.floor(s / columns) + 0.5) * block);
            const mix = Noise.fbm(root.x, root.y, GEOLOGY.MIX_KM / rootKm, CLASS_OCTAVES, seed + MIX_SEED);
            const patch = Noise.fbm(root.x, root.y, GEOLOGY.PATCH_KM / rootKm, CLASS_OCTAVES, seed + PATCH_SEED);
            classes[s] = Geology.#rockOf(digest, fields, s, mix, patch);
        }
        return { classes, columns, rows, block };
    }

    /**
     * The rock made from the surface under every pixel of the frame: its sample's class, read at a
     * position wandered by noise in root-world coordinates so edges are natural rather than blocks.
     * @param {ReturnType<typeof Geology.classify>} samples
     * @param {object} frame
     * @param {number} seed
     * @returns {Uint8Array}
     */
    static raster(samples, frame, seed) {
        const raster = new Uint8Array(frame.width * frame.height);
        const rootKm = frame.kmPerPx * frame.zoom;
        const warp = {
            cell: GEOLOGY.WARP_KM / rootKm,
            px: (GEOLOGY.WARP_KM * GEOLOGY.WARP_SHARE) / frame.kmPerPx,
            // A regional world takes finer octaves, so its edges carry the detail its zoom shows
            octaves: CLASS_OCTAVES + Math.round(ExactMath.log2(Math.max(1, frame.zoom))),
        };
        for (let y = 0; y < frame.height; y++) rasterRow(raster, samples, frame, seed, warp, y);
        return raster;
    }

    /**
     * The generated deposits: jittered-grid sites over the root world, kept and given a kind and
     * richness by the rock under them (read from the raster, so painted rock counts) and the digest.
     * @param {object} spec
     * @param {Uint8Array} spec.raster
     * @param {object} spec.digest
     * @param {object} spec.frame
     * @param {number} spec.seed
     * @param {number} [spec.spacingKm]
     * @param {Uint8Array} [spec.behaves] - From raster code to class (see the class comment).
     * @returns {{id: string, x: number, y: number, kind: string, rock: string, richness: number, made: string}[]}
     */
    static deposits({ raster, digest, frame, seed, spacingKm = GEOLOGY.DEPOSIT_SPACING_KM, behaves = BUILT_IN }) {
        const spacing = spacingKm / (frame.kmPerPx * frame.zoom);
        const i0 = Math.floor(frame.originX / spacing);
        const j0 = Math.floor(frame.originY / spacing);
        const i1 = Math.ceil((frame.originX + frame.width / frame.zoom) / spacing);
        const j1 = Math.ceil((frame.originY + frame.height / frame.zoom) / spacing);
        const deposits = [];
        for (let j = j0; j < j1; j++) {
            for (let i = i0; i < i1; i++) {
                const deposit = Geology.#depositAt({ raster, digest, frame, seed, spacing, behaves }, i, j);
                if (deposit) deposits.push(deposit);
            }
        }
        return deposits;
    }

    /**
     * The deposits a map has: the generated ones less those the user removed, each with what the
     * user gave it (a name, a visibility, a description), and every hand-placed one as the user left
     * it, but for one of a type the world no longer has (a custom type deleted since).
     * @param {object[]} generated
     * @param {{hand?: object[], removed?: string[], edits?: Object<string, object>}} [userEdits]
     * @param {(kind: string) => boolean} [isKind] - Whether the world has a deposit type; the built-in kinds when not given.
     * @returns {object[]}
     */
    static mergeDeposits(generated, { hand = [], removed = [], edits = {} } = {}, isKind = (kind) => KINDS.includes(kind)) {
        const gone = new Set(removed);
        const kept = generated.filter((d) => !gone.has(d.id)).map((d) => (edits[d.id] ? { ...d, ...edits[d.id] } : d));
        return [...kept, ...hand.filter((d) => isKind(d.kind)).map((d) => ({ ...d, made: "hand" }))];
    }

    /**
     * The shares of each rock type over land (percent, one decimal place), and the deposits by
     * type: what Map setup lists and the Geology map's journal page shows. Every built-in class and
     * kind is there (0 when none), and a custom one by its key where the map has some.
     * @param {Uint8Array} raster
     * @param {object[]} deposits
     * @returns {{shares: Object<string, number>, kinds: Object<string, number>, deposits: number}}
     */
    static summary(raster, deposits) {
        const counts = new Array(CODES).fill(0);
        for (const rock of raster) counts[rock]++;
        const land = raster.length - counts[ROCK.water];
        const share = (count) => (land ? +((count / land) * 100).toFixed(1) : 0);
        const shares = Object.fromEntries(CLASSES.slice(1).map((name, k) => [name, share(counts[k + 1])]));
        for (let code = CLASSES.length; code < CODES; code++) if (counts[code]) shares[rockKey(code)] = share(counts[code]);
        const kinds = Object.fromEntries(KINDS.map((kind) => [kind, 0]));
        for (const deposit of deposits) kinds[deposit.kind] = (kinds[deposit.kind] ?? 0) + 1;
        return { shares, kinds, deposits: deposits.length };
    }

    /** The per-sample fields the classes read: the land round each sample, distances, bands and relief. */
    static #sampleFields(digest, faults, plates, kmPerSample) {
        const { columns, rows, meanM, flags } = digest;
        const volcanic = Geology.#faultDistance(faults.filter((f) => VOLCANIC_FAULTS.has(f.type)), digest);
        const range = Geology.#faultDistance(faults.filter((f) => RANGE_FAULTS.has(f.type)), digest);
        // Plate boundaries count as faults the terrain drew itself
        if (plates) {
            for (let s = 0; s < volcanic.length; s++) {
                volcanic[s] = Math.min(volcanic[s], plates.volcanic[s]);
                range[s] = Math.min(range[s], plates.range[s]);
            }
        }
        return {
            // The land round each sample, by a box over UPLIFT_KM (sea counted at sea level)
            around: Geology.#boxMean(Float32Array.from(meanM, (m) => Math.max(0, m)), columns, rows, Math.max(1, Math.round(GEOLOGY.UPLIFT_KM / kmPerSample))),
            riverKm: Geology.#distanceTo((s) => !!(flags[s] & FLAG.RIVER), columns, rows, kmPerSample),
            seaKm: Geology.#distanceTo((s) => !!(flags[s] & FLAG.SEA_MOST), columns, rows, kmPerSample),
            relief: Geology.#rangeOver(meanM, columns, rows, Math.max(1, Math.round(GEOLOGY.RELIEF_KM / 2 / kmPerSample))),
            volcanic,
            range,
            shear: plates ? plates.shear : null,
        };
    }

    /** One land sample's rock, from its fields and its noise. */
    static #rockOf(digest, fields, s, mix, patch) {
        const height = digest.meanM[s];
        const relief = fields.relief[s];
        let rock = Geology.#hardRockOf(fields, s, height, relief, mix, patch);
        if (rock === null) {
            const alluvial = fields.riverKm[s] < GEOLOGY.ALLUVIUM_KM && height < GEOLOGY.ALLUVIUM_M && relief < GEOLOGY.ALLUVIUM_RELIEF_M;
            rock = alluvial ? ROCK.alluvium : ROCK.sedimentary;
        }
        // Karst: limestone in patches through wet hill country and the lower uplands
        if (Geology.#isKarst(rock, digest.moisture[s] / 255, patch, height, relief)) rock = ROCK.limestone;
        return rock;
    }

    /**
     * Volcanic, granite or metamorphic rock where a sample has it, in that order, or null. Within a
     * volcanic fault's band the rock is volcanic nearer its line, in a ragged edge by noise.
     */
    static #hardRockOf(fields, s, height, relief, mix, patch) {
        if (fields.volcanic[s] < 0.55 + 0.45 * patch) return ROCK.volcanic;
        if (height > GEOLOGY.ARC_M && fields.seaKm[s] < GEOLOGY.ARC_KM && mix > GEOLOGY.ARC_NOISE) return ROCK.volcanic;
        const uplift = height - fields.around[s];
        const core = height > GEOLOGY.GRANITE_M + GEOLOGY.HEIGHT_MIX_M * mix && uplift > GEOLOGY.CORE_UPLIFT_M;
        if (core || (fields.range[s] < 0.4 + 0.3 * mix && height > GEOLOGY.RANGE_CORE_M)) return ROCK.granite;
        const upland = height > GEOLOGY.METAMORPHIC_M + GEOLOGY.HEIGHT_MIX_M * mix;
        const flank = height > GEOLOGY.FLANK_M && (uplift > GEOLOGY.FLANK_UPLIFT_M || relief > GEOLOGY.RUGGED_M);
        const sheared = fields.range[s] < 0.8 + 0.2 * mix || (fields.shear && fields.shear[s] < 0.7 + 0.3 * mix);
        return upland || flank || sheared ? ROCK.metamorphic : null;
    }

    /** Whether sedimentary or metamorphic rock here is limestone instead. */
    static #isKarst(rock, moisture, patch, height, relief) {
        if (rock !== ROCK.sedimentary && rock !== ROCK.metamorphic) return false;
        if (moisture <= GEOLOGY.LIMESTONE_MOISTURE || patch <= GEOLOGY.LIMESTONE_NOISE || height >= GEOLOGY.LIMESTONE_TOP_M) return false;
        return relief > GEOLOGY.LIMESTONE_RELIEF_M || height > GEOLOGY.LIMESTONE_UPLAND_M;
    }

    /** The deposit at one grid cell of the root world, or null when the cell has none. */
    static #depositAt({ raster, digest, frame, seed, spacing, behaves }, i, j) {
        const rx = (i + SITE_MARGIN + SITE_JITTER * Noise.hash01(i, j, seed, DEPOSIT_X)) * spacing;
        const ry = (j + SITE_MARGIN + SITE_JITTER * Noise.hash01(i, j, seed, DEPOSIT_Y)) * spacing;
        // Kept to the hundredth of a pixel it is saved at, so the rock read here is the rock under it
        const x = +((rx - frame.originX) * frame.zoom).toFixed(POSITION_PLACES);
        const y = +((ry - frame.originY) * frame.zoom).toFixed(POSITION_PLACES);
        if (x < 0 || y < 0 || x >= frame.width || y >= frame.height) return null;
        const code = raster[Math.floor(y) * frame.width + Math.floor(x)];
        const rock = behaves[code];
        if (!rock || Noise.hash01(i, j, seed, DEPOSIT_KEEP) > GEOLOGY.KEEP[rock]) return null;
        const above = Digest.sample(digest, x, y);
        const kind = Geology.#kindOf(rock, above, Noise.hash01(i, j, seed, DEPOSIT_KIND));
        const richness = Geology.#richnessOf(above, Noise.hash01(i, j, seed, DEPOSIT_RICH_U), Noise.hash01(i, j, seed, DEPOSIT_RICH_V));
        return { id: `d${i}_${j}`, x, y, kind: KINDS[kind], rock: rockKey(code), richness: +richness.toFixed(RICHNESS_PLACES), made: "generated" };
    }

    /** A deposit's kind (an index into KINDS), drawn by the rock's weights; salt only where dry. */
    static #kindOf(rock, above, draw) {
        const weights = GEOLOGY.WEIGHTS[rock].slice();
        const dry = above.moisture < GEOLOGY.SALT_MOISTURE || (above.coast && above.slopeDeg < GEOLOGY.SALT_FLAT_DEG);
        if (!dry) weights[SALT] = 0;
        const total = weights.reduce((a, b) => a + b, 0);
        let pick = draw * total;
        let kind = 0;
        while (kind < SALT && (pick -= weights[kind]) > 0) kind++;
        return kind;
    }

    /** A deposit's richness: long-tailed (log-normal from two draws), richer in the mountains. */
    static #richnessOf(above, u, v) {
        const draw = Math.max(MIN_DRAW, u);
        const mountain = Math.min(1, Math.max(0, above.heightM) / GEOLOGY.MOUNTAIN_M);
        const tail = ExactMath.exp(GEOLOGY.RICHNESS_SPREAD * Math.sqrt(-2 * ExactMath.log(draw)) * ExactMath.cos(2 * Math.PI * v));
        return Math.min(1, Math.max(GEOLOGY.RICHNESS_MIN, GEOLOGY.RICHNESS_MEDIAN * tail * (GEOLOGY.MOUNTAIN_BASE + GEOLOGY.MOUNTAIN_GAIN * mountain)));
    }

    /** Highest less lowest over a square `radius` cells each way. */
    static #rangeOver(values, columns, rows, radius) {
        const out = new Float32Array(values.length);
        for (let y = 0; y < rows; y++) {
            for (let x = 0; x < columns; x++) out[y * columns + x] = Geology.#spreadAround(values, columns, rows, radius, x, y);
        }
        return out;
    }

    /** Highest less lowest in the square round one cell. */
    static #spreadAround(values, columns, rows, radius, x, y) {
        let hi = -Infinity;
        let lo = Infinity;
        const y0 = Math.max(0, y - radius);
        const y1 = Math.min(rows - 1, y + radius);
        const x0 = Math.max(0, x - radius);
        const x1 = Math.min(columns - 1, x + radius);
        for (let yy = y0; yy <= y1; yy++) {
            for (let xx = x0; xx <= x1; xx++) {
                const v = values[yy * columns + xx];
                if (v > hi) hi = v;
                if (v < lo) lo = v;
            }
        }
        return hi - lo;
    }

    /** A box mean over a grid, `radius` cells each way: two passes of a running sum. */
    static #boxMean(values, columns, rows, radius) {
        const horizontal = Geology.#boxPass(values, { lines: rows, length: columns, at: (line, k) => line * columns + k }, radius);
        return Geology.#boxPass(horizontal, { lines: columns, length: rows, at: (line, k) => k * columns + line }, radius);
    }

    /** One pass of the box mean along every line of a grid. */
    static #boxPass(source, { lines, length, at }, radius) {
        const out = new Float32Array(source.length);
        for (let line = 0; line < lines; line++) {
            let sum = 0;
            let n = 0;
            for (let k = -radius; k < length + radius; k++) {
                const add = k + radius;
                if (add >= 0 && add < length) {
                    sum += source[at(line, add)];
                    n++;
                }
                const drop = k - radius - 1;
                if (drop >= 0 && drop < length) {
                    sum -= source[at(line, drop)];
                    n--;
                }
                if (k >= 0 && k < length) out[at(line, k)] = sum / n;
            }
        }
        return out;
    }

    /** Distance in km from every sample to the nearest one where `is` holds: a two-pass chamfer. */
    static #distanceTo(is, columns, rows, kmPerSample) {
        const d = new Float32Array(columns * rows).fill(FAR);
        for (let s = 0; s < d.length; s++) if (is(s)) d[s] = 0;
        for (let y = 0; y < rows; y++) {
            for (let x = 0; x < columns; x++) Geology.#chamferForward(d, columns, x, y);
        }
        for (let y = rows - 1; y >= 0; y--) {
            for (let x = columns - 1; x >= 0; x--) Geology.#chamferBack(d, columns, rows, x, y);
        }
        return d.map((v) => (v >= FAR ? FAR : v * kmPerSample));
    }

    /** The chamfer's forward step at one cell: from the left and the row above. */
    static #chamferForward(d, columns, x, y) {
        const s = y * columns + x;
        if (x > 0) d[s] = Math.min(d[s], d[s - 1] + 1);
        if (y === 0) return;
        d[s] = Math.min(d[s], d[s - columns] + 1);
        if (x > 0) d[s] = Math.min(d[s], d[s - columns - 1] + Math.SQRT2);
        if (x < columns - 1) d[s] = Math.min(d[s], d[s - columns + 1] + Math.SQRT2);
    }

    /** The chamfer's backward step at one cell: from the right and the row below. */
    static #chamferBack(d, columns, rows, x, y) {
        const s = y * columns + x;
        if (x < columns - 1) d[s] = Math.min(d[s], d[s + 1] + 1);
        if (y === rows - 1) return;
        d[s] = Math.min(d[s], d[s + columns] + 1);
        if (x < columns - 1) d[s] = Math.min(d[s], d[s + columns + 1] + Math.SQRT2);
        if (x > 0) d[s] = Math.min(d[s], d[s + columns - 1] + Math.SQRT2);
    }

    /**
     * Per sample, how far it lies from the nearest fault's line, as a share of that fault's half band
     * (half its thickness, in map pixels, either side of the line): 0 on the line, 1 at the band's edge.
     */
    static #faultDistance(faults, { columns, rows, block }) {
        const out = new Float32Array(columns * rows).fill(FAR);
        for (const fault of faults) {
            const points = fault.points ?? [];
            const half = Math.max(1, (fault.thickness ?? DEFAULT_FAULT_THICKNESS) / 2);
            for (let s = 0; s < out.length; s++) {
                const x = ((s % columns) + 0.5) * block;
                const y = (Math.floor(s / columns) + 0.5) * block;
                out[s] = Math.min(out[s], Geology.#lineDistance(points, x, y) / half);
            }
        }
        return out;
    }

    /** Distance from a point to the nearest segment of a line. */
    static #lineDistance(points, x, y) {
        let best = Infinity;
        for (let k = 1; k < points.length; k++) best = Math.min(best, Geology.#segmentDistance(x, y, points[k - 1], points[k]));
        return best;
    }

    static #segmentDistance(x, y, a, b) {
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
        return ExactMath.hypot(x - a.x - t * dx, y - a.y - t * dy);
    }
}
