import { FILRODENSWMB } from "../../../config.js";
import { ColorMath } from "../../../kernel/util/ColorMath.js";
import { Caverns } from "./Caverns.js";
import { Noise } from "./Noise.js";
import { UndergroundBiomes } from "./UndergroundBiomes.js";
import { HOLDS, WATER, Water } from "./Water.js";

/**
 * An Underground map's floor (Sub B2a2b2a), as its picture, its thumbnail and its Report's legend
 * read it: what lies at each pixel of the world's frame, and how far it is from the cavern's wall.
 *
 * - **Dry floor, several biomes a cavern** (Sub B2b2): each pixel is read on the world's
 *   underground biome table's three axes (see UndergroundBiomes): the cavern's **depth**, the
 *   **wetness** there (the seepage above the cavern, varied across its floor by noise keyed in the
 *   root world and wetter near dark water) and its **floor height** (Water's relief: the bowl
 *   rising to the wall, tilted and pocked), and by where it lies: dry **floor**, or a **shore**
 *   (within SHORE_KM of dark water, by the water it lies beside). It takes the first biome that
 *   holds it, so a large cavern reads as a landscape and a small one is often one biome. A cavern
 *   given a floor of its own (its record's `floor`, a biome's key) takes that biome on all its dry
 *   floor; its shores are still read from the table.
 * - **Dark water by height** (Sub B2b1b, see Water): a cavern's own pool (a dark lake) or the
 *   band's water (the underground sea) lies wherever the floor's relief is below it, so it fills
 *   part of a cavern, off its middle; a cavern the band's water fills to its roof is **drowned**,
 *   all of it dark water with no shore.
 * - **Flat floor, deepening water:** each kind of floor is one tone (Ken, 2026-12-03: a lit floor
 *   reads as raised or sunk by turns, whichever way the light falls); dark water deepens towards
 *   its middle by the distance to its wall, with a pale rim where it meets the rock.
 *
 * Pure: typed arrays in and out, so a test reads it as the canvas does.
 */

/** A chamfer distance's step across a pixel's side, and corner to corner (5 and 7 approach 1 and √2). */
const STEP = Object.freeze({ SIDE: 5, CORNER: 7 });
/** No distance yet (larger than any on a map). */
const FAR = 0xffff;
/** Each pixel's four bytes (RGBA). */
const CHANNELS = 4;
/** The rock's alpha over the surface shown beneath, and solid; the caverns' and dark water's. */
const ALPHA = Object.freeze({ ROCK_OVER_SURFACE: 150, SOLID: 255 });
/** A colour channel's largest value. */
const CHANNEL_MAX = 255;
/** The water a pixel lies by or under, as the water distance's label keeps it. */
const WATER_KIND = Object.freeze({ NONE: 0, LAKE: 1, SEA: 2 });
/** The wetness noise's draw (its purpose named, so no two share a stream; see Water's DRAW). */
const DRAW_WETNESS = 81;
/** A cavern with no heights (a network made by hand, the tests) lies this deep, as a share of DEPTH_KM. */
const UNKNOWN_DEPTH = 0.1;
/** A cavern that keeps no seepage and has none to read is this wet. */
const UNKNOWN_SEEPAGE = 0.5;

/** The kinds a table's floor holds, by table (see kindsFor). */
const KINDS_BY_TABLE = new WeakMap();

/**
 * Every kind of floor a table gives, by its number in a floor's `classes`: rock first (0), then the
 * table's biomes in its order, then dark water's three kinds. Each with its colour as RGB and its
 * group: `rock`, `floor` (shown with Caverns) or `water` (shown with Dark water).
 */
function kindsFor(table) {
    const kept = KINDS_BY_TABLE.get(table);
    if (kept) return kept;
    const config = FILRODENSWMB.UNDERGROUND;
    const kind = (entry, group) => Object.freeze({ ...entry, group, rgb: Object.freeze(ColorMath.hexToRgb(entry.colour)) });
    const kinds = Object.freeze([
        kind({ key: "rock", label: null, colour: config.ROCK }, "rock"),
        ...table.map((row) => kind({ key: row.key, label: row.label, name: row.name, colour: row.colour, where: row.where, custom: row.custom, numbers: row.numbers }, "floor")),
        kind(config.WATER.lake, "water"),
        kind(config.WATER.sea, "water"),
        kind(config.WATER.drowned, "water"),
    ]);
    KINDS_BY_TABLE.set(table, kinds);
    return kinds;
}

/** The built-in table (no world's own biomes), made once. */
const BUILT_IN_TABLE = UndergroundBiomes.table();

export const UndergroundFloor = Object.freeze({
    /** Every kind of floor with the built-in table, rock first (a floor carries its own: `floor.kinds`). */
    get kinds() {
        return kindsFor(BUILT_IN_TABLE);
    },

    /** The kinds a table's floor holds (see kindsFor). */
    kindsFor(table = BUILT_IN_TABLE) {
        return kindsFor(table);
    },

    /** A kind's number by its key ("fungusForest", "darkLake", …) in a table's kinds (the built-in's by default), or -1. */
    kindOf(key, kinds = kindsFor(BUILT_IN_TABLE)) {
        return kinds.findIndex((kind) => kind.key === key);
    },

    /**
     * The floor of an Underground map at its frame.
     * @param {object} spec
     * @param {Int32Array} spec.mask - The cavern under each pixel, or -1 for rock (see Caverns.rasterise).
     * @param {object} spec.network - Its caverns (UndergroundMap.network: nodes with their `record` and `water`).
     * @param {number} spec.width
     * @param {number} spec.height
     * @param {object} [spec.frame] - The world's frame (Frame.of), where the floor's relief is keyed;
     *   the map's own pixels at zoom 1 when not given.
     * @param {number} [spec.seed] - The caverns' seed (its network's).
     * @param {(node: object) => number|null} [spec.moistureOf] - The seepage above a dry cavern
     *   whose network doesn't keep it (one made before B2a2b2a), or null where none can be read.
     * @param {object[]} [spec.table] - The world's underground biome table (UndergroundBiomes.table); the built-in one by default.
     * @returns {{width: number, height: number, classes: Uint8Array, wall: Uint16Array, caverns: Uint8Array, kinds: object[]}}
     *     Each pixel's kind (its number in `kinds`), and its distance to the cavern's wall (chamfer
     *     steps of STEP.SIDE a pixel; 0 for rock); each cavern's own floor by its index in the
     *     network (the biome most of its dry floor takes, or its water's kind), which Inspect names;
     *     and the kinds its classes number.
     */
    of({ mask, network, width, height, frame = null, seed = 0, moistureOf = () => null, table = BUILT_IN_TABLE }) {
        const config = FILRODENSWMB.UNDERGROUND;
        const reading = config.READING;
        const kinds = kindsFor(table);
        const compiled = UndergroundBiomes.compile(table);
        const count = width * height;
        const nodes = network.nodes;
        const at = frame ?? { width, height, originX: 0, originY: 0, zoom: 1 };
        const wall = distances(width, height, (pixel) => mask[pixel] < 0);
        // Where the water lies, by the floor's relief (see Water.wet)
        const stand = nodes.some((node) => !node.record) ? standIns(mask, nodes.length, at) : null;
        const records = nodes.map((node, k) => node.record ?? stand[k]);
        const waters = nodes.map((node) => node.water ?? waterOf(node));
        const holds = Water.wet(mask, records, waters, at, seed, { wall: wall.distance, step: STEP.SIDE });
        const isWater = (pixel) => holds[pixel] >= HOLDS.POOL;
        const { distance: toWater, label: waterBy } = distances(width, height, isWater, (pixel) => (holds[pixel] === HOLDS.POOL ? WATER_KIND.LAKE : WATER_KIND.SEA));
        // Distances in km a chamfer step (the frame's own scale, so a crop reads as its parent does)
        const rootKm = Number(network.kmPerPx) > 0 ? network.kmPerPx : Number(at.kmPerPx) > 0 ? at.kmPerPx * at.zoom : 1;
        const kmPerStep = rootKm / at.zoom / STEP.SIDE;
        const shoreSteps = Math.max(reading.SHORE_MIN_PX * STEP.SIDE, reading.SHORE_KM / kmPerStep);
        const reachSteps = reading.WATER_REACH_KM / kmPerStep;
        const wetCell = reading.WET_CELL_KM / rootKm;
        const wetSeed = Noise.hashInts(seed, DRAW_WETNESS);
        const firstWater = kinds.length - 3;
        const water = { [HOLDS.POOL]: firstWater, [HOLDS.SEA]: firstWater + 1, [HOLDS.DROWNED]: firstWater + 2 };
        const besideOf = { [WATER_KIND.LAKE]: "lake", [WATER_KIND.SEA]: "sea" };
        // Each cavern's own reading: its depth, its seepage, its relief's scale and tilt
        const depthKm = config.DEPTH_KM;
        const deepest = new Float32Array(nodes.length);
        for (let pixel = 0; pixel < count; pixel++) {
            const index = mask[pixel];
            if (index >= 0 && wall.distance[pixel] > deepest[index]) deepest[index] = wall.distance[pixel];
        }
        const own = nodes.map((node, k) => {
            const record = records[k];
            const seepage = Number.isFinite(node.moisture) ? node.moisture : (moistureOf(node) ?? UNKNOWN_SEEPAGE);
            const floorM = Number.isFinite(record?.floorM) ? record.floorM : null;
            return {
                depth: floorM === null ? UNKNOWN_DEPTH : Math.min(1, Math.max(0, floorM / 1000 / depthKm)),
                seepage: Number.isFinite(seepage) ? seepage : UNKNOWN_SEEPAGE,
                radius: Math.max(1 / at.zoom, Caverns.radiusOf(record)),
                tilt: Water.tiltOf(record, seed),
            };
        });
        const classes = new Uint8Array(count);
        const tally = nodes.map(() => new Map());
        for (let pixel = 0; pixel < count; pixel++) {
            const cavern = mask[pixel];
            if (cavern < 0) continue;
            if (isWater(pixel)) {
                classes[pixel] = water[holds[pixel]];
                continue;
            }
            const reads = own[cavern];
            const shore = toWater[pixel] <= shoreSteps;
            const x = pixel % width;
            const y = (pixel - x) / width;
            const rootX = at.originX + (x + 0.5) / at.zoom;
            const rootY = at.originY + (y + 0.5) / at.zoom;
            const near = toWater[pixel] < reachSteps ? reading.WATER_WET * (1 - toWater[pixel] / reachSteps) : 0;
            const wetness = Math.min(1, Math.max(0, reads.seepage + reading.WET_VARY * 2 * Noise.fbm(rootX, rootY, wetCell, reading.WET_OCTAVES, wetSeed) + near));
            const tilt = reads.tilt;
            const across = ((rootX - tilt.hx) * tilt.dx + (rootY - tilt.hy) * tilt.dy) / reads.radius;
            const inward = wall.distance[pixel] / Math.max(STEP.SIDE, deepest[cavern]);
            const floorHeight = Math.min(1, Math.max(0, Water.relief(rootX, rootY, inward, reads.radius, seed) + WATER.TILT * across));
            const row = UndergroundBiomes.pick(compiled, { where: shore ? "shore" : "floor", beside: shore ? besideOf[waterBy[pixel]] : null, depth: reads.depth, wetness, height: floorHeight });
            classes[pixel] = row + 1;
            const counts = tally[cavern];
            counts.set(row + 1, (counts.get(row + 1) ?? 0) + 1);
        }
        // Each cavern's own floor: the biome most of its dry floor takes, or its water's kind
        const caverns = Uint8Array.from(nodes, (node, k) => {
            if (waters[k].kind === "drowned") return firstWater + 2;
            let best = 0;
            let most = 0;
            for (const [value, n] of tally[k]) if (n > most) [best, most] = [value, n];
            if (best) return best;
            if (waters[k].kind === "sea") return firstWater + 1;
            if (waters[k].kind === "lake") return firstWater;
            return compiled.fallback + 1;
        });
        return { width, height, classes, wall: wall.distance, caverns, kinds };
    },

    /**
     * The kind drawn at a pixel with the Show menu's parts as they are: rock where its part is
     * hidden (Caverns for the dry floor and its shores, Dark water for dark water).
     * @param {number} value - A pixel's class (see of).
     * @param {{caverns: boolean, water: boolean}} show
     * @param {object[]} [kinds] - The floor's kinds (the built-in table's by default).
     * @returns {number} Its kind's number (0 for rock).
     */
    shownKind(value, show, kinds = kindsFor(BUILT_IN_TABLE)) {
        const group = kinds[value]?.group;
        if (group === "floor") return show.caverns ? value : 0;
        if (group === "water") return show.water ? value : 0;
        return 0;
    },

    /**
     * The floor as RGBA pixels, as the canvas and the thumbnail draw it: each kind in its colour,
     * the dry floor one flat tone, dark water deepening towards its middle with a pale rim where it
     * meets the rock, the rock see-through over the surface shown beneath, or solid. `part` draws
     * one part alone, the other clear: the `rock` between the caverns, or the `caverns` and dark
     * water, so the canvas can draw the tunnels between the two (they run through the rock and
     * under a cavern's edge).
     * @param {{width: number, height: number, classes: Uint8Array, wall: Uint16Array, kinds?: object[]}} floor
     * `test` lights the dry floor a built-in biome takes, so the reader sees what the world's own
     * underground biomes leave (the rule editor's Test, as the Biomes tool's coverage preview on the
     * Surface map, in its colour).
     * `out` and `bounds` draw again only the pixels within the bounds, into pixels drawn before (a
     * biome stroke under way, Sub B2b4).
     * @param {{surface?: boolean, caverns?: boolean, water?: boolean, part?: "all"|"rock"|"caverns", test?: boolean, out?: Uint8Array, bounds?: {minX: number, minY: number, maxX: number, maxY: number}}} [show]
     * @returns {Uint8Array}
     */
    pixels(floor, { surface = false, caverns = true, water = true, part = "all", test = false, out = null, bounds = null } = {}) {
        const { width, height, classes, wall } = floor;
        const kinds = floor.kinds ?? kindsFor(BUILT_IN_TABLE);
        const relief = FILRODENSWMB.UNDERGROUND.RELIEF;
        const rise = relief.RISE_PX * STEP.SIDE;
        const lift = (pixel) => Math.min(wall[pixel], rise) / rise;
        const show = { caverns, water };
        const shown = (pixel) => UndergroundFloor.shownKind(classes[pixel], show, kinds);
        // Water meets the rock where a side neighbour is drawn as rock
        const meetsRock = (pixel) => {
            const x = pixel % width;
            return (x > 0 && shown(pixel - 1) === 0) || (x < width - 1 && shown(pixel + 1) === 0) || (pixel >= width && shown(pixel - width) === 0) || (pixel + width < classes.length && shown(pixel + width) === 0);
        };
        const pixels = out ?? new Uint8Array(width * height * CHANNELS);
        const rockAlpha = surface ? ALPHA.ROCK_OVER_SURFACE : ALPHA.SOLID;
        // Within the bounds and a pixel beyond (water's rim reads its neighbours), or all of it
        const minX = bounds ? Math.max(0, Math.floor(bounds.minX) - 1) : 0;
        const maxX = bounds ? Math.min(width - 1, Math.ceil(bounds.maxX) + 1) : width - 1;
        const minY = bounds ? Math.max(0, Math.floor(bounds.minY) - 1) : 0;
        const maxY = bounds ? Math.min(height - 1, Math.ceil(bounds.maxY) + 1) : height - 1;
        for (let y = minY; y <= maxY; y++) {
            for (let pixel = y * width + minX; pixel <= y * width + maxX; pixel++) {
                const kind = shown(pixel);
                const entry = kinds[kind];
                const at = pixel * CHANNELS;
                if (entry.group === "water") {
                    // Deeper towards its middle; a pale rim where it meets the rock
                    const shade = 1 - relief.DEPTH_SHADE * lift(pixel);
                    const rim = meetsRock(pixel) ? relief.RIM : 0;
                    for (let c = 0; c < 3; c++) {
                        const value = entry.rgb[c] * shade;
                        pixels[at + c] = channel(value + (CHANNEL_MAX - value) * rim);
                    }
                } else if (test && entry.group === "floor" && !entry.custom) {
                    for (let c = 0; c < 3; c++) pixels[at + c] = channel(entry.rgb[c] + (TEST.COLOR[c] - entry.rgb[c]) * TEST.ALPHA);
                } else {
                    pixels[at] = entry.rgb[0];
                    pixels[at + 1] = entry.rgb[1];
                    pixels[at + 2] = entry.rgb[2];
                }
                pixels[at + 3] = kind === 0 ? rockAlpha : ALPHA.SOLID;
                // One part alone (the layer draws the tunnels between them): the other left clear
                if ((part === "rock" && kind !== 0) || (part === "caverns" && kind === 0)) pixels[at + 3] = 0;
            }
        }
        return pixels;
    },
});

/** The Test's light over the floor a built-in biome takes: the Surface map's coverage preview's. */
const TEST = Object.freeze({
    get COLOR() {
        return FILRODENSWMB.DISPLAY.FALLBACK_HIGHLIGHT_COLOR;
    },
    get ALPHA() {
        return FILRODENSWMB.DISPLAY.FALLBACK_HIGHLIGHT_ALPHA;
    },
});

/** A colour channel rounded and held to 0 to 255. */
function channel(value) {
    return Math.max(0, Math.min(CHANNEL_MAX, Math.round(value)));
}

/**
 * A node's water where the network gives none (a network made by hand, the tests): by its kind,
 * a dark lake or the sea filling its middle, drowned, or dry.
 */
function waterOf(node) {
    const share = { lake: NODE_WATER_SHARE, sea: NODE_WATER_SHARE, drowned: 1 }[node.kind] ?? 0;
    return { kind: node.kind ?? "cavern", source: node.kind === "lake" ? "pool" : share ? "band" : null, share };
}

/** How high a node's water stands by its kind alone (see waterOf). */
const NODE_WATER_SHARE = 0.6;

/**
 * Each cavern's stand-in record where the network gives none (a network made by hand, the tests):
 * a square of its area at its pixels' middle, in root pixels, so its relief has its scale and key.
 */
function standIns(mask, count, frame) {
    const sums = Array.from({ length: count }, () => ({ x: 0, y: 0, n: 0 }));
    for (let pixel = 0; pixel < mask.length; pixel++) {
        const index = mask[pixel];
        if (index < 0) continue;
        sums[index].x += (pixel % frame.width) + 0.5;
        sums[index].y += Math.floor(pixel / frame.width) + 0.5;
        sums[index].n++;
    }
    return sums.map((sum, k) => {
        const n = Math.max(1, sum.n);
        const [cx, cy] = [frame.originX + sum.x / n / frame.zoom, frame.originY + sum.y / n / frame.zoom];
        const half = Math.sqrt(n) / 2 / frame.zoom;
        return { id: `stand-in-${k}`, heart: [cx, cy], points: [cx - half, cy - half, cx + half, cy - half, cx + half, cy + half, cx - half, cy + half] };
    });
}

/**
 * Each pixel's chamfer distance to the nearest source pixel (two passes, STEP's weights), and
 * optionally the label of that source. The frame's edge is no source: a cavern the frame cuts
 * keeps no wall along the cut.
 * @param {number} width
 * @param {number} height
 * @param {(pixel: number) => boolean} isSource
 * @param {(pixel: number) => number} [labelOf] - A source's label (1 to 255).
 * @returns {{distance: Uint16Array, label: Uint8Array|null}}
 */
function distances(width, height, isSource, labelOf = null) {
    const count = width * height;
    const distance = new Uint16Array(count).fill(FAR);
    const label = labelOf ? new Uint8Array(count) : null;
    for (let pixel = 0; pixel < count; pixel++) {
        if (!isSource(pixel)) continue;
        distance[pixel] = 0;
        if (label) label[pixel] = labelOf(pixel);
    }
    const reach = (pixel, from, step) => {
        const through = distance[from] + step;
        if (through < distance[pixel]) {
            distance[pixel] = through;
            if (label) label[pixel] = label[from];
        }
    };
    // Forward: from the left and the row above
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const pixel = y * width + x;
            if (x > 0) reach(pixel, pixel - 1, STEP.SIDE);
            if (y > 0) {
                reach(pixel, pixel - width, STEP.SIDE);
                if (x > 0) reach(pixel, pixel - width - 1, STEP.CORNER);
                if (x < width - 1) reach(pixel, pixel - width + 1, STEP.CORNER);
            }
        }
    }
    // Back: from the right and the row below
    for (let y = height - 1; y >= 0; y--) {
        for (let x = width - 1; x >= 0; x--) {
            const pixel = y * width + x;
            if (x < width - 1) reach(pixel, pixel + 1, STEP.SIDE);
            if (y < height - 1) {
                reach(pixel, pixel + width, STEP.SIDE);
                if (x < width - 1) reach(pixel, pixel + width + 1, STEP.CORNER);
                if (x > 0) reach(pixel, pixel + width - 1, STEP.CORNER);
            }
        }
    }
    return { distance, label };
}
