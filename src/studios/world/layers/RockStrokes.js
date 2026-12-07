import { PAINT_BRUSH, PaintStrokes } from "../tools/PaintStrokes.js";
import { CLASSES, ROCK } from "./Geology.js";
import { BUILT_IN_BEHAVES, GeologyKeys } from "./GeologyKeys.js";

/**
 * The Geology map's painted rock, kept as strokes (as the Surface map keeps its biome paint): each
 * stroke is the points the brush passed through, its radius, and the rock it paints (or `null` for
 * Erase, which puts back the rock made from the surface). The paint is rebuilt from the strokes,
 * in order, into one byte per pixel: 0 where nothing is painted, else the rock's code. The rock
 * the map shows is then the generated rock wherever the paint is 0, the painted rock elsewhere.
 *
 * **Painted with the shared brush** (PaintStrokes, Sub B2b4), as an Underground map's biomes are:
 * its stamps, live and replayed, are the Surface map's brush's. This file keeps what is the Geology
 * map's own: a stroke names its rock, the code a rock paints, and where rock shows.
 *
 * **Water is never painted:** rock lies under land only, so wherever the generated rock is water
 * the rock shown is water, whatever the paint holds there. The paint itself is the strokes alone,
 * made without the surface, so a stroke over a coast kept through Refresh from surface shows on
 * whatever is land after it.
 *
 * **A rock code** is a built-in class's index in CLASSES (1 to 6; 0 is water, never painted), or a
 * custom rock type's id (16 to 255; see GeologyTypes). The codes are what the raster holds, so
 * Geology's deposits read painted rock as they read generated rock. A stroke saved names its rock
 * by key (a class's name, or a custom type's "c17"), so the codes can grow without a saved stroke
 * changing meaning. A stroke of a custom type deleted since keeps its pixels in the paint, but they
 * are not shown (see compose), so the type's ground shows the generated rock again, and shows the
 * paint once more if the type comes back (Revert changes).
 *
 * Pure: strokes and buffers in, buffers changed in place.
 */

/** A stroke's radius limits, in map pixels (the shared brush's; see PaintStrokes). */
export const ROCK_BRUSH = PAINT_BRUSH;

/** The built-in rock classes a stroke may paint: every class but water. */
export const PAINTABLE = Object.freeze(CLASSES.filter((name) => name !== "water"));

/** Whether a stroke may name this rock: a built-in class but water, or a custom type's key. */
export function isPaintable(rock) {
    return PAINTABLE.includes(rock) || GeologyKeys.isCustomRockKey(rock);
}

/** The code a stroke writes: its rock's code (see the comment above), or 0 for Erase (and for a rock not known). */
export function codeOf(rock) {
    return GeologyKeys.codeOf(rock);
}

/** A rock code's key (a class's name or a custom type's key), or null for none (0) and codes not known. */
export function rockOfCode(code) {
    return GeologyKeys.keyOfCode(code);
}

export class RockStrokes {
    /**
     * A new stroke, with no points yet.
     * @param {string|null} rock - The rock painted, or null to erase.
     * @param {number} size - The brush radius in map pixels.
     * @returns {{rock: string|null, size: number, points: {x: number, y: number}[]}}
     */
    static start(rock, size) {
        const radius = Math.min(ROCK_BRUSH.MAX_SIZE, Math.max(ROCK_BRUSH.MIN_SIZE, Number(size) || ROCK_BRUSH.DEFAULT_SIZE));
        return { rock: isPaintable(rock) ? rock : null, size: radius, points: [] };
    }

    /**
     * The paint rebuilt from every stroke in order (see PaintStrokes.paint).
     * @param {object[]} strokes
     * @param {number} width
     * @param {number} height
     * @returns {Uint8Array} One byte a pixel: 0 for none, else a rock code.
     */
    static paint(strokes, width, height) {
        return PaintStrokes.paint(strokes, width, height, (stroke) => codeOf(stroke.rock));
    }

    /**
     * Paints one whole stroke into the paint (see PaintStrokes.apply).
     * @returns {{minX: number, minY: number, maxX: number, maxY: number}|null} The pixels it may have changed, or null for none.
     */
    static apply(stroke, paint, width, height) {
        return PaintStrokes.apply(stroke, codeOf(stroke?.rock), paint, width, height);
    }

    /**
     * Paints a stroke under way on to its newest point, as the brush moves (see PaintStrokes.stampTo).
     * @param {object} stroke - Its points already ending with (x, y).
     * @param {{x: number, y: number}|null} cursor - The last stamp placed, or null before the first.
     * @returns {{bounds: object|null, cursor: {x: number, y: number}}}
     */
    static stampTo(stroke, cursor, x, y, paint, width, height) {
        return PaintStrokes.stampTo(stroke, codeOf(stroke.rock), cursor, x, y, paint, width, height);
    }

    /** One stamp (see PaintStrokes.stamp). */
    static stamp(paint, width, height, cx, cy, size, code, bounds) {
        return PaintStrokes.stamp(paint, width, height, cx, cy, size, code, bounds);
    }

    /**
     * The rock the map shows: water where the generated rock is water, else the paint where there
     * is some of a type the world has and the generated rock elsewhere (as Geology.painted). Writes
     * into `out` (which may be a raster already shown), within `bounds` when given.
     * @param {Uint8Array} generated
     * @param {Uint8Array} paint
     * @param {Uint8Array} out
     * @param {number} width
     * @param {object|null} [bounds]
     * @param {Uint8Array} [behaves] - From raster code to class (see GeologyTypes): a code it gives none is not shown.
     * @returns {Uint8Array} `out`.
     */
    static compose(generated, paint, out, width, bounds = null, behaves = BUILT_IN_BEHAVES) {
        const height = out.length / width;
        const minY = bounds ? Math.max(0, bounds.minY) : 0;
        const maxY = bounds ? Math.min(height - 1, bounds.maxY) : height - 1;
        const minX = bounds ? Math.max(0, bounds.minX) : 0;
        const maxX = bounds ? Math.min(width - 1, bounds.maxX) : width - 1;
        for (let y = minY; y <= maxY; y++) {
            const row = y * width;
            for (let pixel = row + minX; pixel <= row + maxX; pixel++) {
                const rock = generated[pixel];
                const code = paint[pixel];
                out[pixel] = rock === ROCK.water || !behaves[code] ? rock : code;
            }
        }
        return out;
    }

    /** The area a stroke covers (its points widened by its radius), or null for none. */
    static bounds(stroke) {
        return PaintStrokes.bounds(stroke);
    }

    /**
     * The rock still painted, by rock: what the strokes leave on land once they are all applied,
     * not the strokes themselves (an Erase stroke can take back all a rock's strokes painted).
     * @param {Uint8Array|null} paint - The paint (see paint).
     * @param {Uint8Array} generated - The rock made from the surface (0 for water, never painted).
     * @param {number} width - The map's width.
     * @param {Uint8Array} [behaves] - From raster code to class: paint of a code it gives none is not shown, so not counted.
     * @returns {{rock: string, pixels: number, share: number, bounds: {minX: number, minY: number, maxX: number, maxY: number}}[]}
     *     Each rock with paint left, by code (the built-in classes, then custom types): its pixels, its share of the land (0 to 1) and the pixels it lies within.
     */
    static painted(paint, generated, width, behaves = BUILT_IN_BEHAVES) {
        if (!paint || !generated?.length) return [];
        const areas = new Map();
        let land = 0;
        for (let pixel = 0; pixel < generated.length; pixel++) {
            if (generated[pixel] === 0) continue;
            land++;
            const code = paint[pixel];
            if (behaves[code]) RockStrokes.#grow(areas, code, pixel % width, Math.floor(pixel / width));
        }
        return [...areas]
            .sort(([a], [b]) => a - b)
            .map(([code, area]) => ({ rock: rockOfCode(code), pixels: area.pixels, share: area.pixels / land, bounds: area.bounds }))
            .filter((area) => area.rock);
    }

    /** Adds a pixel to a rock's painted area. */
    static #grow(areas, code, x, y) {
        const area = areas.get(code);
        if (!area) {
            areas.set(code, { pixels: 1, bounds: { minX: x, minY: y, maxX: x, maxY: y } });
            return;
        }
        area.pixels++;
        const { bounds } = area;
        if (x < bounds.minX) bounds.minX = x;
        if (x > bounds.maxX) bounds.maxX = x;
        if (y < bounds.minY) bounds.minY = y;
        if (y > bounds.maxY) bounds.maxY = y;
    }
}
