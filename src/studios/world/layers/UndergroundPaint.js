import { PaintStrokes } from "../tools/PaintStrokes.js";

/**
 * An Underground map's painted biomes (Sub B2b4): the Biomes tool's strokes, painted with the shared
 * brush (PaintStrokes; why the Surface map paints with its own is said there), over the floor the
 * world's rules give.
 *
 * - **A stroke names its biome by key** (a built-in underground biome's, or a world's own "u<id>";
 *   see UndergroundBiomes), or null for Erase, which puts back what the rules give.
 * - **The paint's codes are the map's own for the session:** each key a stroke names is given a
 *   code (1, 2, …, in the order the strokes first name it) when the paint is made from the strokes,
 *   so the saved strokes never hold a number that could change meaning as the world's biomes come
 *   and go. A key the world no longer has keeps its code, and its pixels are simply not drawn; they
 *   show again if the biome comes back.
 * - **Where paint shows:** on open floor only, never on rock or dark water, and only where the
 *   biome lies: a dry-floor biome on dry floor, a shore biome on shore, as the rules place them
 *   (Ken, 2026-12-07). Which pixels are shore is the floor's own as it is drawn now (Water level
 *   and Lakes can move the water), not where the shore was when the stroke was painted.
 * - **A paint for each place** (Ken's test, 2026-12-07): a dry-floor biome's stroke paints the
 *   dry-floor paint and a shore biome's the shore paint, so a broad stroke of one never takes back
 *   the other's paint where it can't show itself (Hot springs on a shore kept under a stroke of Mud
 *   flats across it). Erase clears both. A stroke of a biome the world doesn't have now paints
 *   neither, and paints again when the paint is made with the biome back.
 *
 * Pure: strokes and buffers in, buffers changed in place.
 */

/** The most biome keys one map's paint can name (a byte a pixel; 0 is no paint). */
const MAX_CODES = 255;

export class UndergroundPaint {
    /**
     * Each biome key the strokes name, with its code (in the order they first name it).
     * @param {object[]} strokes
     * @param {Map<string, number>} [codes] - Codes already given (kept, and grown).
     * @returns {Map<string, number>}
     */
    static codes(strokes, codes = new Map()) {
        for (const stroke of strokes ?? []) UndergroundPaint.codeOf(stroke.biome, codes);
        return codes;
    }

    /** A biome key's code, given it if it has none (0 for Erase, and past the codes a byte holds). */
    static codeOf(key, codes) {
        if (!key) return 0;
        if (!codes.has(key)) {
            if (codes.size >= MAX_CODES) return 0;
            codes.set(key, codes.size + 1);
        }
        return codes.get(key);
    }

    /**
     * The paint made from a map's strokes: one for each place a biome lies.
     * @param {object[]} strokes
     * @param {number} width
     * @param {number} height
     * @param {Map<string, number>} codes - See codes.
     * @param {(key: string) => string|null} placeOf - Where a biome lies now ("floor" or "shore"), or null where the world has none.
     * @returns {{floor: Uint8Array, shore: Uint8Array}|null} Null when there are no strokes.
     */
    static paint(strokes, width, height, codes, placeOf) {
        if (!strokes?.length) return null;
        const paint = UndergroundPaint.blank(width, height);
        for (const stroke of strokes) {
            const targets = UndergroundPaint.targets(paint, stroke.biome, placeOf);
            if (targets.length) PaintStrokes.apply(stroke, UndergroundPaint.codeOf(stroke.biome, codes), targets, width, height);
        }
        return paint;
    }

    /** An unpainted paint, one for each place. */
    static blank(width, height) {
        return { floor: new Uint8Array(width * height), shore: new Uint8Array(width * height) };
    }

    /** The paints a stroke of a biome paints: its place's; Erase's, both; one the world lacks, none. */
    static targets(paint, biome, placeOf) {
        if (!biome) return [paint.floor, paint.shore];
        const place = placeOf(biome);
        return paint[place] ? [paint[place]] : [];
    }

    /**
     * For each code, the kind it paints in a floor's kinds (see UndergroundFloor.kindsFor), or -1
     * where the world has no such biome now.
     * @param {Map<string, number>} codes
     * @param {object[]} kinds
     * @returns {Int16Array}
     */
    static kindsOf(codes, kinds) {
        const out = new Int16Array(MAX_CODES + 1).fill(-1);
        for (const [key, code] of codes) out[code] = kinds.findIndex((kind) => kind.group === "floor" && kind.key === key);
        return out;
    }

    /**
     * Lays the paint over a floor's biomes: each painted pixel of open floor takes its biome where
     * the biome lies as the floor there does (dry floor or shore); the rest keep the rules' (`base`).
     * Writes `floor.classes` (within `bounds` when given), then, unless told not to (a stroke under
     * way, which redraws only its own pixels), each cavern's own floor again (the biome most of its
     * dry floor takes), which Inspect and the thumbnail name.
     * @param {{classes: Uint8Array, base: Uint8Array, caverns: Uint8Array, baseCaverns: Uint8Array, kinds: object[], width: number}} floor
     * @param {{floor: Uint8Array, shore: Uint8Array}|null} paint - See paint.
     * @param {Int16Array} kindOfCode - See kindsOf.
     * @param {Int32Array} mask - The cavern under each pixel (-1 for rock).
     * @param {object|null} [bounds]
     * @param {{owns?: boolean}} [options]
     */
    static compose(floor, paint, kindOfCode, mask, bounds = null, { owns = true } = {}) {
        const { classes, base, kinds, width } = floor;
        const height = classes.length / width;
        const minY = bounds ? Math.max(0, Math.floor(bounds.minY)) : 0;
        const maxY = bounds ? Math.min(height - 1, Math.ceil(bounds.maxY)) : height - 1;
        const minX = bounds ? Math.max(0, Math.floor(bounds.minX)) : 0;
        const maxX = bounds ? Math.min(width - 1, Math.ceil(bounds.maxX)) : width - 1;
        for (let y = minY; y <= maxY; y++) {
            const row = y * width;
            for (let pixel = row + minX; pixel <= row + maxX; pixel++) {
                const ruled = base[pixel];
                const kind = kinds[ruled];
                // The paint of the place the floor here lies in (dry floor or shore)
                const layer = paint && kind?.group === "floor" ? paint[kind.where] : null;
                const code = layer ? layer[pixel] : 0;
                const painted = code ? kindOfCode[code] : -1;
                classes[pixel] = painted > 0 && kinds[painted].where === kind.where ? painted : ruled;
            }
        }
        if (owns) UndergroundPaint.#ownFloors(floor, mask, paint);
    }

    /**
     * Each cavern's own floor with the paint: the biome most of its dry floor takes, where any of
     * it is painted; a cavern with none painted keeps the rules' (`baseCaverns`), as does a drowned
     * or flooded one.
     */
    static #ownFloors(floor, mask, paint) {
        const { classes, kinds, caverns, baseCaverns } = floor;
        caverns.set(baseCaverns);
        if (!paint) return;
        const tally = new Map();
        for (let pixel = 0; pixel < classes.length; pixel++) {
            const cavern = mask[pixel];
            if (cavern < 0 || (!paint.floor[pixel] && !paint.shore[pixel])) continue;
            tally.set(cavern, null);
        }
        if (!tally.size) return;
        const counts = new Map([...tally.keys()].map((cavern) => [cavern, new Map()]));
        for (let pixel = 0; pixel < classes.length; pixel++) {
            const counted = counts.get(mask[pixel]);
            if (!counted || kinds[classes[pixel]]?.where !== "floor") continue;
            counted.set(classes[pixel], (counted.get(classes[pixel]) ?? 0) + 1);
        }
        for (const [cavern, counted] of counts) {
            if (kinds[baseCaverns[cavern]]?.group !== "floor") continue;
            let best = 0;
            let most = 0;
            for (const [value, n] of counted) if (n > most) [best, most] = [value, n];
            if (best) caverns[cavern] = best;
        }
    }
}
