import { exactHypot, stampRuns, stampSpacing } from "./BrushGeometry.js";
import * as ExactMath from "../../../kernel/util/ExactMath.js";

/**
 * Painting a map's ground as strokes, for every map but the Surface map (Sub B2b4): the Geology
 * map's rock (RockStrokes), an Underground map's biomes (UndergroundPaint), and the Aerial map's
 * when it comes. Each stroke is the points the brush passed through, its radius, and what it
 * paints; the paint is rebuilt from the strokes, in order, into one byte a pixel (0 where nothing
 * is painted, else the code of what was painted), and the map shows its generated ground wherever
 * the paint is 0 or doesn't fit, the paint elsewhere.
 *
 * **What each map keeps of its own:** what a stroke paints and how it is saved (the Geology map's
 * `rock` key, an Underground map's `biome` key), the code a key paints (so the codes can grow
 * without a saved stroke changing meaning), and where paint may show (rock never on water; an
 * underground biome only on open floor of its own place, dry floor or shore). This piece only
 * stamps codes: a caller hands it the code a stroke paints.
 *
 * **The stamps are the Surface map's brush's** (BrushGeometry): a stamp every quarter radius along
 * the stroke, each a disc of the stroke's radius tested with the same distance, so a stroke painted
 * live and the same stroke replayed from its points paint exactly the same pixels, and the brush
 * feels the same on every map.
 *
 * **Why the Surface map's biomes are not painted with this** (Ken, 2026-12-07): the Surface map's
 * biome strokes are BrushEngine's, kept in one history with its terrain strokes, and each biome
 * stamp writes only where the ground is the right kind (land or sea) at that point in the history,
 * so where it lands depends on the terrain strokes before it. Replaying them here, against the
 * terrain as it finally stands, would change what some saved maps show (a biome brushed over sea
 * later raised to land would appear), and the history is also woven into BrushEngine's layer cache,
 * its undo, a regional world's inherited strokes and the cut. That code is stable, so it stays as it
 * is: the Surface map shares this piece's stamping (BrushGeometry) and the bar
 * (toolbar-shared-paint.hbs), not its strokes. A map whose ground has no terrain strokes beneath it
 * paints here.
 *
 * **Strokes are in the map's own pixels**, as the Surface map's are: a cut scales and shifts them
 * into a regional world's (StrokeHistory.translate), and Undo restores a map's strokes before and
 * after a step, so a regional world's inherited strokes need no rule of their own.
 *
 * Pure: strokes and buffers in, buffers changed in place.
 */

/** A stroke's radius limits, in map pixels (as the Surface map's brush). */
export const PAINT_BRUSH = Object.freeze({ MIN_SIZE: 2, MAX_SIZE: 100, DEFAULT_SIZE: 20 });

/** The most strokes a map keeps, the most points one stroke keeps, and the most points in all. */
export const MAX_STROKES = 5000;
export const MAX_STROKE_POINTS = 20000;
export const MAX_POINTS = 500000;
/** The largest stroke point coordinate kept (well past the largest map). */
const MAX_COORDINATE = 1e6;
/**
 * How far past the brush's largest radius a saved stroke's radius may be: a regional world's
 * strokes are its parent's scaled up by the cut's zoom (see StrokeHistory.translate).
 */
const MAX_STROKE_SCALE = 64;
/** Stroke points are kept to two decimal places, and sizes to three. */
const POINT_PLACES = 2;
const SIZE_PLACES = 3;

export class PaintStrokes {
    /**
     * A map's saved strokes read safely (files come from saved worlds, backups and imported world
     * files): each stroke `{[field]: value | null, size, points}`, its value one `isValue` takes (or
     * null, which erases), its radius in the brush's range (or a cut's scaling of it) and its points
     * finite. A stroke that is not one is dropped, and the points stop at the caps (MAX_STROKE_POINTS
     * a stroke, MAX_POINTS in all).
     * @param {*} list
     * @param {string} field - What a stroke names what it paints by ("rock", "biome").
     * @param {(value: *) => boolean} isValue
     * @returns {object[]}
     */
    static read(list, field, isValue) {
        if (!Array.isArray(list)) return [];
        const out = [];
        let points = 0;
        for (const raw of list.slice(0, MAX_STROKES)) {
            const stroke = PaintStrokes.#stroke(raw, field, isValue, MAX_POINTS - points);
            if (!stroke) continue;
            points += stroke.points.length;
            out.push(stroke);
            if (points >= MAX_POINTS) break;
        }
        return out;
    }

    /** One stroke read safely, or null. */
    static #stroke(raw, field, isValue, room) {
        if (!raw || typeof raw !== "object" || !Array.isArray(raw.points)) return null;
        const value = raw[field];
        if (value !== null && !isValue(value)) return null;
        const size = raw.size;
        if (!Number.isFinite(size) || size < PAINT_BRUSH.MIN_SIZE || size > PAINT_BRUSH.MAX_SIZE * MAX_STROKE_SCALE) return null;
        const inRange = (n) => Number.isFinite(n) && n >= -MAX_COORDINATE && n <= MAX_COORDINATE;
        const points = [];
        for (const point of raw.points.slice(0, Math.min(MAX_STROKE_POINTS, room))) {
            if (!point || !inRange(point.x) || !inRange(point.y)) continue;
            points.push({ x: +point.x.toFixed(POINT_PLACES), y: +point.y.toFixed(POINT_PLACES) });
        }
        return points.length ? { [field]: value, size: +size.toFixed(SIZE_PLACES), points } : null;
    }

    /** A brush radius kept within the brush's limits (its default for anything not a number). */
    static size(size) {
        const radius = Number(size);
        return Number.isFinite(radius) && radius > 0 ? Math.min(PAINT_BRUSH.MAX_SIZE, Math.max(PAINT_BRUSH.MIN_SIZE, radius)) : PAINT_BRUSH.DEFAULT_SIZE;
    }

    /**
     * The paint rebuilt from every stroke in order.
     * @param {object[]} strokes - Each `{size, points}` and what it paints.
     * @param {number} width
     * @param {number} height
     * @param {(stroke: object) => number} codeOf - The code a stroke paints (0 erases).
     * @returns {Uint8Array}
     */
    static paint(strokes, width, height, codeOf) {
        const paint = new Uint8Array(width * height);
        for (const stroke of strokes ?? []) PaintStrokes.apply(stroke, codeOf(stroke), paint, width, height);
        return paint;
    }

    /**
     * Paints one whole stroke into the paint.
     * @returns {{minX: number, minY: number, maxX: number, maxY: number}|null} The pixels it may have changed, or null for none.
     */
    static apply(stroke, code, paint, width, height) {
        const points = stroke?.points;
        if (!points?.length) return null;
        const { first, spacing, runs } = stampRuns(points, stroke.size);
        let bounds = PaintStrokes.stamp(paint, width, height, first.x, first.y, stroke.size, code, null);
        for (const run of runs) {
            for (let i = 1; i <= run.steps; i++) {
                const lerp = (i * spacing) / run.length;
                bounds = PaintStrokes.stamp(paint, width, height, run.fromX + run.dx * lerp, run.fromY + run.dy * lerp, stroke.size, code, bounds);
            }
        }
        return bounds;
    }

    /**
     * Paints a stroke under way on to its newest point, as the brush moves: the stamps stampRuns
     * would place towards that point, from the last stamp placed (`cursor`), so a stroke painted
     * live paints exactly what the same stroke replayed paints.
     * @param {object} stroke - Its points already ending with (x, y).
     * @param {number} code - What it paints (0 erases).
     * @param {{x: number, y: number}|null} cursor - The last stamp placed, or null before the first.
     * @returns {{bounds: object|null, cursor: {x: number, y: number}}}
     */
    static stampTo(stroke, code, cursor, x, y, paint, width, height) {
        if (!cursor) return { bounds: PaintStrokes.stamp(paint, width, height, x, y, stroke.size, code, null), cursor: { x, y } };
        const spacing = stampSpacing(stroke.size);
        const dx = x - cursor.x;
        const dy = y - cursor.y;
        const length = ExactMath.hypot(dx, dy);
        if (length < spacing) return { bounds: null, cursor };
        const steps = Math.floor(length / spacing);
        let bounds = null;
        for (let i = 1; i <= steps; i++) {
            const lerp = (i * spacing) / length;
            bounds = PaintStrokes.stamp(paint, width, height, cursor.x + dx * lerp, cursor.y + dy * lerp, stroke.size, code, bounds);
        }
        const finalLerp = (steps * spacing) / length;
        return { bounds, cursor: { x: cursor.x + dx * finalLerp, y: cursor.y + dy * finalLerp } };
    }

    /**
     * One stamp: every pixel within `size` of (cx, cy) takes `code`, in one paint or in each of a
     * list of them (an Underground map's Erase clears its dry-floor and shore paint alike).
     * @param {Uint8Array|Uint8Array[]} paint
     * @param {object|null} bounds - The changed area so far, grown to take this stamp in.
     * @returns {object|null} The changed area.
     */
    static stamp(paint, width, height, cx, cy, size, code, bounds) {
        if (Array.isArray(paint)) {
            let grown = bounds;
            for (const each of paint) grown = PaintStrokes.stamp(each, width, height, cx, cy, size, code, grown);
            return grown;
        }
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
        return PaintStrokes.union(bounds, { minX, minY, maxX, maxY });
    }

    /** Two areas' union (either may be null). */
    static union(a, b) {
        if (!a) return b;
        if (!b) return a;
        return { minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY), maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY) };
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
}
