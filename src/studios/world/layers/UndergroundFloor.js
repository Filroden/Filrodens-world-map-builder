import { FILRODENSWMB } from "../../../config.js";
import { ColorMath } from "../../../kernel/util/ColorMath.js";
import { HOLDS, Water } from "./Water.js";

/**
 * An Underground map's floor (Sub B2a2b2a), as its picture, its thumbnail and its Report's legend
 * read it: what lies at each pixel of the world's frame, and how far it is from the cavern's wall.
 *
 * - **Dry floor:** a cavern's biome, from the draft table (FILRODENSWMB.UNDERGROUND.BIOMES) by
 *   the seepage above it, which each cavern keeps (see Realm); a cavern that keeps none reads it
 *   from the digest the Surface map gives now (`moistureOf`), or is Lichen floor. The dry floor
 *   within SHORE_PX of dark water is its shore (a lake's, or the sea's beside the band's water).
 * - **Dark water by height** (Sub B2b1b, see Water): a cavern's own pool (a dark lake) or the
 *   band's water (the underground sea) lies wherever the floor's relief is below it, so it fills
 *   part of a cavern, off its middle, and its shore wanders; a cavern the band's water fills to its
 *   roof is **drowned**, all of it dark water with no shore.
 * - **Flat floor, deepening water:** each kind of floor is one tone (Ken, 2026-12-03: a lit floor
 *   reads as raised or sunk by turns, whichever way the light falls); dark water deepens towards
 *   its middle by the distance to its wall.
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

/**
 * Every kind of floor, by its number in a floor's `classes`: rock first (0), then the dry biomes in
 * the table's order, the two shores, then dark water's two kinds. Each with its colour as RGB and
 * its group: `rock`, `floor` (shown with Caverns) or `water` (shown with Dark water).
 */
function kindsOf(config) {
    const kind = (entry, group) => Object.freeze({ ...entry, group, rgb: Object.freeze(ColorMath.hexToRgb(entry.colour)) });
    return Object.freeze([
        kind({ key: "rock", label: null, colour: config.ROCK }, "rock"),
        ...config.BIOMES.map((biome) => kind(biome, "floor")),
        kind(config.SHORES.lake, "floor"),
        kind(config.SHORES.sea, "floor"),
        kind(config.WATER.lake, "water"),
        kind(config.WATER.sea, "water"),
        kind(config.WATER.drowned, "water"),
    ]);
}

export const UndergroundFloor = Object.freeze({
    /** Every kind of floor, rock first (see kindsOf). */
    get kinds() {
        return KINDS;
    },

    /** A kind's number by its key ("fungusForest", "darkLake", …), or -1. */
    kindOf(key) {
        return KINDS.findIndex((kind) => kind.key === key);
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
     * @returns {{width: number, height: number, classes: Uint8Array, wall: Uint16Array, caverns: Uint8Array}} Each
     *   pixel's kind (KINDS' number), and its distance to the cavern's wall (chamfer steps of
     *   STEP.SIDE a pixel; 0 for rock); and each cavern's own floor by its index in the network (its
     *   biome, or Drowned), which Inspect names.
     */
    of({ mask, network, width, height, frame = null, seed = 0, moistureOf = () => null }) {
        const config = FILRODENSWMB.UNDERGROUND;
        const count = width * height;
        const nodes = network.nodes;
        // Each cavern's own floor: its biome, or Drowned (all water)
        const cavernKind = nodes.map((node) => (node.kind === "drowned" ? DROWNED : biomeOf(node, config, moistureOf)));
        const wall = distances(width, height, (pixel) => mask[pixel] < 0);
        const at = frame ?? { width, height, originX: 0, originY: 0, zoom: 1 };
        // Where the water lies, by the floor's relief (see Water.wet)
        const stand = nodes.some((node) => !node.record) ? standIns(mask, nodes.length, at) : null;
        const holds = Water.wet(
            mask,
            nodes.map((node, k) => node.record ?? stand[k]),
            nodes.map((node) => node.water ?? waterOf(node)),
            at,
            seed,
            { wall: wall.distance, step: STEP.SIDE },
        );
        const isWater = (pixel) => holds[pixel] >= HOLDS.POOL;
        const { distance: toWater, label: waterBy } = distances(width, height, isWater, (pixel) => (holds[pixel] === HOLDS.POOL ? WATER_KIND.LAKE : WATER_KIND.SEA));
        const shoreSteps = config.SHORE_PX * STEP.SIDE;
        const shore = { [WATER_KIND.LAKE]: UndergroundFloor.kindOf(config.SHORES.lake.key), [WATER_KIND.SEA]: UndergroundFloor.kindOf(config.SHORES.sea.key) };
        const water = { [HOLDS.POOL]: LAKE, [HOLDS.SEA]: SEA, [HOLDS.DROWNED]: DROWNED };
        const classes = new Uint8Array(count);
        for (let pixel = 0; pixel < count; pixel++) {
            const cavern = mask[pixel];
            if (cavern < 0) continue;
            if (isWater(pixel)) classes[pixel] = water[holds[pixel]];
            else classes[pixel] = toWater[pixel] <= shoreSteps ? shore[waterBy[pixel]] : cavernKind[cavern];
        }
        return { width, height, classes, wall: wall.distance, caverns: Uint8Array.from(cavernKind) };
    },

    /**
     * The kind drawn at a pixel with the Show menu's parts as they are: rock where its part is
     * hidden (Caverns for the dry floor and its shores, Dark water for dark water).
     * @param {number} value - A pixel's class (see of).
     * @param {{caverns: boolean, water: boolean}} show
     * @returns {number} Its kind's number (0 for rock).
     */
    shownKind(value, show) {
        const group = KINDS[value].group;
        if (group === "floor") return show.caverns ? value : 0;
        if (group === "water") return show.water ? value : 0;
        return 0;
    },

    /**
     * The floor as RGBA pixels, as the canvas and the thumbnail draw it: each kind in its colour,
     * the dry floor one flat tone, dark water deepening towards its middle, the rock see-through
     * over the surface shown beneath, or solid. `part` draws one part alone, the other clear: the
     * `rock` between the caverns, or the `caverns` and dark water, so the canvas can draw the
     * tunnels between the two (they run through the rock and under a cavern's edge).
     * @param {{width: number, height: number, classes: Uint8Array, wall: Uint16Array}} floor
     * @param {{surface?: boolean, caverns?: boolean, water?: boolean, part?: "all"|"rock"|"caverns"}} [show]
     * @returns {Uint8Array}
     */
    pixels(floor, { surface = false, caverns = true, water = true, part = "all" } = {}) {
        const { width, height, classes, wall } = floor;
        const relief = FILRODENSWMB.UNDERGROUND.RELIEF;
        const rise = relief.RISE_PX * STEP.SIDE;
        const lift = (pixel) => Math.min(wall[pixel], rise) / rise;
        const show = { caverns, water };
        const pixels = new Uint8Array(width * height * CHANNELS);
        const rockAlpha = surface ? ALPHA.ROCK_OVER_SURFACE : ALPHA.SOLID;
        for (let pixel = 0; pixel < classes.length; pixel++) {
            const kind = UndergroundFloor.shownKind(classes[pixel], show);
            const entry = KINDS[kind];
            // Only dark water is shaded: deeper towards its middle
            const shade = entry.group === "water" ? 1 - relief.DEPTH_SHADE * lift(pixel) : 1;
            const at = pixel * CHANNELS;
            pixels[at] = channel(entry.rgb[0] * shade);
            pixels[at + 1] = channel(entry.rgb[1] * shade);
            pixels[at + 2] = channel(entry.rgb[2] * shade);
            pixels[at + 3] = kind === 0 ? rockAlpha : ALPHA.SOLID;
            // One part alone (the layer draws the tunnels between them): the other left clear
            if ((part === "rock" && kind !== 0) || (part === "caverns" && kind === 0)) pixels[at + 3] = 0;
        }
        return pixels;
    },
});

const KINDS = kindsOf(FILRODENSWMB.UNDERGROUND);
const LAKE = UndergroundFloor.kindOf(FILRODENSWMB.UNDERGROUND.WATER.lake.key);
const SEA = UndergroundFloor.kindOf(FILRODENSWMB.UNDERGROUND.WATER.sea.key);
const DROWNED = UndergroundFloor.kindOf(FILRODENSWMB.UNDERGROUND.WATER.drowned.key);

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

/** A cavern's biome by the seepage above it. */
function biomeOf(node, config, moistureOf) {
    const moisture = Number.isFinite(node.moisture) ? node.moisture : moistureOf(node);
    const biome = Number.isFinite(moisture) ? config.BIOMES.find((entry) => moisture >= entry.moisture[0] && moisture <= entry.moisture[1]) : null;
    return UndergroundFloor.kindOf(biome?.key ?? config.FALLBACK_BIOME);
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
