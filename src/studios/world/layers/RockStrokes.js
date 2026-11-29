import { exactHypot, stampRuns, stampSpacing } from "../tools/BrushGeometry.js";
import { CLASSES, ROCK } from "./Geology.js";
import { BUILT_IN_BEHAVES, GeologyKeys } from "./GeologyKeys.js";

/**
 * The Geology map's painted rock, kept as strokes (as the Surface map keeps its biome paint): each
 * stroke is the points the brush passed through, its radius, and the rock it paints (or `null` for
 * Erase, which puts back the rock made from the surface). The paint is rebuilt from the strokes,
 * in order, into one byte per pixel: 0 where nothing is painted, else the rock's code. The rock
 * the map shows is then the generated rock wherever the paint is 0, the painted rock elsewhere.
 *
 * **The stamps are the Surface map's brush's** (BrushGeometry): a stamp every quarter radius along
 * the stroke, each a disc of the stroke's radius tested with the same distance, so a stroke painted
 * live and the same stroke replayed from its points paint exactly the same pixels.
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

/** A stroke's radius limits, in map pixels (as the Surface map's brush). */
export const ROCK_BRUSH = Object.freeze({ MIN_SIZE: 2, MAX_SIZE: 100, DEFAULT_SIZE: 20 });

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
     * The paint rebuilt from every stroke in order.
     * @param {object[]} strokes
     * @param {number} width
     * @param {number} height
     * @returns {Uint8Array} One byte a pixel: 0 for none, else a rock code.
     */
    static paint(strokes, width, height) {
        const paint = new Uint8Array(width * height);
        for (const stroke of strokes ?? []) RockStrokes.apply(stroke, paint, width, height);
        return paint;
    }

    /**
     * Paints one whole stroke into the paint.
     * @returns {{minX: number, minY: number, maxX: number, maxY: number}|null} The pixels it may have changed, or null for none.
     */
    static apply(stroke, paint, width, height) {
        const points = stroke?.points;
        if (!points?.length) return null;
        const code = codeOf(stroke.rock);
        const { first, spacing, runs } = stampRuns(points, stroke.size);
        let bounds = RockStrokes.stamp(paint, width, height, first.x, first.y, stroke.size, code, null);
        for (const run of runs) {
            for (let i = 1; i <= run.steps; i++) {
                const lerp = (i * spacing) / run.length;
                bounds = RockStrokes.stamp(paint, width, height, run.fromX + run.dx * lerp, run.fromY + run.dy * lerp, stroke.size, code, bounds);
            }
        }
        return bounds;
    }

    /**
     * Paints a stroke under way on to its newest point, as the brush moves: the stamps stampRuns
     * would place towards that point, from the last stamp placed (`cursor`), so a stroke painted
     * live paints exactly what the same stroke replayed paints.
     * @param {object} stroke - Its points already ending with (x, y).
     * @param {{x: number, y: number}|null} cursor - The last stamp placed, or null before the first.
     * @returns {{bounds: object|null, cursor: {x: number, y: number}}}
     */
    static stampTo(stroke, cursor, x, y, paint, width, height) {
        const code = codeOf(stroke.rock);
        if (!cursor) return { bounds: RockStrokes.stamp(paint, width, height, x, y, stroke.size, code, null), cursor: { x, y } };
        const spacing = stampSpacing(stroke.size);
        const dx = x - cursor.x;
        const dy = y - cursor.y;
        const length = Math.hypot(dx, dy);
        if (length < spacing) return { bounds: null, cursor };
        const steps = Math.floor(length / spacing);
        let bounds = null;
        for (let i = 1; i <= steps; i++) {
            const lerp = (i * spacing) / length;
            bounds = RockStrokes.stamp(paint, width, height, cursor.x + dx * lerp, cursor.y + dy * lerp, stroke.size, code, bounds);
        }
        const finalLerp = (steps * spacing) / length;
        return { bounds, cursor: { x: cursor.x + dx * finalLerp, y: cursor.y + dy * finalLerp } };
    }

    /**
     * One stamp: every pixel within `size` of (cx, cy) takes `code`.
     * @param {object|null} bounds - The changed area so far, grown to take this stamp in.
     * @returns {object|null} The changed area.
     */
    static stamp(paint, width, height, cx, cy, size, code, bounds) {
        const minX = Math.max(0, Math.floor(cx - size));
        const maxX = Math.min(width - 1, Math.ceil(cx + size));
        const minY = Math.max(0, Math.floor(cy - size));
        const maxY = Math.min(height - 1, Math.ceil(cy + size));
        if (minX > maxX || minY > maxY) return bounds;
        for (let y = minY; y <= maxY; y++) {
            const row = y * width;
            const dy = y - cy;
            for (let x = minX; x <= maxX; x++) {
                if (exactHypot(x - cx, dy) <= size) paint[row + x] = code;
            }
        }
        if (!bounds) return { minX, minY, maxX, maxY };
        return { minX: Math.min(bounds.minX, minX), minY: Math.min(bounds.minY, minY), maxX: Math.max(bounds.maxX, maxX), maxY: Math.max(bounds.maxY, maxY) };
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
        const points = stroke?.points ?? [];
        if (!points.length) return null;
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const { x, y } of points) {
            minX = Math.min(minX, x);
            minY = Math.min(minY, y);
            maxX = Math.max(maxX, x);
            maxY = Math.max(maxY, y);
        }
        return { minX: minX - stroke.size, minY: minY - stroke.size, maxX: maxX + stroke.size, maxY: maxY + stroke.size };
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
